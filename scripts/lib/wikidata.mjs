// Trayectoria y datos personales desde Wikidata (CC0).
// Cruza por fecha de nacimiento + nacionalidad uruguaya + coincidencia de nombre.

const ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'legionarios-uy/0.1 (calendario de futbolistas)';

const norm = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z]+/).filter((t) => t.length >= 3);

const year = (v) => (v ? Number(v.slice(0, 4)) : null);

function buildQuery(dobs) {
  const values = dobs.map((d) => `"${d}T00:00:00Z"^^xsd:dateTime`).join(' ');
  return `
SELECT ?p ?nameEs ?nameEn ?dob ?height ?birthplaceLabel ?article ?teamLabel ?start ?end ?apps ?goals ?isNational WHERE {
  VALUES ?dob { ${values} }
  ?p wdt:P569 ?dob; wdt:P106 wd:Q937857; wdt:P27 wd:Q77.
  OPTIONAL { ?p rdfs:label ?nameEs FILTER(LANG(?nameEs) = "es") }
  OPTIONAL { ?p rdfs:label ?nameEn FILTER(LANG(?nameEn) IN ("mul", "en")) }
  OPTIONAL { ?p wdt:P2048 ?height }
  OPTIONAL { ?p wdt:P19 ?birthplace }
  OPTIONAL { ?article schema:about ?p; schema:isPartOf <https://es.wikipedia.org/> }
  OPTIONAL {
    ?p p:P54 ?st. ?st ps:P54 ?team.
    OPTIONAL { ?st pq:P580 ?start } OPTIONAL { ?st pq:P582 ?end }
    OPTIONAL { ?st pq:P1350 ?apps } OPTIONAL { ?st pq:P1351 ?goals }
    BIND(EXISTS { ?team wdt:P31/wdt:P279* wd:Q6979593 } AS ?isNational)
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,mul,en". }
}`;
}

/** @returns {Promise<Map<number, object>>} id de football-data → detalle */
export async function fetchWikidataDetails(players) {
  const dobs = [...new Set(players.map((p) => p.birth).filter(Boolean))];
  const result = new Map();
  if (!dobs.length) return result;

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/sparql-results+json',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({ query: buildQuery(dobs) }),
  });
  if (!res.ok) throw new Error(`Wikidata ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const rows = (await res.json()).results.bindings;

  // Agrupar filas por entidad.
  const people = new Map();
  for (const r of rows) {
    const v = (k) => r[k]?.value ?? null;
    const id = v('p');
    if (!people.has(id)) {
      const h = Number(v('height'));
      people.set(id, {
        wikidata: id.split('/').pop(),
        dob: v('dob').slice(0, 10),
        names: new Set(),
        height: h ? Math.round(h < 3 ? h * 100 : h) : null,
        birthPlace: v('birthplaceLabel'),
        wikipedia: v('article'),
        stints: new Map(),
      });
    }
    const person = people.get(id);
    for (const k of ['nameEs', 'nameEn']) if (v(k)) person.names.add(v(k));
    const team = v('teamLabel');
    if (team && !/^Q\d+$/.test(team)) {
      const key = `${team}|${v('start') ?? ''}`;
      if (!person.stints.has(key)) {
        person.stints.set(key, {
          team,
          from: year(v('start')),
          to: year(v('end')),
          apps: v('apps') != null ? Number(v('apps')) : null,
          goals: v('goals') != null ? Number(v('goals')) : null,
          national: v('isNational') === 'true',
        });
      }
    }
  }

  // Elegir, para cada jugador, la entidad con misma fecha y más tokens de nombre en común.
  for (const pl of players) {
    if (!pl.birth) continue;
    const tokens = new Set(norm(pl.name));
    let best = null;
    let bestScore = 0;
    for (const person of people.values()) {
      if (person.dob !== pl.birth) continue;
      const score = Math.max(0, ...[...person.names].map((n) => norm(n).filter((t) => tokens.has(t)).length));
      if (score > bestScore) {
        best = person;
        bestScore = score;
      }
    }
    if (!best) continue;
    const stints = [...best.stints.values()].sort((a, b) => (a.from ?? 9999) - (b.from ?? 9999));
    result.set(pl.id, {
      wikidata: best.wikidata,
      wikipedia: best.wikipedia,
      height: best.height,
      birthPlace: best.birthPlace,
      career: stints.filter((s) => !s.national).map(({ national, ...s }) => s),
      nationalTeams: stints.filter((s) => s.national).map(({ national, ...s }) => s),
    });
  }
  return result;
}
