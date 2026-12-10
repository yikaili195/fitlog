/*! fitlog · app.js —— 路由、交互、导出导入、PWA 注册 */
(function () {
  'use strict';

  var Core = window.FitCore;
  var Store = window.FitStore;
  var Views = window.FitViews;

  var ROUTES = ['today', 'plan', 'body', 'history', 'settings'];
  var viewEl = document.getElementById('view');
  var metaEl = document.getElementById('topbar-meta');
  var toastEl = document.getElementById('toast');
  var modalRoot = document.getElementById('modal-root');
  var toastTimer = null;
  var bootToast = '';

  var ui = {
    chosenSplit: null,
    cardEdit: null,
    planKey: 'chest',
    planDraft: {},
    planOpen: false,
    parseWarnings: [],
    bodyMetric: 'weight',
    bodyDate: null,
    bodyPrefill: null,
    histExercise: null,
    histMetric: 'maxWeight',
    histBodyMetric: 'weight',
    expanded: {}
  };

  /* ---------- 基础工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function currentRoute() {
    var m = /^#\/([a-z]+)/.exec(window.location.hash || '');
    var r = m ? m[1] : 'today';
    return ROUTES.indexOf(r) >= 0 ? r : 'today';
  }

  function toast(msg, type) {
    if (!toastEl) return;
    toastEl.hidden = false;
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + (type || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.className = 'toast ' + (type || '');
    }, 2200);
  }

  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms || 12); } catch (e) { /* ignore */ }
  }

  /* ---------- 渲染 ---------- */
  function render(opts) {
    opts = opts || {};
    var route = currentRoute();
    var scroll = opts.keepScroll ? window.scrollY : 0;
    var out;
    try {
      out = Views[route](Store.state, ui);
    } catch (e) {
      console.error(e);
      viewEl.innerHTML = '<div class="card"><h2>页面出错</h2><p class="hint">' + esc(e.message) + '</p></div>';
      return;
    }
    viewEl.innerHTML = out.html;
    viewEl.className = 'view' + (out.hasBar ? ' has-bar' : '');
    document.body.classList.toggle('has-bar', !!out.hasBar);
    if (metaEl) metaEl.textContent = out.meta || '';
    $$('.tab').forEach(function (a) { a.classList.toggle('active', a.dataset.route === route); });
    if (out.after) {
      try { out.after(viewEl, ui, Store.state); } catch (e) { console.error(e); }
    }
    document.title = '健身记录 · ' + (out.meta || '');
    if (opts.keepScroll) window.scrollTo(0, scroll);
    else window.scrollTo(0, 0);
  }

  function commit(opts) {
    if (!Store.save()) toast('保存失败：浏览器存储不可用', 'err');
    render(opts);
  }

  /* ---------- 弹窗 ---------- */
  function dialog(opts) {
    return new Promise(function (resolve) {
      var require = opts.requireText || '';
      var html = '';
      html += '<div class="modal-backdrop">';
      html += '<div class="modal" role="dialog" aria-modal="true">';
      html += '<h3>' + esc(opts.title || '确认') + '</h3>';
      html += '<div class="modal-body">' + (opts.body || '') + '</div>';
      if (require) {
        html += '<label class="field" style="margin-top:12px"><span>输入「' + esc(require) + '」以确认</span>';
        html += '<input id="modal-require" autocomplete="off" enterkeyhint="done"></label>';
      }
      html += '<div class="modal-actions">';
      if (opts.cancelText !== false) html += '<button class="btn ghost" data-modal="cancel">' + esc(opts.cancelText || '取消') + '</button>';
      html += '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" data-modal="ok">' + esc(opts.okText || '确定') + '</button>';
      html += '</div></div></div>';

      modalRoot.innerHTML = html;
      var backdrop = modalRoot.firstElementChild;
      var reqInput = $('#modal-require');
      window.requestAnimationFrame(function () { backdrop.classList.add('show'); });
      if (reqInput) setTimeout(function () { reqInput.focus(); }, 60);

      function close(val) {
        document.removeEventListener('keydown', onKey);
        backdrop.classList.remove('show');
        setTimeout(function () { modalRoot.innerHTML = ''; resolve(val); }, 170);
      }
      function onKey(e) {
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter' && document.activeElement === reqInput) tryOk();
      }
      function tryOk() {
        if (require && (!reqInput || reqInput.value.trim() !== require)) {
          toast('请输入「' + require + '」确认', 'err');
          if (reqInput) reqInput.focus();
          return;
        }
        close(true);
      }

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) close(false);
        var btn = e.target.closest('[data-modal]');
        if (!btn) return;
        if (btn.dataset.modal === 'cancel') close(false);
        else tryOk();
      });
      document.addEventListener('keydown', onKey);
    });
  }

  /* ---------- 训练 ---------- */
  function startSession(key) {
    if (Store.state.session) { toast('已有进行中的训练'); return; }
    var k = key && Store.state.plans[key] ? key : (ui.chosenSplit || Core.nextSplitKey(Store.state.settings.lastSplit));
    Store.state.session = Core.buildSession(Store.state, k, Core.todayStr(), Store.state.settings.weightPolicy);
    Store.save();
    ui.cardEdit = null;
    render();
    toast('开始训练 · ' + Core.splitName(k) + '，完成后点「结束训练」');
  }

  function toggleRest(mark) {
    var t = Core.todayStr();
    var days = Store.state.restDays;
    var i = days.indexOf(t);
    if (mark && i < 0) {
      days.push(t);
      days.sort();
      toast('今天已标记为休息日，轮换不推进');
    } else if (!mark && i >= 0) {
      days.splice(i, 1);
      toast('已取消休息标记');
    }
    commit();
  }

  function finishSession() {
    var session = Store.state.session;
    if (!session) return;
    var totals = Core.sessionTotals(session);
    var next = Core.nextSplitKey(session.splitKey);
    var body = '本次完成 <b>' + totals.done + '</b> / ' + totals.planned + ' 组（' + esc(session.splitName) + '）。<br>';
    body += totals.done > 0
      ? '结束后写入历史，并把轮换推进到「<b>' + esc(Core.splitName(next)) + '</b>」。'
      : '还没有完成任何一组，结束后不会计入训练次数。';
    dialog({
      title: '结束训练',
      body: body,
      okText: '保存并结束',
      cancelText: '继续练'
    }).then(function (ok) {
      if (!ok) return;
      var entry = Core.toHistoryEntry(Store.state.session);
      if (entry.totalSets > 0) {
        Store.state.history.unshift(entry);
        Store.state.history.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
        Store.state.settings.lastSplit = entry.splitKey;
      }
      Store.state.session = null;
      ui.cardEdit = null;
      Store.save();
      window.location.hash = '#/history';
      render();
      toast(entry.totalSets > 0 ? '训练已保存，轮换到「' + Core.splitName(next) + '」' : '已结束，未记录训练', entry.totalSets > 0 ? 'ok' : '');
    });
  }

  function entryOf(el) {
    var id = el.dataset.entry;
    return Core.findEntry(Store.state.session, id);
  }

  function addSet(el) {
    var entry = entryOf(el);
    if (!entry) return;
    Core.pushSet(entry, entry.weight, entry.targetReps);
    buzz(12);
    commit({ keepScroll: true });
  }

  function undoSet(el) {
    var entry = entryOf(el);
    if (!entry || !entry.logs.length) return;
    Core.popSet(entry);
    buzz(18);
    commit({ keepScroll: true });
    toast('已撤销一组');
  }

  function saveEntryEdit(el) {
    var entry = entryOf(el);
    if (!entry) return;
    var card = el.closest('.ex');
    var w = card.querySelector('[data-field="weight"]');
    var r = card.querySelector('[data-field="reps"]');
    var s = card.querySelector('[data-field="sets"]');
    var weight = Core.numOrNull(w && w.value);
    entry.weight = weight;
    entry.targetReps = Core.clampInt(r && r.value, 1, 500, entry.targetReps);
    var sets = Core.clampInt(s && s.value, 1, 20, entry.targetSets);
    entry.targetSets = Math.max(sets, entry.logs.length, 1);
    ui.cardEdit = null;
    commit({ keepScroll: true });
    toast('已更新，后续组按新设置记录');
  }

  /* ---------- 计划 ---------- */
  function planGroup() {
    var g = Store.state.plans[ui.planKey] || Store.state.extras[ui.planKey];
    return g;
  }

  function onRowEdit(input) {
    var group = planGroup();
    if (!group) return;
    var row = input.closest('.plan-row');
    var ex = group.exercises.filter(function (e) { return e.id === row.dataset.ex; })[0];
    if (!ex) return;
    var f = input.dataset.field;
    if (f === 'name') {
      ex.name = (input.value || '').trim().slice(0, 40) || '未命名动作';
      input.value = ex.name;
    } else if (f === 'sets') {
      ex.sets = Core.clampInt(input.value, 1, 20, ex.sets);
      input.value = ex.sets;
    } else if (f === 'reps') {
      ex.reps = Core.clampInt(input.value, 1, 500, ex.reps);
      input.value = ex.reps;
    } else if (f === 'weight') {
      ex.weight = Core.numOrNull(input.value);
    }
    group.text = Core.planTextFromExercises(group.exercises);
    Store.save();
  }

  function planParse(mode) {
    var ta = $('#plan-text');
    var group = planGroup();
    var text = ta ? ta.value : '';
    if (!text.trim()) { toast('先在文本框里输入动作', 'err'); return; }
    var res = Core.parsePlanText(text);
    if (!res.exercises.length) { toast('没有解析出任何动作', 'err'); return; }
    group.exercises = mode === 'append' ? group.exercises.concat(res.exercises) : res.exercises;
    group.text = Core.planTextFromExercises(group.exercises);
    ui.parseWarnings = res.warnings;
    ui.planDraft[ui.planKey] = text;
    commit();
    toast('已录入 ' + res.exercises.length + ' 个动作' + (res.warnings.length ? '（有 ' + res.warnings.length + ' 行需确认）' : ''), res.warnings.length ? '' : 'ok');
  }

  /* ---------- 身体记录 ---------- */
  function bodySave() {
    var dateEl = $('#body-date');
    var date = (dateEl && dateEl.value) || Core.todayStr();
    if (!Core.isValidDateStr(date)) { toast('日期不正确', 'err'); return; }
    var values = {};
    Core.BODY_FIELDS.forEach(function (f) {
      var el = $('#body-' + f.key);
      values[f.key] = el ? el.value : '';
    });
    var res = Core.upsertBody(Store.state.body, date, values);
    if (res.invalid.length) toast('数值不合理：' + res.invalid.join('、'), 'err');
    if (!res.changed) {
      if (!res.invalid.length) toast('没有填写任何数据，未保存');
      return;
    }
    Store.state.body = res.records;
    ui.bodyPrefill = null;
    ui.bodyDate = date;
    commit();
    if (!res.invalid.length) toast('已保存 ' + Core.shortDate(date) + ' 的记录', 'ok');
  }

  function prefillBodyFromRecord(rec) {
    ui.bodyDate = rec.date;
    ui.bodyPrefill = rec;
    render();
    window.scrollTo(0, 0);
  }

  /* ---------- 导出 ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function stamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function download(filename, content, type) {
    try {
      var blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      return true;
    } catch (e) {
      toast('导出失败：' + e.message, 'err');
      return false;
    }
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) {
    return '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  function exportJSON() {
    var payload = Store.exportPayload();
    if (download('fitlog-backup-' + stamp() + '.json', JSON.stringify(payload, null, 2), 'application/json')) {
      Store.markBackup();
      render();
      toast('备份已导出，请保存到网盘或电脑', 'ok');
    }
  }

  function exportBodyCSV() {
    var rows = [['日期', '体重kg', '胸围cm', '腰围cm', '臀围cm', '臂围cm', '腿围cm']];
    Store.state.body.forEach(function (r) {
      rows.push([r.date].concat(Core.BODY_FIELDS.map(function (f) { return r[f.key] == null ? '' : r[f.key]; })));
    });
    if (rows.length === 1) { toast('还没有身体记录', 'err'); return; }
    download('fitlog-body-' + stamp() + '.csv', toCSV(rows), 'text/csv;charset=utf-8');
    Store.markBackup();
    toast('身体数据已导出 CSV', 'ok');
  }

  function exportWorkoutCSV() {
    var rows = [['日期', '星期', '部位', '动作', '来源', '目标组数', '每组次数', '实际组数', '重量x次数']];
    var srcName = { plan: '主计划', abs: '腹部', legs: '腿部' };
    Store.state.history.slice().reverse().forEach(function (w) {
      (w.entries || []).forEach(function (e) {
        var detail = (e.logs || []).map(function (l) {
          return (l.weight == null ? '自重' : Core.trimNum(l.weight) + 'kg') + 'x' + l.reps;
        }).join(' | ');
        rows.push([w.date, Core.weekdayCN(w.date), w.splitName, e.name, srcName[e.source] || '主计划',
          e.targetSets, e.targetReps + (e.repsUnit === '秒' ? '秒' : '次'), (e.logs || []).length, detail]);
      });
    });
    if (rows.length === 1) { toast('还没有训练记录', 'err'); return; }
    download('fitlog-workout-' + stamp() + '.csv', toCSV(rows), 'text/csv;charset=utf-8');
    Store.markBackup();
    toast('训练记录已导出 CSV', 'ok');
  }

  function onImportFile(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var data;
      try {
        data = JSON.parse(String(reader.result));
      } catch (e) {
        toast('文件不是有效的 JSON', 'err');
        input.value = '';
        return;
      }
      var summary = '';
      var d = data && data.data ? data.data : data;
      if (d && typeof d === 'object') {
        summary = '<br>备份内容：训练记录 <b>' + ((d.history || []).length) + '</b> 条，身体记录 <b>' + ((d.body || []).length) + '</b> 条。';
      }
      dialog({
        title: '恢复备份',
        body: '将用这个文件<b>替换</b>当前所有数据。' + summary + '<br><br>当前数据不会合并，导入后以备份为准，操作不可撤销。',
        okText: '确认恢复',
        danger: true
      }).then(function (ok) {
        input.value = '';
        if (!ok) return;
        try {
          Store.importPayload(data);
          ui.bodyPrefill = null;
          ui.cardEdit = null;
          ui.expanded = {};
          render();
          toast('恢复成功', 'ok');
        } catch (e) {
          toast(e.message, 'err');
        }
      });
    };
    reader.onerror = function () { toast('读取文件失败', 'err'); input.value = ''; };
    reader.readAsText(file);
  }

  function clearAll() {
    dialog({
      title: '清空全部数据',
      body: '计划、训练历史、身体记录、设置都会被删除，且<b>无法恢复</b>。<br>如果还没导出备份，建议先取消并导出。',
      requireText: '清空',
      okText: '永久删除',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      Store.reset();
      ui.planDraft = {};
      ui.parseWarnings = [];
      ui.expanded = {};
      render();
      toast('已清空，回到初始计划', 'ok');
    });
  }

  /* ---------- 动作分发 ---------- */
  function handleAction(action, el) {
    switch (action) {
      /* 今日 */
      case 'choose-split':
        ui.chosenSplit = el.dataset.key;
        render({ keepScroll: true });
        break;
      case 'start-session':
        startSession(el.dataset.key);
        break;
      case 'mark-rest':
        toggleRest(true);
        break;
      case 'unmark-rest':
        toggleRest(false);
        break;
      case 'add-set':
        addSet(el);
        break;
      case 'undo-set':
        undoSet(el);
        break;
      case 'toggle-edit':
        ui.cardEdit = ui.cardEdit === el.dataset.entry ? null : el.dataset.entry;
        render({ keepScroll: true });
        break;
      case 'close-edit':
        ui.cardEdit = null;
        render({ keepScroll: true });
        break;
      case 'save-edit':
        saveEntryEdit(el);
        break;
      case 'step-weight': {
        var card = el.closest('.ex');
        var winput = card && card.querySelector('[data-field="weight"]');
        if (winput) {
          var v = Number(winput.value || 0) + Number(el.dataset.delta || 0);
          winput.value = Math.max(0, Math.round(v * 10) / 10);
        }
        break;
      }
      case 'finish-session':
        finishSession();
        break;

      /* 计划 */
      case 'plan-tab':
        ui.planKey = el.dataset.key;
        ui.parseWarnings = [];
        render();
        break;
      case 'plan-add': {
        var g = planGroup();
        g.exercises.push(Core.ensureExercise({ name: '新动作', sets: 3, reps: 10 }));
        g.text = Core.planTextFromExercises(g.exercises);
        commit();
        toast('已添加，直接改名字和数字即可');
        break;
      }
      case 'plan-del': {
        var grp = planGroup();
        var ex = grp.exercises.filter(function (e) { return e.id === el.dataset.id; })[0];
        if (!ex) break;
        dialog({
          title: '删除动作',
          body: '从「' + esc(grp.name) + '」计划中删除 <b>' + esc(ex.name) + '</b>？',
          okText: '删除',
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          grp.exercises = grp.exercises.filter(function (e) { return e.id !== ex.id; });
          grp.text = Core.planTextFromExercises(grp.exercises);
          commit();
          toast('已删除');
        });
        break;
      }
      case 'plan-parse':
        planParse(el.dataset.mode);
        break;
      case 'plan-fill': {
        var gp = planGroup();
        ui.planDraft[ui.planKey] = Core.planTextFromExercises(gp.exercises);
        render({ keepScroll: true });
        var ta = $('#plan-text');
        if (ta) ta.focus();
        break;
      }

      /* 身体 */
      case 'height-save': {
        var hInput = $('#height-input');
        var hnum = Core.numOrNull(hInput && hInput.value);
        if (hnum != null && (hnum < 80 || hnum > 260)) { toast('身高看起来不太对，请输入 80–260', 'err'); break; }
        Store.state.settings.heightCm = hnum;
        Store.save();
        render({ keepScroll: true });
        toast('身高已保存', 'ok');
        break;
      }
      case 'body-save':
        bodySave();
        break;
      case 'body-metric':
        ui.bodyMetric = el.dataset.key;
        render({ keepScroll: true });
        break;
      case 'body-prefill-last': {
        var list = Store.state.body;
        if (!list.length) { toast('还没有历史记录'); break; }
        var last = list[list.length - 1];
        Core.BODY_FIELDS.forEach(function (f) {
          var input = $('#body-' + f.key);
          if (input) input.value = last[f.key] == null ? '' : last[f.key];
        });
        var d = $('#body-date');
        if (d) { d.value = last.date; ui.bodyDate = last.date; }
        toast('已填入 ' + Core.shortDate(last.date) + ' 的数据');
        break;
      }
      case 'body-edit': {
        var rec = Store.state.body.filter(function (r) { return r.date === el.dataset.date; })[0];
        if (rec) prefillBodyFromRecord(rec);
        break;
      }
      case 'body-cancel':
        ui.bodyPrefill = null;
        render({ keepScroll: true });
        break;
      case 'body-del':
        dialog({
          title: '删除身体记录',
          body: '删除 <b>' + esc(Core.shortDate(el.dataset.date)) + '</b> 的身体记录？',
          okText: '删除',
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          Store.state.body = Store.state.body.filter(function (r) { return r.date !== el.dataset.date; });
          commit({ keepScroll: true });
          toast('已删除');
        });
        break;

      /* 历史 */
      case 'toggle-workout':
        ui.expanded[el.dataset.id] = !ui.expanded[el.dataset.id];
        render({ keepScroll: true });
        break;
      case 'del-workout':
        dialog({
          title: '删除训练记录',
          body: '这条训练记录会从历史里删除，轮换状态不变，无法恢复。',
          okText: '删除',
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          Store.state.history = Store.state.history.filter(function (w) { return w.id !== el.dataset.id; });
          commit({ keepScroll: true });
          toast('已删除');
        });
        break;
      case 'hist-metric':
        ui.histMetric = el.dataset.key;
        render({ keepScroll: true });
        break;
      case 'hist-body-metric':
        ui.histBodyMetric = el.dataset.key;
        render({ keepScroll: true });
        break;

      /* 设置 */
      case 'settings-save': {
        var hEl = $('#set-height');
        var tEl = $('#set-target');
        var pEl = $('#set-policy');
        var height = Core.numOrNull(hEl && hEl.value);
        if (height != null && (height < 80 || height > 260)) { toast('身高请输入 80–260', 'err'); break; }
        Store.state.settings.heightCm = height;
        Store.state.settings.weeklyTarget = Core.clampInt(tEl && tEl.value, 1, 7, 5);
        Store.state.settings.weightPolicy = (pEl && pEl.value) === 'plan' ? 'plan' : 'last';
        commit({ keepScroll: true });
        toast('设置已保存', 'ok');
        break;
      }
      case 'rotation-save': {
        var sel = $('#set-lastsplit');
        Store.state.settings.lastSplit = sel && sel.value ? sel.value : null;
        commit({ keepScroll: true });
        toast('轮换已更新');
        break;
      }
      case 'rest-del':
        Store.state.restDays = Store.state.restDays.filter(function (d) { return d !== el.dataset.date; });
        commit({ keepScroll: true });
        break;
      case 'export-json':
        exportJSON();
        break;
      case 'export-csv-body':
        exportBodyCSV();
        break;
      case 'export-csv-workout':
        exportWorkoutCSV();
        break;
      case 'clear-all':
        clearAll();
        break;
      default:
        break;
    }
  }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) return;
    var action = el.dataset.action;
    if (action === 'row-edit') return; // 输入框由 change 处理
    if (el.tagName === 'BUTTON' && el.type !== 'submit') ev.preventDefault();
    try {
      handleAction(action, el);
    } catch (e) {
      console.error(e);
      toast('操作失败：' + e.message, 'err');
    }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'import-file') { onImportFile(el); return; }
    if (el.dataset && el.dataset.action === 'row-edit') { onRowEdit(el); return; }
    if (el.id === 'hist-exercise') { ui.histExercise = el.value; render({ keepScroll: true }); return; }
    if (el.id === 'body-date') {
      ui.bodyDate = el.value;
      if (ui.bodyPrefill && ui.bodyPrefill.date !== el.value) ui.bodyPrefill = null;
    }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target.id === 'plan-text') ui.planDraft[ui.planKey] = ev.target.value;
  });

  // <details> 展开状态在重渲染后保留
  viewEl.addEventListener('toggle', function (ev) {
    if (ev.target && ev.target.tagName === 'DETAILS') ui.planOpen = ev.target.open;
  }, true);

  window.addEventListener('hashchange', function () {
    ui.cardEdit = null;
    render();
    window.scrollTo(0, 0);
  });

  var lastWidth = window.innerWidth;
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (Math.abs(window.innerWidth - lastWidth) < 16) return;
      lastWidth = window.innerWidth;
      var r = currentRoute();
      if (r === 'body' || r === 'history') render({ keepScroll: true });
    }, 260);
  });

  /* ---------- 启动 ---------- */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW 注册失败', e); });
    });
  }

  function boot() {
    Store.load();
    Store.requestPersistence();
    if (!Store.available) {
      bootToast = '浏览器禁用了本地存储，数据无法保存';
    } else {
      var t = Core.todayStr();
      var session = Store.state.session;
      if (session && session.date !== t) {
        var entry = Core.toHistoryEntry(session);
        if (entry.totalSets > 0) {
          Store.state.history.unshift(entry);
          Store.state.history.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
          Store.state.settings.lastSplit = entry.splitKey;
          Store.save();
          bootToast = '上次没有结束的训练已自动存档（' + entry.totalSets + ' 组）';
        } else {
          Store.state.session = null;
          Store.save();
        }
      }
    }
    render();
    if (bootToast) setTimeout(function () { toast(bootToast, 'ok'); }, 400);
    registerSW();
  }

  boot();
})();
