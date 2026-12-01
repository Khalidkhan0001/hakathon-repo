/**
 * Grievance Root-Cause Intelligence — Core Analysis Engine
 * Pure, side-effect-free logic shared by the browser UI and automated test suite.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RootCauseCore = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MS_PER_DAY = 86400000;
  const DEFAULT_COST_PER_REPEAT = 1200;
  const DEFAULT_HOURS_PER_REPEAT = 6;
  const DEFAULT_REPEAT_WINDOW_DAYS = 60;
  const DEFAULT_SLA_DAYS = 5;
  const MAX_CSV_BYTES = 5 * 1024 * 1024;
  const MAX_CSV_ROWS = 20000;
  const MAX_RESOLUTION_DAYS = 3650;

  /**
   * Root-cause taxonomy with weighted domain keywords, templates, preventive fixes, and KPIs.
   */
  const CAUSES = Object.freeze([
    {
      id: 'pipe',
      icon: '💧',
      name: 'Ageing pipelines and low pressure',
      dept: 'Water Supply',
      keywords: [
        { term: 'water supply', weight: 2 },
        { term: 'low pressure', weight: 2 },
        { term: 'pipe leak', weight: 2 },
        { term: 'broken pipe', weight: 2 },
        { term: 'dirty water', weight: 2 },
        { term: 'water', weight: 1 },
        { term: 'pipe', weight: 1 },
        { term: 'pipeline', weight: 1.5 },
        { term: 'leak', weight: 1 },
        { term: 'leaking', weight: 1 },
        { term: 'tap', weight: 1 },
        { term: 'pressure', weight: 1 },
        { term: 'supply', weight: 0.75 },
        { term: 'borewell', weight: 1.5 }
      ],
      templates: [
        'No water supply since morning and very low pressure at the tap.',
        'Pipe leaking on the street for days, water is being wasted.',
        'Dirty water coming from the tap, supply pipe seems damaged.'
      ],
      root: 'Old pipe sections burst or lose pressure, and each leak is patched instead of replaced.',
      fix: 'Survey and replace the worst pipe stretches in hotspot wards, add pressure sensors, and schedule monthly leak audits.',
      kpi: 'Leaks per km of pipe'
    },
    {
      id: 'road',
      icon: '🛣️',
      name: 'Poor road repair quality',
      dept: 'Roads and Public Works',
      keywords: [
        { term: 'main road', weight: 1.5 },
        { term: 'road patch', weight: 2 },
        { term: 'road repair', weight: 2 },
        { term: 'cave-in', weight: 2 },
        { term: 'pothole', weight: 2 },
        { term: 'potholes', weight: 2 },
        { term: 'road', weight: 1 },
        { term: 'crater', weight: 1.5 },
        { term: 'asphalt', weight: 1.5 },
        { term: 'patch', weight: 1 },
        { term: 'pavement', weight: 1.5 },
        { term: 'footpath', weight: 1.5 }
      ],
      templates: [
        'Big pothole on the main road, two-wheelers are slipping.',
        'The road patch done last month has broken again, a crater has formed.',
        'Deep pothole near the junction, asphalt has washed out.'
      ],
      root: 'Potholes get thin patches that fail after the first rain, so the same spot is reported again.',
      fix: 'Use cut-and-fill repairs, add a 90-day warranty on every repair, and inspect the spot before closing the ticket.',
      kpi: 'Repairs failing within 90 days'
    },
    {
      id: 'waste',
      icon: '🗑️',
      name: 'Missed waste collection schedule',
      dept: 'Sanitation',
      keywords: [
        { term: 'garbage', weight: 2 },
        { term: 'waste', weight: 1.5 },
        { term: 'dustbin', weight: 2 },
        { term: 'trash', weight: 2 },
        { term: 'bin', weight: 1 },
        { term: 'sweep', weight: 1.5 },
        { term: 'sweeping', weight: 1.5 },
        { term: 'litter', weight: 1.5 },
        { term: 'sanitation', weight: 1.5 },
        { term: 'collection van', weight: 2 }
      ],
      templates: [
        'Garbage not collected for three days and the dustbin is full.',
        'Waste lying on the roadside, sweeping has not happened.',
        'Litter piled up near the market, collection van did not come.'
      ],
      root: 'Routes are too long for the vehicles available, so some lanes are skipped in rotation.',
      fix: 'Re-balance routes by waste volume, add GPS tracking on vans, and send residents a pickup confirmation.',
      kpi: 'Missed pickups per route'
    },
    {
      id: 'power',
      icon: '⚡',
      name: 'Transformer overload and outages',
      dept: 'Electricity',
      keywords: [
        { term: 'power outage', weight: 2 },
        { term: 'power cut', weight: 2 },
        { term: 'low voltage', weight: 2 },
        { term: 'short circuit', weight: 2 },
        { term: 'power', weight: 1 },
        { term: 'outage', weight: 1.5 },
        { term: 'transformer', weight: 2 },
        { term: 'voltage', weight: 1.5 },
        { term: 'electric', weight: 1.5 },
        { term: 'electricity', weight: 2 },
        { term: 'blackout', weight: 2 },
        { term: 'feeder', weight: 1.5 }
      ],
      templates: [
        'Power outage every evening, voltage keeps dropping.',
        'Transformer is sparking and there is a blackout in our block.',
        'Low voltage in the evening, electric appliances are not working.'
      ],
      root: 'Local transformers are overloaded at peak hours and trip repeatedly.',
      fix: 'Upgrade transformer capacity in hotspot wards, balance load across feeders, and inspect before peak season.',
      kpi: 'Outage hours per feeder'
    },
    {
      id: 'drain',
      icon: '🌧️',
      name: 'Blocked drains before monsoon',
      dept: 'Drainage and Sewerage',
      keywords: [
        { term: 'sewer', weight: 2 },
        { term: 'sewage', weight: 2 },
        { term: 'waterlogging', weight: 2 },
        { term: 'waterlog', weight: 2 },
        { term: 'drain', weight: 1.5 },
        { term: 'drains', weight: 1.5 },
        { term: 'drainage', weight: 2 },
        { term: 'overflow', weight: 1.5 },
        { term: 'overflowing', weight: 1.5 },
        { term: 'clog', weight: 1.5 },
        { term: 'clogged', weight: 1.5 },
        { term: 'manhole', weight: 2 },
        { term: 'gutter', weight: 1.5 }
      ],
      templates: [
        'Sewer overflowing on the street, the drain is clogged.',
        'Waterlogging near the school every time it rains, drain blocked.',
        'Manhole is open and the drain is overflowing near the market.'
      ],
      root: 'Drains are cleared only after complaints, never before the rains, so they clog again.',
      fix: 'Run a pre-monsoon desilting schedule, cover manholes, and map chronic waterlogging points.',
      kpi: 'Waterlogging events per rain'
    },
    {
      id: 'light',
      icon: '💡',
      name: 'Streetlight faults',
      dept: 'Street Lighting',
      keywords: [
        { term: 'street light', weight: 2 },
        { term: 'streetlight', weight: 2 },
        { term: 'lamp post', weight: 2 },
        { term: 'lamp', weight: 1.5 },
        { term: 'bulb', weight: 1.5 },
        { term: 'dark', weight: 1 },
        { term: 'flickers', weight: 1.5 },
        { term: 'led', weight: 1 }
      ],
      templates: [
        'Street light is not working and the lane is dark at night.',
        'The lamp post bulb has failed again, it is unsafe after dusk.',
        'Street light flickers and goes off, the whole lane stays dark.'
      ],
      root: 'Failed fittings are swapped like-for-like and the wiring fault is never traced.',
      fix: 'Move to LED fittings, trace the circuit when a light fails twice, and add a fault-reporting QR code on poles.',
      kpi: 'Lights failing twice in 90 days'
    }
  ]);

  const DEFAULT_WARDS = Object.freeze(['Ward 1', 'Ward 2', 'Ward 3', 'Ward 4', 'Ward 5', 'Ward 6']);

  const SAMPLE_EXAMPLES = Object.freeze([
    'Street light on our lane is not working again, it is very dark at night.',
    'The pothole on the main road is back, the patch broke after one rain.',
    'Garbage not collected for days, the dustbin is overflowing and smelly.'
  ]);

  const HEADER_ALIASES = Object.freeze({
    date: ['date', 'created', 'created on', 'complaint date', 'registered', 'submitted_at'],
    ward: ['ward', 'area', 'zone', 'location', 'locality'],
    text: ['text', 'complaint', 'description', 'grievance', 'details', 'message'],
    status: ['status', 'state'],
    days: ['days', 'days to resolve', 'resolution days', 'tat']
  });

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Precompile word-boundary regexes once at module load for speed and accuracy.
  const COMPILED_TAXONOMY = CAUSES.map(function (cause) {
    return {
      cause: cause,
      matchers: cause.keywords.map(function (kw) {
        return {
          term: kw.term,
          weight: kw.weight,
          regex: new RegExp('\\b' + escapeRegex(kw.term) + '\\b', 'i')
        };
      })
    };
  });

  const CAUSE_BY_ID = new Map(CAUSES.map(function (c) { return [c.id, c]; }));

  /**
   * Deterministic Mulberry32 PRNG for reproducible demo data.
   */
  function createRng(seed) {
    let state = seed | 0;
    return function () {
      state |= 0;
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Generates deterministic municipal grievance demo dataset (240 records).
   */
  function generateSampleData() {
    const rand = createRng(7);
    const out = [];
    const baseMs = Date.parse('2026-11-30T00:00:00Z');
    const hotspots = {
      pipe: [1, 3],
      road: [0],
      waste: [2, 5],
      power: [4],
      drain: [1, 2],
      light: [3]
    };

    for (let i = 0; i < 240; i++) {
      const cause = CAUSES[Math.floor(rand() * CAUSES.length)];
      const hotList = hotspots[cause.id];
      const wardIndex = rand() < 0.65
        ? hotList[Math.floor(rand() * hotList.length)]
        : Math.floor(rand() * DEFAULT_WARDS.length);
      const daysAgo = Math.floor(rand() * 120);
      const isClosed = daysAgo > 6 || rand() < 0.3;

      out.push({
        date: new Date(baseMs - daysAgo * MS_PER_DAY).toISOString().slice(0, 10),
        ward: DEFAULT_WARDS[wardIndex],
        text: cause.templates[Math.floor(rand() * cause.templates.length)],
        status: isClosed ? 'Closed' : 'Open',
        days: isClosed ? 1 + Math.floor(rand() * 9) : null
      });
    }
    return out;
  }

  /**
   * Classifies a complaint text into a root cause with weighted keyword matching.
   */
  function classifyComplaint(text) {
    const input = String(text || '').trim();
    if (!input) {
      return { cause: null, score: 0, totalScore: 0, confidence: 0, matchedKeywords: [] };
    }

    let bestCause = null;
    let bestScore = 0;
    let bestMatches = [];
    let totalScore = 0;

    for (let i = 0; i < COMPILED_TAXONOMY.length; i++) {
      const entry = COMPILED_TAXONOMY[i];
      let score = 0;
      const matches = [];

      for (let j = 0; j < entry.matchers.length; j++) {
        const m = entry.matchers[j];
        if (m.regex.test(input)) {
          score += m.weight;
          matches.push(m.term);
        }
      }

      totalScore += score;
      if (score > bestScore) {
        bestScore = score;
        bestCause = entry.cause;
        bestMatches = matches;
      }
    }

    if (!bestCause || bestScore <= 0) {
      return { cause: null, score: 0, totalScore: 0, confidence: 0, matchedKeywords: [] };
    }

    const dominance = bestScore / totalScore;
    const strength = Math.min(1, 0.55 + 0.15 * bestMatches.length);
    const confidence = Math.round(dominance * 100 * strength);

    return {
      cause: bestCause,
      score: bestScore,
      totalScore: totalScore,
      confidence: confidence,
      matchedKeywords: bestMatches
    };
  }

  /**
   * Validates and normalizes dates (YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, ISO strings) to YYYY-MM-DD.
   * Returns null on impossible calendar dates (e.g. 2026-02-30).
   */
  function isoDate(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;

    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (ymd) {
      const year = Number(ymd[1]);
      const month = Number(ymd[2]);
      const day = Number(ymd[3]);
      return formatValidUtcDate(year, month, day);
    }

    const dmy = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (dmy) {
      let day = Number(dmy[1]);
      let month = Number(dmy[2]);
      const year = Number(dmy[3]);
      if (month > 12 && day <= 12) {
        const swap = day;
        day = month;
        month = swap;
      }
      return formatValidUtcDate(year, month, day);
    }

    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return null;
    return formatValidUtcDate(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, parsed.getUTCDate());
  }

  function formatValidUtcDate(year, month, day) {
    if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      return null;
    }
    return (
      String(year).padStart(4, '0') + '-' +
      String(month).padStart(2, '0') + '-' +
      String(day).padStart(2, '0')
    );
  }

  /**
   * Parses RFC-4180-like CSV text handling quotes, escaped quotes, BOM, and CRLF/LF.
   */
  function parseCSV(text, delimiter) {
    const delim = delimiter || ',';
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && clean[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.length > 1 || row[0]) {
          rows.push(row);
        }
        row = [];
      } else {
        field += ch;
      }
    }

    if (field || row.length) {
      row.push(field);
      if (row.length > 1 || row[0]) {
        rows.push(row);
      }
    }

    return rows;
  }

  /**
   * Parses, validates, and normalizes CSV complaint records.
   */
  function loadCSVRecords(text, options) {
    const opts = options || {};
    const maxBytes = opts.maxBytes || MAX_CSV_BYTES;
    const maxRows = opts.maxRows || MAX_CSV_ROWS;
    const raw = String(text || '');

    if (raw.length > maxBytes) {
      throw new Error('CSV input exceeds the 5 MB browser safety limit.');
    }

    const firstLine = raw.replace(/^\uFEFF/, '').split(/\r?\n/)[0] || '';
    const candidates = [',', ';', '\t'];
    let delimiter = ',';
    let bestCount = -1;
    for (let i = 0; i < candidates.length; i++) {
      const count = firstLine.split(candidates[i]).length;
      if (count > bestCount) {
        bestCount = count;
        delimiter = candidates[i];
      }
    }

    const matrix = parseCSV(raw, delimiter);
    if (matrix.length < 2) {
      throw new Error('The file has no data rows.');
    }

    const headers = matrix[0].map(function (h) { return String(h).trim().toLowerCase(); });
    const colIndex = {};
    for (const key in HEADER_ALIASES) {
      if (Object.prototype.hasOwnProperty.call(HEADER_ALIASES, key)) {
        colIndex[key] = headers.findIndex(function (h) {
          return HEADER_ALIASES[key].includes(h);
        });
      }
    }

    const missing = ['date', 'ward', 'text'].filter(function (k) { return colIndex[k] < 0; });
    if (missing.length) {
      throw new Error('Missing column(s): ' + missing.join(', ') + '. Found: ' + headers.join(', ') + '.');
    }

    const records = [];
    let skipped = 0;
    const totalDataRows = matrix.length - 1;
    const limit = Math.min(totalDataRows, maxRows);

    for (let i = 1; i <= limit; i++) {
      const cols = matrix[i];
      const complaintText = String(cols[colIndex.text] || '').trim();
      const normalizedDate = isoDate(cols[colIndex.date]);
      if (!complaintText || !normalizedDate) {
        skipped++;
        continue;
      }

      const timestamp = Date.parse(normalizedDate + 'T00:00:00Z');
      if (Number.isNaN(timestamp)) {
        skipped++;
        continue;
      }

      const rawStatus = colIndex.status >= 0 ? String(cols[colIndex.status] || '').trim() : '';
      const isClosed = colIndex.status >= 0 ? /clos|resolv|done|complete/i.test(rawStatus) : true;
      const parsedDays = colIndex.days >= 0 ? parseFloat(cols[colIndex.days]) : NaN;
      const validDays =
        isClosed && Number.isFinite(parsedDays) && parsedDays >= 0 && parsedDays <= MAX_RESOLUTION_DAYS
          ? Math.round(parsedDays * 10) / 10
          : null;

      const ward = String(cols[colIndex.ward] || '').trim().slice(0, 80) || 'Unknown';

      records.push({
        date: normalizedDate,
        ward: ward,
        text: complaintText.slice(0, 2000),
        status: isClosed ? 'Closed' : 'Open',
        days: validDays
      });
    }

    if (!records.length) {
      throw new Error('No valid rows. Each row needs a valid date, ward, and complaint text.');
    }

    return {
      records: records,
      skipped: skipped,
      truncated: totalDataRows > maxRows,
      maxRows: maxRows,
      delimiter: delimiter
    };
  }

  /**
   * Classifies every record and flags repeats & false closures within repeatWindowDays.
   * Uses Map to avoid prototype key collisions on arbitrary ward names.
   */
  function analyzeRecords(records, repeatWindowDays) {
    const windowDays = Number.isFinite(repeatWindowDays) && repeatWindowDays > 0
      ? repeatWindowDays
      : DEFAULT_REPEAT_WINDOW_DAYS;
    const windowMs = windowDays * MS_PER_DAY;
    const groups = new Map();

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const cls = classifyComplaint(rec.text);
      rec.c = cls.cause;
      rec.matchedKeywords = cls.matchedKeywords;
      rec.confidence = cls.confidence;
      rec.t = Date.parse(rec.date + 'T00:00:00Z');
      rec.rep = false;
      rec.reopen = false;

      if (rec.c && Number.isFinite(rec.t)) {
        const key = rec.c.id + '\0' + rec.ward;
        let list = groups.get(key);
        if (!list) {
          list = [];
          groups.set(key, list);
        }
        list.push(rec);
      }
    }

    groups.forEach(function (list) {
      list.sort(function (a, b) { return a.t - b.t; });
      for (let i = 0; i < list.length; i++) {
        const current = list[i];
        for (let j = i - 1; j >= 0 && current.t - list[j].t <= windowMs; j--) {
          const prior = list[j];
          current.rep = true;
          const closedAt = prior.t + (prior.days != null ? prior.days : 0) * MS_PER_DAY;
          if (prior.status === 'Closed' && closedAt <= current.t) {
            current.reopen = true;
            break;
          }
        }
      }
    });

    return records;
  }

  /**
   * Computes single-pass cause statistics over any record subset.
   */
  function computeCauseStats(records, slaDays) {
    const slaThreshold = Number.isFinite(slaDays) ? slaDays : DEFAULT_SLA_DAYS;
    const stats = {};
    const wardMaps = new Map();
    const daysAcc = new Map();

    for (let i = 0; i < CAUSES.length; i++) {
      const id = CAUSES[i].id;
      stats[id] = { n: 0, rep: 0, reo: 0, top: '-', topn: 0, avg: 0, slaBreach: 0, closedWithDays: 0 };
      wardMaps.set(id, new Map());
      daysAcc.set(id, { sum: 0, count: 0 });
    }

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec.c) continue;
      const id = rec.c.id;
      const s = stats[id];
      s.n++;
      if (rec.rep) s.rep++;
      if (rec.reopen) s.reo++;

      const wMap = wardMaps.get(id);
      const wCount = (wMap.get(rec.ward) || 0) + 1;
      wMap.set(rec.ward, wCount);
      if (wCount > s.topn) {
        s.topn = wCount;
        s.top = rec.ward;
      }

      if (rec.days != null && Number.isFinite(rec.days)) {
        const acc = daysAcc.get(id);
        acc.sum += rec.days;
        acc.count++;
        s.closedWithDays++;
        if (rec.days > slaThreshold) s.slaBreach++;
      }
    }

    for (let i = 0; i < CAUSES.length; i++) {
      const id = CAUSES[i].id;
      const acc = daysAcc.get(id);
      if (acc.count > 0) {
        stats[id].avg = acc.sum / acc.count;
      }
    }

    return stats;
  }

  /**
   * Computes complete dashboard aggregates in minimal linear passes.
   */
  function computeDashboardStats(allRecords, windowDays, filters) {
    const opts = filters || {};
    const wardFilter = opts.ward && opts.ward !== 'ALL' ? opts.ward : null;
    const deptFilter = opts.dept && opts.dept !== 'ALL' ? opts.dept : null;
    const slaDays = Number.isFinite(opts.slaDays) ? opts.slaDays : DEFAULT_SLA_DAYS;

    let maxT = 0;
    let minT = Infinity;
    let fullRepeats = 0;
    let fullFalseClosures = 0;
    let fullMatched = 0;
    const wardSet = new Set();
    const unmatchedRecords = [];

    for (let i = 0; i < allRecords.length; i++) {
      const rec = allRecords[i];
      if (rec.t > maxT) maxT = rec.t;
      if (rec.t < minT) minT = rec.t;
      if (rec.rep) fullRepeats++;
      if (rec.reopen) fullFalseClosures++;
      if (rec.c) {
        fullMatched++;
      } else {
        unmatchedRecords.push(rec);
      }
      wardSet.add(rec.ward);
    }

    const wards = Array.from(wardSet).sort();
    const winMs = windowDays * MS_PER_DAY;
    const curStart = maxT - winMs;
    const prevStart = maxT - 2 * winMs;

    const cur = [];
    const prev = [];
    const sparkTotal = Array(12).fill(0);
    const sparkRepeat = Array(12).fill(0);
    const sparkReopen = Array(12).fill(0);

    for (let i = 0; i < allRecords.length; i++) {
      const rec = allRecords[i];
      if (wardFilter && rec.ward !== wardFilter) continue;
      if (deptFilter && (!rec.c || rec.c.dept !== deptFilter)) continue;

      const weekIdx = Math.floor((maxT - rec.t) / (7 * MS_PER_DAY));
      if (weekIdx >= 0 && weekIdx < 12) {
        const slot = 11 - weekIdx;
        sparkTotal[slot]++;
        if (rec.rep) sparkRepeat[slot]++;
        if (rec.reopen) sparkReopen[slot]++;
      }

      if (rec.t > curStart) {
        cur.push(rec);
      } else if (rec.t > prevStart) {
        prev.push(rec);
      }
    }

    const causeStats = computeCauseStats(cur, slaDays);
    const rankedCauses = CAUSES.slice().sort(function (a, b) {
      return causeStats[b.id].rep - causeStats[a.id].rep;
    });

    // Current & previous period aggregates
    let repCount = 0;
    let reoCount = 0;
    let closedCount = 0;
    let daysSum = 0;
    let daysCount = 0;
    let slaBreachCount = 0;
    let matchedInCur = 0;
    let curMinT = Infinity;

    const heatRepeat = new Map();
    const heatTotal = new Map();
    const wardRepeats = new Map();
    const wardFalseClosures = new Map();
    const wardTopCauses = new Map();
    let maxHeatRepeat = 1;

    for (let i = 0; i < cur.length; i++) {
      const rec = cur[i];
      if (rec.t < curMinT) curMinT = rec.t;
      if (rec.rep) repCount++;
      if (rec.reopen) reoCount++;
      if (rec.status === 'Closed') closedCount++;
      if (rec.days != null && Number.isFinite(rec.days)) {
        daysSum += rec.days;
        daysCount++;
        if (rec.days > slaDays) slaBreachCount++;
      }

      if (!rec.c) continue;
      matchedInCur++;

      const key = rec.c.id + '\0' + rec.ward;
      heatTotal.set(key, (heatTotal.get(key) || 0) + 1);

      if (rec.rep) {
        const nextVal = (heatRepeat.get(key) || 0) + 1;
        heatRepeat.set(key, nextVal);
        if (nextVal > maxHeatRepeat) maxHeatRepeat = nextVal;

        wardRepeats.set(rec.ward, (wardRepeats.get(rec.ward) || 0) + 1);

        let causeMap = wardTopCauses.get(rec.ward);
        if (!causeMap) {
          causeMap = new Map();
          wardTopCauses.set(rec.ward, causeMap);
        }
        causeMap.set(rec.c.id, (causeMap.get(rec.c.id) || 0) + 1);
      }

      if (rec.reopen) {
        wardFalseClosures.set(rec.ward, (wardFalseClosures.get(rec.ward) || 0) + 1);
      }
    }

    let prevRepeats = 0;
    let prevFalseClosures = 0;
    for (let i = 0; i < prev.length; i++) {
      if (prev[i].rep) prevRepeats++;
      if (prev[i].reopen) prevFalseClosures++;
    }

    const activeWards = wardFilter ? [wardFilter] : wards;
    let bestHotspot = null;
    for (let i = 0; i < CAUSES.length; i++) {
      const c = CAUSES[i];
      for (let j = 0; j < activeWards.length; j++) {
        const w = activeWards[j];
        const v = heatRepeat.get(c.id + '\0' + w) || 0;
        if (!bestHotspot || v > bestHotspot.count) {
          bestHotspot = { cause: c, ward: w, count: v };
        }
      }
    }

    const wardRankingRaw = activeWards.map(function (w) {
      const r = wardRepeats.get(w) || 0;
      const o = wardFalseClosures.get(w) || 0;
      const rawScore = r + 2 * o;
      const causeMap = wardTopCauses.get(w);
      let topCauseName = 'none';
      let topCauseCount = -1;
      if (causeMap) {
        causeMap.forEach(function (cnt, cid) {
          if (cnt > topCauseCount) {
            topCauseCount = cnt;
            const found = CAUSE_BY_ID.get(cid);
            topCauseName = found ? found.name : 'none';
          }
        });
      }
      return { ward: w, rawScore: rawScore, repeats: r, falseClosures: o, topCauseName: topCauseName };
    }).sort(function (a, b) { return b.rawScore - a.rawScore; });

    const maxWardScore = Math.max(1, wardRankingRaw[0] ? wardRankingRaw[0].rawScore : 1);
    const wardRanking = wardRankingRaw.map(function (item) {
      return {
        ward: item.ward,
        score: Math.round((item.rawScore / maxWardScore) * 100),
        repeats: item.repeats,
        falseClosures: item.falseClosures,
        topCauseName: item.topCauseName
      };
    });

    const weekCount = Math.max(4, Math.min(17, Math.ceil(windowDays / 7)));
    const weeklyNew = Array(weekCount).fill(0);
    const weeklyRepeat = Array(weekCount).fill(0);
    for (let i = 0; i < cur.length; i++) {
      const rec = cur[i];
      const idx = Math.floor((maxT - rec.t) / (7 * MS_PER_DAY));
      if (idx >= 0 && idx < weekCount) {
        if (rec.rep) {
          weeklyRepeat[weekCount - 1 - idx]++;
        } else {
          weeklyNew[weekCount - 1 - idx]++;
        }
      }
    }

    const spanDays = cur.length > 0
      ? Math.max(7, Math.min(windowDays, (maxT - curMinT) / MS_PER_DAY + 1))
      : windowDays;

    return {
      maxT: maxT,
      minT: minT,
      wards: wards,
      activeWards: activeWards,
      cur: cur,
      prev: prev,
      full: {
        total: allRecords.length,
        repeats: fullRepeats,
        repeatRate: allRecords.length ? (fullRepeats / allRecords.length) * 100 : 0,
        falseClosures: fullFalseClosures,
        matched: fullMatched,
        unmatchedRecords: unmatchedRecords
      },
      window: {
        total: cur.length,
        prevTotal: prev.length,
        repeats: repCount,
        prevRepeats: prevRepeats,
        repeatRate: cur.length ? (repCount / cur.length) * 100 : 0,
        prevRepeatRate: prev.length ? (prevRepeats / prev.length) * 100 : 0,
        falseClosures: reoCount,
        prevFalseClosures: prevFalseClosures,
        closedCount: closedCount,
        avgDays: daysCount ? daysSum / daysCount : 0,
        slaBreachCount: slaBreachCount,
        daysCount: daysCount,
        matchedCount: matchedInCur,
        spanDays: spanDays
      },
      causeStats: causeStats,
      rankedCauses: rankedCauses,
      bestHotspot: bestHotspot,
      heatRepeat: heatRepeat,
      heatTotal: heatTotal,
      wardRepeats: wardRepeats,
      maxHeatRepeat: maxHeatRepeat,
      wardRanking: wardRanking,
      sparklines: {
        total: sparkTotal,
        repeat: sparkRepeat,
        reopen: sparkReopen
      },
      weeklyTrend: {
        weekCount: weekCount,
        newCounts: weeklyNew,
        repeatCounts: weeklyRepeat
      }
    };
  }

  /**
   * Computes impact simulator results given cause stats and per-cause elimination percentages.
   */
  function simulateImpact(causeStats, effectivenessMap, options) {
    const opts = options || {};
    const costPerRepeat = Number.isFinite(opts.costPerRepeat) ? opts.costPerRepeat : DEFAULT_COST_PER_REPEAT;
    const hoursPerRepeat = Number.isFinite(opts.hoursPerRepeat) ? opts.hoursPerRepeat : DEFAULT_HOURS_PER_REPEAT;

    let totalRepeats = 0;
    let avoidedRepeats = 0;

    for (let i = 0; i < CAUSES.length; i++) {
      const id = CAUSES[i].id;
      const rep = (causeStats && causeStats[id] ? causeStats[id].rep : 0) || 0;
      const pct = Math.max(0, Math.min(100, Number(effectivenessMap && effectivenessMap[id]) || 0));
      totalRepeats += rep;
      avoidedRepeats += rep * (pct / 100);
    }

    const remainingRepeats = Math.max(0, totalRepeats - avoidedRepeats);
    return {
      totalRepeats: totalRepeats,
      avoidedRepeats: avoidedRepeats,
      remainingRepeats: remainingRepeats,
      hoursSaved: avoidedRepeats * hoursPerRepeat,
      costSaved: avoidedRepeats * costPerRepeat,
      afterPercent: totalRepeats > 0 ? (remainingRepeats / totalRepeats) * 100 : 0
    };
  }

  /**
   * Evaluates a single incoming complaint against full ward history.
   */
  function evaluateNewComplaint(text, ward, allRecords, maxT, repeatWindowDays) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return { status: 'empty' };
    }

    const cls = classifyComplaint(cleanText);
    if (!cls.cause) {
      return { status: 'unmatched' };
    }

    const windowDays = Number.isFinite(repeatWindowDays) && repeatWindowDays > 0
      ? repeatWindowDays
      : DEFAULT_REPEAT_WINDOW_DAYS;
    const windowMs = windowDays * MS_PER_DAY;
    const cause = cls.cause;

    const history = allRecords
      .filter(function (x) { return x.c === cause && x.ward === ward; })
      .sort(function (a, b) { return b.t - a.t; });

    const recent = history.filter(function (x) { return maxT - x.t <= windowMs; });
    const recentClosed = recent.filter(function (x) { return x.status === 'Closed'; });

    let cityTotal = 0;
    let cityRepeats = 0;
    for (let i = 0; i < allRecords.length; i++) {
      if (allRecords[i].c === cause) {
        cityTotal++;
        if (allRecords[i].rep) cityRepeats++;
      }
    }

    let severity = 'Normal';
    if (recent.length >= 2 && recentClosed.length >= 1) {
      severity = 'Critical';
    } else if (recent.length >= 1) {
      severity = 'High';
    }

    return {
      status: 'matched',
      cause: cause,
      confidence: cls.confidence,
      matchedKeywords: cls.matchedKeywords,
      ward: ward,
      history: history,
      recentCount: recent.length,
      recentClosedCount: recentClosed.length,
      isChronic: recent.length >= 2,
      severity: severity,
      cityRepeatRate: cityTotal ? Math.round((cityRepeats / cityTotal) * 100) : 0
    };
  }

  /**
   * Escapes a cell for CSV export and neutralizes spreadsheet formula injection (=, +, -, @, tab, CR).
   */
  function escapeCSVCell(value) {
    let str = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  /**
   * Serializes records to downloadable CSV with formula-injection protection.
   */
  function recordsToCSV(records) {
    const lines = ['date,ward,text,status,days'];
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      lines.push([
        escapeCSVCell(r.date),
        escapeCSVCell(r.ward),
        escapeCSVCell(r.text),
        escapeCSVCell(r.status),
        escapeCSVCell(r.days != null ? r.days : '')
      ].join(','));
    }
    return lines.join('\r\n');
  }

  /**
   * Builds a department-level preventive Action Plan CSV export.
   */
  function buildActionPlanCSV(rankedCauses, causeStats) {
    const lines = [
      'priority_rank,department,root_cause,complaints,repeat_complaints,repeat_rate_pct,false_closures,avg_resolution_days,worst_ward,recommended_fix,kpi'
    ];
    for (let i = 0; i < rankedCauses.length; i++) {
      const c = rankedCauses[i];
      const s = causeStats[c.id];
      const repeatRate = s.n ? Math.round((s.rep / s.n) * 100) : 0;
      lines.push([
        escapeCSVCell(i + 1),
        escapeCSVCell(c.dept),
        escapeCSVCell(c.name),
        escapeCSVCell(s.n),
        escapeCSVCell(s.rep),
        escapeCSVCell(repeatRate),
        escapeCSVCell(s.reo),
        escapeCSVCell(s.avg ? s.avg.toFixed(1) : ''),
        escapeCSVCell(s.top),
        escapeCSVCell(c.fix),
        escapeCSVCell(c.kpi)
      ].join(','));
    }
    return lines.join('\r\n');
  }

  return {
    MS_PER_DAY: MS_PER_DAY,
    DEFAULT_COST_PER_REPEAT: DEFAULT_COST_PER_REPEAT,
    DEFAULT_HOURS_PER_REPEAT: DEFAULT_HOURS_PER_REPEAT,
    DEFAULT_REPEAT_WINDOW_DAYS: DEFAULT_REPEAT_WINDOW_DAYS,
    DEFAULT_SLA_DAYS: DEFAULT_SLA_DAYS,
    MAX_CSV_BYTES: MAX_CSV_BYTES,
    MAX_CSV_ROWS: MAX_CSV_ROWS,
    CAUSES: CAUSES,
    DEFAULT_WARDS: DEFAULT_WARDS,
    SAMPLE_EXAMPLES: SAMPLE_EXAMPLES,
    createRng: createRng,
    generateSampleData: generateSampleData,
    classifyComplaint: classifyComplaint,
    isoDate: isoDate,
    parseCSV: parseCSV,
    loadCSVRecords: loadCSVRecords,
    analyzeRecords: analyzeRecords,
    computeCauseStats: computeCauseStats,
    computeDashboardStats: computeDashboardStats,
    simulateImpact: simulateImpact,
    evaluateNewComplaint: evaluateNewComplaint,
    escapeCSVCell: escapeCSVCell,
    recordsToCSV: recordsToCSV,
    buildActionPlanCSV: buildActionPlanCSV
  };
}));
