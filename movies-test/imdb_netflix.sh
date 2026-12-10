set -x
mkdir -p out raw && cd raw
UA="SecondOrderData-research/0.1"
curl -sSfL -A "$UA" -o ratings.tsv.gz https://datasets.imdbws.com/title.ratings.tsv.gz
curl -sSfL -A "$UA" -o basics.tsv.gz https://datasets.imdbws.com/title.basics.tsv.gz
for f in all-weeks-global.tsv all-weeks-countries.tsv most-popular.tsv; do curl -sSfL -A "$UA" -o ../out/netflix-$f https://www.netflix.com/tudum/top10/data/$f || curl -sSfL -A "$UA" -o ../out/netflix-$f https://top10.netflix.com/data/$f; done
cd ..
python3 - <<'PY'
import gzip,csv,sys
csv.field_size_limit(10**9)
r={}
with gzip.open('raw/ratings.tsv.gz','rt') as f:
    for row in csv.DictReader(f,delimiter='\t',quoting=csv.QUOTE_NONE): r[row['tconst']]=(row['averageRating'],row['numVotes'])
n=0
with gzip.open('raw/basics.tsv.gz','rt') as f, gzip.open('out/imdb_movies.tsv.gz','wt') as o:
    o.write('tconst\ttitle\tyear\truntime\tgenres\trating\tvotes\n')
    for row in csv.DictReader(f,delimiter='\t',quoting=csv.QUOTE_NONE):
        if row['titleType']!='movie' or row['tconst'] not in r: continue
        a,v=r[row['tconst']]
        if int(v)<1000: continue
        o.write('\t'.join([row['tconst'],row['primaryTitle'],row['startYear'],row['runtimeMinutes'],row['genres'],a,v])+'\n'); n+=1
print('imdb movies >=1000 votes',n)
PY
ls -la out
