(function () {
  'use strict';

  var canvas = document.getElementById('canvas');
  var ctx = canvas.getContext('2d');
  var timeEl = document.getElementById('time');
  var modeEl = document.getElementById('mode');
  var startBtn = document.getElementById('start');
  var pauseBtn = document.getElementById('pause');
  var resetBtn = document.getElementById('reset');
  var workInput = document.getElementById('workMin');
  var breakInput = document.getElementById('breakMin');
  var countEl = document.getElementById('count');

  var KEY_COUNT = 'pomodoro.count';
  var KEY_SETTINGS = 'pomodoro.settings';

  var mode = 'work';
  var running = false;
  var remaining = 25 * 60; // 秒（小数可）
  var endTime = 0;
  var timerId = null;
  var audioCtx = null;

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 保存不可は無視 */ }
  }

  function getCount() {
    var d = load(KEY_COUNT);
    return d && d.date === todayStr() ? d.count : 0;
  }
  function addCount() {
    save(KEY_COUNT, { date: todayStr(), count: getCount() + 1 });
    countEl.textContent = getCount();
  }

  function clampMin(v, fallback) {
    var n = Math.floor(Number(v));
    if (!isFinite(n)) return fallback;
    return Math.min(60, Math.max(1, n));
  }
  function workSec() { return clampMin(workInput.value, 25) * 60; }
  function breakSec() { return clampMin(breakInput.value, 5) * 60; }
  function totalSec() { return mode === 'work' ? workSec() : breakSec(); }

  function draw() {
    var w = canvas.width, c = w / 2, r = c - 16;
    ctx.clearRect(0, 0, w, w);
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ddd';
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.stroke();
    var ratio = Math.max(0, Math.min(1, remaining / totalSec()));
    if (ratio > 0) {
      ctx.strokeStyle = mode === 'work' ? '#d9534f' : '#2e9e6b';
      ctx.beginPath();
      ctx.arc(c, c, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
    }
  }

  function render() {
    var s = Math.max(0, Math.ceil(remaining));
    var m = Math.floor(s / 60), sec = s % 60;
    var text = (m < 10 ? '0' : '') + m + ':' + (sec < 10 ? '0' : '') + sec;
    timeEl.textContent = text;
    modeEl.textContent = mode === 'work' ? '作業中' : '休憩中';
    modeEl.className = 'mode ' + mode;
    document.title = (running ? text + ' - ' : '') + 'ポモドーロタイマー';
    startBtn.disabled = running;
    pauseBtn.disabled = !running;
    draw();
  }

  function beep() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var t = audioCtx.currentTime;
      [880, 660, 880].forEach(function (f, i) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * 0.25);
        g.gain.exponentialRampToValueAtTime(0.3, t + i * 0.25 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.25 + 0.22);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(t + i * 0.25);
        o.stop(t + i * 0.25 + 0.25);
      });
    } catch (e) { /* 音が鳴らせなくても続行 */ }
  }

  function stopTimer() {
    running = false;
    if (timerId !== null) { clearInterval(timerId); timerId = null; }
  }

  function switchMode() {
    if (mode === 'work') addCount();
    mode = mode === 'work' ? 'break' : 'work';
    beep();
    remaining = totalSec();
    endTime = Date.now() + remaining * 1000;
  }

  function tick() {
    remaining = (endTime - Date.now()) / 1000;
    while (remaining <= 0) {
      var overflow = -remaining;
      switchMode();
      remaining -= overflow;
      endTime = Date.now() + remaining * 1000;
    }
    render();
  }

  function start() {
    if (running) return;
    // ユーザー操作中に AudioContext を準備しておく
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !audioCtx) audioCtx = new AC();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (e) { /* 無視 */ }
    running = true;
    endTime = Date.now() + remaining * 1000;
    timerId = setInterval(tick, 250);
    render();
  }

  function pause() {
    if (!running) return;
    tick();
    stopTimer();
    render();
  }

  function reset() {
    stopTimer();
    mode = 'work';
    remaining = totalSec();
    render();
  }

  function onSettingChange() {
    workInput.value = clampMin(workInput.value, 25);
    breakInput.value = clampMin(breakInput.value, 5);
    save(KEY_SETTINGS, { work: Number(workInput.value), brk: Number(breakInput.value) });
    if (!running) {
      remaining = totalSec();
      render();
    }
  }

  var saved = load(KEY_SETTINGS);
  if (saved) {
    workInput.value = clampMin(saved.work, 25);
    breakInput.value = clampMin(saved.brk, 5);
  }
  remaining = totalSec();
  countEl.textContent = getCount();

  startBtn.addEventListener('click', start);
  pauseBtn.addEventListener('click', pause);
  resetBtn.addEventListener('click', reset);
  workInput.addEventListener('change', onSettingChange);
  breakInput.addEventListener('change', onSettingChange);

  render();
})();
