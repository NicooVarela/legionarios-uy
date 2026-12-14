// Baja jugadores uruguayos y sus partidos desde football-data.org (plan gratis).
// Uso: FOOTBALL_DATA_TOKEN=xxxx npm run fetch
import { COMPETITIONS } from './lib/competitions.mjs';
import { writeOutput } from './lib/output.mjs';

// En local, el token puede estar en .env (en CI viene como secret).
try {
  process.loadEnvFile();
} catch {}

const TOKEN = process.env.FOOTBALL_DATA_TOKEN;
if (!TOKEN) {
  console.error('Falta FOOTBALL_DATA_TOKEN. Pedilo gratis en https://www.football-data.org/client/register');
  process.exit(1);
}

const API = 'https://api.football-data.org/v4';
const DELAY_MS = 6500; // plan gratis: 10 pedidos por minuto
const DAYS_BACK = 3;
const DAYS_AHEAD = 30;
const NATIONALITY = 'Uruguay';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequest = 0;

async function api(path, attempt = 1) {
  const wait = lastRequest + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();

  const res = await fetch(API + path, { headers: { 'X-Auth-Token': TOKEN } });
  if (res.status === 429 && attempt < 4) {
    const seconds = Number(res.headers.get('X-RequestCounter-Reset') || 60);
    console.warn(`  429 límite de pedidos, espero ${seconds}s…`);
    await sleep((seconds + 1) * 1000);
    return api(path, attempt + 1);
  }
  if (!res.ok) throw new Error(`${res.status} en ${path}: ${await res.text()}`);
  return res.json();
}

const isoDate = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

const POSITIONS = [
  [/goal/i, 'Arquero'],
  [/back|defen/i, 'Defensa'],
  [/midfield/i, 'Mediocampista'],
  [/wing|forward|offen|striker|attack/i, 'Delantero'],
];
const translatePosition = (pos) => POSITIONS.find(([re]) => re.test(pos ?? ''))?.[1] ?? null;

const teamInfo = (t) => ({ id: t.id, name: t.name, shortName: t.shortName || t.name, crest: t.crest || null });

async function main() {
  const players = new Map(); // id → jugador
  const teams = new Map(); // id de equipo → ids de jugadores uruguayos

  console.log('1/2 Planteles');
  for (const comp of COMPETITIONS) {
    const data = await api(`/competitions/${comp.code}/teams`);
    let found = 0;
    let withSquad = 0;
    for (const team of data.teams ?? []) {
      if (team.squad?.length) withSquad++;
      for (const p of team.squad ?? []) {
        if (p.nationality !== NATIONALITY) continue;
        found++;
        const existing = players.get(p.id);
        // La liga doméstica manda sobre la Champions para definir el club.
        if (existing && (existing.league?.league || !comp.league)) {
          teams.set(team.id, new Set([...(teams.get(team.id) ?? []), p.id]));
          continue;
        }
        players.set(p.id, {
          id: p.id,
          name: p.name,
          position: translatePosition(p.position),
          birth: p.dateOfBirth ?? null,
          team: teamInfo(team),
          league: { code: comp.code, name: comp.name, country: comp.country, league: comp.league },
        });
        teams.set(team.id, new Set([...(teams.get(team.id) ?? []), p.id]));
      }
    }
    console.log(`  ${comp.code.padEnd(4)} ${String(found).padStart(3)} uruguayos (${withSquad}/${data.teams?.length ?? 0} equipos con plantel)`);
  }

  console.log('2/2 Partidos');
  const now = new Date();
  const from = isoDate(addDays(now, -DAYS_BACK));
  const to = isoDate(addDays(now, DAYS_AHEAD));
  const matches = new Map();
  for (const comp of COMPETITIONS) {
    const data = await api(`/competitions/${comp.code}/matches?dateFrom=${from}&dateTo=${to}`);
    let kept = 0;
    for (const m of data.matches ?? []) {
      const ids = [...(teams.get(m.homeTeam.id) ?? []), ...(teams.get(m.awayTeam.id) ?? [])];
      if (!ids.length) continue;
      kept++;
      matches.set(m.id, {
        id: m.id,
        utcDate: m.utcDate,
        status: m.status,
        matchday: m.matchday ?? null,
        stage: m.stage ?? null,
        competition: { code: comp.code, name: comp.name, emblem: data.competition?.emblem ?? null },
        home: teamInfo(m.homeTeam),
        away: teamInfo(m.awayTeam),
        score: { home: m.score?.fullTime?.home ?? null, away: m.score?.fullTime?.away ?? null },
        players: [...new Set(ids)],
      });
    }
    console.log(`  ${comp.code.padEnd(4)} ${String(kept).padStart(3)} partidos con uruguayos`);
  }

  await writeOutput({
    players: [...players.values()].map(({ league, ...p }) => ({ ...p, league: { code: league.code, name: league.name, country: league.country } })),
    matches: [...matches.values()],
    competitions: COMPETITIONS.map(({ code, name, country }) => ({ code, name, country })),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
