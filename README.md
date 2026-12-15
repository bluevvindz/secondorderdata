# secondorderdata.com

The home page for Second Order Data: one static `index.html`, served by GitHub Pages from `main`.

Live numbers on the cards come from each site's `/hub.json`, which that site builds after its own
claim checks pass (GPU: `site/src/pages/hub.json.js` in gpu-market-monitor). If a file is missing
the card shows no number. Nothing on this page is hardcoded data.

`hub.js` reads the feeds (`index.html` calls its `loadAll()`), and states the feed contract at the
top: version 1 fields stay valid, version 2 adds optional `expect_every_hours`, `stat.period_end`,
`stat.period_label`, `stat.stale` and `stat.stale_reason`. Each card validates and fails on its own.
The card's meta line says when the site last updated; the number's own label names its period.
Tests: `node --test hub.test.mjs` (current, out-of-date, stale-source, legacy, newer-version,
wrong-site, bad-date, broken and timed-out feeds).

Before changing visible text, run the copy lint from gpu-market-monitor:
`node site/scripts/copy-lint.mjs /path/to/this/repo`.

## Checking a post before it goes out

Every number in a LinkedIn, Reddit, X, Bluesky or DM draft must be on one of our live pages, saying the
same thing. Run the `check-post` workflow (Actions tab, paste the draft), or locally where the sites are
reachable: `node tools/check-post.mjs draft.txt` (needs Playwright). Each number gets a line: MATCH,
ROUNDED (use the page's figure or confirm), WEAK (the figure is on a page but about something else),
MISSING, or BY HAND (numbers written as words). WEAK or MISSING fails. Tests: `node --test tools/check-post.test.mjs`.
