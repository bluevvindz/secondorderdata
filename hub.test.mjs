// Tests for hub.js, the home page's reader of each site's /hub.json. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHub, fetchHub, renderCard, loadAll, rebuiltText } from './hub.js';

const NOW = Date.parse('2026-12-12T09:00:00Z');
const H = 36e5;
const iso = (ms) => new Date(ms).toISOString();

// Shapes copied from the three producers as they stood at the audit (version 1).
const gpuV1 = {
  version: 1, name: 'GPU Market Monitor', url: 'https://gpu.secondorderdata.com/', updated: iso(NOW - 3 * H),
  stat: { value: '90%', label: "of NVIDIA's revenue came from data centers in the quarter ended Oct 26, 2026.", as_of: '2026-07-01' },
};
const jobsV1 = {
  version: 1, name: 'Labor Market Monitor', url: 'https://jobs.secondorderdata.com/', updated: iso(NOW - 5 * H),
  stat: { value: '3.3%', label: 'of US jobs went to new hires each month (six months to October 2026), below the 2017-19 average of 3.8%. Layoffs, at 1.1%, are close to their 2017-19 average of 1.2%.', as_of: '2026-10' },
};
const spaceV1 = {
  version: 1, name: 'Space', url: 'https://space.secondorderdata.com/', updated: iso(NOW - 2 * H),
  stat: { value: '17,687', label: 'working satellites circling Earth as of Dec 11, 2026.', as_of: '2026-12-12' },
};

test('current v1 feeds render their value and label as published', () => {
  for (const [f, host] of [[gpuV1, 'gpu.secondorderdata.com'], [jobsV1, 'jobs.secondorderdata.com'], [spaceV1, 'space.secondorderdata.com']]) {
    const h = parseHub(f, { now: NOW, host });
    assert.equal(h.ok, true);
    assert.equal(h.value, f.stat.value);
    assert.equal(h.label, f.stat.label);
    assert.equal(h.outdated, false);
    assert.match(h.rebuilt, /^Site updated \d+ hours? ago$/);
  }
});

test('v1 as_of is never shown as the period (GPU chart bucket 2026-07-01 vs quarter end Oct 26)', () => {
  const h = parseHub(gpuV1, { now: NOW, host: 'gpu.secondorderdata.com' });
  assert.equal(h.period, '');
  assert.doesNotMatch(JSON.stringify(h), /2026-07-01|Jul/);
});

test('the meta line says when the site was rebuilt, not that the data is new', () => {
  assert.equal(rebuiltText(NOW - 10 * 60e3, NOW), 'Site updated under an hour ago');
  assert.equal(rebuiltText(NOW - 1 * H, NOW), 'Site updated 1 hour ago');
  assert.equal(rebuiltText(NOW - 47 * H, NOW), 'Site updated 47 hours ago');
  assert.equal(rebuiltText(NOW - 72 * H, NOW), 'Site updated Dec 9, 2026');
});

test('a site that stopped rebuilding is marked out of date, with its own cadence when given', () => {
  const old = { ...spaceV1, updated: iso(NOW - 49 * H) };
  const h = parseHub(old, { now: NOW, host: 'space.secondorderdata.com' });
  assert.equal(h.outdated, true);
  assert.equal(h.rebuilt, 'Not updated since Dec 10, 2026');
  assert.equal(h.value, '17,687', 'the number stays: its label names its own date');
  // boundary: exactly 2x cadence is not yet late
  assert.equal(parseHub({ ...spaceV1, updated: iso(NOW - 48 * H) }, { now: NOW }).outdated, false);
  // a feed that rebuilds every 3 hours: 7 hours without a rebuild is late
  assert.equal(parseHub({ ...gpuV1, version: 2, expect_every_hours: 3, updated: iso(NOW - 7 * H) }, { now: NOW }).outdated, true);
  assert.equal(parseHub({ ...gpuV1, version: 2, expect_every_hours: 3, updated: iso(NOW - 5 * H) }, { now: NOW }).outdated, false);
  // nonsense cadence falls back to the default
  assert.equal(parseHub({ ...gpuV1, expect_every_hours: -4, updated: iso(NOW - 30 * H) }, { now: NOW }).outdated, false);
});

test('fresh build with old source data (jobs Indeed case): number kept, source note shown', () => {
  const f = { ...jobsV1, version: 2, stat: { ...jobsV1.stat, stale: true, stale_reason: 'Indeed postings data is 29 days old; it usually updates weekly.' } };
  const h = parseHub(f, { now: NOW, host: 'jobs.secondorderdata.com' });
  assert.equal(h.outdated, false);
  assert.equal(h.value, '3.3%');
  assert.equal(h.sourceNote, 'Indeed postings data is 29 days old; it usually updates weekly.');
  const bare = parseHub({ ...f, stat: { ...f.stat, stale_reason: undefined } }, { now: NOW });
  assert.match(bare.sourceNote, /older than usual/);
});

test('v2 period label shows only when the label lacks it, and never when it ends in the future', () => {
  const base = { version: 2, url: 'https://gpu.secondorderdata.com/', updated: iso(NOW - H) };
  const a = parseHub({ ...base, stat: { value: '90%', label: "of NVIDIA's revenue came from data centers.", period_end: '2026-10-26', period_label: 'quarter ended Oct 26, 2026' } }, { now: NOW });
  assert.equal(a.period, 'Latest data: quarter ended Oct 26, 2026');
  const b = parseHub({ ...base, stat: { value: '90%', label: "of NVIDIA's revenue came from data centers in the quarter ended Oct 26, 2026.", period_end: '2026-10-26', period_label: 'quarter ended Oct 26, 2026' } }, { now: NOW });
  assert.equal(b.period, '');
  const future = parseHub({ ...base, stat: { value: '90%', label: 'x', period_end: '2027-01-25', period_label: 'quarter ended Jan 25, 2027' } }, { now: NOW });
  assert.equal(future.period, '', 'a period ending after the build is a mismatched date');
  assert.equal(future.value, '90%');
});

test('legacy and partial feeds: no version, no stat, missing fields', () => {
  const noVersion = parseHub({ name: 'x', updated: iso(NOW - H), stat: { value: '1', label: 'one thing.' } }, { now: NOW });
  assert.equal(noVersion.ok, true); assert.equal(noVersion.value, '1');
  const noStat = parseHub({ version: 1, updated: iso(NOW - H), stat: null }, { now: NOW });
  assert.equal(noStat.ok, true); assert.equal(noStat.value, ''); assert.match(noStat.rebuilt, /updated/);
  const noUpdated = parseHub({ version: 1, stat: { value: '1', label: 'one.' } }, { now: NOW });
  assert.equal(noUpdated.rebuilt, ''); assert.equal(noUpdated.outdated, false);
  const halfStat = parseHub({ version: 1, stat: { value: '1' } }, { now: NOW });
  assert.equal(halfStat.value, '', 'a number without its sentence is not shown');
  const numberValue = parseHub({ version: 1, stat: { value: 17687, label: 'satellites.' } }, { now: NOW });
  assert.equal(numberValue.value, '', 'value must be the formatted string the site chose');
});

test('a newer feed version still shows the fields this reader knows', () => {
  const h = parseHub({ ...spaceV1, version: 3, something_new: { x: 1 } }, { now: NOW, host: 'space.secondorderdata.com' });
  assert.equal(h.ok, true); assert.equal(h.value, '17,687');
});

test('broken feeds are refused whole', () => {
  for (const bad of [null, 'text', 42, [], { version: 'two' }, { version: 0 }, { version: NaN }]) {
    assert.equal(parseHub(bad, { now: NOW }).ok, false, JSON.stringify(bad));
  }
  assert.equal(parseHub({ ...gpuV1 }, { now: NOW, host: 'jobs.secondorderdata.com' }).ok, false, 'feed for another site');
  assert.equal(parseHub({ ...gpuV1, url: 'not a url' }, { now: NOW, host: 'gpu.secondorderdata.com' }).ok, false);
});

test('bad text and bad dates are dropped, never cut or trusted', () => {
  const long = parseHub({ version: 1, stat: { value: '1', label: 'x'.repeat(401) } }, { now: NOW });
  assert.equal(long.value, '');
  const ctl = parseHub({ version: 1, stat: { value: '1\n', label: 'a\u0000 b\t c' } }, { now: NOW });
  assert.equal(ctl.value, '1'); assert.equal(ctl.label, 'a b c');
  const future = parseHub({ ...spaceV1, updated: iso(NOW + 5 * H) }, { now: NOW });
  assert.equal(future.rebuilt, ''); assert.equal(future.outdated, false);
  const skew = parseHub({ ...spaceV1, updated: iso(NOW + 10 * 60e3) }, { now: NOW });
  assert.equal(skew.rebuilt, 'Site updated under an hour ago');
  const garbage = parseHub({ ...spaceV1, updated: 'yesterday' }, { now: NOW });
  assert.equal(garbage.rebuilt, '');
});

test('fetchHub returns null on HTTP errors, bad JSON, network failure and timeout', async () => {
  const ok = await fetchHub('u', { fetchImpl: async () => ({ ok: true, json: async () => gpuV1 }) });
  assert.deepEqual(ok, gpuV1);
  assert.equal(await fetchHub('u', { fetchImpl: async () => ({ ok: false, status: 404 }) }), null);
  assert.equal(await fetchHub('u', { fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } }) }), null);
  assert.equal(await fetchHub('u', { fetchImpl: async () => { throw new TypeError('offline'); } }), null);
  const hang = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
  assert.equal(await fetchHub('u', { fetchImpl: hang, timeoutMs: 20 }), null);
});

// A tiny stand-in for the page, enough for renderCard and loadAll.
function el(cls = '') {
  const kids = {};
  const e = {
    textContent: '', hidden: false, dataset: {}, cls: new Set(cls.split(' ').filter(Boolean)),
    classList: { remove: (c) => e.cls.delete(c), add: (c) => e.cls.add(c), toggle: (c, on) => (on ? e.cls.add(c) : e.cls.delete(c)), contains: (c) => e.cls.has(c) },
    querySelector: (sel) => kids[sel] || null,
    add: (sel, child) => { kids[sel] = child; return child; },
  };
  return e;
}
function card(hub) {
  const c = el('site'); c.dataset.hub = hub;
  const box = c.add('.stat', el('stat empty'));
  for (const s of ['.v', '.l', '.p', '.n']) box.add(s, el());
  c.add('.upd', el('upd'));
  return c;
}

test('one broken card does not disturb the others', async () => {
  const cards = [card('https://gpu.secondorderdata.com/hub.json'), card('https://jobs.secondorderdata.com/hub.json'), card('https://space.secondorderdata.com/hub.json')];
  const root = { querySelectorAll: () => cards };
  const fetchImpl = async (url) => {
    if (url.includes('gpu')) return { ok: true, json: async () => gpuV1 };
    if (url.includes('jobs')) throw new TypeError('offline');
    return { ok: true, json: async () => ({ ...spaceV1, updated: iso(NOW - 100 * H) }) };
  };
  await loadAll(root, { fetchImpl, now: NOW });
  const [g, j, s] = cards;
  assert.equal(g.querySelector('.stat').querySelector('.v').textContent, '90%');
  assert.equal(g.querySelector('.stat').classList.contains('empty'), false);
  assert.equal(g.querySelector('.stat').querySelector('.p').hidden, true);
  assert.equal(j.querySelector('.stat').classList.contains('empty'), true, 'failed card stays plain');
  assert.equal(j.querySelector('.upd').textContent, '');
  assert.equal(s.querySelector('.upd').textContent, 'Not updated since Dec 8, 2026');
  assert.equal(s.querySelector('.upd').classList.contains('late'), true);
});

test('renderCard ignores refused feeds and cards missing parts', () => {
  const c = card('https://gpu.secondorderdata.com/hub.json');
  renderCard(c, { ok: false });
  assert.equal(c.querySelector('.stat').classList.contains('empty'), true);
  const bare = el('site');
  renderCard(bare, parseHub(gpuV1, { now: NOW }));
});
