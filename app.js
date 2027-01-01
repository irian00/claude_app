(function () {
  'use strict';

  // ============================================================
  // 定数
  // ============================================================
  var STORE_KEY = 'cmaStudy.v1';
  var CORRUPT_KEY = 'cmaStudy.v1.corruptBackup';
  var APP_ID = 'cma-study-tracker';
  var FORMAT_VERSION = 1;

  var SUBJECTS = { '1': '科目Ⅰ', '2': '科目Ⅱ', '3': '科目Ⅲ' };
  var SUBJECT_NOTE = { '1': '春に学習する想定', '2': '秋に学習する想定', '3': '春に学習する想定' };
  var TYPES = { text: 'テキスト', workbook: '問題集' };
  var STATUS = {
    none: { label: '未着手', icon: '○' },
    doing: { label: '進行中', icon: '◐' },
    done: { label: '1周済', icon: '●' }
  };
  var KINDS = { wrong: { label: '誤答', icon: '✕' }, unsure: { label: '正解したが不安', icon: '△' } };
  var RESULTS = { correct: '正解', wrong: '不正解', unsure: '正解だが不安' };
  var DOW = ['日', '月', '火', '水', '木', '金', '土'];
  var TABS = ['dashboard', 'record', 'review', 'plan', 'materials', 'data'];

  // ============================================================
  // 汎用ヘルパー
  // ============================================================
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayStr() { return ymd(new Date()); }
  function parseDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    var p = s.split('-').map(Number);
    var d = new Date(p[0], p[1] - 1, p[2]);
    if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return null;
    return d;
  }
  function addDays(s, n) { var d = parseDate(s); d.setDate(d.getDate() + n); return ymd(d); }
  function weekStart(s) { var d = parseDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
  function fmtDate(s) { var d = parseDate(s); return d ? (d.getMonth() + 1) + '/' + d.getDate() + '(' + DOW[d.getDay()] + ')' : s; }
  function fmtDateFull(s) { var d = parseDate(s); return d ? d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日(' + DOW[d.getDay()] + ')' : s; }
  function fmtMin(m) {
    if (m == null) return '—';
    var h = Math.floor(m / 60), r = m % 60;
    return h ? h + '時間' + (r ? r + '分' : '') : r + '分';
  }
  function rng(prefix, a, b) {
    if (a == null && b == null) return '';
    if (a != null && b != null) return a === b ? prefix + a : prefix + a + '〜' + b;
    return a != null ? prefix + a + '〜' : '〜' + prefix + b;
  }
  function parseIntField(v, min, max) {
    v = String(v == null ? '' : v).trim();
    if (v === '') return { v: null };
    if (!/^\d+$/.test(v)) return { bad: true };
    var n = parseInt(v, 10);
    if (n < min || n > max) return { bad: true };
    return { v: n };
  }

  // ============================================================
  // データ構造・検証
  // ============================================================
  function emptyState() {
    return { materials: [], chapters: [], sections: [], logs: [], reviews: [], plans: [], settings: { weeklyHours: 15 } };
  }
  function fail(msg) { throw new Error(msg); }
  function str(v, what, required) {
    if (v == null) v = '';
    if (typeof v !== 'string') fail(what + 'が文字列ではありません');
    if (required && !v.trim()) fail(what + 'が空です');
    return v;
  }
  function optNum(v, what) {
    if (v == null) return null;
    if (typeof v !== 'number' || !isFinite(v) || v < 0 || Math.floor(v) !== v) fail(what + 'が正しい数値ではありません');
    return v;
  }
  function list(o, key) {
    if (!Array.isArray(o[key])) fail('「' + key + '」が配列ではありません');
    return o[key];
  }
  function isObj(o) { return o && typeof o === 'object' && !Array.isArray(o); }

  // 外部から来たデータを検証し、整形した新しい state を返す。不正なら例外。
  function normalize(d) {
    if (!isObj(d)) fail('データの形式が正しくありません');
    var s = emptyState();
    var seen = {};
    function ident(o, what) {
      if (!isObj(o)) fail(what + 'の要素がオブジェクトではありません');
      if (typeof o.id !== 'string' || !o.id) fail(what + 'にIDがありません');
      if (seen[o.id]) fail('IDが重複しています');
      seen[o.id] = true;
      return o.id;
    }
    list(d, 'materials').forEach(function (o) {
      var id = ident(o, '教材');
      if (!SUBJECTS[o.subject]) fail('教材の科目が正しくありません');
      if (!TYPES[o.type]) fail('教材の種類が正しくありません');
      s.materials.push({ id: id, subject: o.subject, type: o.type, name: str(o.name, '教材名', true), sample: o.sample === true });
    });
    list(d, 'chapters').forEach(function (o) {
      var id = ident(o, '章');
      if (!byId(s.materials, o.materialId)) fail('章の教材が見つかりません');
      s.chapters.push({ id: id, materialId: o.materialId, title: str(o.title, '章名', true) });
    });
    list(d, 'sections').forEach(function (o) {
      var id = ident(o, '節');
      var ch = byId(s.chapters, o.chapterId);
      if (!ch || ch.materialId !== o.materialId) fail('節の章または教材が正しくありません');
      if (!STATUS[o.status]) fail('節の進捗状態が正しくありません');
      var sec = {
        id: id, materialId: o.materialId, chapterId: o.chapterId, title: str(o.title, '節名', true),
        pageFrom: optNum(o.pageFrom, 'ページ'), pageTo: optNum(o.pageTo, 'ページ'),
        qFrom: optNum(o.qFrom, '問題番号'), qTo: optNum(o.qTo, '問題番号'),
        status: o.status, resume: str(o.resume, '再開位置'), links: []
      };
      if (o.links != null && !Array.isArray(o.links)) fail('節の紐づけが配列ではありません');
      sec._links = o.links || [];
      s.sections.push(sec);
    });
    s.sections.forEach(function (sec) {
      sec._links.forEach(function (lid) {
        var t = byId(s.sections, lid);
        if (!t || t === sec) fail('節の紐づけ先が見つかりません');
        if (sec.links.indexOf(lid) < 0) sec.links.push(lid);
        if (t.links.indexOf(sec.id) < 0) t.links.push(sec.id);
      });
    });
    s.sections.forEach(function (sec) { delete sec._links; });
    function target(o, what) {
      var m = byId(s.materials, o.materialId);
      if (!m) fail(what + 'の教材が見つかりません');
      if (o.sectionId != null) {
        var sec = byId(s.sections, o.sectionId);
        if (!sec || sec.materialId !== o.materialId) fail(what + 'の節が正しくありません');
      }
      return o.sectionId == null ? null : o.sectionId;
    }
    list(d, 'logs').forEach(function (o) {
      var id = ident(o, '学習履歴');
      if (!parseDate(o.date)) fail('学習履歴の日付が正しくありません');
      s.logs.push({
        id: id, date: o.date, materialId: o.materialId, sectionId: target(o, '学習履歴'),
        rangeText: str(o.rangeText, '範囲'), minutes: optNum(o.minutes, '学習時間'), memo: str(o.memo, 'メモ'),
        createdAt: typeof o.createdAt === 'number' ? o.createdAt : 0
      });
    });
    list(d, 'reviews').forEach(function (o) {
      var id = ident(o, '復習対象');
      if (!KINDS[o.kind]) fail('復習対象の区分が正しくありません');
      if (o.status !== 'todo' && o.status !== 'done') fail('復習対象の状態が正しくありません');
      if (!parseDate(o.createdOn)) fail('復習対象の登録日が正しくありません');
      var hist = [];
      if (o.history != null && !Array.isArray(o.history)) fail('復習履歴が配列ではありません');
      (o.history || []).forEach(function (h) {
        if (!isObj(h) || !parseDate(h.date) || !RESULTS[h.result]) fail('復習履歴が正しくありません');
        hist.push({ date: h.date, result: h.result });
      });
      s.reviews.push({
        id: id, materialId: o.materialId, sectionId: target(o, '復習対象'), range: str(o.range, '復習範囲', true),
        kind: o.kind, status: o.status, memo: str(o.memo, 'メモ'), createdOn: o.createdOn, history: hist
      });
    });
    list(d, 'plans').forEach(function (o) {
      var id = ident(o, '計画');
      var wd = parseDate(o.weekStart);
      if (!wd || wd.getDay() !== 1) fail('計画の週開始日（月曜日）が正しくありません');
      if (typeof o.done !== 'boolean') fail('計画の完了状態が正しくありません');
      s.plans.push({
        id: id, weekStart: o.weekStart, materialId: o.materialId, sectionId: target(o, '計画'),
        rangeText: str(o.rangeText, '範囲'), minutes: optNum(o.minutes, '予定時間'), done: o.done
      });
    });
    if (d.settings != null) {
      if (!isObj(d.settings)) fail('設定が正しくありません');
      var wh = d.settings.weeklyHours;
      if (wh != null) {
        if (typeof wh !== 'number' || !isFinite(wh) || wh <= 0 || wh > 168) fail('週の学習時間の目安が正しくありません');
        s.settings.weeklyHours = wh;
      }
    }
    return s;
  }

  // ============================================================
  // 保存・読み込み
  // ============================================================
  var state = emptyState();
  var storageError = '';
  var loadWarning = '';

  function getStore() { try { return window.localStorage; } catch (e) { return null; } }

  function loadState() {
    var st = getStore();
    if (!st) { storageError = 'このブラウザでは localStorage を利用できません。'; return; }
    var raw = null;
    try { raw = st.getItem(STORE_KEY); } catch (e) { storageError = '保存データを読み込めませんでした。'; return; }
    if (raw == null) return;
    try {
      state = normalize(JSON.parse(raw));
    } catch (e) {
      try { st.setItem(CORRUPT_KEY, raw); } catch (e2) { /* ignore */ }
      loadWarning = '保存されていたデータを読み込めませんでした（' + e.message + '）。元のデータは別のキー「' + CORRUPT_KEY + '」に退避しています。新規の状態で起動しました。';
      state = emptyState();
    }
  }
  function persist() {
    var st = getStore();
    try {
      if (!st) throw new Error('no storage');
      st.setItem(STORE_KEY, JSON.stringify(state));
      storageError = '';
      return true;
    } catch (e) {
      storageError = 'データを保存できませんでした。このままではページを閉じると入力内容が失われます。「データ」画面からJSONをエクスポートして退避してください。';
      return false;
    }
  }

  // ============================================================
  // UI状態
  // ============================================================
  var ui = {
    tab: 'dashboard', week: weekStart(todayStr()), editLog: null, editReview: null, editPlan: null,
    prefill: null, reviewFilter: 'todo', notice: null, open: {}, returnFk: null
  };
  function notify(text, isErr) { ui.notice = { text: text, err: !!isErr }; }
  function commit() { persist(); render(); }

  // ============================================================
  // 表示用ヘルパー
  // ============================================================
  function matShort(m) { return m.name + '（' + TYPES[m.type] + '）'; }
  function secName(sec) {
    var ch = byId(state.chapters, sec.chapterId);
    return (ch ? ch.title + ' › ' : '') + sec.title;
  }
  function targetLabel(materialId, sectionId, range) {
    var m = byId(state.materials, materialId);
    var s = sectionId ? byId(state.sections, sectionId) : null;
    var parts = [m ? matShort(m) : '（不明な教材）'];
    if (s) parts.push(secName(s));
    var t = parts.join(' › ');
    return range ? t + ' / ' + range : t;
  }
  function sectionRange(sec) {
    var a = [rng('p.', sec.pageFrom, sec.pageTo), rng('問', sec.qFrom, sec.qTo)].filter(Boolean);
    return a.join('　');
  }
  function badgeStatus(st) { return '<span class="badge st-' + st + '">' + STATUS[st].icon + ' ' + STATUS[st].label + '</span>'; }
  function badgeKind(k) { return '<span class="badge k-' + k + '">' + KINDS[k].icon + ' ' + KINDS[k].label + '</span>'; }
  function badgeReview(st) {
    return st === 'todo' ? '<span class="badge rv-todo">⚠ 要復習</span>' : '<span class="badge rv-done">✓ 復習済</span>';
  }
  function resumeOf(sec) { return sec && sec.status !== 'done' ? sec.resume : ''; }
  function btn(label, action, data, cls, aria) {
    var a = '', fk = action;
    data = data || {};
    for (var k in data) { a += ' data-' + k + '="' + esc(data[k]) + '"'; fk += ':' + data[k]; }
    return '<button type="button" class="' + (cls || 'sub small') + '" data-action="' + action + '"' + a +
      ' data-fk="' + esc(fk) + '"' + (aria ? ' aria-label="' + esc(aria) + '"' : '') + '>' + label + '</button>';
  }
  function opt(value, label, sel) {
    return '<option value="' + esc(value) + '"' + (sel ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  function materialOptions(selId, types) {
    var h = '';
    Object.keys(SUBJECTS).forEach(function (sj) {
      var ms = state.materials.filter(function (m) { return m.subject === sj && (!types || types.indexOf(m.type) >= 0); });
      if (!ms.length) return;
      h += '<optgroup label="' + esc(SUBJECTS[sj]) + '">' + ms.map(function (m) { return opt(m.id, matShort(m), m.id === selId); }).join('') + '</optgroup>';
    });
    return h;
  }
  function sectionOptions(materialId, selId) {
    var h = opt('', '（節を指定しない）', !selId);
    state.chapters.filter(function (c) { return c.materialId === materialId; }).forEach(function (c) {
      var ss = state.sections.filter(function (s) { return s.chapterId === c.id; });
      if (!ss.length) return;
      h += '<optgroup label="' + esc(c.title) + '">' + ss.map(function (s) {
        return opt(s.id, s.title + '（' + STATUS[s.status].label + '）', s.id === selId);
      }).join('') + '</optgroup>';
    });
    return h;
  }
  function panel(title, body) { return '<section class="panel"><h2>' + esc(title) + '</h2>' + body + '</section>'; }
  function chips(values) {
    return '<div class="sw" role="group" aria-label="学習時間のクイック入力">' + values.map(function (v) {
      return btn(v + '分', 'setmin', { v: v }, 'sub small', v + '分を入力');
    }).join('') + '</div>';
  }

  // ============================================================
  // 集計
  // ============================================================
  function weekStats(ws) {
    var plans = state.plans.filter(function (p) { return p.weekStart === ws; });
    var we = addDays(ws, 6);
    var logs = state.logs.filter(function (l) { return l.date >= ws && l.date <= we; });
    var byMat = {};
    function slot(mid) { return byMat[mid] || (byMat[mid] = { planned: 0, actual: 0 }); }
    var planned = 0, done = 0, actual = 0, untimed = 0;
    plans.forEach(function (p) {
      planned += p.minutes || 0;
      if (p.done) done++;
      slot(p.materialId).planned += p.minutes || 0;
    });
    logs.forEach(function (l) {
      if (l.minutes == null) untimed++;
      else { actual += l.minutes; slot(l.materialId).actual += l.minutes; }
    });
    return { plans: plans, planned: planned, doneCount: done, actual: actual, untimed: untimed, byMat: byMat, end: we };
  }
  function lastLog() {
    var best = null;
    state.logs.forEach(function (l) {
      if (!best || l.date > best.date || (l.date === best.date && l.createdAt > best.createdAt)) best = l;
    });
    return best;
  }
  function bar(value, max, label) {
    var pct = max > 0 ? Math.min(100, Math.round(value / max * 100)) : 0;
    return '<div class="bar" role="img" aria-label="' + esc(label) + '"><span' + (max > 0 && value > max ? ' class="over"' : '') + ' style="width:' + pct + '%"></span></div>';
  }

  // ============================================================
  // 削除時の整合性処理
  // ============================================================
  function detachRefs(sec) {
    var tag = '【削除済みの節: ' + sec.title + '】';
    [state.logs, state.plans].forEach(function (arr) {
      arr.forEach(function (o) {
        if (o.sectionId === sec.id) { o.sectionId = null; o.rangeText = tag + (o.rangeText ? ' ' + o.rangeText : ''); }
      });
    });
    state.reviews.forEach(function (o) {
      if (o.sectionId === sec.id) { o.sectionId = null; o.range = tag + ' ' + o.range; }
    });
  }
  function removeSectionCore(sec) {
    detachRefs(sec);
    state.sections = state.sections.filter(function (s) { return s.id !== sec.id; });
    state.sections.forEach(function (s) { s.links = s.links.filter(function (l) { return l !== sec.id; }); });
  }
  function deleteSection(id) { var s = byId(state.sections, id); if (s) removeSectionCore(s); }
  function deleteChapter(id) {
    state.sections.filter(function (s) { return s.chapterId === id; }).forEach(removeSectionCore);
    state.chapters = state.chapters.filter(function (c) { return c.id !== id; });
  }
  function deleteMaterial(id) {
    var secIds = state.sections.filter(function (s) { return s.materialId === id; }).map(function (s) { return s.id; });
    state.sections = state.sections.filter(function (s) { return s.materialId !== id; });
    state.sections.forEach(function (s) { s.links = s.links.filter(function (l) { return secIds.indexOf(l) < 0; }); });
    state.chapters = state.chapters.filter(function (c) { return c.materialId !== id; });
    ['logs', 'reviews', 'plans'].forEach(function (k) {
      state[k] = state[k].filter(function (o) { return o.materialId !== id; });
    });
    state.materials = state.materials.filter(function (m) { return m.id !== id; });
  }
  function setLinks(sec, ids) {
    state.sections.forEach(function (s) { s.links = s.links.filter(function (l) { return l !== sec.id; }); });
    sec.links = ids.slice();
    ids.forEach(function (lid) { var t = byId(state.sections, lid); if (t && t.links.indexOf(sec.id) < 0) t.links.push(sec.id); });
  }
  function moveItem(arr, id, dir, sameGroup) {
    var idx = -1, i;
    for (i = 0; i < arr.length; i++) if (arr[i].id === id) idx = i;
    if (idx < 0) return;
    var j = idx + dir;
    while (j >= 0 && j < arr.length && !sameGroup(arr[j], arr[idx])) j += dir;
    if (j < 0 || j >= arr.length) return;
    var t = arr[idx]; arr[idx] = arr[j]; arr[j] = t;
  }

  // ============================================================
  // サンプルデータ（明示的にサンプルと分かる名前・印を付ける）
  // ============================================================
  function loadSample() {
    var ws = weekStart(todayStr());
    var mt = { id: uid(), subject: '1', type: 'text', name: '【サンプル】テキスト', sample: true };
    var mw = { id: uid(), subject: '1', type: 'workbook', name: '【サンプル】問題集', sample: true };
    var ct = { id: uid(), materialId: mt.id, title: '【サンプル】第1章' };
    var cw = { id: uid(), materialId: mw.id, title: '【サンプル】第1章' };
    function sec(m, c, title, pf, pt, qf, qt, status, resume) {
      return { id: uid(), materialId: m.id, chapterId: c.id, title: title, pageFrom: pf, pageTo: pt, qFrom: qf, qTo: qt, status: status, resume: resume, links: [] };
    }
    var t1 = sec(mt, ct, '【サンプル】第1節', 1, 10, null, null, 'done', '');
    var t2 = sec(mt, ct, '【サンプル】第2節', 11, 20, null, null, 'doing', 'p.15まで');
    var w1 = sec(mw, cw, '【サンプル】第1節', null, null, 1, 10, 'none', '');
    var w2 = sec(mw, cw, '【サンプル】第2節', null, null, 11, 20, 'doing', '問14まで');
    setLinks(t1, [w1.id]); setLinks(t2, [w2.id]);
    state.materials.push(mt, mw);
    state.chapters.push(ct, cw);
    state.sections.push(t1, t2, w1, w2);
    state.logs.push(
      { id: uid(), date: addDays(todayStr(), -1), materialId: mt.id, sectionId: t2.id, rangeText: 'p.11〜15', minutes: 45, memo: 'サンプルの履歴', createdAt: Date.now() - 1000 },
      { id: uid(), date: todayStr(), materialId: mw.id, sectionId: w2.id, rangeText: '問11〜14', minutes: null, memo: '', createdAt: Date.now() }
    );
    state.reviews.push({ id: uid(), materialId: mw.id, sectionId: w2.id, range: '問12、問14', kind: 'wrong', status: 'todo', memo: 'サンプルの復習対象', createdOn: todayStr(), history: [] });
    state.plans.push(
      { id: uid(), weekStart: ws, materialId: mt.id, sectionId: t2.id, rangeText: 'p.16〜20', minutes: 60, done: false },
      { id: uid(), weekStart: ws, materialId: mw.id, sectionId: w1.id, rangeText: '問1〜10', minutes: 90, done: false }
    );
  }

  // ============================================================
  // 画面
  // ============================================================
  function emptyGuide() {
    return panel('はじめに', '<p>まだ教材が登録されていません。次の順で準備します。</p><ol>' +
      '<li>「教材」画面で、科目ごとにテキストと問題集を登録します。</li>' +
      '<li>教材に章・節を登録します（ページ範囲・問題番号の範囲は任意）。</li>' +
      '<li>同じテーマのテキストの節と問題集の節を紐づけます。</li>' +
      '<li>「記録」画面で学習を記録します。</li></ol>' +
      '<div class="btns">' + btn('教材を登録する', 'tab', { tab: 'materials' }, '') +
      btn('サンプルを読み込む（動作確認用）', 'loadSample', {}, 'sub') + '</div>' +
      '<p class="hint">サンプルは「【サンプル】」と表示され、実データと区別できます。「データ」画面からまとめて削除できます。教材の目次やページ数は登録されていません。自分の教材に合わせて入力してください。</p>');
  }

  function viewDashboard() {
    if (!state.materials.length) return emptyGuide();
    var h = '';
    var tw = weekStart(todayStr());
    var ws = weekStats(tw);
    var target = state.settings.weeklyHours * 60;
    h += panel('今週の学習予定（' + fmtDate(tw) + '〜' + fmtDate(ws.end) + '）',
      '<dl class="kv"><dt>完了状況</dt><dd>' + ws.doneCount + ' / ' + ws.plans.length + ' 件 完了</dd>' +
      '<dt>予定時間</dt><dd>' + fmtMin(ws.planned) + '</dd>' +
      '<dt>実績時間</dt><dd>' + fmtMin(ws.actual) + '</dd>' +
      '<dt>週の目安</dt><dd>' + fmtMin(target) + '</dd></dl>' +
      bar(ws.actual, target, '実績 ' + fmtMin(ws.actual) + ' / 目安 ' + fmtMin(target)) +
      '<p class="hint">実績は今週の学習履歴の学習時間の合計です。</p>' +
      '<div class="btns">' + btn('週計画を開く', 'tab', { tab: 'plan' }, 'sub') + '</div>');

    var ll = lastLog();
    if (ll) {
      var sec = ll.sectionId ? byId(state.sections, ll.sectionId) : null;
      var rs = resumeOf(sec);
      h += panel('前回の続き',
        '<p class="title">' + esc(targetLabel(ll.materialId, ll.sectionId, '')) + '</p>' +
        '<dl class="kv"><dt>最終学習日</dt><dd>' + esc(fmtDateFull(ll.date)) + '</dd>' +
        '<dt>その時の範囲</dt><dd>' + esc(ll.rangeText || '（未入力）') + '</dd>' +
        '<dt>再開位置</dt><dd>' + (sec ? (sec.status === 'done' ? '1周済（再開位置なし）' : esc(rs || '（未記録）')) : '（節の指定なし）') + '</dd></dl>' +
        '<div class="btns">' + btn('この続きを記録する', 'continue', { m: ll.materialId, s: ll.sectionId || '' }, '') +
        btn('教材を開く', 'openMat', { m: ll.materialId }, 'sub') + '</div>');
    } else {
      h += panel('前回の続き', '<p class="muted">学習履歴がまだありません。</p><div class="btns">' + btn('学習を記録する', 'tab', { tab: 'record' }, '') + '</div>');
    }

    var doing = state.sections.filter(function (s) { return s.status === 'doing'; });
    if (doing.length) {
      h += panel('進行中の節（次に再開する場所）', '<ul class="list">' + doing.slice(0, 8).map(function (s) {
        var m = byId(state.materials, s.materialId);
        return '<li><span class="title">' + esc(m ? matShort(m) : '') + ' › ' + esc(secName(s)) + '</span> ' + badgeStatus('doing') +
          '<div class="muted">再開位置: ' + esc(s.resume || '（未記録）') + '</div>' +
          '<div class="btns">' + btn('記録する', 'continue', { m: s.materialId, s: s.id }, 'sub small', secName(s) + 'を記録する') + '</div></li>';
      }).join('') + '</ul>' + (doing.length > 8 ? '<p class="hint">ほか ' + (doing.length - 8) + ' 節は「教材」画面で確認できます。</p>' : ''));
    }

    var todo = state.reviews.filter(function (r) { return r.status === 'todo'; });
    h += panel('要復習（' + todo.length + '件）', todo.length ? '<ul class="list">' + todo.slice(0, 8).map(function (r) {
      return '<li>' + badgeReview('todo') + ' ' + badgeKind(r.kind) + '<div class="title">' + esc(targetLabel(r.materialId, r.sectionId, r.range)) + '</div></li>';
    }).join('') + '</ul>' + (todo.length > 8 ? '<p class="hint">ほか ' + (todo.length - 8) + ' 件</p>' : '') +
      '<div class="btns">' + btn('復習画面へ', 'tab', { tab: 'review' }, 'sub') + '</div>'
      : '<p class="muted">要復習の項目はありません。</p><div class="btns">' + btn('復習対象を登録する', 'tab', { tab: 'review' }, 'sub') + '</div>');

    var ph = '<p class="hint">進捗率は「1周済の節数 ÷ 登録済みの節数」です。教材全体の分量（ページ数など）に対する割合ではありません。「1周済」は理解できたことを意味しません。</p>';
    Object.keys(SUBJECTS).forEach(function (sj) {
      var ms = state.materials.filter(function (m) { return m.subject === sj; });
      if (!ms.length) return;
      ph += '<h3>' + SUBJECTS[sj] + '</h3><ul class="list">' + ms.map(function (m) {
        var ss = state.sections.filter(function (s) { return s.materialId === m.id; });
        var dn = ss.filter(function (s) { return s.status === 'done'; }).length;
        var dg = ss.filter(function (s) { return s.status === 'doing'; }).length;
        var txt = ss.length ? dn + ' / ' + ss.length + ' 節 1周済（登録済み節数に対して ' + Math.round(dn / ss.length * 100) + '%）' + (dg ? '、進行中 ' + dg + ' 節' : '') : '節が未登録です';
        return '<li><div class="title">' + esc(matShort(m)) + (m.sample ? ' <span class="badge sample">サンプル</span>' : '') + '</div><div>' + esc(txt) + '</div>' +
          bar(dn, ss.length, m.name + ' 1周済 ' + dn + '/' + ss.length + '節') + '</li>';
      }).join('') + '</ul>';
    });
    h += panel('科目別・教材別の進捗', ph);
    return h;
  }

  function viewRecord() {
    if (!state.materials.length) return emptyGuide();
    var editing = ui.editLog ? byId(state.logs, ui.editLog) : null;
    if (ui.editLog && !editing) ui.editLog = null;
    var ll = lastLog();
    var mid, sid, date, range = '', minutes = '', memo = '';
    if (editing) {
      mid = editing.materialId; sid = editing.sectionId || ''; date = editing.date; range = editing.rangeText;
      minutes = editing.minutes == null ? '' : editing.minutes; memo = editing.memo;
    } else {
      date = todayStr();
      var pf = ui.prefill;
      mid = pf ? pf.m : (ll ? ll.materialId : state.materials[0].id);
      sid = pf ? pf.s : (ll && ll.sectionId ? ll.sectionId : '');
      if (!byId(state.materials, mid)) { mid = state.materials[0].id; sid = ''; }
      var chk = sid ? byId(state.sections, sid) : null;
      if (!chk || chk.materialId !== mid) sid = '';
    }
    var sec = sid ? byId(state.sections, sid) : null;
    var f = '<form id="logForm" data-form="log" autocomplete="off" novalidate>' +
      '<label>学習日<input type="date" name="date" required value="' + esc(date) + '"></label>' +
      '<label>教材<select name="materialId" data-change="logMaterial" required>' + materialOptions(mid) + '</select></label>' +
      '<label>節<select name="sectionId" data-change="logSection">' + sectionOptions(mid, sid) + '</select></label>' +
      '<label>取り組んだ範囲（任意）<input type="text" name="rangeText" maxlength="100" placeholder="例：p.12〜20 ／ 問1〜10" value="' + esc(range) + '"></label>' +
      '<label>学習時間（分・任意）<input type="number" name="minutes" min="0" max="1440" step="1" inputmode="numeric" value="' + esc(minutes) + '"></label>' +
      chips([15, 30, 60, 90]) +
      '<label>メモ（任意）<textarea name="memo" rows="2" maxlength="500">' + esc(memo) + '</textarea></label>';
    if (!editing) {
      var dst = sec ? (sec.status === 'none' ? 'doing' : '') : '';
      f += '<fieldset id="progressSet"' + (sec ? '' : ' disabled') + '><legend>進捗も更新する（節を選ぶと使えます）</legend>' +
        '<label>この節の状態<select name="status">' +
        opt('', '変更しない', !dst) + Object.keys(STATUS).map(function (k) { return opt(k, STATUS[k].label, k === dst); }).join('') + '</select></label>' +
        '<label>最後に取り組んだ位置（次回の再開位置）<input type="text" name="resume" maxlength="100" placeholder="例：p.15 ／ 問7" value="' + esc(sec ? sec.resume : '') + '"></label>' +
        '<p class="hint">状態は「未着手」「進行中」「1周済」のいずれかです。「1周済」は一通り取り組んだ印で、理解できたという意味ではありません。</p></fieldset>';
    } else {
      f += '<p class="hint">履歴の編集は学習時間の集計と「前回の続き」に反映されます。節の進捗（状態・再開位置）は変わりません。進捗の修正は「教材」画面で行います。</p>';
    }
    f += '<p class="error" role="alert"></p><div class="btns"><button type="submit">' + (editing ? '更新する' : '記録する') + '</button>' +
      (editing ? btn('編集をやめる', 'cancelLog', {}, 'sub') : '') + '</div></form>';
    var h = panel(editing ? '学習履歴を編集' : '学習を記録', f);
    if (!editing) h += '<p class="hint app">履歴と進捗は別々に保存されます。履歴を編集・削除しても節の進捗は変わらず、逆に進捗を直しても履歴は変わりません。学習時間の合計と「前回の続き」は履歴から、進捗の状態と再開位置は節の進捗から表示します。</p>';

    var logs = state.logs.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt; });
    h += panel('学習履歴（新しい順）', logs.length ? '<ul class="list">' + logs.slice(0, 200).map(function (l) {
      return '<li><div><span class="title">' + esc(fmtDateFull(l.date)) + '</span> <span class="muted">' + (l.minutes == null ? '時間未入力' : esc(fmtMin(l.minutes))) + '</span></div>' +
        '<div>' + esc(targetLabel(l.materialId, l.sectionId, l.rangeText)) + '</div>' +
        (l.memo ? '<div class="muted">メモ: ' + esc(l.memo) + '</div>' : '') +
        '<div class="btns">' + btn('編集', 'editLog', { id: l.id }, 'sub small', fmtDate(l.date) + 'の履歴を編集') +
        btn('削除', 'delLog', { id: l.id }, 'danger small', fmtDate(l.date) + 'の履歴を削除') + '</div></li>';
    }).join('') + '</ul>' + (logs.length > 200 ? '<p class="hint">新しい200件のみ表示しています。</p>' : '') : '<p class="muted">まだ履歴がありません。</p>');
    return h;
  }

  function viewReview() {
    if (!state.materials.length) return emptyGuide();
    var editing = ui.editReview ? byId(state.reviews, ui.editReview) : null;
    if (ui.editReview && !editing) ui.editReview = null;
    var ws = state.materials.filter(function (m) { return m.type === 'workbook'; });
    var mid = editing ? editing.materialId : (ui.prefill ? ui.prefill.m : (ws[0] || state.materials[0]).id);
    var sid = editing ? editing.sectionId || '' : '';
    var f = '<form id="reviewForm" data-form="review" autocomplete="off" novalidate>' +
      '<label>教材<select name="materialId" data-change="rvMaterial" required>' + materialOptions(mid) + '</select></label>' +
      '<label>節（任意）<select name="sectionId">' + sectionOptions(mid, sid) + '</select></label>' +
      '<label>問題番号・範囲<input type="text" name="range" required maxlength="100" placeholder="例：問5、問8〜12（範囲のままでも登録できます）" value="' + esc(editing ? editing.range : '') + '"></label>' +
      '<label>区分<select name="kind">' + Object.keys(KINDS).map(function (k) { return opt(k, KINDS[k].icon + ' ' + KINDS[k].label, editing && editing.kind === k); }).join('') + '</select></label>' +
      '<label>メモ（任意）<textarea name="memo" rows="2" maxlength="500">' + esc(editing ? editing.memo : '') + '</textarea></label>' +
      '<p class="error" role="alert"></p><div class="btns"><button type="submit">' + (editing ? '更新する' : '復習対象に登録する') + '</button>' +
      (editing ? btn('編集をやめる', 'cancelReview', {}, 'sub') : '') + '</div></form>';
    var h = panel(editing ? '復習対象を編集' : '復習対象を登録', f);

    var flt = ui.reviewFilter;
    var rv = state.reviews.filter(function (r) { return flt === 'all' || r.status === flt; });
    var cnt = { todo: 0, done: 0 };
    state.reviews.forEach(function (r) { cnt[r.status]++; });
    var tabs = '<div class="sw" role="group" aria-label="表示の絞り込み">' +
      [['todo', '要復習 (' + cnt.todo + ')'], ['done', '復習済 (' + cnt.done + ')'], ['all', 'すべて']].map(function (t) {
        return '<button type="button" class="' + (flt === t[0] ? '' : 'sub') + '" data-action="rvFilter" data-v="' + t[0] + '" data-fk="rvFilter:' + t[0] + '"' + (flt === t[0] ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + t[1] + '</button>';
      }).join('') + '</div>';
    h += panel('復習対象の一覧', tabs + '<p class="hint">問題集の進捗を「1周済」にしても、復習対象は自動では消えません。復習済にしても記録は残り、いつでも「要復習」に戻せます。</p>' +
      (rv.length ? '<ul class="list">' + rv.map(function (r) {
        return '<li>' + badgeReview(r.status) + ' ' + badgeKind(r.kind) +
          '<div class="title">' + esc(targetLabel(r.materialId, r.sectionId, r.range)) + '</div>' +
          '<div class="muted">登録日: ' + esc(fmtDate(r.createdOn)) + (r.memo ? '　メモ: ' + esc(r.memo) : '') + '</div>' +
          (r.history.length ? '<div class="muted">解き直し: ' + r.history.map(function (x) { return esc(fmtDate(x.date)) + ' ' + esc(RESULTS[x.result]); }).join(' ／ ') + '</div>' : '') +
          '<div class="btns">' + btn('解き直しを記録', 'retry', { id: r.id }, 'sub small', r.range + 'の解き直しを記録') +
          (r.status === 'todo' ? btn('復習済にする', 'rvDone', { id: r.id }, 'sub small', r.range + 'を復習済にする') : btn('要復習に戻す', 'rvTodo', { id: r.id }, 'sub small', r.range + 'を要復習に戻す')) +
          btn('編集', 'editReview', { id: r.id }, 'sub small', r.range + 'を編集') + btn('削除', 'delReview', { id: r.id }, 'danger small', r.range + 'を削除') + '</div></li>';
      }).join('') + '</ul>' : '<p class="muted">該当する項目はありません。</p>'));
    return h;
  }

  function viewPlan() {
    if (!state.materials.length) return emptyGuide();
    var ws = ui.week, st = weekStats(ws), cur = weekStart(todayStr());
    var target = state.settings.weeklyHours * 60;
    var editing = ui.editPlan ? byId(state.plans, ui.editPlan) : null;
    if (ui.editPlan && !editing) ui.editPlan = null;
    var mid = editing ? editing.materialId : (ui.prefill ? ui.prefill.m : state.materials[0].id);
    var h = '<section class="panel"><h2>週の学習計画</h2><div class="btns">' +
      btn('◀ 前の週', 'weekMove', { d: -7 }) + btn('今週', 'weekMove', { d: 0 }) + btn('次の週 ▶', 'weekMove', { d: 7 }) + '</div>' +
      '<p class="title">' + esc(fmtDateFull(ws)) + ' 〜 ' + esc(fmtDateFull(st.end)) + (ws === cur ? '（今週）' : '') + '</p>' +
      '<p class="hint">週は月曜日始まりです。</p>' +
      '<dl class="kv"><dt>完了</dt><dd>' + st.doneCount + ' / ' + st.plans.length + ' 件</dd>' +
      '<dt>予定時間</dt><dd>' + fmtMin(st.planned) + '</dd><dt>実績時間</dt><dd>' + fmtMin(st.actual) + '</dd>' +
      '<dt>差（実績−予定）</dt><dd>' + (st.actual - st.planned >= 0 ? '+' : '−') + fmtMin(Math.abs(st.actual - st.planned)) + '</dd>' +
      '<dt>週の目安</dt><dd>' + fmtMin(target) + '</dd></dl>' +
      bar(st.actual, st.planned || target, '実績 ' + fmtMin(st.actual) + ' / ' + (st.planned ? '予定 ' + fmtMin(st.planned) : '目安 ' + fmtMin(target))) +
      '<p class="hint">実績時間は、この週の学習履歴の学習時間の合計です' + (st.untimed ? '（時間未入力の履歴 ' + st.untimed + ' 件は含まれません）' : '') + '。</p></section>';

    var mids = Object.keys(st.byMat);
    if (mids.length) {
      h += panel('教材別の予定と実績', '<table><thead><tr><th scope="col">教材</th><th scope="col">予定</th><th scope="col">実績</th></tr></thead><tbody>' +
        mids.map(function (id) {
          var m = byId(state.materials, id);
          return '<tr><td>' + esc(m ? matShort(m) : '') + '</td><td>' + esc(fmtMin(st.byMat[id].planned)) + '</td><td>' + esc(fmtMin(st.byMat[id].actual)) + '</td></tr>';
        }).join('') + '</tbody></table>');
    }

    h += panel('この週の予定', st.plans.length ? '<ul class="list">' + st.plans.map(function (p) {
      return '<li><span class="badge ' + (p.done ? 'pl-done' : 'pl-todo') + '">' + (p.done ? '✓ 完了' : '□ 未完了') + '</span> <span class="muted">' + esc(fmtMin(p.minutes)) + '</span>' +
        '<div class="title">' + esc(targetLabel(p.materialId, p.sectionId, p.rangeText)) + '</div>' +
        '<div class="btns">' + btn(p.done ? '未完了に戻す' : '完了にする', 'planToggle', { id: p.id }, 'sub small') +
        (p.done ? '' : btn('翌週へ移動', 'planNext', { id: p.id }, 'sub small')) +
        btn('編集', 'editPlan', { id: p.id }, 'sub small', '計画を編集') + btn('削除', 'delPlan', { id: p.id }, 'danger small', '計画を削除') + '</div></li>';
    }).join('') + '</ul>' + (st.plans.some(function (p) { return !p.done; }) ? '<div class="btns">' + btn('未完了をすべて翌週へ移動', 'planNextAll', {}, 'sub') + '</div>' : '') : '<p class="muted">この週の予定はまだありません。</p>');

    var f = '<form id="planForm" data-form="plan" autocomplete="off" novalidate>' +
      '<label>教材<select name="materialId" data-change="planMaterial" required>' + materialOptions(mid) + '</select></label>' +
      '<label>節（任意）<select name="sectionId">' + sectionOptions(mid, editing ? editing.sectionId || '' : '') + '</select></label>' +
      '<label>範囲（任意）<input type="text" name="rangeText" maxlength="100" placeholder="例：p.16〜20 ／ 問1〜10" value="' + esc(editing ? editing.rangeText : '') + '"></label>' +
      '<label>予定時間（分）<input type="number" name="minutes" min="1" max="1440" step="1" inputmode="numeric" required value="' + esc(editing && editing.minutes != null ? editing.minutes : '') + '"></label>' + chips([30, 60, 90, 120]) +
      '<p class="error" role="alert"></p><div class="btns"><button type="submit">' + (editing ? '更新する' : 'この週に追加する') + '</button>' +
      (editing ? btn('編集をやめる', 'cancelPlan', {}, 'sub') : '') + '</div></form>';
    h += panel(editing ? '予定を編集' : '予定を追加', f);
    return h;
  }

  function viewMaterials() {
    var h = '<section class="panel"><h2>教材と学習範囲</h2><p class="hint">学習単位は教材の章・節です。目次やページ数は自分の教材に合わせて入力してください（自動では登録されません）。春は科目Ⅰ・Ⅲ、秋は科目Ⅱを学習する想定です。</p>' +
      '<div class="btns">' + btn('教材を追加', 'addMat', {}, '') + '</div></section>';
    if (!state.materials.length) return h + emptyGuide();
    Object.keys(SUBJECTS).forEach(function (sj) {
      var ms = state.materials.filter(function (m) { return m.subject === sj; });
      h += '<section class="panel"><h2>' + SUBJECTS[sj] + '<span class="muted">（' + SUBJECT_NOTE[sj] + '）</span></h2>';
      if (!ms.length) h += '<p class="muted">教材が未登録です。</p>';
      ms.forEach(function (m) {
        var chs = state.chapters.filter(function (c) { return c.materialId === m.id; });
        var nsec = state.sections.filter(function (s) { return s.materialId === m.id; }).length;
        h += '<details class="mat" data-mid="' + esc(m.id) + '"' + (ui.open[m.id] ? ' open' : '') + '><summary>' + esc(matShort(m)) +
          (m.sample ? ' <span class="badge sample">サンプル</span>' : '') + ' <span class="muted">章' + chs.length + '・節' + nsec + '</span></summary>' +
          '<div class="btns">' + btn('教材を編集', 'editMat', { id: m.id }, 'sub small', m.name + 'を編集') + btn('教材を削除', 'delMat', { id: m.id }, 'danger small', m.name + 'を削除') + '</div>';
        chs.forEach(function (c) {
          var ss = state.sections.filter(function (s) { return s.chapterId === c.id; });
          h += '<div class="chapter"><div class="head"><span class="title">' + esc(c.title) + '</span><span class="btns">' +
            btn('↑', 'moveChapter', { id: c.id, d: -1 }, 'sub small', c.title + 'を上へ') + btn('↓', 'moveChapter', { id: c.id, d: 1 }, 'sub small', c.title + 'を下へ') +
            btn('名前変更', 'renameChapter', { id: c.id }, 'sub small', c.title + 'の名前を変更') + btn('削除', 'delChapter', { id: c.id }, 'danger small', c.title + 'を削除') + '</span></div>';
          if (ss.length) h += '<ul class="list">' + ss.map(function (s) { return sectionItem(s); }).join('') + '</ul>';
          h += '<form class="inline-add" data-form="addSection" data-chapter="' + esc(c.id) + '"><input type="text" name="title" maxlength="60" placeholder="節の名前" aria-label="' + esc(c.title) + 'に追加する節の名前" required><button type="submit" class="small">節を追加</button></form>';
          h += '<p class="error" role="alert"></p></div>';
        });
        h += '<form class="inline-add" data-form="addChapter" data-mat="' + esc(m.id) + '"><input type="text" name="title" maxlength="60" placeholder="章の名前" aria-label="' + esc(m.name) + 'に追加する章の名前" required><button type="submit" class="small">章を追加</button></form><p class="error" role="alert"></p>';
        h += '</details>';
      });
      h += '</section>';
    });
    return h;
  }
  function sectionItem(s) {
    var rg = sectionRange(s);
    var links = s.links.map(function (id) { return byId(state.sections, id); }).filter(Boolean);
    var rs = resumeOf(s);
    return '<li><div><span class="title">' + esc(s.title) + '</span> ' + badgeStatus(s.status) + (rg ? ' <span class="muted">' + esc(rg) + '</span>' : '') + '</div>' +
      (rs ? '<div class="muted">再開位置: ' + esc(rs) + '</div>' : (s.status === 'doing' ? '<div class="muted">再開位置: （未記録）</div>' : '')) +
      (links.length ? '<div class="muted">対応する節: ' + links.map(function (l) {
        var m = byId(state.materials, l.materialId);
        return esc((m ? TYPES[m.type] : '') + '「' + l.title + '」') + ' ' + badgeStatus(l.status);
      }).join(' ／ ') + '</div>' : '') +
      '<div class="btns"><label class="sr" style="margin:0;font-size:.82rem">状態 <select data-change="secStatus" data-id="' + esc(s.id) + '" data-fk="secStatus:' + esc(s.id) + '" aria-label="' + esc(s.title) + 'の状態" style="display:inline-block;width:auto;margin:0;padding:4px">' +
      Object.keys(STATUS).map(function (k) { return opt(k, STATUS[k].icon + ' ' + STATUS[k].label, s.status === k); }).join('') + '</select></label>' +
      btn('↑', 'moveSection', { id: s.id, d: -1 }, 'sub small', s.title + 'を上へ') + btn('↓', 'moveSection', { id: s.id, d: 1 }, 'sub small', s.title + 'を下へ') +
      btn('詳細編集', 'editSection', { id: s.id }, 'sub small', s.title + 'を編集') + btn('削除', 'delSection', { id: s.id }, 'danger small', s.title + 'を削除') + '</div></li>';
  }

  function viewData() {
    var h = panel('バックアップ（JSON）',
      '<p class="hint">全データをJSONファイルとして保存・復元できます。インポートは現在のデータを置き換えます（実行前に確認します）。不正なファイルの場合、既存データは変更されません。</p>' +
      '<div class="btns">' + btn('エクスポート（JSONを保存）', 'export', {}, '') + '</div>' +
      '<label style="margin-top:10px">インポートするJSONファイル<input type="file" id="importFile" accept="application/json,.json" data-change="importFile"></label>');
    h += '<section class="panel"><h2>設定</h2><form data-form="settings" novalidate><label>週の学習時間の目安（時間）<input type="number" name="hours" min="1" max="168" step="0.5" value="' + esc(state.settings.weeklyHours) + '" required></label>' +
      '<p class="error" role="alert"></p><button type="submit">保存</button></form></section>';
    var ns = state.materials.filter(function (m) { return m.sample; }).length;
    h += panel('サンプル・初期化',
      '<p class="hint">サンプルは動作確認用です。「【サンプル】」と表示され、実データと区別できます。</p><div class="btns">' +
      btn('サンプルを読み込む', 'loadSample', {}, 'sub') + (ns ? btn('サンプルを削除', 'delSample', {}, 'danger') : '') +
      btn('全データを削除', 'resetAll', {}, 'danger') + '</div>');
    h += panel('このアプリについて', '<p class="hint">データはこの端末・このブラウザの localStorage にのみ保存されます。端末間の同期はありません。ブラウザのデータ削除や端末の変更に備え、定期的にエクスポートしてください。</p>');
    return h;
  }

  // ============================================================
  // 描画
  // ============================================================
  var VIEWS = { dashboard: viewDashboard, record: viewRecord, review: viewReview, plan: viewPlan, materials: viewMaterials, data: viewData };

  function activeFk() {
    var a = document.activeElement;
    return a && a.getAttribute ? a.getAttribute('data-fk') : null;
  }
  function focusFk(fk) {
    if (!fk) return;
    var els = document.querySelectorAll('[data-fk]');
    for (var i = 0; i < els.length; i++) if (els[i].getAttribute('data-fk') === fk) { els[i].focus(); return; }
  }
  function render() {
    var fk = activeFk();
    var b = '';
    if (storageError) b += '<p class="warn">⚠ ' + esc(storageError) + '</p>';
    if (loadWarning) b += '<p class="warn">⚠ ' + esc(loadWarning) + '</p>';
    $('banner').innerHTML = b;
    Array.prototype.forEach.call($('nav').querySelectorAll('button'), function (el) {
      if (el.getAttribute('data-tab') === ui.tab) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
    });
    var n = ui.notice;
    $('view').innerHTML = (n ? '<p class="notice' + (n.err ? ' err' : '') + '" role="status">' + (n.err ? '⚠ ' : '✓ ') + esc(n.text) + '</p>' : '') + VIEWS[ui.tab]();
    focusFk(fk);
  }
  function go(tab) {
    ui.tab = tab; ui.notice = null;
    render();
    window.scrollTo(0, 0);
    $('view').focus({ preventScroll: true });
  }

  // ============================================================
  // ダイアログ
  // ============================================================
  var dlgSubmit = null;
  function openDialog(title, body, onSubmit, okLabel) {
    var dlg = $('dlg');
    ui.returnFk = activeFk();
    dlgSubmit = onSubmit;
    dlg.innerHTML = '<form id="dlgForm" novalidate><h2 id="dlgTitle">' + esc(title) + '</h2>' + body +
      '<p class="error" id="dlgErr" role="alert"></p><div class="btns"><button type="submit">' + esc(okLabel || '保存') + '</button>' +
      '<button type="button" class="sub" data-action="dlgCancel">キャンセル</button></div></form>';
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    var first = dlg.querySelector('input,select,textarea');
    if (first) first.focus();
  }
  function closeDialog() {
    var dlg = $('dlg');
    dlgSubmit = null;
    if (dlg.close) { if (dlg.open) dlg.close(); } else dlg.removeAttribute('open');
    dlg.innerHTML = '';
    focusFk(ui.returnFk);
  }
  function confirmDel(msg) { return window.confirm(msg); }

  function materialDialog(m) {
    var body = '<label>科目<select name="subject">' + Object.keys(SUBJECTS).map(function (k) { return opt(k, SUBJECTS[k], m && m.subject === k); }).join('') + '</select></label>' +
      '<label>種類<select name="type">' + Object.keys(TYPES).map(function (k) { return opt(k, TYPES[k], m && m.type === k); }).join('') + '</select></label>' +
      '<label>教材名<input type="text" name="name" maxlength="60" required value="' + esc(m ? m.name : '') + '"></label>' +
      (m ? '<p class="hint">科目または種類を変更すると、この教材の節の紐づけは解除されます。</p>' : '');
    openDialog(m ? '教材を編集' : '教材を追加', body, function (fd) {
      var name = String(fd.get('name') || '').trim();
      if (!name) return '教材名を入力してください。';
      var subject = fd.get('subject'), type = fd.get('type');
      if (!SUBJECTS[subject] || !TYPES[type]) return '科目と種類を選択してください。';
      if (m) {
        if (m.subject !== subject || m.type !== type) {
          state.sections.filter(function (s) { return s.materialId === m.id; }).forEach(function (s) { setLinks(s, []); });
        }
        m.subject = subject; m.type = type; m.name = name;
      } else {
        var nm = { id: uid(), subject: subject, type: type, name: name, sample: false };
        state.materials.push(nm);
        ui.open[nm.id] = true;
      }
      notify(m ? '教材を更新しました。' : '教材を追加しました。章・節を登録してください。');
    });
  }

  function sectionDialog(s) {
    var m = byId(state.materials, s.materialId);
    var cands = state.sections.filter(function (o) {
      var om = byId(state.materials, o.materialId);
      return om && m && om.subject === m.subject && om.type !== m.type;
    });
    var links = cands.length ? cands.map(function (o) {
      var om = byId(state.materials, o.materialId);
      return '<label class="check"><input type="checkbox" name="links" value="' + esc(o.id) + '"' + (s.links.indexOf(o.id) >= 0 ? ' checked' : '') + '><span>' +
        esc(matShort(om) + ' › ' + secName(o)) + '</span></label>';
    }).join('') : '<p class="hint">同じ科目の' + (m && m.type === 'text' ? '問題集' : 'テキスト') + 'に節を登録すると、ここで紐づけできます。</p>';
    var body = '<label>節の名前<input type="text" name="title" maxlength="60" required value="' + esc(s.title) + '"></label>' +
      '<div class="row"><label>開始ページ（任意）<input type="number" name="pageFrom" min="0" step="1" inputmode="numeric" value="' + esc(s.pageFrom == null ? '' : s.pageFrom) + '"></label>' +
      '<label>終了ページ（任意）<input type="number" name="pageTo" min="0" step="1" inputmode="numeric" value="' + esc(s.pageTo == null ? '' : s.pageTo) + '"></label></div>' +
      '<div class="row"><label>開始問題番号（任意）<input type="number" name="qFrom" min="0" step="1" inputmode="numeric" value="' + esc(s.qFrom == null ? '' : s.qFrom) + '"></label>' +
      '<label>終了問題番号（任意）<input type="number" name="qTo" min="0" step="1" inputmode="numeric" value="' + esc(s.qTo == null ? '' : s.qTo) + '"></label></div>' +
      '<label>進捗の状態<select name="status">' + Object.keys(STATUS).map(function (k) { return opt(k, STATUS[k].icon + ' ' + STATUS[k].label, s.status === k); }).join('') + '</select></label>' +
      '<label>再開位置（任意）<input type="text" name="resume" maxlength="100" placeholder="例：p.15 ／ 問7" value="' + esc(s.resume) + '"></label>' +
      '<p class="hint">過去に学習済みの範囲は、学習日を入力せずここで状態を「1周済」などに設定できます。</p>' +
      '<fieldset><legend>対応する節（同じテーマ）</legend>' + links + '</fieldset>';
    openDialog('節を編集', body, function (fd) {
      var title = String(fd.get('title') || '').trim();
      if (!title) return '節の名前を入力してください。';
      var nums = {};
      var names = { pageFrom: '開始ページ', pageTo: '終了ページ', qFrom: '開始問題番号', qTo: '終了問題番号' };
      for (var k in names) {
        var r = parseIntField(fd.get(k), 0, 99999);
        if (r.bad) return names[k] + 'は0以上の整数で入力してください。';
        nums[k] = r.v;
      }
      if (nums.pageFrom != null && nums.pageTo != null && nums.pageFrom > nums.pageTo) return 'ページ範囲は開始≦終了にしてください。';
      if (nums.qFrom != null && nums.qTo != null && nums.qFrom > nums.qTo) return '問題番号の範囲は開始≦終了にしてください。';
      var status = fd.get('status');
      if (!STATUS[status]) return '進捗の状態が正しくありません。';
      s.title = title; s.pageFrom = nums.pageFrom; s.pageTo = nums.pageTo; s.qFrom = nums.qFrom; s.qTo = nums.qTo;
      s.status = status; s.resume = String(fd.get('resume') || '').trim();
      var ids = fd.getAll('links').filter(function (id) { return cands.some(function (c) { return c.id === id; }); });
      setLinks(s, ids);
      notify('節を更新しました。');
    });
  }

  function retryDialog(r) {
    var body = '<p class="title">' + esc(targetLabel(r.materialId, r.sectionId, r.range)) + '</p>' +
      '<label>解き直した日<input type="date" name="date" required value="' + todayStr() + '"></label>' +
      '<label>結果<select name="result">' + Object.keys(RESULTS).map(function (k) { return opt(k, RESULTS[k], k === 'correct'); }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" name="markDone"' + (r.status === 'todo' ? ' checked' : '') + '><span>あわせて「復習済」にする</span></label>';
    openDialog('解き直しを記録', body, function (fd) {
      var d = fd.get('date');
      if (!parseDate(d)) return '解き直した日を入力してください。';
      var res = fd.get('result');
      if (!RESULTS[res]) return '結果を選択してください。';
      r.history.push({ date: d, result: res });
      if (fd.get('markDone')) r.status = 'done';
      notify('解き直しを記録しました。');
    }, '記録する');
  }

  // ============================================================
  // フォーム処理
  // ============================================================
  function formErr(form, msg) {
    var e = form.querySelector('.error') || (form.parentNode && form.parentNode.querySelector('.error'));
    if (e) e.textContent = msg;
    return false;
  }
  function checkTarget(mid, sid) {
    var m = byId(state.materials, mid);
    if (!m) return '教材を選択してください。';
    if (sid) { var s = byId(state.sections, sid); if (!s || s.materialId !== mid) return '節が教材と一致しません。'; }
    return '';
  }

  var forms = {
    log: function (f) {
      var fd = new FormData(f);
      var date = fd.get('date');
      if (!parseDate(date)) return formErr(f, '学習日を入力してください。');
      var mid = fd.get('materialId'), sid = fd.get('sectionId') || null;
      var e = checkTarget(mid, sid);
      if (e) return formErr(f, e);
      var mn = parseIntField(fd.get('minutes'), 0, 1440);
      if (mn.bad) return formErr(f, '学習時間は0〜1440の整数（分）で入力してください。');
      var rec = { date: date, materialId: mid, sectionId: sid, rangeText: String(fd.get('rangeText') || '').trim(), minutes: mn.v, memo: String(fd.get('memo') || '').trim() };
      if (ui.editLog) {
        var l = byId(state.logs, ui.editLog);
        if (l) { for (var k in rec) l[k] = rec[k]; }
        ui.editLog = null;
        notify('履歴を更新しました（進捗は変更していません）。');
      } else {
        rec.id = uid(); rec.createdAt = Date.now();
        state.logs.push(rec);
        var msg = '学習を記録しました。';
        var sec = sid ? byId(state.sections, sid) : null;
        if (sec && !f.querySelector('#progressSet').disabled) {
          var stt = fd.get('status');
          if (stt && STATUS[stt]) sec.status = stt;
          sec.resume = String(fd.get('resume') || '').trim();
          msg += '節の進捗（' + STATUS[sec.status].label + (resumeOf(sec) ? '・再開位置: ' + sec.resume : '') + '）も更新しました。';
        }
        notify(msg);
        ui.prefill = null;
      }
      commit();
      return true;
    },
    review: function (f) {
      var fd = new FormData(f);
      var mid = fd.get('materialId'), sid = fd.get('sectionId') || null;
      var e = checkTarget(mid, sid);
      if (e) return formErr(f, e);
      var range = String(fd.get('range') || '').trim();
      if (!range) return formErr(f, '問題番号または範囲を入力してください。');
      var kind = fd.get('kind');
      if (!KINDS[kind]) return formErr(f, '区分を選択してください。');
      var memo = String(fd.get('memo') || '').trim();
      if (ui.editReview) {
        var r = byId(state.reviews, ui.editReview);
        if (r) { r.materialId = mid; r.sectionId = sid; r.range = range; r.kind = kind; r.memo = memo; }
        ui.editReview = null; notify('復習対象を更新しました。');
      } else {
        state.reviews.push({ id: uid(), materialId: mid, sectionId: sid, range: range, kind: kind, status: 'todo', memo: memo, createdOn: todayStr(), history: [] });
        ui.reviewFilter = 'todo';
        notify('復習対象に登録しました。');
      }
      commit();
      return true;
    },
    plan: function (f) {
      var fd = new FormData(f);
      var mid = fd.get('materialId'), sid = fd.get('sectionId') || null;
      var e = checkTarget(mid, sid);
      if (e) return formErr(f, e);
      var range = String(fd.get('rangeText') || '').trim();
      if (!sid && !range) return formErr(f, '節または範囲のどちらかを入力してください。');
      var mn = parseIntField(fd.get('minutes'), 1, 1440);
      if (mn.bad || mn.v == null) return formErr(f, '予定時間は1〜1440の整数（分）で入力してください。');
      if (ui.editPlan) {
        var p = byId(state.plans, ui.editPlan);
        if (p) { p.materialId = mid; p.sectionId = sid; p.rangeText = range; p.minutes = mn.v; }
        ui.editPlan = null; notify('予定を更新しました。');
      } else {
        state.plans.push({ id: uid(), weekStart: ui.week, materialId: mid, sectionId: sid, rangeText: range, minutes: mn.v, done: false });
        notify('予定を追加しました。');
      }
      commit();
      return true;
    },
    addChapter: function (f) {
      var t = String(new FormData(f).get('title') || '').trim();
      if (!t) return formErr(f, '章の名前を入力してください。');
      var mid = f.getAttribute('data-mat');
      state.chapters.push({ id: uid(), materialId: mid, title: t });
      ui.open[mid] = true; notify('章を追加しました。');
      commit(); return true;
    },
    addSection: function (f) {
      var t = String(new FormData(f).get('title') || '').trim();
      var ch = byId(state.chapters, f.getAttribute('data-chapter'));
      if (!t) return formErr(f, '節の名前を入力してください。');
      if (!ch) return formErr(f, '章が見つかりません。');
      state.sections.push({ id: uid(), materialId: ch.materialId, chapterId: ch.id, title: t, pageFrom: null, pageTo: null, qFrom: null, qTo: null, status: 'none', resume: '', links: [] });
      ui.open[ch.materialId] = true; notify('節を追加しました。ページ範囲や紐づけは「詳細編集」で設定できます。');
      commit(); return true;
    },
    settings: function (f) {
      var v = Number(new FormData(f).get('hours'));
      if (!isFinite(v) || v <= 0 || v > 168) return formErr(f, '1〜168の数値で入力してください。');
      state.settings.weeklyHours = v; notify('週の目安を保存しました。');
      commit(); return true;
    }
  };

  // ============================================================
  // インポート／エクスポート
  // ============================================================
  function doExport() {
    var payload = { app: APP_ID, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), data: state };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var name = 'cma-study-backup-' + todayStr().replace(/-/g, '') + '.json';
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    notify('エクスポートしました（' + name + '）。');
    render();
  }
  function doImport(file, input) {
    var reader = new FileReader();
    reader.onerror = function () { notify('ファイルを読み込めませんでした。既存のデータは変更していません。', true); render(); };
    reader.onload = function () {
      var next;
      try {
        var obj = JSON.parse(String(reader.result));
        if (!isObj(obj) || obj.app !== APP_ID) fail('このアプリのバックアップファイルではありません');
        if (obj.version !== FORMAT_VERSION) fail('対応していないバージョンです（version: ' + obj.version + '）');
        next = normalize(obj.data);
      } catch (e) {
        notify('インポートできません: ' + e.message + '。既存のデータは変更していません。', true);
        render();
        return;
      }
      var msg = 'インポートすると、現在のデータ（教材' + state.materials.length + '件・履歴' + state.logs.length + '件など）はすべて置き換えられます。\n' +
        'ファイル内容: 教材' + next.materials.length + '件・履歴' + next.logs.length + '件・復習対象' + next.reviews.length + '件・計画' + next.plans.length + '件。\nよろしいですか？';
      if (!confirmDel(msg)) { notify('インポートを中止しました。既存のデータは変更していません。'); render(); return; }
      state = next;
      ui.editLog = ui.editReview = ui.editPlan = null;
      notify('インポートしました。');
      commit();
    };
    reader.readAsText(file);
  }

  // ============================================================
  // イベント
  // ============================================================
  var actions = {
    tab: function (el) { ui.prefill = null; go(el.getAttribute('data-tab')); },
    loadSample: function () { loadSample(); notify('サンプルを読み込みました（「【サンプル】」と表示されます）。'); commit(); },
    delSample: function () {
      if (!confirmDel('サンプルの教材と、それに紐づく履歴・復習対象・計画をすべて削除します。よろしいですか？')) return;
      state.materials.filter(function (m) { return m.sample; }).map(function (m) { return m.id; }).forEach(deleteMaterial);
      notify('サンプルを削除しました。'); commit();
    },
    resetAll: function () {
      if (!confirmDel('全データを削除します。この操作は元に戻せません。先にエクスポートしておくことをおすすめします。よろしいですか？')) return;
      state = emptyState(); ui.editLog = ui.editReview = ui.editPlan = null; notify('全データを削除しました。'); commit();
    },
    export: doExport,
    continue: function (el) {
      ui.prefill = { m: el.getAttribute('data-m'), s: el.getAttribute('data-s') };
      ui.editLog = null; go('record');
    },
    openMat: function (el) { ui.open[el.getAttribute('data-m')] = true; go('materials'); },
    setmin: function (el) {
      var f = el.closest('form'); if (f && f.minutes) { f.minutes.value = el.getAttribute('data-v'); f.minutes.focus(); }
    },
    // 学習履歴
    editLog: function (el) { ui.editLog = el.getAttribute('data-id'); render(); window.scrollTo(0, 0); },
    cancelLog: function () { ui.editLog = null; render(); },
    delLog: function (el) {
      var l = byId(state.logs, el.getAttribute('data-id'));
      if (!l || !confirmDel('この学習履歴を削除します（' + fmtDate(l.date) + '）。節の進捗は変わりません。よろしいですか？')) return;
      state.logs = state.logs.filter(function (x) { return x !== l; });
      if (ui.editLog === l.id) ui.editLog = null;
      notify('履歴を削除しました（進捗は変更していません）。'); commit();
    },
    // 復習
    rvFilter: function (el) { ui.reviewFilter = el.getAttribute('data-v'); render(); },
    rvDone: function (el) { var r = byId(state.reviews, el.getAttribute('data-id')); if (r) { r.status = 'done'; notify('復習済にしました（記録は残っています）。'); commit(); } },
    rvTodo: function (el) { var r = byId(state.reviews, el.getAttribute('data-id')); if (r) { r.status = 'todo'; notify('要復習に戻しました。'); commit(); } },
    retry: function (el) { var r = byId(state.reviews, el.getAttribute('data-id')); if (r) retryDialog(r); },
    editReview: function (el) { ui.editReview = el.getAttribute('data-id'); render(); window.scrollTo(0, 0); },
    cancelReview: function () { ui.editReview = null; render(); },
    delReview: function (el) {
      var r = byId(state.reviews, el.getAttribute('data-id'));
      if (!r || !confirmDel('この復習対象と解き直しの記録を削除します。よろしいですか？\n（' + r.range + '）')) return;
      state.reviews = state.reviews.filter(function (x) { return x !== r; });
      notify('復習対象を削除しました。'); commit();
    },
    // 計画
    weekMove: function (el) {
      var d = parseInt(el.getAttribute('data-d'), 10);
      ui.week = d === 0 ? weekStart(todayStr()) : addDays(ui.week, d); ui.editPlan = null; render();
    },
    planToggle: function (el) { var p = byId(state.plans, el.getAttribute('data-id')); if (p) { p.done = !p.done; commit(); } },
    planNext: function (el) {
      var p = byId(state.plans, el.getAttribute('data-id'));
      if (p) { p.weekStart = addDays(p.weekStart, 7); notify('翌週（' + fmtDate(p.weekStart) + '〜）へ移動しました。'); commit(); }
    },
    planNextAll: function () {
      var n = 0;
      state.plans.forEach(function (p) { if (p.weekStart === ui.week && !p.done) { p.weekStart = addDays(p.weekStart, 7); n++; } });
      notify('未完了の予定 ' + n + ' 件を翌週へ移動しました。'); commit();
    },
    editPlan: function (el) { ui.editPlan = el.getAttribute('data-id'); render(); },
    cancelPlan: function () { ui.editPlan = null; render(); },
    delPlan: function (el) {
      var p = byId(state.plans, el.getAttribute('data-id'));
      if (!p || !confirmDel('この予定を削除します。よろしいですか？')) return;
      state.plans = state.plans.filter(function (x) { return x !== p; });
      notify('予定を削除しました。'); commit();
    },
    // 教材
    addMat: function () { materialDialog(null); },
    editMat: function (el) { var m = byId(state.materials, el.getAttribute('data-id')); if (m) materialDialog(m); },
    delMat: function (el) {
      var m = byId(state.materials, el.getAttribute('data-id'));
      if (!m) return;
      var id = m.id;
      var c = {
        ch: state.chapters.filter(function (x) { return x.materialId === id; }).length,
        se: state.sections.filter(function (x) { return x.materialId === id; }).length,
        lg: state.logs.filter(function (x) { return x.materialId === id; }).length,
        rv: state.reviews.filter(function (x) { return x.materialId === id; }).length,
        pl: state.plans.filter(function (x) { return x.materialId === id; }).length
      };
      if (!confirmDel('教材「' + m.name + '」を削除します。\n関連する章' + c.ch + '件・節' + c.se + '件・学習履歴' + c.lg + '件・復習対象' + c.rv + '件・週計画' + c.pl + '件もすべて削除されます。よろしいですか？')) return;
      deleteMaterial(id); notify('教材と関連データを削除しました。'); commit();
    },
    renameChapter: function (el) {
      var c = byId(state.chapters, el.getAttribute('data-id')); if (!c) return;
      openDialog('章の名前を変更', '<label>章の名前<input type="text" name="title" maxlength="60" required value="' + esc(c.title) + '"></label>', function (fd) {
        var t = String(fd.get('title') || '').trim();
        if (!t) return '章の名前を入力してください。';
        c.title = t; notify('章の名前を変更しました。');
      });
    },
    delChapter: function (el) {
      var c = byId(state.chapters, el.getAttribute('data-id')); if (!c) return;
      var n = state.sections.filter(function (s) { return s.chapterId === c.id; }).length;
      if (!confirmDel('章「' + c.title + '」と、その節' + n + '件を削除します。\n節の進捗は失われます。履歴・復習対象・計画は残り、節の表示は「削除済みの節」になります。よろしいですか？')) return;
      deleteChapter(c.id); notify('章を削除しました。'); commit();
    },
    moveChapter: function (el) {
      var c = byId(state.chapters, el.getAttribute('data-id')); if (!c) return;
      moveItem(state.chapters, c.id, parseInt(el.getAttribute('data-d'), 10), function (a, b) { return a.materialId === b.materialId; });
      commit();
    },
    moveSection: function (el) {
      var s = byId(state.sections, el.getAttribute('data-id')); if (!s) return;
      moveItem(state.sections, s.id, parseInt(el.getAttribute('data-d'), 10), function (a, b) { return a.chapterId === b.chapterId; });
      commit();
    },
    editSection: function (el) { var s = byId(state.sections, el.getAttribute('data-id')); if (s) sectionDialog(s); },
    delSection: function (el) {
      var s = byId(state.sections, el.getAttribute('data-id'));
      if (!s || !confirmDel('節「' + s.title + '」を削除します。\n節の進捗は失われます。履歴・復習対象・計画は残り、節の表示は「削除済みの節」になります。よろしいですか？')) return;
      deleteSection(s.id); notify('節を削除しました。'); commit();
    },
    dlgCancel: function () { closeDialog(); }
  };

  var changes = {
    logMaterial: function (el) {
      var f = el.form;
      f.sectionId.innerHTML = sectionOptions(f.materialId.value, '');
      changes.logSection(f.sectionId);
    },
    logSection: function (el) {
      var f = el.form, fs = $('progressSet');
      if (!fs) return;
      var sec = f.sectionId.value ? byId(state.sections, f.sectionId.value) : null;
      fs.disabled = !sec;
      f.status.value = sec && sec.status === 'none' ? 'doing' : '';
      f.resume.value = sec ? sec.resume : '';
    },
    rvMaterial: function (el) { el.form.sectionId.innerHTML = sectionOptions(el.value, ''); },
    planMaterial: function (el) { el.form.sectionId.innerHTML = sectionOptions(el.value, ''); },
    secStatus: function (el) {
      var s = byId(state.sections, el.getAttribute('data-id'));
      if (s && STATUS[el.value]) { s.status = el.value; notify('「' + s.title + '」を「' + STATUS[s.status].label + '」にしました。'); commit(); }
    },
    importFile: function (el) {
      var file = el.files && el.files[0];
      if (file) doImport(file, el);
    }
  };

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!el || !actions[el.getAttribute('data-action')]) return;
    var name = el.getAttribute('data-action');
    if (name !== 'dlgCancel') ui.notice = null;
    actions[name](el);
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target, name = el.getAttribute && el.getAttribute('data-change');
    if (name && changes[name]) { ui.notice = null; changes[name](el); }
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    ev.preventDefault();
    if (f.id === 'dlgForm') {
      if (!dlgSubmit) return;
      var err = dlgSubmit(new FormData(f));
      if (err) { $('dlgErr').textContent = err; return; }
      closeDialog();
      commit();
      return;
    }
    var name = f.getAttribute('data-form');
    if (name && forms[name]) { ui.notice = null; forms[name](f); }
  });
  document.addEventListener('toggle', function (ev) {
    var d = ev.target;
    if (d && d.classList && d.classList.contains('mat')) ui.open[d.getAttribute('data-mid')] = d.open;
  }, true);
  $('dlg').addEventListener('close', function () { dlgSubmit = null; });
  $('dlg').addEventListener('cancel', function () { dlgSubmit = null; });

  // ============================================================
  // 起動
  // ============================================================
  loadState();
  render();
})();
