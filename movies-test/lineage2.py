import urllib.request, urllib.parse, json, csv, os, time
UA = "SecondOrderData-research/0.1 (contact@secondorderdata.com)"
os.makedirs("out", exist_ok=True)
Q = {
"series_pos": """SELECT ?f ?series ?ord WHERE { ?f wdt:P31 wd:Q11424 ; wdt:P495 wd:Q30 ; p:P179 ?s . ?s ps:P179 ?series . OPTIONAL{?s pq:P1545 ?ord} }""",
"follows": """SELECT ?f ?prev WHERE { ?f wdt:P31 wd:Q11424 ; wdt:P495 wd:Q30 ; wdt:P155 ?prev . ?prev wdt:P31 wd:Q11424 . }""",
"film_types": """SELECT ?f ?t WHERE { ?f wdt:P31 ?t ; wdt:P495 wd:Q30 . VALUES ?t { wd:Q1257444 wd:Q52162262 wd:Q1154710 wd:Q24862 wd:Q20650540 } }""",
"based_on": """SELECT ?f ?src ?srctype WHERE { ?f wdt:P31 wd:Q11424 ; wdt:P495 wd:Q30 ; wdt:P144 ?src . OPTIONAL{?src wdt:P31 ?srctype} }""",
}
for k, q in Q.items():
    req = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": q, "format": "json"}).encode(), headers={"User-Agent": UA})
    d = json.load(urllib.request.urlopen(req, timeout=180))
    rows = [{c: b.get(c, {}).get("value", "") for c in d["head"]["vars"]} for b in d["results"]["bindings"]]
    with open(f"out/{k}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, d["head"]["vars"]); w.writeheader(); w.writerows(rows)
    print(k, len(rows), flush=True); time.sleep(5)
