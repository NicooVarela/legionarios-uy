const TZ = 'America/Montevideo';
const DAYS_BEFORE = 1;
const DAYS_AFTER = 7;

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dowFmt = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', weekday: 'short' });
const longDayFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const updatedFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });

const dayKey = (date) => dayKeyFmt.format(new Date(date));
const keyToDate = (key) => new Date(`${key}T12:00:00Z`);
const addDays = (key, n) => new Date(keyToDate(key).getTime() + n * 86400000).toISOString().slice(0, 10);

const POS_ABBR = { Arquero: 'ARQ', Defensa: 'DEF', Mediocampista: 'MED', Delantero: 'DEL' };
const LIVE = new Set(['IN_PLAY', 'PAUSED', 'LIVE']);
const STATUS_LABEL = { FINISHED: 'Final', POSTPONED: 'Postergado', CANCELLED: 'Cancelado', SUSPENDED: 'Suspendido' };

/** Crea un elemento DOM. Los textos van siempre como textContent. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const state = { data: null, players: new Map(), day: dayKey(new Date()), league: '', query: '' };

function calendarUrl(path) {
  return new URL(path, location.href);
}
function webcalUrl(path) {
  // URL.protocol no permite pasar de http(s) a webcal, se reemplaza como texto.
  return calendarUrl(path).href.replace(/^https?:/, 'webcal:');
}
function googleUrl(path) {
  return `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalUrl(path))}`;
}

function crest(team) {
  if (team.crest) return h('img', { class: 'crest', src: team.crest, alt: '', loading: 'lazy' });
  const initials = (team.shortName || team.name).split(/\s+/).map((w) => w[0]).join('').slice(0, 3);
  return h('span', { class: 'crest fallback', 'aria-hidden': 'true' }, initials);
}

function visibleMatches() {
  return state.data.matches.filter((m) => !state.league || m.competition.code === state.league);
}

function renderDays() {
  const strip = document.getElementById('day-strip');
  const today = dayKey(new Date());
  const counts = new Map();
  for (const m of visibleMatches()) {
    const k = dayKey(m.utcDate);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const buttons = [];
  for (let i = -DAYS_BEFORE; i <= DAYS_AFTER; i++) {
    const key = addDays(today, i);
    const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : i === -1 ? 'Ayer' : dowFmt.format(keyToDate(key));
    const n = counts.get(key) ?? 0;
    buttons.push(
      h('button', {
        class: 'day', type: 'button', 'aria-pressed': String(key === state.day),
        'aria-label': `${longDayFmt.format(keyToDate(key))}: ${n} partidos`,
        onclick: () => { state.day = key; render(); },
      },
        h('span', { class: 'dow' }, label),
        h('span', { class: 'num' }, Number(key.slice(8))),
        h('span', { class: `count${n ? '' : ' zero'}` }, n ? `${n}` : '–'),
      ),
    );
  }
  strip.replaceChildren(...buttons);
  strip.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function timeCell(m) {
  if (LIVE.has(m.status)) return h('div', { class: 'time live' }, 'En vivo');
  if (STATUS_LABEL[m.status]) return h('div', { class: 'time done' }, STATUS_LABEL[m.status]);
  return h('div', { class: 'time' }, timeFmt.format(new Date(m.utcDate)));
}

function teamRow(team, score, uyTeamIds, showScore) {
  return h('div', { class: `team${uyTeamIds.has(team.id) ? ' has-uy' : ''}` },
    crest(team),
    h('span', {}, team.shortName || team.name),
    showScore ? h('span', { class: 'score' }, score ?? '') : null,
  );
}

function matchCard(m) {
  const players = m.players.map((id) => state.players.get(id)).filter(Boolean);
  const uyTeamIds = new Set(players.map((p) => p.team.id));
  const showScore = m.status === 'FINISHED' || LIVE.has(m.status);
  const comp = [m.competition.name, m.matchday ? `Fecha ${m.matchday}` : null].filter(Boolean).join(' · ');
  return h('article', { class: 'card match' },
    timeCell(m),
    h('div', {},
      h('div', { class: 'comp' }, comp),
      h('div', { class: 'teams' },
        teamRow(m.home, m.score.home, uyTeamIds, showScore),
        teamRow(m.away, m.score.away, uyTeamIds, showScore),
      ),
      h('div', { class: 'chips' },
        players.map((p) => h('span', { class: 'chip', title: `${p.name} · ${p.position ?? ''} · ${p.team.name}` },
          h('span', { class: 'pos' }, POS_ABBR[p.position] ?? '·'),
          p.name,
        )),
      ),
    ),
  );
}

function renderMatches() {
  const list = document.getElementById('match-list');
  const matches = visibleMatches().filter((m) => dayKey(m.utcDate) === state.day);
  if (matches.length) {
    list.replaceChildren(...matches.map(matchCard));
    return;
  }
  const next = visibleMatches().find((m) => dayKey(m.utcDate) > state.day);
  list.replaceChildren(
    h('div', { class: 'card empty' },
      h('p', {}, 'Ningún uruguayo juega este día.'),
      next
        ? h('button', {
            class: 'btn ghost', type: 'button',
            onclick: () => { state.day = dayKey(next.utcDate); render(); },
          }, `Próximo: ${longDayFmt.format(new Date(next.utcDate))}`)
        : null,
    ),
  );
}

function subscribeActions(path, label) {
  return [
    h('a', { class: 'btn', href: googleUrl(path), target: '_blank', rel: 'noopener', 'aria-label': `Agregar ${label} a Google Calendar` }, 'Google Calendar'),
    h('a', { class: 'btn ghost', href: webcalUrl(path), 'aria-label': `Suscribirse a ${label} (Apple, Outlook)` }, 'Apple / Outlook'),
  ];
}

function nextMatchOf(player) {
  const now = Date.now() - 2 * 3600000;
  return state.data.matches.find((m) => m.players.includes(player.id) && new Date(m.utcDate).getTime() > now);
}

function renderPlayers() {
  const q = state.query.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const items = state.data.players
    .filter((p) => !state.league || p.league.code === state.league || state.data.matches.some((m) => m.competition.code === state.league && m.players.includes(p.id)))
    .filter((p) => !q || norm(p.name).includes(q) || norm(p.team.name).includes(q))
    .map((p) => {
      const next = nextMatchOf(p);
      const nextText = next
        ? `Próximo: ${longDayFmt.format(new Date(next.utcDate))}, ${timeFmt.format(new Date(next.utcDate))}`
        : 'Sin partidos próximos';
      return h('li', { class: 'card player' },
        h('div', {},
          h('div', { class: 'name' }, p.name),
          h('div', { class: 'meta' }, [p.position, p.team.shortName || p.team.name, p.league.name].filter(Boolean).join(' · ')),
          h('div', { class: 'meta' }, nextText),
        ),
        h('div', { class: 'actions' }, subscribeActions(`calendar/jugadores/${p.slug}.ics`, p.name)),
      );
    });
  document.getElementById('player-list').replaceChildren(
    ...(items.length ? items : [h('li', { class: 'muted' }, 'No hay jugadores que coincidan.')]),
  );
}

function render() {
  renderDays();
  renderMatches();
  renderPlayers();
}

async function init() {
  try {
    const res = await fetch('data/data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    state.data = await res.json();
  } catch {
    document.getElementById('match-list').replaceChildren(
      h('p', { class: 'card' }, 'No se pudieron cargar los datos. Probá de nuevo en un rato.'),
    );
    return;
  }
  state.players = new Map(state.data.players.map((p) => [p.id, p]));
  document.getElementById('demo-banner').hidden = !state.data.demo;
  document.getElementById('updated').textContent = `Actualizado: ${updatedFmt.format(new Date(state.data.generatedAt))}`;

  const select = document.getElementById('league-filter');
  const used = new Set(state.data.matches.map((m) => m.competition.code));
  for (const c of state.data.competitions.filter((c) => used.has(c.code))) {
    select.append(h('option', { value: c.code }, c.name));
  }
  select.addEventListener('change', () => { state.league = select.value; render(); });
  document.getElementById('player-search').addEventListener('input', (e) => { state.query = e.target.value; renderPlayers(); });
  document.getElementById('all-actions').replaceChildren(...subscribeActions('calendar/todos.ics', 'todos los uruguayos'));

  render();
}

init();
