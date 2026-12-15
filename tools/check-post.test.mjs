import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numbers, find, wordNumbers } from './check-post.mjs';

test('pulls figures, skips years, year ranges and links', () => {
  const ns = numbers('In Nov 2026, 26 of 51 states were above their 2017-19 average; NVIDIA held 87.5% (+0.9 pp) and $4.2 billion. See https://jobs.secondorderdata.com/places/12');
  assert.deepEqual(ns.map((n) => n.value), ['26', '51', '87.5', '0.9', '4.2']);
  assert.deepEqual(ns.map((n) => n.unit), ['', '', '%', 'pt', '$B']);
});
const pages = [
  { url: 'gpu/', text: 'NVIDIA share of graphics cards on Steam 87.5 % ▲ +0.9 pp in a year. Data-center share of NVIDIA revenue has stayed between 88% and 93%. Edge Computing $8.2B ▲ +42% vs a year ago' },
  { url: 'jobs/', text: 'Unemployment was above its 2017-19 average in 26 of 50 states and DC in October 2026' },
];
test('match needs the same unit and the same context', () => {
  const [a, b, c, d] = numbers('Unemployment was above the 2017-19 average in 26 states. NVIDIA held 88% of graphics cards on Steam. Made up: 42 states. Also 93% of revenue from data centers');
  assert.equal(find(a, pages).kind, 'MATCH');
  const r = find(b, pages);
  assert.equal(r.kind, 'ROUNDED'); assert.equal(r.hit.v, '87.5');
  assert.equal(find(c, pages).kind, 'MISSING');   // "+42%" is a percentage, not a count
  assert.equal(find(d, pages).kind, 'MATCH');
});
test('a figure about something else is weak', () => {
  const [n] = numbers('Our robots fixed 93% of bugs.');
  assert.equal(find(n, pages).kind, 'WEAK');
});
test('written-out numbers go to a person', () => {
  assert.equal(wordNumbers('about three of every four launches').length, 1);
});
test('page titles and the draft\'s own links give context', () => {
  const pages = [{ url: 'https://jobs.secondorderdata.com/places/co/', title: 'Colorado jobs', text: 'Greeley, CO 5.3% 2.5% +2.8 pts Counties 64 counties, Oct 2026' }];
  const [n] = numbers('All 64 counties in Colorado are above their own average.');
  assert.equal(find(n, pages).kind, 'MATCH');
  const [m] = numbers('There are 64 of them.');
  assert.equal(find(m, pages).kind, 'WEAK');
  assert.equal(find(m, pages, ['https://jobs.secondorderdata.com/places/co/']).kind, 'WEAK');   // "them" shares nothing
});
test('a linked page uses the whole sentence; a trailing period is not part of the link', async () => {
  const pages = [{ url: 'https://jobs.secondorderdata.com/places/co/', title: 'Colorado', text: 'Unemployment, Oct 2026 4.4% +1.6 pts vs its 2017-19 average' }];
  const text = 'So Colorado ranks first, but at 4.4% it is tied. See https://jobs.secondorderdata.com/places/co/.';
  const [n] = numbers(text);
  assert.equal(find(n, pages).kind, 'WEAK');
  const links = (text.match(/https?:\/\/[^\s)\]]+/g) || []).map((u) => u.replace(/[.,;:!?]+$/, ''));
  assert.equal(find(n, pages, links).kind, 'MATCH');
});
