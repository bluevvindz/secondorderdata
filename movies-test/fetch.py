import urllib.request, urllib.parse, json, csv, gzip, time, os, sys
UA = "SecondOrderData-research/0.1 (contact@secondorderdata.com)"
OUT = "out"; os.makedirs(OUT, exist_ok=True)
EP = "https://query.wikidata.org/sparql"
def sparql(name, q):
    for attempt in range(3):
        try:
            req = urllib.request.Request(EP, data=urllib.parse.urlencode({"query": q, "format": "json"}).encode(),
                                         headers={"User-Agent": UA, "Accept": "application/sparql-results+json"})
            d = json.load(urllib.request.urlopen(req, timeout=120))
            rows = [{k: v["value"] for k, v in b.items()} for b in d["results"]["bindings"]]
            cols = d["head"]["vars"]
            with open(f"{OUT}/{name}.csv", "w", newline="") as f:
                w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(rows)
            print(name, len(rows), flush=True); time.sleep(5); return
        except Exception as e:
            print(name, "ERR", e, flush=True); time.sleep(20)
FILM = "?f wdt:P31/wdt:P279* wd:Q11424 ."
FILMQ = "?f wdt:P31 ?t . VALUES ?t { wd:Q11424 wd:Q24862 wd:Q202866 wd:Q229390 wd:Q24869 wd:Q506240 wd:Q1257444 wd:Q130232 wd:Q188473 wd:Q157394 wd:Q319221 wd:Q20667187 wd:Q2484376 wd:Q645928 wd:Q1054574 }"
Q = {
"budget": """SELECT ?f ?imdb ?amt ?unit ?pit WHERE { ?f p:P2130 ?s . ?s psv:P2130 ?v . ?v wikibase:quantityAmount ?amt ; wikibase:quantityUnit ?unit . OPTIONAL{?s pq:P585 ?pit} OPTIONAL{?f wdt:P345 ?imdb} }""",
"boxoffice": """SELECT ?f ?amt ?unit ?place ?pit WHERE { ?f wdt:P2130 [] . ?f p:P2142 ?s . ?s psv:P2142 ?v . ?v wikibase:quantityAmount ?amt ; wikibase:quantityUnit ?unit . OPTIONAL{?s pq:P3005 ?place} OPTIONAL{?s pq:P585 ?pit} }""",
"filmmeta": """SELECT ?f ?fLabel ?date ?imdb ?type WHERE { ?f wdt:P2130 [] ; wdt:P31 ?type . OPTIONAL{?f wdt:P577 ?date} OPTIONAL{?f wdt:P345 ?imdb} SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }""",
"lineage": """SELECT ?f ?prop ?o WHERE { ?f wdt:P2130 [] . VALUES ?prop { wdt:P179 wdt:P155 wdt:P144 wdt:P4969 wdt:P1877 wdt:P941 wdt:P8371 } ?f ?prop ?o . }""",
"genre": """SELECT ?f ?g WHERE { ?f wdt:P2130 [] ; wdt:P136 ?g . }""",
"country": """SELECT ?f ?c WHERE { ?f wdt:P2130 [] ; wdt:P495 ?c . }""",
"oscar_wins": """SELECT ?f ?award ?awardLabel ?pit WHERE { ?f p:P166 ?s . ?s ps:P166 ?award . ?award wdt:P31 wd:Q19020 . OPTIONAL{?s pq:P585 ?pit} SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }""",
"oscar_noms": """SELECT ?f ?award ?pit WHERE { ?f p:P1411 ?s . ?s ps:P1411 ?award . ?award wdt:P31 wd:Q19020 . OPTIONAL{?s pq:P585 ?pit} }""",
"bp_noms": """SELECT ?f ?fLabel ?imdb ?pit ?win WHERE { { ?f p:P1411 ?s . ?s ps:P1411 wd:Q102427 . OPTIONAL{?s pq:P585 ?pit} BIND(0 AS ?win) } UNION { ?f p:P166 ?s . ?s ps:P166 wd:Q102427 . OPTIONAL{?s pq:P585 ?pit} BIND(1 AS ?win) } OPTIONAL{?f wdt:P345 ?imdb} SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }""",
"reviews": """SELECT ?f ?imdb ?score ?by ?pit WHERE { ?f wdt:P31 wd:Q11424 ; p:P444 ?s . ?s ps:P444 ?score . OPTIONAL{?s pq:P447 ?by} OPTIONAL{?s pq:P585 ?pit} OPTIONAL{?f wdt:P345 ?imdb} }""",
"ids": """SELECT ?f ?imdb ?rt ?mc ?tmdb WHERE { ?f wdt:P31 wd:Q11424 ; wdt:P345 ?imdb . OPTIONAL{?f wdt:P1258 ?rt} OPTIONAL{?f wdt:P1712 ?mc} OPTIONAL{?f wdt:P4947 ?tmdb} FILTER(BOUND(?rt) || BOUND(?mc)) }""",
}
only = sys.argv[1:] or list(Q)
for k in only: sparql(k, Q[k])
