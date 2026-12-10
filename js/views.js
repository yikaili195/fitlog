/*! fitlog · views.js —— 五个页面的渲染（返回 HTML 字符串 + 渲染后钩子） */
(function (global) {
  'use strict';

  var Core = global.FitCore;
  var Store = global.FitStore;
  var FitChart = global.FitChart;

  /* ---------- 小工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function attr(v) { return esc(v); }
  function nv(v) { return v == null ? '' : Core.trimNum(v); }
  function planOf(state, key) { return state.plans[key] || state.extras[key]; }
  function sourceLabel(src) {
    if (src === 'abs') return '腹部';
    if (src === 'legs') return '腿部';
    return '主计划';
  }
  function repsText(e) {
    return e.targetSets + ' × ' + e.targetReps + (e.repsUnit === '秒' ? ' 秒' : ' 次');
  }
  function weightText(w) { return w == null ? '自定重量' : Core.trimNum(w) + ' kg'; }
  function selected(a, b) { return String(a) === String(b) ? ' selected' : ''; }
  function dateLabel(d) { return Core.shortDate(d) + ' ' + Core.weekdayCN(d); }

  function emptyBlock(ico, text) {
    return '<div class="empty"><span class="empty-ico">' + ico + '</span>' + esc(text) + '</div>';
  }

  /* =========================================================
   * 今日训练
   * ======================================================= */
  function entryCard(entry, ui) {
    var logs = entry.logs || [];
    var done = logs.length;
    var complete = done >= entry.targetSets;
    var last = logs.length ? logs[logs.length - 1] : null;
    var editing = ui.cardEdit === entry.id;
    var h = '';
    h += '<article class="card ex' + (complete ? ' done' : '') + '" data-entry="' + attr(entry.id) + '">';
    h += '<div class="ex-head">';
    h += '<div class="ex-name">' + esc(entry.name) + '</div>';
    h += '<div class="ex-count"><b>' + done + '</b>/' + entry.targetSets + '</div>';
    h += '</div>';
    h += '<div class="ex-meta">';
    h += '<span>' + esc(repsText(entry)) + '</span><span class="dot">·</span>';
    h += '<button class="link" data-action="toggle-edit" data-entry="' + attr(entry.id) + '">' + esc(weightText(entry.weight)) + '</button>';
    if (entry.note) h += '<span class="dot">·</span><span>' + esc(entry.note) + '</span>';
    h += '</div>';
    if (last) {
      var lastW = last.weight == null ? '自重' : Core.trimNum(last.weight) + ' kg';
      h += '<div class="ex-last">最后一组：' + esc(lastW) + ' × ' + last.reps + (entry.repsUnit === '秒' ? ' 秒' : ' 次') + '</div>';
    }
    h += '<div class="ex-actions">';
    h += '<button class="btn set" data-action="add-set" data-entry="' + attr(entry.id) + '">' + (complete ? '再加一组' : '完成一组') + '</button>';
    h += '<button class="btn ghost undo" data-action="undo-set" data-entry="' + attr(entry.id) + '"' + (done ? '' : ' disabled') + '>撤销</button>';
    h += '</div>';

    if (editing) {
      h += '<div class="edit-panel">';
      h += '<label class="field"><span>重量 kg</span><input type="number" step="2.5" min="0" inputmode="decimal" data-field="weight" value="' + attr(nv(entry.weight)) + '"></label>';
      h += '<label class="field"><span>次数</span><input type="number" min="1" max="500" inputmode="numeric" data-field="reps" value="' + entry.targetReps + '"></label>';
      h += '<label class="field"><span>组数</span><input type="number" min="1" max="20" inputmode="numeric" data-field="sets" value="' + entry.targetSets + '"></label>';
      h += '<div class="edit-actions">';
      h += '<button class="btn small primary" data-action="save-edit" data-entry="' + attr(entry.id) + '">保存</button>';
      h += '<button class="btn small ghost" data-action="close-edit">收起</button>';
      h += '<button class="btn small ghost" data-action="step-weight" data-delta="-2.5">−2.5</button>';
      h += '<button class="btn small ghost" data-action="step-weight" data-delta="2.5">+2.5</button>';
      h += '</div>';
      h += '</div>';
    }
    h += '</article>';
    return h;
  }

  function backupNotice(state) {
    if (!state.history.length) return '';
    var last = state.meta.lastBackupAt;
    var days = last ? Math.floor((Date.now() - new Date(last).getTime()) / 86400000) : 999;
    if (days < 7) return '';
    return '<a class="notice" href="#/settings">' + (last ? '上次备份是 ' + days + ' 天前' : '数据还没有备份过') +
      '，清理浏览器可能丢失 <span class="link">去备份 →</span></a>';
  }

  function todayView(state, ui) {
    var t = Core.todayStr();
    var session = state.session;
    var isRest = state.restDays.indexOf(t) >= 0;
    var nextKey = Core.nextSplitKey(state.settings.lastSplit);
    var chosen = (ui.chosenSplit && state.plans[ui.chosenSplit]) ? ui.chosenSplit : nextKey;
    var notice = backupNotice(state);

    if (session && session.entries && session.entries.length) {
      var totals = Core.sessionTotals(session);
      var pct = totals.planned ? Math.min(100, Math.round(totals.done / totals.planned * 100)) : 0;
      var planEntries = session.entries.filter(function (e) { return e.source === 'plan'; });
      var absEntries = session.entries.filter(function (e) { return e.source === 'abs'; });
      var legsEntries = session.entries.filter(function (e) { return e.source === 'legs'; });

      var h = '';
      h += '<section class="card hero">';
      h += '<div class="hero-date">' + esc(dateLabel(session.date)) + ' · 训练进行中</div>';
      h += '<h1 class="hero-title">今天练 <b>' + esc(session.splitName) + '</b></h1>';
      h += '<div class="progress-line"><div class="bar"><i style="width:' + pct + '%"></i></div><span class="small muted">' + totals.done + '/' + totals.planned + ' 组</span></div>';
      h += '</section>';

      if (isRest) {
        h += '<div class="notice">今天标记了休息日，但你已经开练，结束训练仍会照常推进轮换。</div>';
      }

      h += '<div class="group-label">主计划 · ' + esc(session.splitName) + ' <span class="badge">' + planEntries.length + ' 个动作</span></div>';
      planEntries.forEach(function (e) { h += entryCard(e, ui); });

      h += '<div class="group-label">每日附加 · 腹部 <span class="badge">' + absEntries.length + '</span></div>';
      absEntries.forEach(function (e) { h += entryCard(e, ui); });

      h += '<div class="group-label">每日附加 · 腿部 <span class="badge">' + legsEntries.length + '</span></div>';
      legsEntries.forEach(function (e) { h += entryCard(e, ui); });

      h += '<div class="trainer-bar">';
      h += '<div class="sum"><b>' + totals.done + '/' + totals.planned + '</b>组已完成</div>';
      h += '<div class="spacer"></div>';
      h += '<button class="btn ghost small" data-action="finish-session">结束训练</button>';
      h += '</div>';

      return { html: notice + h, hasBar: true, meta: dateLabel(t) };
    }

    if (isRest) {
      var rh = '';
      rh += '<section class="card hero rest-hero">';
      rh += '<div class="rest-ico">🛌</div>';
      rh += '<h1>今天休息</h1>';
      rh += '<p class="hero-sub">休息日不推进轮换，下次训练仍是「' + esc(Core.splitName(nextKey)) + '」。</p>';
      rh += '<button class="btn primary big" data-action="start-session" data-key="' + attr(nextKey) + '">仍然要练（' + esc(Core.splitName(nextKey)) + '）</button>';
      rh += '<button class="btn ghost block" data-action="unmark-rest" style="margin-top:8px">取消休息标记</button>';
      rh += '</section>';
      rh += '<section class="card"><div class="kv"><span>上次完成</span><b>' + (state.settings.lastSplit ? esc(Core.splitName(state.settings.lastSplit)) : '还没有记录') + '</b></div>';
      rh += '<div class="kv"><span>轮换顺序</span><b>' + esc(Core.splitOrderText()) + '</b></div>';
      rh += '<div class="kv"><span>本周训练</span><b>' + Core.stats(state.history, t).week + ' 次</b></div></section>';
      return { html: notice + rh, hasBar: false, meta: dateLabel(t) };
    }

    var plan = state.plans[chosen];
    var absCount = state.extras.abs.exercises.length;
    var legsCount = state.extras.legs.exercises.length;
    var sumSets = function (list) { return list.reduce(function (s, e) { return s + e.sets; }, 0); };
    var planSets = sumSets(plan.exercises);
    var totalSets = planSets + sumSets(state.extras.abs.exercises) + sumSets(state.extras.legs.exercises);

    var ch = '';
    ch += '<section class="card hero">';
    ch += '<div class="hero-date">' + esc(dateLabel(t)) + '</div>';
    ch += '<h1 class="hero-title">今天练 <b>' + esc(plan.name) + '</b></h1>';
    ch += '<p class="hero-sub">上次完成：' + (state.settings.lastSplit ? esc(Core.splitName(state.settings.lastSplit)) : '还没有记录') + ' · 轮换 ' + esc(Core.splitOrderText()) + '</p>';
    ch += '<div class="hero-body"><div class="chips">';
    Core.SPLITS.forEach(function (sp) {
      ch += '<button class="chip' + (sp.key === chosen ? ' active' : '') + '" data-action="choose-split" data-key="' + attr(sp.key) + '">' + esc(sp.name) + '</button>';
    });
    ch += '</div></div>';
    ch += '<button class="btn primary big" data-action="start-session" data-key="' + attr(chosen) + '">开始训练 · ' + esc(plan.name) + '</button>';
    ch += '<button class="btn ghost block small" data-action="mark-rest" style="margin-top:8px">今天休息，不训练</button>';
    ch += '</section>';

    ch += '<section class="card">';
    ch += '<div class="card-head"><h2>今日安排</h2><span class="badge dim">' + totalSets + ' 组</span></div>';
    ch += '<div class="kv"><span>主计划</span><b>' + esc(plan.name) + ' · ' + plan.exercises.length + ' 个动作 · ' + planSets + ' 组</b></div>';
    ch += '<div class="kv"><span>每日附加</span><b>腹部 ' + absCount + ' · 腿部 ' + legsCount + '</b></div>';
    ch += '<div class="kv"><span>本周训练</span><b>' + Core.stats(state.history, t).week + ' / ' + state.settings.weeklyTarget + ' 次</b></div>';
    if (!plan.exercises.length) ch += '<p class="hint" style="margin-top:10px">这个计划还没有动作，去「计划」页添加。</p>';
    ch += '</section>';

    return { html: notice + ch, hasBar: false, meta: dateLabel(t) };
  }

  /* =========================================================
   * 计划管理
   * ======================================================= */
  function planView(state, ui) {
    var keys = Core.SPLITS.map(function (s) { return s.key; }).concat(Core.EXTRA_GROUPS.map(function (g) { return g.key; }));
    if (keys.indexOf(ui.planKey) < 0) ui.planKey = 'chest';
    var group = planOf(state, ui.planKey);
    var draft = (ui.planDraft && ui.planDraft[ui.planKey]) || '';

    var h = '';
    h += '<div class="plan-tabs">';
    Core.SPLITS.forEach(function (sp) {
      h += '<button class="chip' + (ui.planKey === sp.key ? ' active' : '') + '" data-action="plan-tab" data-key="' + attr(sp.key) + '">' + esc(sp.name) + '</button>';
    });
    Core.EXTRA_GROUPS.forEach(function (g) {
      h += '<button class="chip' + (ui.planKey === g.key ? ' active' : '') + '" data-action="plan-tab" data-key="' + attr(g.key) + '">每日' + esc(g.name) + '</button>';
    });
    h += '</div>';

    h += '<section class="card">';
    h += '<div class="card-head"><h2>' + esc(group.name) + '计划</h2><span class="badge dim">' + group.exercises.length + ' 个动作</span></div>';
    if (!group.exercises.length) {
      h += emptyBlock('📝', '还没有动作，用下面的文字录入或点「添加动作」');
    } else {
      h += '<div class="plan-row-head"><span>#</span><span>动作</span><span>组</span><span>次</span><span>kg</span><span></span></div>';
      group.exercises.forEach(function (ex, i) {
        h += '<div class="plan-row" data-ex="' + attr(ex.id) + '">';
        h += '<span class="idx">' + (i + 1) + '</span>';
        h += '<input class="name" data-action="row-edit" data-field="name" value="' + attr(ex.name) + '" maxlength="40" aria-label="动作名">';
        h += '<input class="num" type="number" inputmode="numeric" min="1" max="20" data-action="row-edit" data-field="sets" value="' + ex.sets + '" aria-label="组数">';
        h += '<input class="num" type="number" inputmode="numeric" min="1" max="500" data-action="row-edit" data-field="reps" value="' + ex.reps + '" aria-label="每组次数">';
        h += '<input class="num" type="number" inputmode="decimal" step="2.5" min="0" data-action="row-edit" data-field="weight" value="' + attr(nv(ex.weight)) + '" aria-label="重量">';
        h += '<button class="del" data-action="plan-del" data-id="' + attr(ex.id) + '" aria-label="删除">✕</button>';
        h += '</div>';
      });
    }
    h += '<div class="row" style="margin-top:10px"><button class="btn ghost small" data-action="plan-add">+ 添加动作</button></div>';
    h += '</section>';

    h += '<details class="card" ' + (ui.planOpen ? 'open' : '') + '>';
    h += '<summary>批量文字录入</summary>';
    h += '<p class="hint" style="margin:10px 0">一行一个动作，格式：<code>动作 组数x次数 重量kg</code>，重量可省略。例如<br>';
    h += '<code>卧推 4x8 60kg</code><br><code>绳索夹胸 3x12</code><br><code>平板支撑 3x60秒</code></p>';
    h += '<textarea id="plan-text" placeholder="卧推 4x8 60kg&#10;上斜哑铃卧推 3x10 20kg" spellcheck="false">' + esc(draft) + '</textarea>';
    h += '<div class="row" style="margin-top:10px">';
    h += '<button class="btn primary small" data-action="plan-parse" data-mode="replace">解析并替换</button>';
    h += '<button class="btn ghost small" data-action="plan-parse" data-mode="append">解析并追加</button>';
    h += '<button class="btn ghost small" data-action="plan-fill">回填当前动作</button>';
    h += '</div>';
    if (ui.parseWarnings && ui.parseWarnings.length) {
      h += '<div class="warn-list">';
      ui.parseWarnings.forEach(function (w) { h += '<div>· ' + esc(w) + '</div>'; });
      h += '</div>';
    }
    h += '</details>';

    h += '<p class="hint" style="padding:0 4px">修改后自动保存。今天的训练在开始时就已固定动作，改计划不影响正在进行的训练。</p>';

    return { html: h, hasBar: false, meta: '计划管理' };
  }

  /* =========================================================
   * 身体记录
   * ======================================================= */
  function bodyView(state, ui) {
    var t = Core.todayStr();
    var dateVal = ui.bodyDate || t;
    var prefill = ui.bodyPrefill || {};
    var metric = ui.bodyMetric || 'weight';
    var field = Core.BODY_FIELDS.filter(function (f) { return f.key === metric; })[0] || Core.BODY_FIELDS[0];
    var latest = Core.latestBodyValue(state.body, metric);
    var series = Core.bodySeries(state.body, metric);
    var prev = series.length > 1 ? series[series.length - 2] : null;
    var delta = latest && prev ? Math.round((latest.value - prev.value) * 10) / 10 : null;
    var deltaClass = !delta ? 'flat' : (metric === 'weight' ? 'flat' : (delta > 0 ? 'up' : 'down'));

    var h = '';
    /* 身高 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>身高</h2><span class="muted small">设置一次即可</span></div>';
    h += '<div class="row">';
    h += '<input id="height-input" type="number" inputmode="decimal" step="0.5" min="80" max="260" value="' + attr(nv(state.settings.heightCm)) + '" placeholder="例如 175" aria-label="身高厘米">';
    h += '<span class="muted">cm</span>';
    h += '<button class="btn small primary" data-action="height-save">保存</button>';
    h += '</div>';
    h += '</section>';

    /* 记录表单 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>' + (ui.bodyPrefill ? '编辑记录' : '记录身体数据') + '</h2><span class="muted small">留空 = 不修改</span></div>';
    h += '<label class="field" style="margin-bottom:10px"><span>日期</span><input id="body-date" type="date" value="' + attr(dateVal) + '" max="' + attr(t) + '"></label>';
    h += '<div class="field-grid">';
    Core.BODY_FIELDS.forEach(function (f) {
      h += '<label class="field"><span>' + esc(f.label) + '（' + esc(f.unit) + '）</span>';
      h += '<input type="number" inputmode="decimal" step="0.1" min="0" id="body-' + f.key + '" value="' + attr(nv(prefill[f.key])) + '" placeholder="留空不改"></label>';
    });
    h += '</div>';
    h += '<div class="row" style="margin-top:12px">';
    h += '<button class="btn primary" style="flex:1" data-action="body-save">保存记录</button>';
    if (ui.bodyPrefill) h += '<button class="btn ghost small" data-action="body-cancel">取消</button>';
    h += '</div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn ghost small" data-action="body-prefill-last">填入最近一次数据</button></div>';
    h += '</section>';

    /* 趋势图 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>趋势</h2></div>';
    h += '<div class="metric-tabs">';
    Core.BODY_FIELDS.forEach(function (f) {
      h += '<button class="chip' + (f.key === metric ? ' active' : '') + '" data-action="body-metric" data-key="' + f.key + '">' + esc(f.label) + '</button>';
    });
    h += '</div>';
    if (latest) {
      h += '<div class="chart-foot"><span class="big-val">' + Core.trimNum(latest.value) + '</span><span class="muted small">' + esc(field.unit) + ' · ' + esc(Core.shortDate(latest.date)) + '</span>';
      if (delta !== null) {
        h += '<span class="delta ' + deltaClass + '">' + (delta > 0 ? '+' : '') + Core.trimNum(delta) + ' 较上次</span>';
      }
      h += '</div>';
    }
    h += '<div id="body-chart"></div>';
    h += '</section>';

    /* 历史记录 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>历史记录</h2><span class="badge dim">' + state.body.length + ' 条</span></div>';
    if (!state.body.length) {
      h += emptyBlock('📏', '还没有身体记录');
    } else {
      h += '<div class="rec-list">';
      state.body.slice().reverse().forEach(function (r) {
        var parts = [];
        Core.BODY_FIELDS.forEach(function (f) {
          if (typeof r[f.key] === 'number') parts.push(f.label.replace('围', '') + ' ' + Core.trimNum(r[f.key]));
        });
        h += '<div class="rec" data-date="' + attr(r.date) + '">';
        h += '<div class="rec-date">' + esc(Core.shortDate(r.date)) + '</div>';
        h += '<div class="rec-main">' + esc(parts.join(' · ')) + '</div>';
        h += '<div class="rec-actions">';
        h += '<button class="btn small ghost" data-action="body-edit" data-date="' + attr(r.date) + '">改</button>';
        h += '<button class="btn small ghost" data-action="body-del" data-date="' + attr(r.date) + '">✕</button>';
        h += '</div>';
        h += '</div>';
      });
      h += '</div>';
    }
    h += '</section>';

    return {
      html: h,
      hasBar: false,
      meta: '身体记录',
      after: function (root) {
        FitChart.line(root.querySelector('#body-chart'), { points: series, unit: field.unit, height: 200 });
      }
    };
  }

  /* =========================================================
   * 历史统计
   * ======================================================= */
  function historyView(state, ui) {
    var t = Core.todayStr();
    var st = Core.stats(state.history, t);
    var target = state.settings.weeklyTarget || 5;
    var pct = Math.min(100, Math.round(st.week / target * 100));

    var names = Core.exerciseNames(state.history);
    if (ui.histExercise && names.indexOf(ui.histExercise) < 0) ui.histExercise = null;
    if (!ui.histExercise && names.length) ui.histExercise = names[0];
    var exName = ui.histExercise;
    var metric = ui.histMetric || 'maxWeight';
    var progress = exName ? Core.exerciseProgress(state.history, exName) : [];
    var metricUnit = metric === 'maxWeight' ? 'kg' : metric === 'volume' ? 'kg' : metric === 'reps' ? '次' : '组';
    var chartPoints = progress.map(function (p) {
      return { date: p.date, value: metric === 'maxWeight' ? p.maxWeight : metric === 'volume' ? p.volume : metric === 'reps' ? p.reps : p.sets };
    }).filter(function (p) { return p.value != null && isFinite(p.value); });

    var bodyMetric = ui.histBodyMetric || 'weight';
    var bodyField = Core.BODY_FIELDS.filter(function (f) { return f.key === bodyMetric; })[0] || Core.BODY_FIELDS[0];
    var bodyPoints = Core.bodySeries(state.body, bodyMetric);

    var h = '';
    h += '<div class="stat-grid">';
    h += '<div class="stat target"><div class="stat-num">' + st.week + '</div><div class="stat-unit">本周 / 目标 ' + target + '</div></div>';
    h += '<div class="stat"><div class="stat-num">' + st.month + '</div><div class="stat-unit">本月训练</div></div>';
    h += '<div class="stat"><div class="stat-num">' + st.total + '</div><div class="stat-unit">累计训练</div></div>';
    h += '</div>';
    h += '<section class="card" style="padding:12px 14px">';
    h += '<div class="progress-line" style="margin-top:0"><div class="bar"><i style="width:' + pct + '%"></i></div><span class="small muted">本周 ' + st.weekSets + ' 组</span></div>';
    h += '</section>';

    /* 训练记录 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>训练记录</h2><span class="badge dim">' + state.history.length + ' 次</span></div>';
    if (!state.history.length) {
      h += emptyBlock('🏋️', '还没有训练记录，去首页开始第一次训练');
    } else {
      state.history.slice(0, 40).forEach(function (w) {
        var open = !!ui.expanded[w.id];
        h += '<div class="workout" data-id="' + attr(w.id) + '">';
        h += '<div class="workout-head">';
        h += '<div class="workout-date">' + esc(Core.shortDate(w.date)) + '<br><span class="tiny">' + esc(Core.weekdayCN(w.date)) + '</span></div>';
        h += '<div class="workout-title">' + esc(w.splitName) + ' <span class="badge dim">' + (w.totalSets || 0) + ' 组</span></div>';
        h += '<button class="expand-btn" data-action="toggle-workout" data-id="' + attr(w.id) + '">' + (open ? '收起 ▴' : '明细 ▾') + '</button>';
        h += '</div>';
        if (open) {
          h += '<div class="workout-detail">';
          (w.entries || []).forEach(function (e) {
            if (!e.logs || !e.logs.length) return;
            var ws = e.logs.map(function (l) { return (l.weight == null ? '自重' : Core.trimNum(l.weight)) + '×' + l.reps; });
            var uniq = ws.filter(function (v, i) { return ws.indexOf(v) === i; });
            h += '<div><span class="n">' + esc(e.name) + ' <span class="tiny muted">' + esc(sourceLabel(e.source)) + '</span></span>';
            h += '<span class="v">' + esc(uniq.join(' / ')) + ' kg</span></div>';
          });
          h += '<div class="row" style="margin-top:8px"><button class="btn small danger" data-action="del-workout" data-id="' + attr(w.id) + '">删除这次记录</button></div>';
          h += '</div>';
        }
        h += '</div>';
      });
      h += '</section>';
    }

    /* 动作进步 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>动作进步</h2></div>';
    if (!names.length) {
      h += emptyBlock('📈', '完成训练后这里会显示每个动作的变化');
    } else {
      h += '<label class="field" style="margin-bottom:10px"><span>选择动作</span><select id="hist-exercise" data-action="hist-exercise">';
      names.forEach(function (n) { h += '<option value="' + attr(n) + '"' + selected(n, exName) + '>' + esc(n) + '</option>'; });
      h += '</select></label>';
      h += '<div class="metric-tabs">';
      [['maxWeight', '最大重量'], ['volume', '总容量'], ['reps', '最大次数'], ['sets', '组数']].forEach(function (m) {
        h += '<button class="chip' + (m[0] === metric ? ' active' : '') + '" data-action="hist-metric" data-key="' + m[0] + '">' + m[1] + '</button>';
      });
      h += '</div>';
      h += '<div id="ex-chart"></div>';
      var recent = progress.slice(-5).reverse();
      if (recent.length) {
        h += '<div class="rec-list" style="margin-top:6px">';
        recent.forEach(function (p) {
          h += '<div class="rec"><div class="rec-date">' + esc(Core.shortDate(p.date)) + '</div>';
          h += '<div class="rec-main">' + esc(p.splitName || '') + ' · ' + p.sets + ' 组</div>';
          h += '<div class="rec-main" style="text-align:right">' + (p.maxWeight != null ? Core.trimNum(p.maxWeight) + ' kg' : '自重') + ' · ' + (p.reps || '—') + ' 次</div></div>';
        });
        h += '</div>';
      }
    }
    h += '</section>';

    /* 身体趋势 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>体重 / 围度趋势</h2></div>';
    h += '<div class="metric-tabs">';
    Core.BODY_FIELDS.forEach(function (f) {
      h += '<button class="chip' + (f.key === bodyMetric ? ' active' : '') + '" data-action="hist-body-metric" data-key="' + f.key + '">' + esc(f.label) + '</button>';
    });
    h += '</div>';
    h += '<div id="hist-body-chart"></div>';
    h += '</section>';

    return {
      html: h,
      hasBar: false,
      meta: '历史统计',
      after: function (root) {
        if (exName) FitChart.line(root.querySelector('#ex-chart'), { points: chartPoints, unit: metricUnit, height: 200, emptyText: '这个指标还没有数据，换个指标看看' });
        FitChart.line(root.querySelector('#hist-body-chart'), { points: bodyPoints, unit: bodyField.unit, height: 180 });
      }
    };
  }

  /* =========================================================
   * 设置 / 备份
   * ======================================================= */
  function settingsView(state, ui) {
    var t = Core.todayStr();
    var s = state.settings;
    var isRest = state.restDays.indexOf(t) >= 0;
    var size = Math.round(Store.sizeBytes() / 1024);
    var lastBackup = state.meta.lastBackupAt ? state.meta.lastBackupAt.slice(0, 10) : '从未备份';
    var nextKey = Core.nextSplitKey(s.lastSplit);

    var h = '';
    /* 基础 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>基础设置</h2></div>';
    h += '<div class="set-block">';
    h += '<div class="set-line"><div><div class="label">身高</div><div class="desc">设置一次，用于参考</div></div>';
    h += '<input id="set-height" type="number" inputmode="decimal" step="0.5" value="' + attr(nv(s.heightCm)) + '" placeholder="cm"></div>';
    h += '<div class="set-line"><div><div class="label">每周目标训练</div><div class="desc">用于首页和历史的完成度</div></div>';
    h += '<input id="set-target" type="number" inputmode="numeric" min="1" max="7" value="' + s.weeklyTarget + '"></div>';
    h += '<div class="set-line"><div><div class="label">开练时重量</div><div class="desc">没有历史记录时用计划默认值</div></div>';
    h += '<select id="set-policy" style="width:150px">';
    h += '<option value="last"' + selected('last', s.weightPolicy) + '>沿用上次</option>';
    h += '<option value="plan"' + selected('plan', s.weightPolicy) + '>用计划默认</option>';
    h += '</select></div>';
    h += '<div class="set-line"><div><div class="label">重量单位</div><div class="desc">记录与导出统一为 kg</div></div><span class="badge">kg</span></div>';
    h += '<button class="btn primary" data-action="settings-save">保存设置</button>';
    h += '</div>';
    h += '</section>';

    /* 轮换 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>三分化轮换</h2><span class="badge">' + esc(Core.splitOrderText()) + '</span></div>';
    h += '<div class="kv"><span>上次完成</span><b>' + (s.lastSplit ? esc(Core.splitName(s.lastSplit)) : '还没有记录') + '</b></div>';
    h += '<div class="kv"><span>下一个训练日</span><b>' + esc(Core.splitName(nextKey)) + '</b></div>';
    h += '<p class="hint" style="margin-top:8px">只有「结束训练」才会推进轮换；标记休息日不会。</p>';
    h += '<div class="row wrap" style="margin-top:12px">';
    h += '<select id="set-lastsplit" style="width:auto;min-width:130px">';
    h += '<option value=""' + selected('', s.lastSplit || '') + '>未开始</option>';
    Core.SPLITS.forEach(function (sp) { h += '<option value="' + attr(sp.key) + '"' + selected(sp.key, s.lastSplit || '') + '>上次是' + esc(sp.name) + '</option>'; });
    h += '</select>';
    h += '<button class="btn small ghost" data-action="rotation-save">更新轮换</button>';
    h += '</div>';
    h += '</section>';

    /* 休息日 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>休息日</h2><span class="muted small">每周练 5 休 2，休息日不固定</span></div>';
    h += '<button class="btn ' + (isRest ? 'ghost' : 'primary') + ' block" data-action="' + (isRest ? 'unmark-rest' : 'mark-rest') + '">' + (isRest ? '今天已休息 · 取消标记' : '把今天标记为休息日') + '</button>';
    if (state.restDays.length) {
      var recent = state.restDays.slice(-5).reverse();
      h += '<div class="rec-list" style="margin-top:10px">';
      recent.forEach(function (d) {
        h += '<div class="rec"><div class="rec-date">' + esc(Core.shortDate(d)) + '</div><div class="rec-main">休息日' + (d === t ? '（今天）' : '') + '</div>';
        h += '<button class="btn small ghost" data-action="rest-del" data-date="' + attr(d) + '">✕</button></div>';
      });
      h += '</div>';
    }
    h += '</section>';

    /* 备份 */
    h += '<section class="card">';
    h += '<div class="card-head"><h2>备份与恢复</h2></div>';
    h += '<div class="kv"><span>数据大小</span><b>' + size + ' KB</b></div>';
    h += '<div class="kv"><span>上次导出</span><b>' + esc(lastBackup) + '</b></div>';
    h += '<p class="hint" style="margin:8px 0 12px">数据只存在这台手机的浏览器里。清理浏览器数据会丢失，建议每周导出一次备份。</p>';
    h += '<div class="set-block">';
    h += '<button class="btn primary block" data-action="export-json">导出 JSON 备份（推荐）</button>';
    h += '<div class="row"><button class="btn ghost small" style="flex:1" data-action="export-csv-body">导出身体 CSV</button>';
    h += '<button class="btn ghost small" style="flex:1" data-action="export-csv-workout">导出训练 CSV</button></div>';
    h += '<label class="btn ghost block" style="position:relative;overflow:hidden">导入 JSON 恢复<input id="import-file" type="file" accept="application/json,.json" style="position:absolute;inset:0;opacity:0;cursor:pointer;min-height:0"></label>';
    h += '</div>';
    h += '</section>';

    /* 危险区 */
    h += '<section class="card danger-zone">';
    h += '<div class="card-head"><h2>清空数据</h2></div>';
    h += '<p class="hint">会删除计划、训练历史、身体记录和设置，无法撤销。建议先导出备份。</p>';
    h += '<button class="btn danger block" style="margin-top:10px" data-action="clear-all">清空全部数据</button>';
    h += '</section>';

    h += '<p class="hint" style="text-align:center;padding:6px 0 10px">fitlog v1 · 纯本地 · 不联网 · 无账号</p>';

    return { html: h, hasBar: false, meta: '设置' };
  }

  global.FitViews = {
    today: todayView,
    plan: planView,
    body: bodyView,
    history: historyView,
    settings: settingsView
  };
})(typeof window !== 'undefined' ? window : globalThis);
