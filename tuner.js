var Tuner = (function () {
  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  var GUITAR_STRINGS = [
    { string: 1, name: 'E4', freq: 329.63, midi: 64 },
    { string: 2, name: 'B3', freq: 246.94, midi: 59 },
    { string: 3, name: 'G3', freq: 196.00, midi: 55 },
    { string: 4, name: 'D3', freq: 146.83, midi: 50 },
    { string: 5, name: 'A2', freq: 110.00, midi: 45 },
    { string: 6, name: 'E2', freq: 82.41, midi: 40 }
  ];

  var A4 = 440;
  var BUFFER_SIZE = 2048;

  var audioContext = null;
  var analyser = null;
  var sourceNode = null;
  var stream = null;
  var buffer = null;
  var running = false;
  var rafId = null;
  var onPitchDetected = null;

  function midiToFreq(midi) {
    return A4 * Math.pow(2, (midi - 69) / 12);
  }

  function freqToMidi(freq) {
    return Math.round(12 * Math.log2(freq / A4) + 69);
  }

  function freqToNoteName(freq) {
    var midi = freqToMidi(freq);
    var name = NOTE_NAMES[midi % 12];
    var octave = Math.floor(midi / 12) - 1;
    return name + octave;
  }

  function getCentsOffPitch(freq, targetFreq) {
    return Math.floor(1200 * Math.log2(freq / targetFreq));
  }

  function findClosestNote(freq) {
    var midi = freqToMidi(freq);
    var closestFreq = midiToFreq(midi);
    var cents = getCentsOffPitch(freq, closestFreq);
    return {
      midi: midi,
      name: NOTE_NAMES[midi % 12],
      octave: Math.floor(midi / 12) - 1,
      fullName: NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1),
      frequency: closestFreq,
      cents: cents
    };
  }

  function autoCorrelate(buf, sampleRate) {
    var SIZE = buf.length;
    var rms = 0;

    for (var i = 0; i < SIZE; i++) {
      var val = buf[i];
      rms += val * val;
    }
    rms = Math.sqrt(rms / SIZE);

    if (rms < 0.01) return { freq: -1, rms: rms };

    var r1 = 0;
    var r2 = SIZE - 1;
    var threshold = 0.2;

    for (var i = 0; i < SIZE / 2; i++) {
      if (Math.abs(buf[i]) < threshold) { r1 = i; break; }
    }
    for (var i = 1; i < SIZE / 2; i++) {
      if (Math.abs(buf[SIZE - i]) < threshold) { r2 = SIZE - i; break; }
    }

    buf = buf.slice(r1, r2);
    SIZE = buf.length;

    var c = new Array(SIZE).fill(0);
    for (var i = 0; i < SIZE; i++) {
      for (var j = 0; j < SIZE - i; j++) {
        c[i] += buf[j] * buf[j + i];
      }
    }

    var d = 0;
    while (c[d] > c[d + 1]) d++;

    var maxVal = -1;
    var maxPos = -1;
    for (var i = d; i < SIZE; i++) {
      if (c[i] > maxVal) {
        maxVal = c[i];
        maxPos = i;
      }
    }

    var T0 = maxPos;

    if (T0 > 0 && T0 < SIZE - 1) {
      var x1 = c[T0 - 1];
      var x2 = c[T0];
      var x3 = c[T0 + 1];
      var a = (x1 + x3 - 2 * x2) / 2;
      var b = (x3 - x1) / 2;
      if (a) T0 = T0 - b / (2 * a);
    }

    if (T0 <= 0) return { freq: -1, rms: rms };

    return { freq: sampleRate / T0, rms: rms };
  }

  function detectPitch() {
    if (!running) return;

    analyser.getFloatTimeDomainData(buffer);
    var result = autoCorrelate(buffer, audioContext.sampleRate);
    var freq = result.freq;
    var rms = result.rms;

    if (freq !== -1 && freq > 50 && freq < 2000) {
      var noteInfo = findClosestNote(freq);
      if (onPitchDetected) {
        onPitchDetected({
          frequency: freq,
          note: noteInfo,
          rms: rms,
          timestamp: performance.now()
        });
      }
    } else {
      if (onPitchDetected) {
        onPitchDetected({
          frequency: null,
          note: null,
          rms: rms,
          timestamp: performance.now()
        });
      }
    }

    rafId = requestAnimationFrame(detectPitch);
  }

  function start(callback) {
    onPitchDetected = callback;

    if (running) return Promise.resolve();

    return navigator.mediaDevices.getUserMedia({ audio: true })
      .then(function (micStream) {
        stream = micStream;
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 4096;
        buffer = new Float32Array(analyser.fftSize);

        sourceNode = audioContext.createMediaStreamSource(stream);
        sourceNode.connect(analyser);

        running = true;
        detectPitch();
      });
  }

  function stop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sourceNode) {
      sourceNode.disconnect();
      sourceNode = null;
    }
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    if (audioContext) {
      audioContext.close();
      audioContext = null;
    }
    analyser = null;
    buffer = null;
  }

  function isRunning() {
    return running;
  }

  function getGuitarStrings() {
    return GUITAR_STRINGS;
  }

  return {
    start: start,
    stop: stop,
    isRunning: isRunning,
    getGuitarStrings: getGuitarStrings,
    findClosestNote: findClosestNote,
    getCentsOffPitch: getCentsOffPitch,
    midiToFreq: midiToFreq
  };
})();
