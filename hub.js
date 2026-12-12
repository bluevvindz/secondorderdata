// Reads each site's /hub.json for the home page cards. Every site builds its own feed after its
// own checks pass, and the sites deploy independently, so this reader must cope with any of them
// being late, missing, broken, from an older version, or from a newer one. Nothing here is typed in
// by hand: every number and sentence a card shows comes from the feed.
//
// Feed contract (version 1 fields stay valid; version 2 only adds optional fields):
//   name, url                 the site
//   updated                   ISO time of the data snapshot behind the deployed build (each pipeline run
//                             stamps it, so it says when the site last updated, not that the data is new)
//   expect_every_hours        v2, optional: normal rebuild cadence; a card is marked out of date
//                             once `updated` is older than twice this (default 24 h, so 48 h)
//   stat.value, stat.label    the number and the sentence, printed as is; the label names its own period
//   stat.period_end           v2, optional: YYYY-MM-DD true end of the period the number covers
//   stat.period_label         v2, optional: the period in words, shown when the label doesn't already say it
//   stat.stale, stat.stale_reason  v2, optional: the source data is older than its usual release
//   stat.as_of                v1, ambiguous (build day for some sites, a chart bucket for another),
//                             so it is never shown as the period of the number
//
// parseHub() is pure, so it is tested in node (hub.test.mjs). renderCard() and loadAll() touch the page.

const MAX_VALUE = 24;
const MAX_LABEL = 400;
const MAX_NOTE = 200;
const HOUR = 36e5;

const clean = (s, max) => {
  if (typeof s !== 'string') return '';
  // Collapse whitespace and drop control characters; refuse anything too long rather than cut a
  // sentence in half (a truncated claim can say something the site never said).
  const t = s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > 0 && t.length <= max ? t : '';
};

const time = (iso) => {
  if (typeof iso !== 'string' || !iso) return NaN;
  return Date.parse(iso);
};

const day = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function rebuiltText(updatedMs, nowMs) {
  const h = (nowMs - updatedMs) / HOUR;
  if (h < 1) return 'Site updated under an hour ago';
  if (h < 48) { const n = Math.round(h); return `Site updated ${n} hour${n === 1 ? '' : 's'} ago`; }
  return `Site updated ${day(updatedMs)}`;
}

// Returns what a card should show, or { ok: false, why } when the feed can't be used at all.
//   value, label   '' when the feed has no usable stat (the card then shows no number)
//   period         '' or the period in words, only when the label doesn't already contain it
//   rebuilt        '' or the "Site updated ..." line
//   outdated       true when the site hasn't rebuilt for longer than its own cadence allows
//   sourceNote     '' or the feed's own note that its source data is older than usual
export function parseHub(raw, { now = Date.now(), host = '' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, why: 'not an object' };
  const version = raw.version === undefined ? 1 : raw.version;
  if (typeof version !== 'number' || !Number.isFinite(version) || version < 1) return { ok: false, why: 'bad version' };
  // A feed that names another site was served from the wrong place: show nothing from it.
  if (host && typeof raw.url === 'string' && raw.url) {
    let feedHost = '';
    try { feedHost = new URL(raw.url).host; } catch { return { ok: false, why: 'bad url' }; }
    if (feedHost !== host) return { ok: false, why: `feed is for ${feedHost}` };
  }

  const out = { ok: true, version, value: '', label: '', period: '', rebuilt: '', outdated: false, sourceNote: '' };

  const updated = time(raw.updated);
  // A build time in the future (beyond clock skew) is wrong, so it isn't shown or trusted.
  const updatedOk = Number.isFinite(updated) && updated <= now + HOUR;
  if (updatedOk) {
    out.rebuilt = rebuiltText(Math.min(updated, now), now);
    const every = Number(raw.expect_every_hours);
    const cadence = Number.isFinite(every) && every > 0 ? Math.min(Math.max(every, 1), 24 * 40) : 24;
    if (now - updated > 2 * cadence * HOUR) {
      out.outdated = true;
      out.rebuilt = `Not updated since ${day(updated)}`;
    }
  }

  const s = raw.stat;
  if (s && typeof s === 'object' && !Array.isArray(s)) {
    const value = clean(s.value, MAX_VALUE);
    const label = clean(s.label, MAX_LABEL);
    if (value && label) {
      out.value = value;
      out.label = label;
      const pl = clean(s.period_label, 80);
      const pe = typeof s.period_end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.period_end) ? Date.parse(s.period_end + 'T00:00:00Z') : NaN;
      // A period that ends after the site was built (or after now) can't be right: leave it out.
      const limit = updatedOk ? Math.min(updated, now) : now;
      const periodOk = !Number.isFinite(pe) || pe <= limit + 24 * HOUR;
      if (pl && periodOk && !label.toLowerCase().includes(pl.toLowerCase())) out.period = `Latest data: ${pl}`;
      if (s.stale === true) out.sourceNote = clean(s.stale_reason, MAX_NOTE) || 'Some source data behind this number is older than usual.';
    }
  }
  return out;
}

// Fetch one feed with a timeout. Any failure (network, HTTP error, bad JSON) returns null.
export async function fetchHub(url, { timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    const r = await fetchImpl(url, { cache: 'no-cache', signal: ctl?.signal });
    if (!r || !r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Fill one card. Expects .stat (.v, .l, .p, .n) and .upd inside the card; any missing piece is skipped.
export function renderCard(card, h) {
  if (!h || !h.ok) return;
  const q = (sel) => card.querySelector(sel);
  const box = q('.stat');
  if (box && h.value) {
    const set = (sel, text) => { const el = box.querySelector(sel); if (el) { el.textContent = text; el.hidden = !text; } };
    set('.v', h.value);
    set('.l', h.label);
    set('.p', h.period);
    set('.n', h.sourceNote);
    box.classList.remove('empty');
  }
  const upd = q('.upd');
  if (upd && h.rebuilt) {
    upd.textContent = h.rebuilt;
    upd.classList.toggle('late', h.outdated);
  }
}

// Each card loads on its own, so one broken feed never touches the others.
export function loadAll(root = document, opts = {}) {
  return Promise.all([...root.querySelectorAll('[data-hub]')].map(async (card) => {
    try {
      const url = card.dataset.hub;
      const raw = await fetchHub(url, opts);
      if (raw == null) return;
      renderCard(card, parseHub(raw, { now: opts.now ?? Date.now(), host: new URL(url).host }));
    } catch { /* this card stays plain */ }
  }));
}
