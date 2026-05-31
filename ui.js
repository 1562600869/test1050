var UI = (function () {
  var IN_TUNE_THRESHOLD = 5;
  var SILENCE_RMS_THRESHOLD = 0.01;

  var AMBER = '#f0a500';
  var AMBER_DIM = '#7a5500';
  var GREEN = '#00e676';
  var RED = '#ff1744';
  var BG_DARK = '#1a1a2e';
  var BG_CARD = '#16213e';
  var TEXT_LIGHT = '#e0e0e0';
  var TEXT_DIM = '#7a7a8a';

  var canvas = null;
  var ctx = null;
  var selectedString = null;
  var lastValidFreq = null;
  var lastValidNote = null;
  var lastValidCents = null;
  var smoothedCents = 0;

  var els = {};

  function init() {
    els = {
      canvas: document.getElementById('gauge'),
      freqDisplay: document.getElementById('freq-display'),
      noteDisplay: document.getElementById('note-display'),
      centsDisplay: document.getElementById('cents-display'),
      indicator: document.getElementById('indicator'),
      indicatorDot: document.getElementById('indicator-dot'),
      indicatorText: document.getElementById('indicator-text'),
      btnToggle: document.getElementById('btn-toggle'),
      stringBtns: document.querySelectorAll('.string-btn'),
      targetInfo: document.getElementById('target-info')
    };

    canvas = els.canvas;
    ctx = canvas.getContext('2d');

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    els.stringBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectString(parseInt(btn.dataset.string));
      });
    });

    els.btnToggle.addEventListener('click', toggleTuner);

    drawGauge(0);
  }

  function resizeCanvas() {
    var container = canvas.parentElement;
    var w = container.clientWidth;
    var h = Math.min(w * 0.55, 300);
    var dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGauge(smoothedCents);
  }

  function selectString(stringNum) {
    selectedString = stringNum;
    var strings = Tuner.getGuitarStrings();
    var s = strings.find(function (x) { return x.string === stringNum; });

    els.stringBtns.forEach(function (btn) {
      if (parseInt(btn.dataset.string) === stringNum) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    if (s) {
      els.targetInfo.textContent = '\u76EE\u6807: ' + s.name + ' (' + s.freq.toFixed(2) + ' Hz)';
    }

    drawGauge(smoothedCents);
  }

  function resetDisplay() {
    lastValidFreq = null;
    lastValidNote = null;
    lastValidCents = null;
    smoothedCents = 0;
    els.freqDisplay.textContent = '-- Hz';
    els.noteDisplay.textContent = '--';
    els.centsDisplay.textContent = '-- \u00A2';
  }

  function toggleTuner() {
    if (Tuner.isRunning()) {
      Tuner.stop();
      els.btnToggle.textContent = '\u5F00\u59CB\u8C03\u97F3';
      els.btnToggle.classList.remove('running');
      els.indicatorDot.className = 'dot idle';
      els.indicatorText.textContent = '\u672A\u542F\u52A8';
      els.indicatorText.style.color = TEXT_DIM;
      resetDisplay();
      drawGauge(0);
    } else {
      els.btnToggle.textContent = '\u6B63\u5728\u8C03\u97F3...';
      els.btnToggle.classList.add('running');
      resetDisplay();
      Tuner.start(function (data) {
        onPitch(data);
      }).catch(function (err) {
        els.btnToggle.textContent = '\u5F00\u59CB\u8C03\u97F3';
        els.btnToggle.classList.remove('running');
        alert('\u65E0\u6CD5\u8BBF\u95EE\u9EA6\u514B\u98CE: ' + err.message);
      });
    }
  }

  function onPitch(data) {
    var isSilent = data.rms < SILENCE_RMS_THRESHOLD;
    var hasValidFreq = data.frequency !== null && data.frequency !== undefined;

    if (!isSilent && hasValidFreq) {
      lastValidFreq = data.frequency;
      lastValidNote = data.note;

      var displayCents = 0;
      var isInTune = false;

      if (selectedString) {
        var strings = Tuner.getGuitarStrings();
        var target = strings.find(function (x) { return x.string === selectedString; });
        if (target) {
          var centsOff = Tuner.getCentsOffPitch(data.frequency, target.freq);
          displayCents = centsOff;
          lastValidCents = centsOff;
          isInTune = Math.abs(centsOff) <= IN_TUNE_THRESHOLD;
        }
      } else {
        displayCents = data.note.cents;
        lastValidCents = data.note.cents;
        isInTune = Math.abs(data.note.cents) <= IN_TUNE_THRESHOLD;
      }

      smoothedCents = smoothedCents * 0.7 + displayCents * 0.3;

      els.freqDisplay.textContent = lastValidFreq.toFixed(1) + ' Hz';
      els.noteDisplay.textContent = lastValidNote.fullName;
      var centsText = (smoothedCents >= 0 ? '+' : '') + Math.round(smoothedCents) + ' \u00A2';
      els.centsDisplay.textContent = centsText;

      if (isInTune) {
        els.indicatorDot.className = 'dot in-tune';
        els.indicatorText.textContent = '\u51C6\u786E';
        els.indicatorText.style.color = GREEN;
      } else {
        els.indicatorDot.className = 'dot off-tune';
        els.indicatorText.textContent = '\u504F\u5DEE';
        els.indicatorText.style.color = RED;
      }

      drawGauge(smoothedCents);
    } else if (isSilent) {
      if (lastValidFreq === null) {
        els.freqDisplay.textContent = '-- Hz';
        els.noteDisplay.textContent = '--';
        els.centsDisplay.textContent = '-- \u00A2';
        els.indicatorDot.className = 'dot idle';
        els.indicatorText.textContent = '\u7B49\u5F85\u58F0\u97F3';
        els.indicatorText.style.color = TEXT_DIM;
      }
    }
  }

  function drawGauge(cents) {
    var w = canvas.clientWidth;
    var h = canvas.clientHeight;
    var refW = 520;
    var refH = 286;
    var scale = Math.min(w / refW, h / refH);
    scale = Math.max(0.5, Math.min(scale, 1.5));

    var cx = w / 2;
    var cy = h - 20 * scale;
    var radius = Math.min(cx - 30 * scale, cy - 20 * scale);
    radius = Math.max(radius, 50 * scale);

    ctx.clearRect(0, 0, w, h);

    var startAngle = Math.PI;
    var endAngle = 2 * Math.PI;
    var centsRange = 50;

    drawArc(cx, cy, radius, scale, startAngle, endAngle, centsRange);
    drawToleranceZone(cx, cy, radius, scale, startAngle, endAngle, centsRange);
    drawTicks(cx, cy, radius, scale, startAngle, endAngle, centsRange);
    drawLabels(cx, cy, radius, scale, startAngle, endAngle, centsRange);
    drawNeedle(cx, cy, radius, scale, startAngle, endAngle, centsRange, cents);
    drawCenterCap(cx, cy, scale);
  }

  function drawArc(cx, cy, radius, scale, startAngle, endAngle, centsRange) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle, false);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = AMBER_DIM;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius - 12 * scale, startAngle, endAngle, false);
    ctx.lineWidth = 1 * scale;
    ctx.strokeStyle = 'rgba(240,165,0,0.2)';
    ctx.stroke();
  }

  function drawToleranceZone(cx, cy, radius, scale, startAngle, endAngle, centsRange) {
    var tolAngle = (IN_TUNE_THRESHOLD / centsRange) * (Math.PI / 2);
    var centerAngle = (startAngle + endAngle) / 2;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, centerAngle - tolAngle, centerAngle + tolAngle, false);
    ctx.lineWidth = 6 * scale;
    ctx.strokeStyle = 'rgba(0,230,118,0.4)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, centerAngle - tolAngle, centerAngle + tolAngle, false);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = GREEN;
    ctx.stroke();
  }

  function drawTicks(cx, cy, radius, scale, startAngle, endAngle, centsRange) {
    for (var c = -centsRange; c <= centsRange; c += 5) {
      var ratio = (c + centsRange) / (2 * centsRange);
      var angle = startAngle + ratio * (endAngle - startAngle);

      var isMain = (c % 10 === 0);
      var innerR = radius - (isMain ? 18 * scale : 12 * scale);
      var outerR = radius - 2 * scale;

      var x1 = cx + innerR * Math.cos(angle);
      var y1 = cy + innerR * Math.sin(angle);
      var x2 = cx + outerR * Math.cos(angle);
      var y2 = cy + outerR * Math.sin(angle);

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = (isMain ? 2 : 1) * scale;
      ctx.strokeStyle = isMain ? AMBER : AMBER_DIM;
      ctx.stroke();
    }
  }

  function drawLabels(cx, cy, radius, scale, startAngle, endAngle, centsRange) {
    ctx.font = (11 * scale) + 'px Courier New, monospace';
    ctx.fillStyle = TEXT_DIM;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (var c = -centsRange; c <= centsRange; c += 10) {
      var ratio = (c + centsRange) / (2 * centsRange);
      var angle = startAngle + ratio * (endAngle - startAngle);

      var labelR = radius - 28 * scale;
      var lx = cx + labelR * Math.cos(angle);
      var ly = cy + labelR * Math.sin(angle);

      var label = (c > 0 ? '+' : '') + c;
      ctx.fillText(label, lx, ly);
    }

    ctx.font = (13 * scale) + 'px Courier New, monospace';
    ctx.fillStyle = AMBER;
    var centerAngle = (startAngle + endAngle) / 2;
    var zeroR = radius - 28 * scale;
    var zx = cx + zeroR * Math.cos(centerAngle);
    var zy = cy + zeroR * Math.sin(centerAngle);
    ctx.fillText('0', zx, zy);
  }

  function drawNeedle(cx, cy, radius, scale, startAngle, endAngle, centsRange, cents) {
    var clampedCents = Math.max(-centsRange, Math.min(centsRange, cents));
    var ratio = (clampedCents + centsRange) / (2 * centsRange);
    var angle = startAngle + ratio * (endAngle - startAngle);

    var needleLen = radius - 30 * scale;
    var nx = cx + needleLen * Math.cos(angle);
    var ny = cy + needleLen * Math.sin(angle);

    var tailLen = 15 * scale;
    var tx = cx - tailLen * Math.cos(angle);
    var ty = cy - tailLen * Math.sin(angle);

    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(nx, ny);
    ctx.lineWidth = 2.5 * scale;

    var isNear = Math.abs(cents) <= IN_TUNE_THRESHOLD;
    ctx.strokeStyle = isNear ? GREEN : AMBER;
    ctx.shadowColor = isNear ? GREEN : AMBER;
    ctx.shadowBlur = (isNear ? 12 : 6) * scale;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  function drawCenterCap(cx, cy, scale) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8 * scale, 0, Math.PI * 2);
    ctx.fillStyle = AMBER;
    ctx.shadowColor = AMBER;
    ctx.shadowBlur = 10 * scale;
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(cx, cy, 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = BG_DARK;
    ctx.fill();
  }

  return { init: init };
})();

document.addEventListener('DOMContentLoaded', function () {
  UI.init();
});
