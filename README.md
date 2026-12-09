# secondorderdata.com

The home page for Second Order Data: one static `index.html`, served by GitHub Pages from `main`.

Live numbers on the cards come from each site's `/hub.json`, which that site builds after its own
claim checks pass (GPU: `site/src/pages/hub.json.js` in gpu-market-monitor). If a file is missing
the card shows no number. Nothing on this page is hardcoded data.

Before changing visible text, run the copy lint from gpu-market-monitor:
`node site/scripts/copy-lint.mjs /path/to/this/repo`.
