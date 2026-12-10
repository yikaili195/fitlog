/*!
 * fitlog · core.js —— 纯逻辑层（无 DOM 依赖，可在浏览器 / Node 中运行）
 * 计划解析、三分化轮换、训练会话、身体记录、统计
 */
(function (root, factory) {
  var Core = factory();
  if (typeof module === 'object' && module.exports) module.exports = Core;
  if (root) root.FitCore = Core;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------- 日期 ---------- */
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayStr(now) { return fmtDate(now ? new Date(now) : new Date()); }
  function parseDate(s) {
    var p = String(s || '').split('-').map(Number);
    return new Date(p[0] || 1970, (p[1] || 1) - 1, p[2] || 1);
  }
  function addDays(s, n) {
    var d = parseDate(s);
    d.setDate(d.getDate() + Number(n || 0));
    return fmtDate(d);
  }
  function weekdayCN(s) { return WEEKDAYS[parseDate(s).getDay()]; }
  function startOfWeek(s) {
    var d = parseDate(s);
    var shift = (d.getDay() + 6) % 7; // 周一为一周起点
    d.setDate(d.getDate() - shift);
    return fmtDate(d);
  }
  function monthKey(s) { return String(s || '').slice(0, 7); }
  function shortDate(s) {
    var d = parseDate(s);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }
  function isValidDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var d = parseDate(s);
    return fmtDate(d) === s;
  }

  /* ---------- 杂项 ---------- */
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }
  function clampInt(v, min, max, dflt) {
    var n = parseInt(v, 10);
    if (!isFinite(n)) return dflt;
    return Math.min(max, Math.max(min, n));
  }
  function numOrNull(v) {
    if (v === '' || v === null || v === undefined) return null;
    var n = Number(v);
    if (!isFinite(n) || n < 0) return null;
    return Math.round(n * 10) / 10;
  }
  function trimNum(n) {
    if (n === null || n === undefined || n === '') return '';
    var v = Math.round(Number(n) * 10) / 10;
    return Number.isInteger(v) ? String(v) : String(v);
  }
  function addNote(a, b) { return [a, b].filter(Boolean).join(' ').trim().slice(0, 60); }

  /* ---------- 常量 ---------- */
  var SPLITS = [
    { key: 'chest', name: '胸' },
    { key: 'back', name: '背' },
    { key: 'shoulders', name: '肩' }
  ];
  var EXTRA_GROUPS = [
    { key: 'abs', name: '腹部' },
    { key: 'legs', name: '腿部' }
  ];
  var BODY_FIELDS = [
    { key: 'weight', label: '体重', unit: 'kg' },
    { key: 'chest', label: '胸围', unit: 'cm' },
    { key: 'waist', label: '腰围', unit: 'cm' },
    { key: 'hip', label: '臀围', unit: 'cm' },
    { key: 'arm', label: '臂围', unit: 'cm' },
    { key: 'leg', label: '腿围', unit: 'cm' }
  ];
  var DEFAULT_PLAN_TEXT = {
    chest: '卧推 4x8 60kg\n上斜哑铃卧推 3x10 20kg\n绳索夹胸 3x12 15kg\n双杠臂屈伸 3x8',
    back: '引体向上 4x8\n高位下拉 4x10 50kg\n杠铃划船 3x10 50kg\n坐姿划船 3x12 45kg',
    shoulders: '坐姿推举 4x8 30kg\n侧平举 3x15 8kg\n面拉 3x15 20kg\n耸肩 3x12 40kg',
    abs: '卷腹 3x20\n平板支撑 3x60秒\n悬垂举腿 3x12',
    legs: '深蹲 4x10 60kg\n腿举 3x12 100kg\n站姿提踵 3x15 40kg'
  };

  function splitName(key) {
    for (var i = 0; i < SPLITS.length; i++) if (SPLITS[i].key === key) return SPLITS[i].name;
    return key || '';
  }
  function nextSplitKey(lastSplit) {
    var keys = SPLITS.map(function (s) { return s.key; });
    if (!lastSplit) return keys[0];
    var i = keys.indexOf(lastSplit);
    return keys[(i + 1) % keys.length];
  }
  function splitOrderText() {
    return SPLITS.map(function (s) { return s.name; }).join(' → ');
  }

  /* ---------- 动作 ---------- */
  function ensureExercise(ex) {
    ex = ex || {};
    var name = String(ex.name || '').trim() || '未命名动作';
    return {
      id: ex.id || uid('ex'),
      name: name.slice(0, 40),
      sets: clampInt(ex.sets, 1, 20, 3),
      reps: clampInt(ex.reps, 1, 500, 10),
      repsUnit: ex.repsUnit === '秒' ? '秒' : '次',
      weight: numOrNull(ex.weight),
      note: String(ex.note || '').slice(0, 60)
    };
  }

  function formatExercise(ex) {
    var unit = ex.repsUnit === '秒' ? '秒' : '';
    return ex.name + ' ' + ex.sets + '×' + ex.reps + unit + (ex.weight != null ? ' ' + trimNum(ex.weight) + ' kg' : '');
  }
  function planTextFromExercises(list) {
    return (list || []).map(formatExercise).join('\n');
  }

  /* ---------- 文字行解析：卧推 4x8 60kg ---------- */
  var SET_RE = /(\d+)\s*(?:组)?\s*[xX×*✕]\s*(\d+)\s*(秒|次|个|下)?/;
  var WEIGHT_RE = /(\d+(?:\.\d+)?)\s*(kg|公斤|千克|斤|lb|磅)/i;

  function parseLine(raw) {
    var line = String(raw == null ? '' : raw).trim().replace(/^[\s\-–—·•*#>]+/, '').trim();
    if (!line) return null;

    var m = SET_RE.exec(line);
    if (!m) {
      return {
        exercise: ensureExercise({ name: line, sets: 3, reps: 10 }),
        warning: '没识别到「组数×次数」，先按 3×10 记下：' + line
      };
    }

    var warnings = [];
    var sets = clampInt(m[1], 1, 20, 3);
    var reps = clampInt(m[2], 1, 500, 10);
    var repsUnit = m[3] === '秒' ? '秒' : '次';
    var weight = null;
    var note = '';

    // 去掉“4x8”这段，剩下的文本再抽重量与备注
    var rest = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();

    var wm = WEIGHT_RE.exec(rest);
    if (wm) {
      weight = numOrNull(wm[1]);
      var u = wm[2].toLowerCase();
      if (u === '斤') { note = addNote(note, '斤'); warnings.push('单位「斤」按数字原样记录，请留意'); }
      else if (u === 'lb' || u === '磅') { note = addNote(note, 'lb'); }
      rest = (rest.slice(0, wm.index) + ' ' + rest.slice(wm.index + wm[0].length)).replace(/\s+/g, ' ').trim();
    } else {
      // 结尾没有单位的数字：卧推 4x8 60
      var tm = /(?:^|\s)(\d+(?:\.\d+)?)$/.exec(rest);
      if (tm) {
        var head = rest.slice(0, tm.index).trim();
        if (head) { weight = numOrNull(tm[1]); rest = head; }
      }
    }

    // 结尾括号内容当备注：卧推 4x8 60kg（慢速）
    var pm = /[（(]\s*([^（()）]{1,30})\s*[)）]\s*$/.exec(rest);
    if (pm) { note = addNote(note, pm[1].trim()); rest = rest.slice(0, pm.index).trim(); }

    rest = rest.replace(/^[,，、;；:：\s]+|[,，、;；:：\s]+$/g, '').trim();
    if (!rest) {
      warnings.push('没解析出动作名，请手动补上');
      rest = '未命名动作';
    }

    return {
      exercise: ensureExercise({ name: rest, sets: sets, reps: reps, repsUnit: repsUnit, weight: weight, note: note }),
      warning: warnings.length ? warnings.join('；') : null
    };
  }

  function parsePlanText(text) {
    var out = { exercises: [], warnings: [] };
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line, i) {
      var r = parseLine(line);
      if (!r) return;
      out.exercises.push(r.exercise);
      if (r.warning) out.warnings.push('第 ' + (i + 1) + ' 行：' + r.warning);
    });
    return out;
  }

  /* ---------- 默认数据 ---------- */
  function defaultState() {
    var plans = {};
    SPLITS.forEach(function (s) {
      var text = DEFAULT_PLAN_TEXT[s.key];
      plans[s.key] = { key: s.key, name: s.name, text: text, exercises: parsePlanText(text).exercises };
    });
    var extras = {};
    EXTRA_GROUPS.forEach(function (g) {
      var text = DEFAULT_PLAN_TEXT[g.key];
      extras[g.key] = { key: g.key, name: g.name, text: text, exercises: parsePlanText(text).exercises };
    });
    return {
      version: 1,
      settings: {
        heightCm: null,
        weightUnit: 'kg',
        weeklyTarget: 5,
        weightPolicy: 'last',
        lastSplit: null,
        createdAt: new Date().toISOString()
      },
      plans: plans,
      extras: extras,
      session: null,
      history: [],
      body: [],
      restDays: [],
      meta: { lastBackupAt: null }
    };
  }

  function normalizeEntries(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (e) {
      e = e || {};
      var logs = Array.isArray(e.logs) ? e.logs.filter(function (l) {
        return l && (l.weight == null || l.weight === '' || isFinite(Number(l.weight)));
      }).map(function (l) {
        // weight 为 null 表示自重动作，不算错误
        return { weight: (l.weight == null || l.weight === '') ? null : numOrNull(l.weight), reps: clampInt(l.reps, 1, 500, 1), at: l.at || null };
      }) : [];
      return {
        id: e.id || uid('entry'),
        source: e.source === 'abs' || e.source === 'legs' ? e.source : 'plan',
        name: String(e.name || '未命名动作').slice(0, 40),
        targetSets: clampInt(e.targetSets, 1, 20, 3),
        targetReps: clampInt(e.targetReps, 1, 500, 10),
        repsUnit: e.repsUnit === '秒' ? '秒' : '次',
        weight: numOrNull(e.weight),
        note: String(e.note || '').slice(0, 60),
        logs: logs
      };
    });
  }

  function normalizeState(raw) {
    var base = defaultState();
    var src = (raw && typeof raw === 'object') ? raw : {};
    var st = {
      version: 1,
      settings: Object.assign({}, base.settings, src.settings || {}),
      plans: {},
      extras: {},
      session: null,
      history: [],
      body: [],
      restDays: [],
      meta: Object.assign({}, base.meta, src.meta || {})
    };

    st.settings.heightCm = numOrNull(st.settings.heightCm);
    if (st.settings.heightCm && (st.settings.heightCm < 80 || st.settings.heightCm > 260)) st.settings.heightCm = null;
    st.settings.weeklyTarget = clampInt(st.settings.weeklyTarget, 1, 7, 5);
    st.settings.weightPolicy = st.settings.weightPolicy === 'plan' ? 'plan' : 'last';
    st.settings.weightUnit = st.settings.weightUnit === 'lb' ? 'lb' : 'kg';
    var splitKeys = SPLITS.map(function (s) { return s.key; });
    if (splitKeys.indexOf(st.settings.lastSplit) < 0) st.settings.lastSplit = null;

    SPLITS.forEach(function (def) {
      var p = (src.plans && src.plans[def.key]) || {};
      var exercises = Array.isArray(p.exercises)
        ? p.exercises.map(ensureExercise)
        : parsePlanText(p.text || base.plans[def.key].text).exercises;
      st.plans[def.key] = {
        key: def.key, name: def.name,
        text: typeof p.text === 'string' && p.text.trim() ? p.text : planTextFromExercises(exercises),
        exercises: exercises
      };
    });
    EXTRA_GROUPS.forEach(function (def) {
      var g = (src.extras && src.extras[def.key]) || {};
      var exercises = Array.isArray(g.exercises)
        ? g.exercises.map(ensureExercise)
        : parsePlanText(g.text || base.extras[def.key].text).exercises;
      st.extras[def.key] = {
        key: def.key, name: def.name,
        text: typeof g.text === 'string' && g.text.trim() ? g.text : planTextFromExercises(exercises),
        exercises: exercises
      };
    });

    st.history = Array.isArray(src.history) ? src.history.map(function (h) {
      if (!h || !isValidDateStr(h.date)) return null;
      var entries = normalizeEntries(h.entries);
      var planned = entries.reduce(function (s, e) { return s + e.targetSets; }, 0);
      var done = entries.reduce(function (s, e) { return s + e.logs.length; }, 0);
      return {
        id: h.id || uid('session'),
        date: h.date,
        splitKey: splitKeys.indexOf(h.splitKey) >= 0 ? h.splitKey : 'chest',
        splitName: h.splitName || splitName(h.splitKey),
        startedAt: h.startedAt || null,
        finishedAt: h.finishedAt || null,
        plannedSets: h.plannedSets || planned,
        totalSets: h.totalSets || done,
        finished: h.finished !== false,
        entries: entries
      };
    }).filter(Boolean) : [];
    st.history.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });

    st.body = Array.isArray(src.body) ? src.body.filter(function (r) {
      return r && isValidDateStr(r.date);
    }).map(function (r) {
      var rec = { date: r.date };
      BODY_FIELDS.forEach(function (f) { var v = numOrNull(r[f.key]); if (v != null && v > 0) rec[f.key] = v; });
      return rec;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }) : [];

    st.restDays = Array.isArray(src.restDays)
      ? Array.from(new Set(src.restDays.filter(isValidDateStr))).sort()
      : [];

    if (src.session && src.session.entries) {
      var se = normalizeEntries(src.session.entries);
      st.session = {
        id: src.session.id || uid('session'),
        date: isValidDateStr(src.session.date) ? src.session.date : todayStr(),
        splitKey: splitKeys.indexOf(src.session.splitKey) >= 0 ? src.session.splitKey : 'chest',
        splitName: src.session.splitName || splitName(src.session.splitKey),
        startedAt: src.session.startedAt || new Date().toISOString(),
        entries: se
      };
    }
    return st;
  }

  /* ---------- 训练会话 ---------- */
  function lastUsedWeight(history, name) {
    var list = (history || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    for (var i = 0; i < list.length; i++) {
      var entries = list[i].entries || [];
      for (var j = 0; j < entries.length; j++) {
        var e = entries[j];
        if (e.name !== name) continue;
        for (var k = (e.logs || []).length - 1; k >= 0; k--) {
          if (e.logs[k].weight != null) return e.logs[k].weight;
        }
        if (e.weight != null) return e.weight;
      }
    }
    return null;
  }

  function buildSession(state, splitKey, date, policy) {
    var plan = state.plans[splitKey] || state.plans.chest;
    var entries = [];
    function push(ex, source) {
      var weight = ex.weight;
      if (policy !== 'plan') {
        var last = lastUsedWeight(state.history, ex.name);
        if (last != null) weight = last;
      }
      entries.push({
        id: uid('entry'),
        source: source,
        name: ex.name,
        targetSets: ex.sets,
        targetReps: ex.reps,
        repsUnit: ex.repsUnit || '次',
        weight: numOrNull(weight),
        note: ex.note || '',
        logs: []
      });
    }
    (plan.exercises || []).forEach(function (ex) { push(ex, 'plan'); });
    EXTRA_GROUPS.forEach(function (g) {
      var group = state.extras[g.key];
      (group && group.exercises ? group.exercises : []).forEach(function (ex) { push(ex, g.key); });
    });
    return {
      id: uid('session'),
      date: date || todayStr(),
      splitKey: splitKey,
      splitName: splitName(splitKey),
      startedAt: new Date().toISOString(),
      entries: entries
    };
  }

  function sessionTotals(session) {
    var planned = 0, done = 0;
    ((session && session.entries) || []).forEach(function (e) {
      planned += e.targetSets || 0;
      done += (e.logs || []).length;
    });
    return { planned: planned, done: done };
  }

  function findEntry(session, id) {
    var entries = (session && session.entries) || [];
    for (var i = 0; i < entries.length; i++) if (entries[i].id === id) return entries[i];
    return null;
  }

  function pushSet(entry, weight, reps) {
    if (!entry) return null;
    var log = {
      weight: numOrNull(weight),
      reps: clampInt(reps, 1, 500, entry.targetReps || 1),
      at: new Date().toISOString()
    };
    entry.logs = entry.logs || [];
    entry.logs.push(log);
    return log;
  }

  function popSet(entry) {
    if (!entry || !entry.logs || !entry.logs.length) return null;
    return entry.logs.pop();
  }

  function toHistoryEntry(session) {
    var totals = sessionTotals(session);
    return {
      id: session.id || uid('session'),
      date: session.date || todayStr(),
      splitKey: session.splitKey,
      splitName: session.splitName || splitName(session.splitKey),
      startedAt: session.startedAt || null,
      finishedAt: new Date().toISOString(),
      plannedSets: totals.planned,
      totalSets: totals.done,
      finished: true,
      entries: (session.entries || []).map(function (e) {
        return {
          id: e.id, source: e.source, name: e.name,
          targetSets: e.targetSets, targetReps: e.targetReps, repsUnit: e.repsUnit,
          weight: e.weight, note: e.note,
          logs: (e.logs || []).map(function (l) { return { weight: l.weight, reps: l.reps, at: l.at }; })
        };
      })
    };
  }

  /* ---------- 身体记录 ---------- */
  function upsertBody(records, date, values) {
    values = values || {};
    var clean = {};
    var invalid = [];
    BODY_FIELDS.forEach(function (f) {
      var raw = values[f.key];
      if (raw === '' || raw === null || raw === undefined) return;
      var n = Number(raw);
      if (!isFinite(n) || n <= 0 || n > 999) { invalid.push(f.label); return; }
      clean[f.key] = Math.round(n * 10) / 10;
    });
    var list = (records || []).map(function (r) { return Object.assign({}, r); });
    if (!Object.keys(clean).length) return { records: list, changed: false, invalid: invalid };
    var idx = list.findIndex(function (r) { return r.date === date; });
    if (idx >= 0) list[idx] = Object.assign({}, list[idx], clean);
    else list.push(Object.assign({ date: date }, clean));
    list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return { records: list, changed: true, invalid: invalid };
  }

  function bodyRecordAt(records, date) {
    return (records || []).filter(function (r) { return r.date === date; })[0] || null;
  }

  function bodySeries(records, field) {
    return (records || [])
      .filter(function (r) { return typeof r[field] === 'number' && r[field] > 0; })
      .map(function (r) { return { date: r.date, value: r[field] }; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  function latestBodyValue(records, field) {
    var series = bodySeries(records, field);
    return series.length ? series[series.length - 1] : null;
  }

  /* ---------- 统计 ---------- */
  function stats(history, today) {
    today = today || todayStr();
    var list = (history || []).filter(function (h) { return h && h.date; });
    var ws = startOfWeek(today);
    var mk = monthKey(today);
    var trained = list.filter(function (h) { return (h.totalSets || 0) > 0; });
    var weekList = trained.filter(function (h) { return h.date >= ws && h.date <= today; });
    var monthList = trained.filter(function (h) { return monthKey(h.date) === mk && h.date <= today; });
    return {
      today: today,
      weekStart: ws,
      week: weekList.length,
      month: monthList.length,
      total: trained.length,
      totalSets: trained.reduce(function (s, h) { return s + (h.totalSets || 0); }, 0),
      weekSets: weekList.reduce(function (s, h) { return s + (h.totalSets || 0); }, 0),
      monthSets: monthList.reduce(function (s, h) { return s + (h.totalSets || 0); }, 0)
    };
  }

  function exerciseNames(history) {
    var map = Object.create(null);
    (history || []).forEach(function (h) {
      (h.entries || []).forEach(function (e) {
        if (!e.logs || !e.logs.length) return;
        map[e.name] = (map[e.name] || 0) + 1;
      });
    });
    return Object.keys(map).sort(function (a, b) { return map[b] - map[a] || a.localeCompare(b, 'zh'); });
  }

  function exerciseProgress(history, name) {
    var points = [];
    (history || []).forEach(function (h) {
      (h.entries || []).forEach(function (e) {
        if (e.name !== name || !e.logs || !e.logs.length) return;
        var weights = e.logs.map(function (l) { return Number(l.weight); }).filter(function (w) { return isFinite(w) && w > 0; });
        var volume = e.logs.reduce(function (s, l) { return s + (Number(l.weight) || 0) * (Number(l.reps) || 0); }, 0);
        var bestSet = e.logs.reduce(function (best, l) {
          if (!best) return l;
          return (Number(l.weight) || 0) > (Number(best.weight) || 0) ? l : best;
        }, null);
        points.push({
          date: h.date,
          splitName: h.splitName,
          maxWeight: weights.length ? Math.max.apply(null, weights) : null,
          volume: Math.round(volume),
          sets: e.logs.length,
          reps: bestSet ? bestSet.reps : e.targetReps,
          weight: bestSet ? bestSet.weight : e.weight
        });
      });
    });
    points.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return points;
  }

  return {
    /* 日期 */
    WEEKDAYS: WEEKDAYS, pad2: pad2, fmtDate: fmtDate, todayStr: todayStr, parseDate: parseDate,
    addDays: addDays, weekdayCN: weekdayCN, startOfWeek: startOfWeek, monthKey: monthKey,
    shortDate: shortDate, isValidDateStr: isValidDateStr,
    /* 工具 */
    uid: uid, clampInt: clampInt, numOrNull: numOrNull, trimNum: trimNum,
    /* 常量 */
    SPLITS: SPLITS, EXTRA_GROUPS: EXTRA_GROUPS, BODY_FIELDS: BODY_FIELDS, DEFAULT_PLAN_TEXT: DEFAULT_PLAN_TEXT,
    splitName: splitName, nextSplitKey: nextSplitKey, splitOrderText: splitOrderText,
    /* 动作与计划 */
    ensureExercise: ensureExercise, formatExercise: formatExercise, planTextFromExercises: planTextFromExercises,
    parseLine: parseLine, parsePlanText: parsePlanText,
    /* 状态 */
    defaultState: defaultState, normalizeState: normalizeState,
    /* 训练 */
    lastUsedWeight: lastUsedWeight, buildSession: buildSession, sessionTotals: sessionTotals,
    findEntry: findEntry, pushSet: pushSet, popSet: popSet, toHistoryEntry: toHistoryEntry,
    /* 身体 */
    upsertBody: upsertBody, bodyRecordAt: bodyRecordAt, bodySeries: bodySeries, latestBodyValue: latestBodyValue,
    /* 统计 */
    stats: stats, exerciseNames: exerciseNames, exerciseProgress: exerciseProgress
  };
});
