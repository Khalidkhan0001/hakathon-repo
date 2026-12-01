/**
 * Grievance Root-Cause Intelligence — Safe DOM UI Controller
 * Uses explicit DOM construction (textContent / createElementNS) instead of raw HTML string interpolation.
 */
(function () {
  'use strict';

  const Core = window.RootCauseCore;
  if (!Core) {
    throw new Error('RootCauseCore failed to load.');
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = function (id) {
    return document.getElementById(id);
  };

  /**
   * Safe HTML element builder: sets text via textContent and avoids innerHTML/inline style attributes.
   */
  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const key in props) {
        if (!Object.prototype.hasOwnProperty.call(props, key)) continue;
        const val = props[key];
        if (val == null) continue;
        if (key === 'className') {
          node.className = val;
        } else if (key === 'text') {
          node.textContent = String(val);
        } else if (key === 'dataset') {
          for (const dKey in val) {
            if (Object.prototype.hasOwnProperty.call(val, dKey) && val[dKey] != null) {
              node.dataset[dKey] = String(val[dKey]);
            }
          }
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    if (children != null) {
      appendChildren(node, children);
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] != null) {
          node.setAttribute(key, String(attrs[key]));
        }
      }
    }
    if (children != null) {
      appendChildren(node, children);
    }
    return node;
  }

  function appendChildren(parent, children) {
    const list = Array.isArray(children) ? children : [children];
    for (let i = 0; i < list.length; i++) {
      const child = list[i];
      if (child == null || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        parent.appendChild(document.createTextNode(String(child)));
      } else {
        parent.appendChild(child);
      }
    }
  }

  function replaceChildrenSafe(container, children) {
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    appendChildren(container, children);
  }

  // ===== Application State =====
  let allRecords = [];
  let windowDays = 365;
  let repeatWindowDays = Core.DEFAULT_REPEAT_WINDOW_DAYS;
  let wardFilter = 'ALL';
  let deptFilter = 'ALL';
  let effectiveness = {};
  let lastDashboard = null;
  let simSlidersBuilt = false;
  let lastFocusedElement = null;
  let demoIndex = 0;
  let activeSpotTarget = null;
  let drawRafId = 0;

  // ===== Number Tweening & Micro-Visualizations =====
  function tweenNumber(element, target, formatter) {
    const format = formatter || function (v) { return Math.round(v).toLocaleString('en-IN'); };
    const start = Number(element._numVal) || 0;
    element._numVal = target;
    if (REDUCED_MOTION) {
      element.textContent = format(target);
      return;
    }
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - startTime) / 600);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = format(start + (target - start) * eased);
      if (progress < 1) {
        requestAnimationFrame(tick);
      }
    }
    requestAnimationFrame(tick);
  }

  function buildSparkline(values) {
    const maxVal = Math.max(1, Math.max.apply(null, values));
    const points = values.map(function (v, idx) {
      const x = (idx * 80) / (values.length - 1);
      const y = 22 - (v / maxVal) * 20;
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');

    return svgEl('svg', { class: 'sp', viewBox: '0 0 80 24', 'aria-hidden': 'true' }, [
      svgEl('polyline', {
        points: points,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
        'stroke-linejoin': 'round'
      })
    ]);
  }

  function buildSmoothPath(points) {
    if (!points.length) return '';
    let path = 'M' + points[0][0] + ',' + points[0][1];
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const midX = (prev[0] + curr[0]) / 2;
      path += ' C' + midX + ',' + prev[1] + ' ' + midX + ',' + curr[1] + ' ' + curr[0] + ',' + curr[1];
    }
    return path;
  }

  function shortWardName(ward) {
    const match = String(ward).match(/^ward\s*(\d+)$/i);
    return match ? 'W' + match[1] : String(ward).slice(0, 5);
  }

  function buildDeltaBadge(current, previous, invertGood) {
    if (!previous) {
      return el('em', {
        className: 'dl fl',
        text: '—',
        dataset: { tip: 'No previous period to compare' }
      });
    }
    const pct = Math.round(((current - previous) / previous) * 100);
    let tone = 'fl';
    if (pct > 0) tone = invertGood ? 'dn' : 'up';
    if (pct < 0) tone = invertGood ? 'up' : 'dn';
    const arrow = pct > 0 ? '▲' : pct < 0 ? '▼' : '■';
    return el('em', {
      className: 'dl ' + tone,
      text: arrow + ' ' + Math.abs(pct) + '%',
      dataset: { tip: 'Change vs previous period' }
    });
  }

  function heatTierClass(value, maxValue) {
    if (!value) return 'heat-0';
    const ratio = value / Math.max(1, maxValue);
    if (ratio >= 0.75) return 'heat-4';
    if (ratio >= 0.5) return 'heat-3';
    if (ratio >= 0.25) return 'heat-2';
    return 'heat-1';
  }

  // ===== Populate Filter Dropdowns =====
  function syncSelectOptions(selectEl, values, defaultLabel, includeAll) {
    const current = selectEl.value;
    const options = [];
    if (includeAll) {
      options.push(el('option', { value: 'ALL', text: defaultLabel }));
    }
    for (let i = 0; i < values.length; i++) {
      options.push(el('option', { value: values[i], text: values[i] }));
    }
    replaceChildrenSafe(selectEl, options);
    if (values.includes(current) || (includeAll && current === 'ALL')) {
      selectEl.value = current;
    } else if (includeAll) {
      selectEl.value = 'ALL';
    }
  }

  function syncFilters(wards) {
    syncSelectOptions($('wardFilter'), wards, 'All wards', true);
    const depts = Core.CAUSES.map(function (c) { return c.dept; });
    syncSelectOptions($('deptFilter'), depts, 'All departments', true);
    syncSelectOptions($('nw'), wards, '', false);
  }

  // ===== Render Pipeline =====
  function reanalyzeAndDraw() {
    Core.analyzeRecords(allRecords, repeatWindowDays);
    const wards = Array.from(new Set(allRecords.map(function (r) { return r.ward; }))).sort();
    syncFilters(wards);
    wardFilter = $('wardFilter').value || 'ALL';
    deptFilter = $('deptFilter').value || 'ALL';
    drawDashboard();
    renderHealthAndPreview();
  }

  function scheduleWindowDraw() {
    if (drawRafId) return;
    drawRafId = requestAnimationFrame(function () {
      drawRafId = 0;
      drawDashboard();
    });
  }

  function drawDashboard() {
    const dash = Core.computeDashboardStats(allRecords, windowDays, {
      ward: wardFilter,
      dept: deptFilter
    });
    lastDashboard = dash;

    // Hero counters (full dataset)
    tweenNumber($('c1'), dash.full.total);
    tweenNumber($('c2'), dash.full.repeatRate, function (v) { return Math.round(v) + '%'; });
    tweenNumber($('c3'), dash.full.falseClosures);

    renderInsight(dash);
    renderKPIs(dash);
    renderHeatmap(dash);
    renderWardRanking(dash);
    renderTrendChart(dash);
    renderCauseCards(dash);
    renderSimulator(dash);

    // Impact section numbers (best-plan = top 3 causes reduced by 80%)
    tweenNumber($('i1'), dash.window.repeatRate, function (v) { return Math.round(v) + '%'; });
    tweenNumber($('i2'), dash.window.falseClosures);
    const bestAvoided = dash.rankedCauses.slice(0, 3).reduce(function (sum, c) {
      return sum + dash.causeStats[c.id].rep * 0.8;
    }, 0);
    tweenNumber($('i3'), bestAvoided);

    refreshCachedPageHeight();
  }

  function renderInsight(dash) {
    const container = $('insight');
    const winStats = dash.window;

    if (winStats.matchedCount === 0) {
      replaceChildrenSafe(container, [
        el('h3', { text: 'No matching complaints in current view' }),
        el('p', {
          text: 'Widen the time window, clear ward/department filters, or verify that complaints mention the affected service (pipe, road, garbage, power, drain, street light).'
        })
      ]);
      return;
    }

    const items = [];
    const best = dash.bestHotspot;
    if (best && best.count > 0) {
      const causeRep = Math.max(1, dash.causeStats[best.cause.id].rep);
      const share = Math.round((best.count / causeRep) * 100);
      const quarterly = Math.round((best.count / winStats.spanDays) * 90);
      items.push(el('li', null, [
        el('b', { text: best.ward }),
        ' accounts for ' + share + '% of ' + best.cause.name.toLowerCase() +
        ' repeats. Fixing it removes about ' + quarterly + ' complaints per quarter.'
      ]));
    } else {
      items.push(el('li', null, [
        'No repeat clusters detected in this filter view across ' + winStats.total + ' complaints.'
      ]));
    }

    const falsePct = winStats.closedCount
      ? Math.round((winStats.falseClosures / winStats.closedCount) * 100)
      : 0;
    items.push(el('li', {
      text: winStats.falseClosures + ' of ' + winStats.closedCount + ' closed tickets (' + falsePct +
        '%) were followed by the same complaint within ' + repeatWindowDays +
        ' days, showing premature closure.'
    }));

    const worst = dash.rankedCauses[0];
    const worstPct = winStats.repeats
      ? Math.round((dash.causeStats[worst.id].rep / winStats.repeats) * 100)
      : 0;
    items.push(el('li', {
      text: worst.name + ' drives ' + worstPct + '% of repeats in this window and belongs to ' +
        worst.dept + (winStats.daysCount ? ' (overall mean resolution: ' + winStats.avgDays.toFixed(1) + ' days).' : '.')
    }));

    replaceChildrenSafe(container, [
      el('h3', { text: '✨ AI insight' }),
      el('ul', null, items)
    ]);
  }

  function renderKPIs(dash) {
    const w = dash.window;
    const worst = dash.rankedCauses[0];
    const cards = [
      buildKpiCard('📋', 'Complaints in window', String(w.total), buildDeltaBadge(w.total, w.prevTotal, false), dash.sparklines.total),
      buildKpiCard('🔁', 'Repeat rate', Math.round(w.repeatRate) + '%', buildDeltaBadge(w.repeatRate, w.prevRepeatRate, false), dash.sparklines.repeat),
      buildKpiCard('🔓', 'False closures', String(w.falseClosures), buildDeltaBadge(w.falseClosures, w.prevFalseClosures, false), dash.sparklines.reopen),
      buildKpiCard(
        '⏱️',
        'Mean resolution time',
        w.daysCount ? w.avgDays.toFixed(1) + ' d' : '—',
        el('em', {
          className: 'dl ' + (w.slaBreachCount > 0 ? 'up' : 'dn'),
          text: w.daysCount ? w.slaBreachCount + ' > ' + Core.DEFAULT_SLA_DAYS + 'd SLA' : 'No days data'
        }),
        null
      ),
      buildKpiCard(worst.icon, 'Biggest repeat driver', null, el('span', { className: 'dl fl', text: worst.dept }), null, worst.name)
    ];
    replaceChildrenSafe($('kpis'), cards);
  }

  function buildKpiCard(icon, label, valueText, badgeNode, sparkValues, driverText) {
    const top = el('div', { className: 'kt' }, [
      el('span', { className: 'ico', text: icon, 'aria-hidden': 'true' }),
      badgeNode
    ]);

    const mainVal = driverText
      ? el('b', null, [el('span', { className: 'kpi-driver', text: driverText })])
      : el('b', { text: valueText });

    return el('div', { className: 'k' }, [
      top,
      mainVal,
      el('span', { text: label }),
      sparkValues ? buildSparkline(sparkValues) : null
    ]);
  }

  function renderHeatmap(dash) {
    const wards = dash.activeWards;
    const headerCells = [
      el('th', { scope: 'col' }, [el('span', { className: 'nm', text: 'Root cause' })])
    ];
    for (let i = 0; i < wards.length; i++) {
      headerCells.push(el('th', { scope: 'col' }, [
        el('span', { className: 'wf', text: wards[i] }),
        el('span', { className: 'ws', text: shortWardName(wards[i]) })
      ]));
    }
    headerCells.push(el('th', { scope: 'col', className: 't', text: 'Total' }));

    const bodyRows = [];
    for (let i = 0; i < Core.CAUSES.length; i++) {
      const c = Core.CAUSES[i];
      if (deptFilter !== 'ALL' && c.dept !== deptFilter) continue;

      let rowTotal = 0;
      const cells = [
        el('td', { dataset: { tip: c.name } }, [
          c.icon,
          el('span', { className: 'nm', text: ' ' + c.name })
        ])
      ];

      for (let j = 0; j < wards.length; j++) {
        const w = wards[j];
        const key = c.id + '\0' + w;
        const repeatVal = dash.heatRepeat.get(key) || 0;
        const totalVal = dash.heatTotal.get(key) || 0;
        rowTotal += repeatVal;

        const tier = heatTierClass(repeatVal, dash.maxHeatRepeat);
        const btn = el('button', {
          type: 'button',
          className: 'hm-btn ' + tier,
          text: repeatVal ? String(repeatVal) : '',
          dataset: {
            causeId: c.id,
            ward: w,
            tip: c.name + ' in ' + w + ': ' + repeatVal + ' repeats of ' + totalVal + ' complaints'
          },
          'aria-label': c.name + ', ' + w + ', ' + repeatVal + ' repeats of ' + totalVal + ' complaints. Open timeline'
        });
        cells.push(el('td', { className: 'h-cell' }, [btn]));
      }

      cells.push(el('td', { className: 't', text: String(rowTotal) }));
      bodyRows.push(el('tr', null, cells));
    }

    const totalCells = [
      el('td', { className: 't' }, [
        el('span', { className: 'nm', text: 'Total' }),
        el('span', { className: 'ws', text: 'Σ' })
      ])
    ];
    for (let j = 0; j < wards.length; j++) {
      totalCells.push(el('td', { className: 't', text: String(dash.wardRepeats.get(wards[j]) || 0) }));
    }
    totalCells.push(el('td', { className: 't', text: String(dash.window.repeats) }));
    bodyRows.push(el('tr', null, totalCells));

    const table = el('table', null, [
      el('thead', null, [el('tr', null, headerCells)]),
      el('tbody', null, bodyRows)
    ]);

    const legend = el('div', { className: 'lg' }, [
      el('span', { text: '0' }),
      el('i', { 'aria-hidden': 'true' }),
      el('span', { text: dash.maxHeatRepeat + ' repeats' })
    ]);

    const iconKey = el('div', { className: 'ik' }, Core.CAUSES.map(function (c) {
      return el('span', { text: c.icon + ' ' + c.name });
    }));

    replaceChildrenSafe($('heat'), [table, legend, iconKey]);
  }

  function renderWardRanking(dash) {
    const rows = dash.wardRanking.slice(0, 6).map(function (item, idx) {
      const fill = el('i', { className: 'bar-fill-risk' });
      fill.style.width = item.score + '%';
      return el('div', {
        className: 'wr',
        dataset: { tip: 'Top repeat cause: ' + item.topCauseName + ' (' + item.repeats + ' repeats, ' + item.falseClosures + ' false closures)' }
      }, [
        el('span', { className: 'n', text: String(idx + 1) }),
        el('div', null, [
          el('b', { text: item.ward }),
          el('div', { className: 'bar' }, [fill])
        ]),
        el('b', { text: String(item.score) })
      ]);
    });
    replaceChildrenSafe($('wards'), rows);
  }

  function renderTrendChart(dash) {
    const t = dash.weeklyTrend;
    const W = t.weekCount;
    const top = Math.max(1, Math.max.apply(null, t.newCounts), Math.max.apply(null, t.repeatCounts));
    const xAt = function (i) { return 40 + (i * 540) / (W - 1); };
    const yAt = function (v) { return 176 - (v / top) * 150; };
    const bandWidth = 540 / (W - 1);

    const newPts = t.newCounts.map(function (v, i) { return [xAt(i), yAt(v)]; });
    const repPts = t.repeatCounts.map(function (v, i) { return [xAt(i), yAt(v)]; });
    const areaPath = function (pts) {
      return buildSmoothPath(pts) + ' L' + pts[W - 1][0] + ',176 L' + pts[0][0] + ',176 Z';
    };

    const defs = svgEl('defs', null, [
      svgEl('linearGradient', { id: 'gNew', x1: '0', y1: '0', x2: '0', y2: '1' }, [
        svgEl('stop', { offset: '0', 'stop-color': 'var(--ok)', 'stop-opacity': '0.42' }),
        svgEl('stop', { offset: '1', 'stop-color': 'var(--ok)', 'stop-opacity': '0' })
      ]),
      svgEl('linearGradient', { id: 'gRep', x1: '0', y1: '0', x2: '0', y2: '1' }, [
        svgEl('stop', { offset: '0', 'stop-color': 'var(--hot)', 'stop-opacity': '0.48' }),
        svgEl('stop', { offset: '1', 'stop-color': 'var(--hot)', 'stop-opacity': '0' })
      ])
    ]);

    const children = [defs];
    const ticks = [0, 0.25, 0.5, 0.75, 1];
    for (let i = 0; i < ticks.length; i++) {
      const y = yAt(top * ticks[i]);
      children.push(svgEl('line', { x1: '40', x2: '580', y1: y, y2: y, stroke: 'var(--bd)' }));
      children.push(svgEl('text', {
        x: '34',
        y: y + 4,
        'font-size': '10',
        'text-anchor': 'end',
        fill: 'var(--mu)'
      }, [String(Math.round(top * ticks[i]))]));
    }

    children.push(svgEl('path', { class: 'ar', d: areaPath(newPts), fill: 'url(#gNew)' }));
    children.push(svgEl('path', { class: 'ar', d: areaPath(repPts), fill: 'url(#gRep)' }));
    children.push(svgEl('path', {
      class: 'ln',
      pathLength: '1',
      d: buildSmoothPath(newPts),
      fill: 'none',
      stroke: 'var(--ok)',
      'stroke-width': '3'
    }));
    children.push(svgEl('path', {
      class: 'ln',
      pathLength: '1',
      d: buildSmoothPath(repPts),
      fill: 'none',
      stroke: 'var(--hot)',
      'stroke-width': '3',
      'stroke-dasharray': '1'
    }));

    for (let i = 0; i < W; i++) {
      const offsetLabel = i - W + 1;
      children.push(svgEl('text', {
        x: xAt(i),
        y: '194',
        'font-size': '10',
        'text-anchor': 'middle',
        fill: 'var(--mu)'
      }, [offsetLabel === 0 ? 'now' : String(offsetLabel)]));

      const weekTip = (offsetLabel === 0 ? 'This' : String(offsetLabel)) + ' week: ' +
        t.newCounts[i] + ' new, ' + t.repeatCounts[i] + ' repeat';
      const rect = svgEl('rect', {
        x: xAt(i) - bandWidth / 2,
        y: '10',
        width: bandWidth,
        height: '170',
        fill: 'transparent',
        tabindex: '0',
        role: 'img',
        'aria-label': weekTip,
        'data-tip': weekTip
      });
      children.push(rect);
    }

    children.push(svgEl('text', {
      x: '310',
      y: '210',
      'font-size': '11',
      'text-anchor': 'middle',
      fill: 'var(--mu)'
    }, ['Weeks ago']));

    const svg = svgEl('svg', {
      viewBox: '0 0 600 214',
      width: '100%',
      role: 'img',
      'aria-label': 'Weekly new versus repeat complaints chart'
    }, children);

    replaceChildrenSafe($('trend'), [svg]);
  }

  function renderCauseCards(dash) {
    const cards = [];
    for (let i = 0; i < dash.rankedCauses.length; i++) {
      const c = dash.rankedCauses[i];
      if (deptFilter !== 'ALL' && c.dept !== deptFilter) continue;

      const s = dash.causeStats[c.id];
      const rate = s.n ? Math.round((s.rep / s.n) * 100) : 0;

      const ring = svgEl('svg', {
        class: 'ring',
        viewBox: '0 0 64 64',
        role: 'img',
        'aria-label': rate + '% repeat rate'
      }, [
        svgEl('circle', { cx: '32', cy: '32', r: '26', fill: 'none', stroke: 'var(--bd)', 'stroke-width': '7' }),
        svgEl('circle', {
          class: 'rg',
          cx: '32',
          cy: '32',
          r: '26',
          fill: 'none',
          stroke: 'var(--hot)',
          'stroke-width': '7',
          'stroke-linecap': 'round',
          'stroke-dasharray': (rate * 1.634).toFixed(1) + ' 163.4',
          transform: 'rotate(-90 32 32)'
        }),
        svgEl('text', {
          x: '32',
          y: '37',
          'text-anchor': 'middle',
          'font-size': '15',
          'font-weight': '700',
          fill: 'currentColor'
        }, [rate + '%'])
      ]);

      const barFill = el('i', { className: 'bar-fill-hot' });
      barFill.style.width = rate + '%';

      const avgTag = s.closedWithDays ? el('span', { className: 'tag', text: 'Avg ' + s.avg.toFixed(1) + 'd' }) : null;

      cards.push(el('article', { className: 'cc' }, [
        el('div', { className: 'cht' }, [
          ring,
          el('div', null, [
            el('span', { className: 'dept', text: c.icon + ' ' + c.dept }),
            el('h3', { className: 'mt-8', text: c.name })
          ])
        ]),
        el('div', { className: 'bar mt-14' }, [barFill]),
        el('div', null, [
          el('span', { className: 'tag', text: s.n + ' complaints' }),
          el('span', { className: 'tag', text: s.rep + ' repeats' }),
          el('span', { className: 'tag', text: s.reo + ' false closures' }),
          avgTag,
          el('span', { className: 'tag', text: 'Worst: ' + s.top })
        ]),
        el('p', { className: 'legend mt-14' }, [
          el('b', { text: 'Likely root cause: ' }),
          c.root
        ]),
        el('div', { className: 'fix' }, [
          el('b', { text: 'Recommended fix: ' }),
          c.fix,
          el('small', { text: 'Owner: ' + c.dept + ' · Track: ' + c.kpi })
        ])
      ]));
    }
    replaceChildrenSafe($('cg'), cards);
  }

  // ===== Impact Simulator =====
  function renderSimulator(dash) {
    const st = dash.causeStats;
    if (!simSlidersBuilt) {
      const sliders = Core.CAUSES.map(function (c) {
        const val = effectiveness[c.id] || 0;
        const input = el('input', {
          type: 'range',
          id: 'e_' + c.id,
          min: '0',
          max: '100',
          value: String(val),
          'aria-valuetext': val + '% reduction',
          dataset: { c: c.id }
        });
        const label = el('label', { for: 'e_' + c.id }, [
          c.icon + ' ' + c.name,
          el('br'),
          el('span', { className: 'legend', id: 'rep_' + c.id, text: st[c.id].rep + ' repeats' })
        ]);
        const valueLabel = el('b', { id: 'v_' + c.id, text: val + '%' });
        return el('div', { className: 'sl' }, [label, input, valueLabel]);
      });
      replaceChildrenSafe($('simsl'), sliders);
      simSlidersBuilt = true;
    } else {
      for (let i = 0; i < Core.CAUSES.length; i++) {
        const c = Core.CAUSES[i];
        const val = effectiveness[c.id] || 0;
        const slider = $('e_' + c.id);
        const valEl = $('v_' + c.id);
        const repEl = $('rep_' + c.id);
        if (slider) {
          slider.value = String(val);
          slider.setAttribute('aria-valuetext', val + '% reduction');
        }
        if (valEl) valEl.textContent = val + '%';
        if (repEl) repEl.textContent = st[c.id].rep + ' repeats';
      }
    }
    updateSimulationMetrics();
  }

  function updateSimulationMetrics() {
    if (!lastDashboard) return;
    const sim = Core.simulateImpact(lastDashboard.causeStats, effectiveness);
    tweenNumber($('s1'), sim.avoidedRepeats);
    tweenNumber($('s2'), sim.hoursSaved);
    tweenNumber($('s3'), sim.costSaved, function (v) {
      return '₹' + Math.round(v).toLocaleString('en-IN');
    });
    $('bB').style.width = '100%';
    $('bA').style.width = sim.afterPercent.toFixed(1) + '%';
    $('nB').textContent = String(sim.totalRepeats);
    $('nA').textContent = String(Math.round(sim.remainingRepeats));
  }

  // ===== Complaint Checker =====
  function runComplaintCheck() {
    if (!lastDashboard) return;
    const text = $('nt').value;
    const ward = $('nw').value;
    const result = Core.evaluateNewComplaint(text, ward, allRecords, lastDashboard.maxT, repeatWindowDays);
    const out = $('ver');

    if (result.status === 'empty') {
      replaceChildrenSafe(out, el('div', { className: 'vd', text: 'Enter a complaint description to check.' }));
      return;
    }
    if (result.status === 'unmatched') {
      replaceChildrenSafe(out, el('div', { className: 'vd' }, [
        el('b', { text: 'No root cause matched. ' }),
        'Mention the affected asset or service (pipe, road, garbage, power, drain, street light).'
      ]));
      return;
    }

    const cause = result.cause;
    const banner = result.isChronic
      ? '⚠ Closing the ticket is NOT enough'
      : '✓ First or isolated occurrence';

    const confFill = el('i', { className: 'bar-fill-am' });
    confFill.style.width = result.confidence + '%';

    const kwChips = result.matchedKeywords.map(function (kw) {
      return el('span', { className: 'kw-chip', text: kw });
    });

    const timelineDots = result.history.slice(0, 8).map(function (item) {
      const cls = 'dot ' + (item.reopen ? 'x' : item.rep ? 'r' : '');
      return el('span', {
        className: cls,
        text: item.date.slice(5),
        dataset: { tip: item.text }
      });
    });

    const escalation = result.isChronic
      ? el('div', { className: 'fix' }, [
          el('b', { text: 'Escalate to ' + cause.dept + ': ' }),
          cause.fix
        ])
      : el('p', { text: 'Resolve normally and monitor ' + ward + ' over the next 30 days.' });

    replaceChildrenSafe(out, el('div', { className: 'vd ' + (result.isChronic ? 'bad' : 'good') }, [
      el('div', { className: 'ban' }, [
        banner,
        el('span', { className: 'sev ' + result.severity, text: result.severity + ' priority' })
      ]),
      el('p', { className: 'my-8' }, [
        el('span', { className: 'dept', text: cause.icon + ' ' + cause.name }),
        ' ',
        el('span', { className: 'legend', text: 'Owner: ' + cause.dept })
      ]),
      el('div', { className: 'ba conf-row' }, [
        el('span', { text: 'Confidence' }),
        el('div', { className: 'bar' }, [confFill]),
        el('b', { text: result.confidence + '%' })
      ]),
      el('div', { className: 'kw-list' }, [
        el('span', { className: 'legend', text: 'Matched keywords:' }),
        kwChips
      ].flat()),
      el('p', {
        text: ward + ' has ' + result.history.length + ' earlier complaints of this type (' +
          result.recentCount + ' in the last ' + repeatWindowDays + ' days). Citywide repeat rate: ' +
          result.cityRepeatRate + '%.'
      }),
      el('div', { className: 'tl' }, timelineDots),
      escalation
    ]));
  }

  function applyExample(index) {
    const exampleText = Core.SAMPLE_EXAMPLES[index];
    if (!exampleText) return;
    $('nt').value = exampleText;
    const cls = Core.classifyComplaint(exampleText);
    if (cls.cause && lastDashboard) {
      const fullStats = Core.computeCauseStats(allRecords);
      const topWard = fullStats[cls.cause.id].top;
      if (topWard && topWard !== '-') {
        $('nw').value = topWard;
      }
    }
    runComplaintCheck();
  }

  // ===== Data Studio: Health, Preview & Unmatched =====
  function renderHealthAndPreview() {
    const total = allRecords.length;
    let matched = 0;
    let repeats = 0;
    let minT = Infinity;
    let maxT = 0;
    const wards = new Set();
    const unmatched = [];

    for (let i = 0; i < allRecords.length; i++) {
      const r = allRecords[i];
      if (r.c) {
        matched++;
      } else if (unmatched.length < 5) {
        unmatched.push(r);
      }
      if (r.rep) repeats++;
      if (r.t < minT) minT = r.t;
      if (r.t > maxT) maxT = r.t;
      wards.add(r.ward);
    }

    const matchPct = total ? Math.round((matched / total) * 100) : 0;
    const repeatPct = total ? Math.round((repeats / total) * 100) : 0;
    const fmtDate = function (ms) {
      return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : '—';
    };

    const healthItems = [
      ['Rows', total.toLocaleString('en-IN')],
      ['Wards', String(wards.size)],
      ['Matched', matchPct + '%'],
      ['From', fmtDate(minT)],
      ['To', fmtDate(maxT)],
      ['Repeats', repeatPct + '%']
    ].map(function (pair) {
      return el('div', null, [el('b', { text: pair[1] }), el('span', { text: pair[0] })]);
    });
    replaceChildrenSafe($('hs'), healthItems);

    $('hq').style.width = matchPct + '%';
    $('hqt').textContent = matchPct >= 80
      ? 'Great: most complaints clearly name the affected service.'
      : matchPct >= 50
        ? 'Fair: some complaints are too vague to classify automatically.'
        : 'Low: ensure the text column mentions the affected service (pipe, road, garbage, power, drain, street light).';

    const previewRows = allRecords.slice(0, 6).map(function (r) {
      const badge = r.c
        ? el('span', { className: 'dept', text: r.c.icon + ' ' + r.c.dept })
        : el('span', { className: 'tag', text: 'Unmatched' });
      return el('tr', null, [
        el('td', { text: r.date }),
        el('td', { text: r.ward }),
        el('td', { text: r.text.slice(0, 60) }),
        el('td', { text: r.status }),
        el('td', null, [badge])
      ]);
    });

    const previewTable = el('table', null, [
      el('thead', null, [
        el('tr', null, [
          el('th', { scope: 'col', text: 'Date' }),
          el('th', { scope: 'col', text: 'Ward' }),
          el('th', { scope: 'col', text: 'Complaint' }),
          el('th', { scope: 'col', text: 'Status' }),
          el('th', { scope: 'col', text: 'Detected root cause' })
        ])
      ]),
      el('tbody', null, previewRows)
    ]);
    replaceChildrenSafe($('pv'), [previewTable]);

    const unmatchedCount = total - matched;
    if (unmatchedCount > 0) {
      const listItems = unmatched.map(function (r) {
        return el('li', { text: r.date + ' · ' + r.ward + ' — "' + r.text.slice(0, 90) + '"' });
      });
      replaceChildrenSafe($('unmatchedWrap'), [
        el('h3', { text: 'Unmatched complaints (' + unmatchedCount + ')' }),
        el('p', { className: 'legend', text: 'Sample complaints without recognized service keywords:' }),
        el('ul', { className: 'legend' }, listItems)
      ]);
    } else {
      replaceChildrenSafe($('unmatchedWrap'), []);
    }
  }

  function handleCSVInput(rawText, sourceName) {
    const result = Core.loadCSVRecords(rawText);
    allRecords = result.records;
    effectiveness = {};
    reanalyzeAndDraw();
    const matched = allRecords.filter(function (x) { return Boolean(x.c); }).length;
    const unmatched = allRecords.length - matched;
    let summary = 'Loaded ' + allRecords.length + ' complaints from ' + sourceName + '. ' +
      matched + ' matched a root cause';
    if (unmatched) summary += ', ' + unmatched + ' did not';
    if (result.skipped) summary += '; ' + result.skipped + ' rows skipped (missing or invalid date/text)';
    if (result.truncated) summary += '; capped at ' + result.maxRows + ' rows';
    $('msg').textContent = summary + '.';
  }

  function handleFilePick(file) {
    if (!file) return;
    if (file.size > Core.MAX_CSV_BYTES) {
      $('msg').textContent = 'Could not read file: size exceeds 5 MB safety limit.';
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      try {
        handleCSVInput(String(reader.result || ''), file.name);
      } catch (err) {
        $('msg').textContent = 'Could not read file: ' + err.message;
      }
    };
    reader.onerror = function () {
      $('msg').textContent = 'Could not read that file.';
    };
    reader.readAsText(file);
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ===== Accessible Modal Focus Trap Helper =====
  function trapFocus(container, event) {
    if (event.key !== 'Tab') return;
    const focusables = container.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // ===== Drawer (Heatmap Timeline Drill-down) =====
  function openDrawer(causeId, ward) {
    const cause = Core.CAUSES.find(function (c) { return c.id === causeId; });
    if (!cause) return;

    const history = allRecords
      .filter(function (x) { return x.c === cause && x.ward === ward; })
      .sort(function (a, b) { return a.t - b.t; });

    const repCount = history.filter(function (x) { return x.rep; }).length;
    const reoCount = history.filter(function (x) { return x.reopen; }).length;

    const items = history.map(function (x) {
      const statusLabel = x.status === 'Closed'
        ? (x.days != null ? 'closed in ' + x.days + ' days' : 'closed')
        : 'still open';
      const flag = x.reopen ? 'false closure' : x.rep ? 'repeat' : '';
      return el('li', { className: x.reopen ? 'x' : x.rep ? 'r' : '' }, [
        el('b', { text: x.date }),
        ' ' + statusLabel + ' ',
        flag ? el('em', { text: flag }) : null,
        el('br'),
        el('span', { className: 'legend', text: x.text })
      ]);
    });

    replaceChildrenSafe($('dbody'), [
      el('h3', { id: 'dtitle', className: 'mt-14' }, [
        cause.icon + ' ' + cause.name,
        el('br'),
        el('small', { className: 'drawer-sub', text: ward })
      ]),
      el('p', {
        className: 'legend',
        text: history.length + ' complaints, ' + repCount + ' repeats, ' + reoCount + ' came back after closure.'
      }),
      el('ol', null, items),
      el('div', { className: 'fix' }, [
        el('b', { text: 'Do this here: ' }),
        cause.fix,
        el('small', { text: 'Owner: ' + cause.dept })
      ])
    ]);

    lastFocusedElement = document.activeElement;
    const drawer = $('drawer');
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    $('dclose').focus();
  }

  function closeDrawer() {
    const drawer = $('drawer');
    if (!drawer.classList.contains('open')) return;
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  // ===== Guided Demo Mode =====
  const DEMO_STEPS = [
    ['#insight', '1. AI insight', 'Turns raw complaint rows into three plain-English findings a department head can act on.'],
    ['#heatp', '2. Hotspots', 'Darker cells show wards where the same problem returns repeatedly. Activate any cell to open its history.'],
    ['#trendp', '3. Trend', 'New issues versus repeat complaints over time. Repeats represent avoidable rework.'],
    ['#simp', '4. Impact simulator', 'Adjust sliders or press "Apply best fix plan" to estimate repeats, staff-hours, and rupees saved.'],
    ['#checkp', '5. Complaint checker', 'Matches incoming text to its root cause, matched keywords, severity, and ward history.']
  ];

  function showDemoStep(index) {
    demoIndex = index;
    if (activeSpotTarget) activeSpotTarget.classList.remove('spot');
    activeSpotTarget = document.querySelector(DEMO_STEPS[index][0]);
    if (activeSpotTarget) {
      activeSpotTarget.classList.add('spot');
      activeSpotTarget.scrollIntoView({ block: window.innerWidth < 760 ? 'start' : 'center' });
    }
    $('dt').textContent = DEMO_STEPS[index][1];
    $('dx').textContent = DEMO_STEPS[index][2];
    $('dp').disabled = index === 0;
    $('dn').textContent = index === DEMO_STEPS.length - 1 ? 'Finish' : 'Next';
    const dialog = $('demo');
    if (dialog.hidden) {
      lastFocusedElement = document.activeElement;
      dialog.hidden = false;
      $('dn').focus();
    }
  }

  function closeDemo() {
    const dialog = $('demo');
    if (dialog.hidden) return;
    if (activeSpotTarget) activeSpotTarget.classList.remove('spot');
    activeSpotTarget = null;
    dialog.hidden = true;
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  // ===== Tooltip Management =====
  const tipEl = $('tip');
  let activeTipTarget = null;
  let tipWidth = 0;

  function showTooltip(target, x, y) {
    if (activeTipTarget !== target) {
      activeTipTarget = target;
      tipEl.textContent = target.dataset.tip || '';
      tipEl.style.opacity = '1';
      tipWidth = tipEl.offsetWidth;
    }
    tipEl.style.left = Math.max(8, Math.min(window.innerWidth - tipWidth - 8, x + 12)) + 'px';
    tipEl.style.top = (y + 16) + 'px';
  }

  function hideTooltip() {
    if (!activeTipTarget) return;
    activeTipTarget = null;
    tipEl.style.opacity = '0';
  }

  // ===== Theme Persistence =====
  function initTheme() {
    let saved = 'light';
    try {
      const stored = window.localStorage.getItem('rootcause-theme');
      if (stored === 'dark' || stored === 'light') saved = stored;
    } catch (_err) {
      // Ignore storage access errors in restricted frames
    }
    applyTheme(saved);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('theme').setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
    try {
      window.localStorage.setItem('rootcause-theme', theme);
    } catch (_err) {
      // Ignore storage write errors
    }
  }

  // ===== Scroll-Spy & Progress Bar (rAF-throttled, zero layout thrashing) =====
  const navBar = document.querySelector('nav');
  const navLinksWrap = document.querySelector('.links');
  const navLinks = Array.from(navLinksWrap.querySelectorAll('a'));
  const navSections = navLinks.map(function (a) {
    return document.querySelector(a.getAttribute('href'));
  });
  const progressEl = el('div', { id: 'prog' });
  navBar.appendChild(progressEl);

  let cachedMaxScroll = 1;
  let lastScrollY = 0;
  let activeSpyIdx = -2;
  let scrollRafId = 0;

  function refreshCachedPageHeight() {
    cachedMaxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }

  function updateScrollUI() {
    scrollRafId = 0;
    const y = window.scrollY;

    if (window.innerWidth < 760 && y > 240 && y - lastScrollY > 8) {
      navBar.classList.add('hide');
    } else if (lastScrollY - y > 8 || y <= 240) {
      navBar.classList.remove('hide');
    }
    lastScrollY = y;

    progressEl.style.transform = 'scaleX(' + Math.min(1, y / cachedMaxScroll) + ')';

    let currentIdx = -1;
    if (y > 200) {
      const threshold = window.innerHeight * 0.35;
      for (let i = 0; i < navSections.length; i++) {
        if (navSections[i] && navSections[i].getBoundingClientRect().top < threshold) {
          currentIdx = i;
        }
      }
    }

    if (currentIdx !== activeSpyIdx) {
      activeSpyIdx = currentIdx;
      for (let i = 0; i < navLinks.length; i++) {
        const isCurrent = i === currentIdx;
        navLinks[i].classList.toggle('on', isCurrent);
        if (isCurrent) {
          navLinks[i].setAttribute('aria-current', 'true');
        } else {
          navLinks[i].removeAttribute('aria-current');
        }
      }
      if (currentIdx >= 0) {
        const activeLink = navLinks[currentIdx];
        navLinksWrap.scrollTo({
          left: activeLink.offsetLeft - navLinksWrap.clientWidth / 2 + activeLink.clientWidth / 2,
          behavior: REDUCED_MOTION ? 'auto' : 'smooth'
        });
      }
    }
  }

  // ===== Event Wiring =====
  function bindEvents() {
    document.addEventListener('click', function (e) {
      const scrollBtn = e.target.closest('[data-scroll-target]');
      if (scrollBtn) {
        const target = document.querySelector(scrollBtn.dataset.scrollTarget);
        if (target) target.scrollIntoView();
        return;
      }
      const exBtn = e.target.closest('[data-example]');
      if (exBtn) {
        applyExample(Number(exBtn.dataset.example));
      }
    });

    $('win').addEventListener('input', function (e) {
      windowDays = Number(e.target.value);
      $('winv').textContent = String(windowDays);
      e.target.setAttribute('aria-valuetext', 'Last ' + windowDays + ' days');
      scheduleWindowDraw();
    });

    $('wardFilter').addEventListener('change', function (e) {
      wardFilter = e.target.value;
      drawDashboard();
    });

    $('deptFilter').addEventListener('change', function (e) {
      deptFilter = e.target.value;
      drawDashboard();
    });

    $('repeatWin').addEventListener('change', function (e) {
      repeatWindowDays = Number(e.target.value);
      reanalyzeAndDraw();
    });

    $('heat').addEventListener('click', function (e) {
      const btn = e.target.closest('button.hm-btn');
      if (btn) {
        openDrawer(btn.dataset.causeId, btn.dataset.ward);
      }
    });

    $('dclose').addEventListener('click', closeDrawer);
    $('drawer').addEventListener('keydown', function (e) {
      trapFocus($('drawer'), e);
    });

    $('demoBtn').addEventListener('click', function () { showDemoStep(0); });
    $('dp').addEventListener('click', function () { showDemoStep(demoIndex - 1); });
    $('dn').addEventListener('click', function () {
      if (demoIndex === DEMO_STEPS.length - 1) {
        closeDemo();
      } else {
        showDemoStep(demoIndex + 1);
      }
    });
    $('dc').addEventListener('click', closeDemo);
    $('demo').addEventListener('keydown', function (e) {
      trapFocus($('demo'), e);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeDemo();
        closeDrawer();
      }
    });

    $('simsl').addEventListener('input', function (e) {
      const id = e.target.dataset.c;
      if (!id) return;
      const val = Number(e.target.value);
      effectiveness[id] = val;
      $('v_' + id).textContent = val + '%';
      e.target.setAttribute('aria-valuetext', val + '% reduction');
      updateSimulationMetrics();
    });

    $('best').addEventListener('click', function () {
      if (!lastDashboard) return;
      effectiveness = {};
      lastDashboard.rankedCauses.slice(0, 3).forEach(function (c) {
        effectiveness[c.id] = 80;
      });
      renderSimulator(lastDashboard);
    });

    $('p0').addEventListener('click', function () {
      effectiveness = {};
      if (lastDashboard) renderSimulator(lastDashboard);
    });

    $('check').addEventListener('click', runComplaintCheck);

    $('add').addEventListener('click', function () {
      const text = $('nt').value.trim();
      if (!text || !lastDashboard) return;
      const dateStr = new Date(lastDashboard.maxT || Date.now()).toISOString().slice(0, 10);
      allRecords.push({
        date: dateStr,
        ward: $('nw').value || 'Ward 1',
        text: text.slice(0, 2000),
        status: 'Open',
        days: null
      });
      reanalyzeAndDraw();
      runComplaintCheck();
    });

    $('csv').addEventListener('change', function (e) {
      handleFilePick(e.target.files[0]);
      e.target.value = '';
    });

    $('data').addEventListener('dragover', function (e) {
      e.preventDefault();
      $('dz').classList.add('over');
    });
    $('data').addEventListener('dragleave', function () {
      $('dz').classList.remove('over');
    });
    $('data').addEventListener('drop', function (e) {
      e.preventDefault();
      $('dz').classList.remove('over');
      handleFilePick(e.dataTransfer.files[0]);
    });

    $('paste').addEventListener('click', function () {
      try {
        handleCSVInput($('pt').value, 'pasted text');
      } catch (err) {
        $('msg').textContent = 'Could not read data: ' + err.message;
      }
    });

    $('reset').addEventListener('click', function () {
      allRecords = Core.generateSampleData();
      effectiveness = {};
      reanalyzeAndDraw();
      $('msg').textContent = 'Sample data reloaded.';
    });

    $('dlSample').addEventListener('click', function () {
      const csv = Core.recordsToCSV(Core.generateSampleData());
      triggerDownload('sample-grievances.csv', csv, 'text/csv;charset=utf-8');
    });

    $('expPlan').addEventListener('click', function () {
      if (!lastDashboard) return;
      const csv = Core.buildActionPlanCSV(lastDashboard.rankedCauses, lastDashboard.causeStats);
      triggerDownload('root-cause-action-plan.csv', csv, 'text/csv;charset=utf-8');
    });

    $('exp').addEventListener('click', function () {
      window.print();
    });

    $('theme').addEventListener('click', function () {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // Tooltip listeners
    document.addEventListener('pointermove', function (e) {
      const target = e.target.closest && e.target.closest('[data-tip]');
      if (target) {
        showTooltip(target, e.clientX, e.clientY);
      } else {
        hideTooltip();
      }
    });
    document.addEventListener('focusin', function (e) {
      const target = e.target.closest && e.target.closest('[data-tip]');
      if (target) {
        const rect = target.getBoundingClientRect();
        showTooltip(target, rect.left, rect.bottom);
      }
    });
    document.addEventListener('focusout', hideTooltip);

    // Nav horizontal drag & wheel scrolling
    let dragging = false;
    let startX = 0;
    let startScroll = 0;
    let moved = false;
    navLinksWrap.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse') return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startScroll = navLinksWrap.scrollLeft;
    });
    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) > 4) moved = true;
      navLinksWrap.scrollLeft = startScroll - dx;
    });
    window.addEventListener('pointerup', function () { dragging = false; });
    navLinksWrap.addEventListener('click', function (e) {
      if (moved) {
        e.preventDefault();
        moved = false;
      }
    }, true);
    navLinksWrap.addEventListener('wheel', function (e) {
      if (navLinksWrap.scrollWidth > navLinksWrap.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        navLinksWrap.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    navBar.addEventListener('focusin', function () {
      navBar.classList.remove('hide');
    });

    window.addEventListener('scroll', function () {
      if (!scrollRafId) {
        scrollRafId = requestAnimationFrame(updateScrollUI);
      }
    }, { passive: true });
    window.addEventListener('resize', refreshCachedPageHeight, { passive: true });
  }

  // ===== Scroll Reveal =====
  function initReveal() {
    const elements = document.querySelectorAll('.reveal, #trend');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(function (entries) {
        for (let i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            entries[i].target.classList.add('in');
            observer.unobserve(entries[i].target);
          }
        }
      }, { threshold: 0.12 });
      elements.forEach(function (node) { observer.observe(node); });
    } else {
      elements.forEach(function (node) { node.classList.add('in'); });
    }
  }

  // ===== Boot =====
  initTheme();
  bindEvents();
  initReveal();
  allRecords = Core.generateSampleData();
  reanalyzeAndDraw();
  applyExample(0);
  updateScrollUI();
}());
