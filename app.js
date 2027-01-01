(function () {
  'use strict';

  var KEY_BLOCKS = 'timetable.blocks';
  var KEY_TPLS = 'timetable.templates';
  var KEY_DONE = 'timetable.done';
  var NS = 'http://www.w3.org/2000/svg';

  function $(id) { return document.getElementById(id); }
  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; }
    catch (e) { return def; }
  }
  function save(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 保存不可でも動作継続 */ }
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }
  function parse(s) { var p = s.split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1], 10); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  var blocks = load(KEY_BLOCKS, []);   // {id,start,end,name,color}
  var templates = load(KEY_TPLS, []);  // {id,name,blocks}
  var doneData = load(KEY_DONE, {});   // {date, ids:[]}
  if (!Array.isArray(blocks)) blocks = [];
  if (!Array.isArray(templates)) templates = [];
  if (doneData.date !== today() || !Array.isArray(doneData.ids)) doneData = { date: today(), ids: [] };
  var editingId = null;

  function sorted() { return blocks.slice().sort(function (a, b) { return a.start - b.start; }); }
  function persist() { save(KEY_BLOCKS, blocks); save(KEY_DONE, doneData); }

  // ---- 円グラフ ----
  function pt(min, r) {
    var a = min / 1440 * 2 * Math.PI - Math.PI / 2;
    return [r * Math.cos(a), r * Math.sin(a)];
  }
  function el(name, attrs, text) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function slice(s, e, color) {
    if (e - s >= 1440) {
      return el('circle', { cx: 0, cy: 0, r: 90, fill: color, stroke: '#fff', 'stroke-width': 1 });
    }
    var p1 = pt(s, 90), p2 = pt(e, 90);
    var large = (e - s) > 720 ? 1 : 0;
    var d = 'M0 0L' + p1[0] + ' ' + p1[1] + 'A90 90 0 ' + large + ' 1 ' + p2[0] + ' ' + p2[1] + 'Z';
    return el('path', { d: d, fill: color, stroke: '#fff', 'stroke-width': 1 });
  }
  function drawChart() {
    var svg = $('chart');
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.appendChild(el('circle', { cx: 0, cy: 0, r: 90, fill: '#e3e6ec' }));
    sorted().forEach(function (b) {
      var t = el('title', {}, b.name + ' ' + fmt(b.start) + '〜' + fmt(b.end));
      var g = el('g', {});
      g.appendChild(slice(b.start, b.end, b.color));
      g.appendChild(t);
      svg.appendChild(g);
      if (b.end - b.start >= 40) {
        var mid = pt((b.start + b.end) / 2, 58);
        var label = b.name.length > 6 ? b.name.slice(0, 5) + '…' : b.name;
        svg.appendChild(el('text', { x: mid[0], y: mid[1], 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 8, fill: '#fff', stroke: 'rgba(0,0,0,.5)', 'stroke-width': 0.4 }, label));
      }
    });
    for (var h = 0; h < 24; h += 3) {
      var o = pt(h * 60, 90), i = pt(h * 60, 95), t2 = pt(h * 60, 103);
      svg.appendChild(el('line', { x1: o[0], y1: o[1], x2: i[0], y2: i[1], stroke: '#666', 'stroke-width': 0.8 }));
      svg.appendChild(el('text', { x: t2[0], y: t2[1], 'text-anchor': 'middle', 'dominant-baseline': 'middle', 'font-size': 7, fill: '#333' }, String(h)));
    }
    var n = new Date();
    var cur = n.getHours() * 60 + n.getMinutes() + n.getSeconds() / 60;
    var tip = pt(cur, 92);
    svg.appendChild(el('line', { x1: 0, y1: 0, x2: tip[0], y2: tip[1], stroke: '#d22', 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
    svg.appendChild(el('circle', { cx: 0, cy: 0, r: 2.5, fill: '#d22' }));
  }

  // ---- 時計 ----
  function tick() {
    var n = new Date();
    $('now').textContent = pad(n.getHours()) + ':' + pad(n.getMinutes()) + ':' + pad(n.getSeconds());
    var m = n.getHours() * 60 + n.getMinutes();
    var cur = null;
    blocks.forEach(function (b) { if (m >= b.start && m < b.end) cur = b; });
    $('nowTask').textContent = cur ? '（いま：' + cur.name + '）' : '';
    drawChart();
  }

  // ---- 一覧 ----
  function li(cls) { var e = document.createElement('li'); if (cls) e.className = cls; return e; }
  function span(cls, text) { var e = document.createElement('span'); e.className = cls; e.textContent = text; return e; }
  function btn(text, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = text; if (cls) b.className = cls;
    b.addEventListener('click', fn);
    return b;
  }

  function renderList() {
    var ul = $('list');
    ul.innerHTML = '';
    var list = sorted();
    if (!list.length) { var e = li('empty'); e.textContent = '時間帯がまだありません。'; ul.appendChild(e); }
    var doneCount = 0;
    list.forEach(function (b) {
      var isDone = doneData.ids.indexOf(b.id) >= 0;
      if (isDone) doneCount++;
      var item = li(isDone ? 'done' : '');
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = isDone;
      cb.setAttribute('aria-label', b.name + ' を完了');
      cb.addEventListener('change', function () {
        var i = doneData.ids.indexOf(b.id);
        if (cb.checked && i < 0) doneData.ids.push(b.id);
        if (!cb.checked && i >= 0) doneData.ids.splice(i, 1);
        persist(); renderList();
      });
      var sw = span('sw', ''); sw.style.background = b.color;
      item.appendChild(cb);
      item.appendChild(sw);
      item.appendChild(span('time', fmt(b.start) + '〜' + fmt(b.end === 1440 ? 1440 : b.end)));
      item.appendChild(span('label', b.name));
      item.appendChild(btn('編集', 'sub', function () { startEdit(b); }));
      item.appendChild(btn('削除', 'danger', function () {
        blocks = blocks.filter(function (x) { return x.id !== b.id; });
        doneData.ids = doneData.ids.filter(function (x) { return x !== b.id; });
        if (editingId === b.id) stopEdit();
        persist(); refresh();
      }));
      ul.appendChild(item);
    });
    $('done').textContent = doneCount;
    $('total').textContent = list.length;
  }

  function renderTemplates() {
    var ul = $('tplList');
    ul.innerHTML = '';
    if (!templates.length) { var e = li('empty'); e.textContent = '保存されたテンプレートはありません。'; ul.appendChild(e); }
    templates.forEach(function (t) {
      var item = li('');
      item.appendChild(span('label', t.name + '（' + t.blocks.length + '件）'));
      item.appendChild(btn('読み込み', '', function () {
        if (blocks.length && !window.confirm('現在の時間割を「' + t.name + '」で置き換えますか？')) return;
        blocks = t.blocks.map(function (b) { return { id: uid(), start: b.start, end: b.end, name: b.name, color: b.color }; });
        doneData = { date: today(), ids: [] };
        stopEdit(); persist(); refresh();
      }));
      item.appendChild(btn('削除', 'danger', function () {
        templates = templates.filter(function (x) { return x.id !== t.id; });
        save(KEY_TPLS, templates); renderTemplates();
      }));
      ul.appendChild(item);
    });
  }

  function refresh() { renderList(); drawChart(); }

  // ---- フォーム ----
  function showError(msg) { $('error').textContent = msg || ''; }
  function startEdit(b) {
    editingId = b.id;
    $('start').value = fmt(b.start);
    $('end').value = fmt(b.end === 1440 ? 0 : b.end);
    $('name').value = b.name;
    $('color').value = b.color;
    $('submit').textContent = '更新';
    $('cancel').hidden = false;
    $('name').focus();
  }
  function stopEdit() {
    editingId = null;
    $('submit').textContent = '追加';
    $('cancel').hidden = true;
    $('name').value = '';
    showError('');
  }
  $('cancel').addEventListener('click', stopEdit);

  $('form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var s = parse($('start').value);
    var e = parse($('end').value);
    var name = $('name').value.trim();
    if (isNaN(s) || isNaN(e)) return showError('時刻を入力してください。');
    if (e === 0) e = 1440;
    if (!name) return showError('行動名を入力してください。');
    if (e <= s) return showError('終了は開始より後の時刻にしてください。');
    var clash = blocks.filter(function (b) { return b.id !== editingId && s < b.end && b.start < e; })[0];
    if (clash) return showError('「' + clash.name + '」（' + fmt(clash.start) + '〜' + fmt(clash.end) + '）と時間が重なっています。');
    var color = $('color').value;
    if (editingId) {
      blocks.forEach(function (b) {
        if (b.id === editingId) { b.start = s; b.end = e; b.name = name; b.color = color; }
      });
    } else {
      blocks.push({ id: uid(), start: s, end: e, name: name, color: color });
    }
    // 次の入力を楽にするため、開始を今の終了に進める
    $('start').value = fmt(e === 1440 ? 0 : e);
    $('end').value = fmt(e >= 1380 ? 0 : e + 60);
    stopEdit(); persist(); refresh();
  });

  $('clear').addEventListener('click', function () {
    if (!blocks.length || !window.confirm('今日の時間割をすべて削除しますか？')) return;
    blocks = []; doneData.ids = []; stopEdit(); persist(); refresh();
  });

  $('tplSave').addEventListener('click', function () {
    var name = $('tplName').value.trim();
    if (!name) return window.alert('テンプレート名を入力してください。');
    if (!blocks.length) return window.alert('保存する時間帯がありません。');
    var snap = sorted().map(function (b) { return { start: b.start, end: b.end, name: b.name, color: b.color }; });
    var same = templates.filter(function (t) { return t.name === name; })[0];
    if (same) {
      if (!window.confirm('同名のテンプレートを上書きしますか？')) return;
      same.blocks = snap;
    } else {
      templates.push({ id: uid(), name: name, blocks: snap });
    }
    save(KEY_TPLS, templates);
    $('tplName').value = '';
    renderTemplates();
  });

  refresh();
  renderTemplates();
  tick();
  setInterval(tick, 1000);
})();
