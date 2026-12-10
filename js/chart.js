/*! fitlog · chart.js —— 轻量 SVG 折线图（无第三方库） */
(function (global) {
  'use strict';

  var Core = global.FitCore;
  var COLORS = { line: '#4ade80', area: '#4ade80' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtValue(v) {
    if (v == null || !isFinite(v)) return '—';
    var n = Math.round(v * 10) / 10;
    return String(n);
  }

  /* 生成“好看”的刻度 */
  function makeTicks(min, max, count) {
    count = count || 4;
    if (min === max) { min = min - 1; max = max + 1; }
    var span = max - min;
    var step = Math.pow(10, Math.floor(Math.log10(span / count)));
    var err = span / count / step;
    if (err >= 7.5) step *= 10;
    else if (err >= 3) step *= 5;
    else if (err >= 1.5) step *= 2;
    var start = Math.floor(min / step) * step;
    var end = Math.ceil(max / step) * step;
    var out = [];
    for (var v = start; v <= end + step * 1e-6; v += step) out.push(Math.round(v * 1000) / 1000);
    return { ticks: out, min: start, max: end };
  }

  /**
   * 在 host 中渲染折线图
   * opts: { points:[{date,value}], unit, height, decimals }
   */
  function line(host, opts) {
    if (!host) return;
    opts = opts || {};
    var points = (opts.points || []).filter(function (p) {
      return p && isFinite(p.value) && Core.isValidDateStr(p.date);
    });

    if (!points.length) {
      host.innerHTML = '<div class="chart-empty">' + esc(opts.emptyText || '还没有数据，记录几次就能看到趋势了') + '</div>';
      return;
    }

    var width = Math.max(260, Math.round(host.clientWidth || 320));
    var height = opts.height || 210;
    var pad = { l: 40, r: 14, t: 26, b: 26 };
    var plotW = width - pad.l - pad.r;
    var plotH = height - pad.t - pad.b;

    var values = points.map(function (p) { return p.value; });
    var vmin = Math.min.apply(null, values);
    var vmax = Math.max.apply(null, values);
    var domain = makeTicks(vmin, vmax, 4);
    var yScale = function (v) {
      return pad.t + plotH - ((v - domain.min) / (domain.max - domain.min || 1)) * plotH;
    };

    var times = points.map(function (p) { return Core.parseDate(p.date).getTime(); });
    var tmin = Math.min.apply(null, times);
    var tmax = Math.max.apply(null, times);
    if (tmin === tmax) { tmin -= 43200000; tmax += 43200000; }
    var xScale = function (t) {
      return pad.l + ((t - tmin) / (tmax - tmin || 1)) * plotW;
    };

    var parts = [];
    parts.push('<svg class="chart" viewBox="0 0 ' + width + ' ' + height + '" width="100%" height="' + height + '" role="img" aria-label="趋势图">');
    parts.push('<defs><linearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + COLORS.area + '" stop-opacity="0.32"/>' +
      '<stop offset="100%" stop-color="' + COLORS.area + '" stop-opacity="0"/></linearGradient></defs>');

    // 横向网格 + y 轴刻度
    domain.ticks.forEach(function (t) {
      var y = yScale(t);
      parts.push('<line x1="' + pad.l + '" y1="' + y + '" x2="' + (width - pad.r) + '" y2="' + y + '" stroke="#232e3d" stroke-width="1"/>');
      parts.push('<text x="' + (pad.l - 8) + '" y="' + (y + 4) + '" text-anchor="end" class="chart-tick">' + esc(fmtValue(t)) + '</text>');
    });

    // 折线与面积
    var coords = points.map(function (p, i) { return { x: xScale(times[i]), y: yScale(p.value), p: p }; });
    var linePath = coords.map(function (c, i) { return (i ? 'L' : 'M') + c.x.toFixed(1) + ' ' + c.y.toFixed(1); }).join(' ');
    parts.push('<path d="' + linePath + ' L' + coords[coords.length - 1].x.toFixed(1) + ' ' + (pad.t + plotH) +
      ' L' + coords[0].x.toFixed(1) + ' ' + (pad.t + plotH) + ' Z" fill="url(#chartFill)"/>');
    parts.push('<path d="' + linePath + '" fill="none" stroke="' + COLORS.line + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>');

    // 数据点
    coords.forEach(function (c, i) {
      var last = i === coords.length - 1;
      parts.push('<circle cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="' + (last ? 4.5 : 3) +
        '" fill="' + (last ? COLORS.line : '#0b0e14') + '" stroke="' + COLORS.line + '" stroke-width="2"/>');
    });

    // 最后一个点的数值
    var lastC = coords[coords.length - 1];
    var anchor = lastC.x > width - 50 ? 'end' : 'middle';
    parts.push('<text x="' + lastC.x.toFixed(1) + '" y="' + Math.max(12, lastC.y - 10) + '" text-anchor="' + anchor +
      '" class="chart-last">' + esc(fmtValue(lastC.p.value)) + '</text>');

    // x 轴日期
    var xLabels = [];
    if (points.length === 1) xLabels = [0];
    else xLabels = [0, points.length - 1];
    if (points.length > 3) xLabels.splice(1, 0, Math.floor((points.length - 1) / 2));
    xLabels.forEach(function (idx, k) {
      var anchorX = k === 0 ? 'start' : (k === xLabels.length - 1 ? 'end' : 'middle');
      parts.push('<text x="' + coords[idx].x.toFixed(1) + '" y="' + (height - 6) + '" text-anchor="' + anchorX +
        '" class="chart-tick">' + esc(Core.shortDate(points[idx].date)) + '</text>');
    });

    if (opts.unit) {
      parts.push('<text x="2" y="12" class="chart-unit">' + esc(opts.unit) + '</text>');
    }
    parts.push('</svg>');
    host.innerHTML = parts.join('');
  }

  global.FitChart = { line: line };
})(typeof window !== 'undefined' ? window : globalThis);
