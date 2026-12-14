// Escribe data.json y los calendarios .ics a partir de jugadores + partidos normalizados.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCalendar } from './ics.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC_DIR = join(ROOT, 'public');
const SITE_NAME = 'Legionarios UY';

const STATUS_ICS = { CANCELLED: 'CANCELLED', POSTPONED: 'TENTATIVE', SUSPENDED: 'TENTATIVE' };

export function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Asigna un slug único a cada jugador (nombre, o nombre-id si se repite). */
export function assignSlugs(players) {
  const seen = new Map();
  for (const p of players) {
    const base = slugify(p.name);
    seen.set(base, (seen.get(base) ?? 0) + 1);
  }
  for (const p of players) {
    const base = slugify(p.name);
    p.slug = seen.get(base) > 1 ? `${base}-${p.id}` : base;
  }
  return players;
}

function matchTitle(m) {
  return `${m.home.shortName ?? m.home.name} vs ${m.away.shortName ?? m.away.name}`;
}

function matchDescription(m, names) {
  const parts = [`${m.competition.name}${m.matchday ? ` · Fecha ${m.matchday}` : ''}`];
  if (names.length) parts.push(`Uruguayos: ${names.join(', ')}`);
  if (m.status === 'FINISHED' && m.score.home != null) {
    parts.push(`Resultado: ${m.home.name} ${m.score.home}-${m.score.away} ${m.away.name}`);
  }
  parts.push(`Datos: football-data.org`);
  return parts.join('\n');
}

export async function writeOutput({ players, matches, competitions, demo = false }) {
  assignSlugs(players);
  const byId = new Map(players.map((p) => [p.id, p]));
  matches.sort((a, b) => a.utcDate.localeCompare(b.utcDate));

  const dataDir = join(PUBLIC_DIR, 'data');
  const calDir = join(PUBLIC_DIR, 'calendar');
  await rm(calDir, { recursive: true, force: true });
  await mkdir(dataDir, { recursive: true });
  await mkdir(join(calDir, 'jugadores'), { recursive: true });

  const data = {
    generatedAt: new Date().toISOString(),
    demo,
    competitions,
    players: [...players].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    matches,
  };
  await writeFile(join(dataDir, 'data.json'), JSON.stringify(data));

  // Calendario general: un evento por partido.
  const allEvents = matches.map((m) => {
    const names = m.players.map((id) => byId.get(id)?.name).filter(Boolean);
    return {
      uid: `match-${m.id}@legionarios-uy`,
      start: m.utcDate,
      summary: `⚽ ${matchTitle(m)} (${names.join(', ')})`,
      description: matchDescription(m, names),
      status: STATUS_ICS[m.status],
    };
  });
  await writeFile(
    join(calDir, 'todos.ics'),
    buildCalendar({
      name: `${SITE_NAME} · Todos`,
      description: 'Partidos de futbolistas uruguayos en el exterior',
      events: allEvents,
    }),
  );

  // Un calendario por jugador.
  for (const p of players) {
    const events = matches
      .filter((m) => m.players.includes(p.id))
      .map((m) => ({
        uid: `match-${m.id}-p${p.id}@legionarios-uy`,
        start: m.utcDate,
        summary: `⚽ ${p.name}: ${matchTitle(m)}`,
        description: matchDescription(m, [p.name]),
        status: STATUS_ICS[m.status],
      }));
    await writeFile(
      join(calDir, 'jugadores', `${p.slug}.ics`),
      buildCalendar({ name: `${p.name} · ${SITE_NAME}`, events }),
    );
  }

  console.log(`✔ ${players.length} jugadores, ${matches.length} partidos → public/data y public/calendar`);
}
