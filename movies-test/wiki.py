import urllib.request, urllib.parse, json, time, os, re
UA = "SecondOrderData-research/0.1 (contact@secondorderdata.com)"
os.makedirs("out", exist_ok=True)
q = """SELECT ?f ?art ?imdb WHERE { ?f wdt:P31 wd:Q11424 ; wdt:P495 wd:Q30 ; wdt:P577 ?d . FILTER(YEAR(?d) >= 1975)
 ?art schema:about ?f ; schema:isPartOf <https://en.wikipedia.org/> . OPTIONAL{?f wdt:P345 ?imdb} }"""
req = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q, "format": "json"}).encode(), headers={"User-Agent": UA})
rows = json.load(urllib.request.urlopen(req, timeout=180))["results"]["bindings"]
films = {}
for r in rows:
    t = urllib.parse.unquote(r["art"]["value"].split("/wiki/", 1)[1]).replace("_", " ")
    films.setdefault(t, (r["f"]["value"].rsplit("/", 1)[1], r.get("imdb", {}).get("value", "")))
print("US films 1975+ with enwiki:", len(films), flush=True)
titles = list(films)
FIELDS = ["budget", "gross", "based_on", "preceded_by", "followed_by", "released", "studio", "distributor"]
out = open("out/wiki_infobox.jsonl", "w")
for i in range(0, len(titles), 50):
    chunk = titles[i:i+50]
    p = {"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "format": "json", "formatversion": "2", "redirects": "1", "titles": "|".join(chunk), "maxlag": "5"}
    for a in range(4):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(p), headers={"User-Agent": UA}), timeout=60)); break
        except Exception as e:
            print("retry", e, flush=True); time.sleep(10)
    else: continue
    redir = {r["to"]: r["from"] for r in d["query"].get("redirects", [])}
    for pg in d["query"].get("pages", []):
        if "revisions" not in pg: continue
        txt = pg["revisions"][0]["slots"]["main"]["content"]
        m = re.search(r"\{\{\s*Infobox film(.*?)\n\}\}", txt, re.S | re.I)
        rec = {"title": pg["title"], "qid": films.get(redir.get(pg["title"], pg["title"]), ("", ""))[0]}
        if m:
            for fld in FIELDS:
                mm = re.search(r"\n\s*\|\s*" + fld + r"\s*=\s*(.*?)(?=\n\s*\||\Z)", m.group(1), re.S)
                if mm: rec[fld] = mm.group(1).strip()[:600]
        out.write(json.dumps(rec) + "\n")
    if i % 2000 == 0: print(i, flush=True)
    time.sleep(1)
out.close()
