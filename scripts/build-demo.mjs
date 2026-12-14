// Genera datos de EJEMPLO (no reales) para desarrollar la web sin token.
// La web muestra un aviso cuando `demo: true`.
import { COMPETITIONS } from './lib/competitions.mjs';
import { writeOutput } from './lib/output.mjs';

const comp = (code) => {
  const c = COMPETITIONS.find((x) => x.code === code);
  return { code: c.code, name: c.name, country: c.country };
};
const team = (id, name, shortName = name) => ({ id, name, shortName, crest: null });

const T = {
  rma: team(1, 'Real Madrid CF', 'Real Madrid'),
  sev: team(2, 'Sevilla FC', 'Sevilla'),
  bar: team(3, 'FC Barcelona', 'Barcelona'),
  bet: team(4, 'Real Betis', 'Betis'),
  atm: team(5, 'Club Atlético de Madrid', 'Atlético'),
  tot: team(6, 'Tottenham Hotspur FC', 'Tottenham'),
  mun: team(7, 'Manchester United FC', 'Man United'),
  ars: team(8, 'Arsenal FC', 'Arsenal'),
  nap: team(9, 'SSC Napoli', 'Napoli'),
  int: team(10, 'FC Internazionale Milano', 'Inter'),
  fla: team(11, 'CR Flamengo', 'Flamengo'),
  pal: team(12, 'SE Palmeiras', 'Palmeiras'),
  scp: team(13, 'Sporting Clube de Portugal', 'Sporting CP'),
  ben: team(14, 'Sport Lisboa e Benfica', 'Benfica'),
  bvb: team(15, 'Borussia Dortmund', 'Dortmund'),
};

const P = (id, name, position, t, league) => ({ id, name, position, birth: null, team: t, league: comp(league) });
const players = [
  P(1, 'Federico Valverde', 'Mediocampista', T.rma, 'PD'),
  P(2, 'Ronald Araújo', 'Defensa', T.bar, 'PD'),
  P(3, 'José María Giménez', 'Defensa', T.atm, 'PD'),
  P(4, 'Rodrigo Bentancur', 'Mediocampista', T.tot, 'PL'),
  P(5, 'Manuel Ugarte', 'Mediocampista', T.mun, 'PL'),
  P(6, 'Mathías Olivera', 'Defensa', T.nap, 'SA'),
  P(7, 'Giorgian de Arrascaeta', 'Mediocampista', T.fla, 'BSA'),
  P(8, 'Nicolás de la Cruz', 'Mediocampista', T.fla, 'BSA'),
  P(9, 'Maximiliano Araújo', 'Defensa', T.scp, 'PPL'),
];

// Fecha base: hoy a las 00:00 en Montevideo (UTC-3).
const now = new Date();
const mvdToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 3));
if (now.getTime() < mvdToday.getTime()) mvdToday.setUTCDate(mvdToday.getUTCDate() - 1);
const at = (dayOffset, hourMvd, minute = 0) =>
  new Date(mvdToday.getTime() + dayOffset * 86400000 + (hourMvd * 60 + minute) * 60000).toISOString();

let nextId = 1000;
const M = (dayOffset, hour, minute, code, home, away, ids, extra = {}) => ({
  id: nextId++,
  utcDate: at(dayOffset, hour, minute),
  status: 'TIMED',
  matchday: 16,
  stage: code === 'CL' ? 'LEAGUE_STAGE' : 'REGULAR_SEASON',
  competition: { code, name: comp(code).name, emblem: null },
  home,
  away,
  score: { home: null, away: null },
  players: ids,
  ...extra,
});

const finished = (h, a) => ({ status: 'FINISHED', score: { home: h, away: a } });

const matches = [
  M(-1, 12, 30, 'PL', T.tot, T.ars, [4], finished(1, 2)),
  M(-1, 16, 0, 'PD', T.atm, T.bet, [3], finished(2, 0)),
  M(0, 11, 0, 'SA', T.nap, T.int, [6]),
  M(0, 14, 0, 'PL', T.mun, T.tot, [5, 4]),
  M(0, 17, 0, 'PD', T.rma, T.sev, [1]),
  M(0, 19, 30, 'BSA', T.fla, T.pal, [7, 8]),
  M(1, 17, 0, 'CL', T.bar, T.bvb, [2]),
  M(1, 17, 0, 'CL', T.ben, T.scp, [9]),
  M(2, 17, 0, 'CL', T.nap, T.rma, [6, 1]),
  M(4, 10, 0, 'PL', T.ars, T.mun, [5]),
  M(4, 15, 0, 'PD', T.bar, T.atm, [2, 3]),
  M(5, 16, 0, 'PPL', T.scp, T.ben, [9]),
  M(6, 18, 0, 'BSA', T.pal, T.fla, [7, 8]),
];

await writeOutput({ players, matches, competitions: COMPETITIONS.map(({ code, name, country }) => ({ code, name, country })), demo: true });
