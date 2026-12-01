'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../src/core.js');

test('generateSampleData produces deterministic 240 valid records', () => {
  const a = Core.generateSampleData();
  const b = Core.generateSampleData();
  assert.equal(a.length, 240);
  assert.deepEqual(a, b);
  for (const row of a) {
    assert.match(row.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Core.DEFAULT_WARDS.includes(row.ward));
    assert.ok(row.text.length > 10);
    assert.ok(row.status === 'Open' || row.status === 'Closed');
  }
});

test('classifyComplaint matches domain terms accurately and avoids substring false positives', () => {
  const pipe = Core.classifyComplaint('No water supply and low pressure at the tap.');
  assert.equal(pipe.cause.id, 'pipe');
  assert.ok(pipe.confidence >= 50);
  assert.ok(pipe.matchedKeywords.includes('water supply'));

  const road = Core.classifyComplaint('Deep pothole on the main road after rain');
  assert.equal(road.cause.id, 'road');

  const drain = Core.classifyComplaint('Sewer overflowing and manhole clogged');
  assert.equal(drain.cause.id, 'drain');

  // Words containing substrings like "cabin" (bin), "watermelon" (water), "tape" (tap), "landmark" (dark)
  const falsePositive = Core.classifyComplaint('A wooden cabin near the landmark has tape on watermelon crates.');
  assert.equal(falsePositive.cause, null);
  assert.equal(falsePositive.confidence, 0);
});

test('isoDate normalizes valid dates and rejects impossible calendar dates', () => {
  assert.equal(Core.isoDate('2026-11-02'), '2026-11-02');
  assert.equal(Core.isoDate('02/11/2026'), '2026-11-02');
  assert.equal(Core.isoDate('11/25/2026'), '2026-11-25');
  assert.equal(Core.isoDate('2024-02-29'), '2024-02-29'); // leap year
  assert.equal(Core.isoDate('2026-02-29'), null); // non-leap year
  assert.equal(Core.isoDate('2026-02-30'), null);
  assert.equal(Core.isoDate('2026-13-01'), null);
  assert.equal(Core.isoDate('not-a-date'), null);
});

test('parseCSV and loadCSVRecords handle BOM, semicolons, quotes, aliases, and bounds', () => {
  const csv = '\uFEFFcreated on;area;description;state;tat\r\n' +
    '02/11/2026;Ward 3;"Garbage not collected, dustbin full";Closed;4\r\n' +
    '2026-11-05;Ward 1;Big pothole on road;Open;-10\r\n' +
    'bad-date;Ward 2;Power outage;;2\r\n';

  const result = Core.loadCSVRecords(csv);
  assert.equal(result.delimiter, ';');
  assert.equal(result.records.length, 2);
  assert.equal(result.skipped, 1);
  assert.equal(result.records[0].date, '2026-11-02');
  assert.equal(result.records[0].ward, 'Ward 3');
  assert.equal(result.records[0].status, 'Closed');
  assert.equal(result.records[0].days, 4);
  assert.equal(result.records[1].status, 'Open');
  assert.equal(result.records[1].days, null);
});

test('loadCSVRecords throws clear errors on missing columns or oversized input', () => {
  assert.throws(() => Core.loadCSVRecords('a,b\n1,2'), /Missing column/);
  assert.throws(() => Core.loadCSVRecords('date,ward,text\n'), /no data rows/i);
  assert.throws(
    () => Core.loadCSVRecords('x'.repeat(100), { maxBytes: 50 }),
    /safety limit/i
  );
});

test('analyzeRecords detects repeats and false closures accurately within configurable window', () => {
  const records = [
    { date: '2026-10-01', ward: 'Ward 1', text: 'Pothole on main road', status: 'Closed', days: 3 },
    { date: '2026-10-20', ward: 'Ward 1', text: 'Same pothole returned on road', status: 'Closed', days: 2 },
    { date: '2026-12-25', ward: 'Ward 1', text: 'Road crater opened again', status: 'Open', days: null }
  ];

  // With 60-day window: Oct 20 is repeat + false closure of Oct 1; Dec 25 is > 60 days after Oct 20 (66 days)
  Core.analyzeRecords(records, 60);
  assert.equal(records[0].rep, false);
  assert.equal(records[0].reopen, false);
  assert.equal(records[1].rep, true);
  assert.equal(records[1].reopen, true);
  assert.equal(records[2].rep, false);

  // With 90-day window: Dec 25 is within 90 days of Oct 20 -> repeat + false closure
  Core.analyzeRecords(records, 90);
  assert.equal(records[2].rep, true);
  assert.equal(records[2].reopen, true);
});

test('analyzeRecords and computeDashboardStats resist prototype-key ward names', () => {
  const hostileRecords = [
    { date: '2026-11-01', ward: '__proto__', text: 'Pipe leak on street', status: 'Closed', days: 2 },
    { date: '2026-11-10', ward: '__proto__', text: 'Water pipe leak again', status: 'Open', days: null },
    { date: '2026-11-12', ward: 'constructor', text: 'Streetlight bulb dark', status: 'Closed', days: 1 },
    { date: '2026-11-15', ward: 'toString', text: 'Garbage not collected', status: 'Open', days: null }
  ];

  Core.analyzeRecords(hostileRecords, 60);
  const dash = Core.computeDashboardStats(hostileRecords, 365);
  assert.equal(dash.full.total, 4);
  assert.equal(dash.full.repeats, 1);
  assert.equal(dash.full.falseClosures, 1);
  assert.equal(({}).polluted, undefined);
});

test('computeDashboardStats supports ward/department filtering and MTTR calculations', () => {
  const sample = Core.generateSampleData();
  Core.analyzeRecords(sample, 60);

  const fullDash = Core.computeDashboardStats(sample, 365);
  assert.equal(fullDash.full.total, 240);
  assert.ok(fullDash.window.avgDays > 0);
  assert.ok(fullDash.wardRanking.length === 6);

  const ward1Dash = Core.computeDashboardStats(sample, 365, { ward: 'Ward 1' });
  assert.ok(ward1Dash.window.total > 0 && ward1Dash.window.total < 240);
  assert.deepEqual(ward1Dash.activeWards, ['Ward 1']);

  const roadDash = Core.computeDashboardStats(sample, 365, { dept: 'Roads and Public Works' });
  assert.ok(roadDash.window.total > 0);
  assert.ok(roadDash.cur.every((r) => r.c && r.c.dept === 'Roads and Public Works'));
});

test('simulateImpact and evaluateNewComplaint compute accurate savings and severity', () => {
  const sample = Core.generateSampleData();
  Core.analyzeRecords(sample, 60);
  const dash = Core.computeDashboardStats(sample, 365);

  const zeroSim = Core.simulateImpact(dash.causeStats, {});
  assert.equal(zeroSim.avoidedRepeats, 0);
  assert.equal(zeroSim.costSaved, 0);

  const sim = Core.simulateImpact(dash.causeStats, { pipe: 50, road: 100 });
  const expectedAvoided = dash.causeStats.pipe.rep * 0.5 + dash.causeStats.road.rep;
  assert.ok(Math.abs(sim.avoidedRepeats - expectedAvoided) < 1e-6);
  assert.ok(Math.abs(sim.hoursSaved - expectedAvoided * Core.DEFAULT_HOURS_PER_REPEAT) < 1e-6);
  assert.ok(Math.abs(sim.costSaved - expectedAvoided * Core.DEFAULT_COST_PER_REPEAT) < 1e-6);

  const verdict = Core.evaluateNewComplaint(
    'Street light bulb dark again on main lane',
    dash.causeStats.light.top,
    sample,
    dash.maxT,
    60
  );
  assert.equal(verdict.status, 'matched');
  assert.equal(verdict.cause.id, 'light');
  assert.equal(verdict.isChronic, true);
  assert.equal(verdict.severity, 'Critical');
});

test('CSV export neutralizes spreadsheet formula injection and round-trips cleanly', () => {
  assert.equal(Core.escapeCSVCell('=cmd|"/C calc"!A0'), `"'=cmd|""/C calc""!A0"`);
  assert.equal(Core.escapeCSVCell('+1+1'), "'+1+1");
  assert.equal(Core.escapeCSVCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(Core.escapeCSVCell('-10'), "'-10");

  const csv = Core.recordsToCSV([
    { date: '2026-11-01', ward: 'Ward 1', text: '=HYPERLINK("http://evil")', status: 'Open', days: null }
  ]);
  assert.match(csv, /'=HYPERLINK/);
  const parsed = Core.parseCSV(csv);
  assert.equal(parsed[1][2], `'=HYPERLINK("http://evil")`);
});
