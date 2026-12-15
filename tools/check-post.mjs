// Outreach number check: every number in a draft post must be on one of our live pages.
//
//   node tools/check-post.mjs draft.txt          (or POST_TEXT="..." node tools/check-post.mjs)
//
// Drafts for LinkedIn, Reddit, X, Bluesky and DMs are written by people and AI, so the numbers in
// them are typed. This script doesn't trust any of them. It opens the live sites in a browser (so
// numbers filled in by scripts count), reads the text a visitor sees on every page, and for each
// number in the draft prints the page and the words around it where that exact figure appears.
//   MATCH     the same figure, same unit (%, points, $, count), on a page whose words around it share
//             at least two words with the draft's sentence; the line shows where, to confirm by eye
//   ROUNDED   only a more precise figure appears in that context (draft 88%, page 87.5%): use the
//             page's figure or confirm the rounding is honest
//   WEAK      the figure is on a page, but about something else ("42 states" vs "+42%"): check it
// Context = words shared by the draft's clause and the page's words around the figure or its title.
// On a page the draft links to, one shared word is enough.
//   MISSING   on no page: take it out or put it on the site first
//   BY HAND   numbers written as words ("three of every four"): no machine check, verify by hand
// Exit 1 when any number is WEAK or MISSING. Years (1900-2099), and numbers inside links, are skipped.
//
// Sites come from SITES (comma-separated base URLs); default: every Second Order Data site.
// Each site's page list comes from its /build.json (written at build time), else its homepage links.
// Run by .github/workflows/check-post.yml (Actions can reach the live sites); runs anywhere that can.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PW_DIR ? `${process.env.PW_DIR}/` : import.meta.url);
const SITES = (process.env.SITES || 'https://gpu.secondorderdata.com,https://jobs.secondorderdata.com,https://space.secondorderdata.com,https://football.secondorderdata.com,https://secondorderdata.com')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const MAX_PAGES = Number(process.env.MAX_PAGES || 80);

const NUM = /(?<![\w.])([+−-]?)(\$?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(%|percent|pp|pts?|points?|[kKmMbB]n?\b|billion|million|trillion|x\b)?/g;
const WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred|thousand|half|third|quarter|double[sd]?|triple[sd]?|twice)\b/gi;
const YEAR = /^(19|20)\d\d$/;

export function numbers(text) {
  const blank = (m) => ' '.repeat(m.length);   // same length, so positions still point into `text`
  const clean = text.replace(/https?:\/\/\S+/g, blank).replace(/\b[\w.-]+\.(?:com|org|gov|io)\S*/g, blank)
    .replace(/\b((?:19|20)\d\d)\s?[-–]\s?(?:(?:19|20)?\d\d)\b/g, (m) => m.replace(/\d/g, '#'));   // year ranges (2017-19)
  const out = [];
  for (const m of clean.matchAll(NUM)) {
    const digits = m[3].replace(/,/g, '') + (m[4] || '');
    if (!m[4] && !m[2] && !m[5] && YEAR.test(digits)) continue;
    out.push({ raw: m[0].trim(), value: digits, unit: unitOf(m), at: m.index, context: sentence(text, m.index, m[0].length), clause: clause(text, m.index, m[0].length) });
  }
  return out;
}

export function wordNumbers(text) {
  return [...new Set([...text.matchAll(WORDS)].map((m) => text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ').trim()))];
}

// %, percentage points, money and plain counts are different things: 88% never matches "$88" or "88 states"
export function unitOf(m) {
  const u = (m[5] || '').toLowerCase();
  if (u === '%' || u === 'percent') return '%';
  if (/^(pp|pts?|points?)$/.test(u)) return 'pt';
  return (m[2] ? '$' : '') + (/^(b|bn|billion)$/.test(u) ? 'B' : /^(m|million)$/.test(u) ? 'M' : /^(k)$/.test(u) ? 'K' : u === 'trillion' ? 'T' : u === 'x' ? 'x' : '');
}
// The draft's own sentence around a number (decimal points don't end a sentence).
function sentence(text, at, len) {
  const before = text.slice(0, at), after = text.slice(at + len);
  const a = Math.max(...['. ', '! ', '? ', '; ', '\n'].map((d) => before.lastIndexOf(d))) + 1;
  const ends = ['. ', '! ', '? ', '; ', '\n'].map((d) => after.indexOf(d)).filter((i) => i >= 0);
  return text.slice(a, at + len + (ends.length ? Math.min(...ends) + 1 : after.length)).replace(/\s+/g, ' ').trim();
}
// The part of that sentence between commas: what the number is about ("and NVIDIA held 88% of cards").
function clause(text, at, len) {
  const sen = sentence(text, at, len), i = sen.indexOf(text.slice(at, at + len));
  const a = sen.lastIndexOf(', ', i) + 1, b = sen.indexOf(', ', i + len);
  return sen.slice(a, b < 0 ? sen.length : b);
}
const STOP = new Set('average pandemic percent point rate that this with from were have been than their they them over under above below more less into each about only also what when which while where your ours year years month months week weeks share data site page'.split(' '));
const words = (s) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) || []).map((w) => w.replace(/(?<=[a-z]{3})s$/, '')).filter((w) => !STOP.has(w)));
const IN_CONTEXT = 2;   // words the draft's clause must share with the page's snippet (fewer if the clause has fewer)
// Where a page shows this figure: the snippet that shares the most words with the draft's sentence.
// A page the draft links to is the page it points readers at: one shared word is enough there.
export function find(n, pages, links = []) {
  const exact = [], rounded = [];
  const dp = (n.value.split('.')[1] || '').length;
  const want = words(n.clause || n.context), wantAll = words(n.context), need0 = Math.max(1, Math.min(IN_CONTEXT, want.size));
  const norm = (u) => u.replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/?$/, '/');
  const linked = new Set(links.map(norm));
  for (const p of pages) {
    // on a page the draft links to, the draft's whole sentence counts and one shared word is enough
    const onLink = linked.has(norm(p.url));
    const need = onLink ? 1 : need0, ctx = onLink ? wantAll : want;
    const titleWords = words(p.title || '');
    for (const m of p.text.matchAll(NUM)) {
      if (unitOf(m) !== n.unit) continue;
      const v = m[3].replace(/,/g, '') + (m[4] || '');
      const snip = p.text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).replace(/\s+/g, ' ').trim();
      // the page's title counts as context: "Colorado" is in the title, not beside each table cell
      const score = [...new Set([...words(snip), ...titleWords])].filter((w) => ctx.has(w)).length;
      const ok = score >= need;
      if (v === n.value) exact.push({ url: p.url, snip, score, ok });
      else if (m[4] && (m[4].length - 1) > dp && Number(Number(v).toFixed(dp)) === Number(n.value)) rounded.push({ url: p.url, snip, score, ok, v });
    }
  }
  const best = (xs) => xs.sort((a, b) => (b.ok - a.ok) || (b.score - a.score))[0];
  const e = best(exact), r = best(rounded);
  if (e?.ok) return { kind: 'MATCH', hit: e, count: exact.length };
  if (r?.ok) return { kind: 'ROUNDED', hit: r, count: rounded.length };
  if (e) return { kind: 'WEAK', hit: e, count: exact.length };
  return { kind: 'MISSING' };
}

async function pagesOf(browser, site) {
  let paths = [];
  try {
    const r = await fetch(`${site}/build.json?v=${Date.now()}`);
    if (r.ok) paths = Object.keys((await r.json()).pages || {});
  } catch { /* no build.json: fall back to homepage links */ }
  const page = await browser.newPage();
  const out = [];
  const read = async (path) => {
    try {
      const res = await page.goto(`${site}${path}`, { waitUntil: 'networkidle', timeout: 45_000 });
      if (!res || !res.ok()) return;
      await page.waitForTimeout(1000);
      out.push({ url: `${site}${path}`, title: await page.title(), text: (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ') });
    } catch (e) { console.error(`  could not read ${site}${path}: ${e.message.split('\n')[0]}`); }
  };
  if (!paths.length) {
    await read('/');
    const links = await page.evaluate((o) => [...document.querySelectorAll('a[href]')].map((a) => new URL(a.href, location.href)).filter((u) => u.origin === o).map((u) => u.pathname), new URL(site).origin).catch(() => []);
    paths = [...new Set(links)].filter((p) => p !== '/');
  } else {
    paths = paths.slice(0, MAX_PAGES);
  }
  for (const p of paths.slice(0, MAX_PAGES)) if (!out.some((x) => x.url === `${site}${p}`)) await read(p);
  await page.close();
  return out;
}

async function main() {
  const file = process.argv[2];
  const text = file ? readFileSync(file, 'utf8') : process.env.POST_TEXT || '';
  if (!text.trim()) { console.error('usage: node tools/check-post.mjs draft.txt (or POST_TEXT=...)'); return 2; }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pages = [];
  for (const s of SITES) {
    const got = await pagesOf(browser, s);
    console.log(`read ${got.length} pages on ${s}`);
    pages.push(...got);
  }
  await browser.close();
  if (!pages.length) { console.error('could not read any site: nothing was checked'); return 2; }

  const links = (text.match(/https?:\/\/[^\s)\]]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, ''));
  const lines = [];
  const tally = { MATCH: 0, ROUNDED: 0, WEAK: 0, MISSING: 0 };
  const note = { MATCH: '', ROUNDED: 'page shows a more precise figure: use it, or confirm the rounding', WEAK: 'this figure is on a page, but about something else: check it', MISSING: 'on no page' };
  for (const n of numbers(text)) {
    const f = find(n, pages, links);
    tally[f.kind]++;
    const where = f.hit ? `${f.hit.url}${f.count > 1 ? ` (+${f.count - 1} more)` : ''}` : '';
    lines.push(`${f.kind.padEnd(8)} ${n.raw.padEnd(10)} ${[where, note[f.kind]].filter(Boolean).join('  ')}\n         draft: ${n.context}` + (f.hit ? `\n         page:  …${f.hit.snip}…` : ''));
  }
  for (const w of wordNumbers(text)) lines.push(`BY HAND  …${w}…`);
  console.log(`\n${lines.join('\n\n')}\n`);
  const total = numbers(text).length, bad = tally.MISSING + tally.WEAK;
  console.log(bad ? `FAIL: ${tally.MISSING} of ${total} numbers are on no page and ${tally.WEAK} only appear about something else. Fix or source them before posting.`
    : `OK: all ${total} numbers appear on a live page in the same context${tally.ROUNDED ? ` (${tally.ROUNDED} rounded: confirm)` : ''}. Still read each line: same figure, same fact, same period?`);
  return bad ? 1 : 0;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) process.exitCode = await main();
