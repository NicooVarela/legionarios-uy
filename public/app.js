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
        players.map((p) => h('button', {
          class: 'chip', type: 'button', title: `Ver ficha de ${p.name}`,
          onclick: () => openPlayer(p.slug),
        },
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
          h('button', { class: 'link-btn name', type: 'button', onclick: () => openPlayer(p.slug) }, p.name),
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

// ---------- Ficha del jugador ----------

const shortDateFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, day: 'numeric', month: 'short' });
const birthFmt = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

function ageFrom(birth) {
  if (!birth) return null;
  const b = new Date(`${birth}T00:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  if (now.getUTCMonth() < b.getUTCMonth() || (now.getUTCMonth() === b.getUTCMonth() && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

const fact = (k, v) => (v == null || v === '' ? null : h('div', { class: 'fact' }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, v)));

function yearsLabel(s, isLast) {
  if (!s.from) return '';
  if (!s.to) return isLast ? `${s.from}–actualidad` : `${s.from}–`;
  return s.from === s.to ? `${s.from}` : `${s.from}–${s.to}`;
}

function timeline(stints) {
  return h('ol', { class: 'timeline' },
    stints.map((s, i) => {
      const isLast = i === stints.length - 1;
      const nums = [s.apps != null ? `${s.apps} PJ` : null, s.goals != null ? `${s.goals} G` : null].filter(Boolean).join(' · ');
      return h('li', { class: !s.to && isLast ? 'current' : null },
        h('div', {}, h('div', { class: 'years' }, yearsLabel(s, isLast)), h('div', { class: 'team-name' }, s.team)),
        nums ? h('div', { class: 'nums' }, nums) : null,
      );
    }),
  );
}

function resultBadge(m, teamId) {
  if (m.score.home == null) return h('span', { class: 'badge N' }, '–');
  const mine = m.home.id === teamId ? m.score.home : m.score.away;
  const theirs = m.home.id === teamId ? m.score.away : m.score.home;
  const r = mine > theirs ? ['W', 'G'] : mine < theirs ? ['L', 'P'] : ['D', 'E'];
  return h('span', { class: `badge ${r[0]}`, 'aria-label': { W: 'Ganó', L: 'Perdió', D: 'Empató' }[r[0]] }, r[1]);
}

function matchLine(m, p, past) {
  const vs = `${m.home.shortName} ${past && m.score.home != null ? `${m.score.home}-${m.score.away}` : 'vs'} ${m.away.shortName}`;
  return h('li', {},
    past ? resultBadge(m, p.team.id) : h('span', { class: 'badge N', 'aria-hidden': 'true' }, '⚽'),
    h('span', { class: 'date' }, past ? shortDateFmt.format(new Date(m.utcDate)) : `${shortDateFmt.format(new Date(m.utcDate))} ${timeFmt.format(new Date(m.utcDate))}`),
    h('span', {}, vs, h('span', { class: 'muted small' }, ` · ${m.competition.name}`)),
  );
}

function nationalLabel(name) {
  const sub = name.match(/sub-?\s?(\d+)/i);
  if (sub) return `Uruguay Sub-${sub[1]}`;
  if (/ol[ií]mpic/i.test(name)) return 'Uruguay Olímpica';
  if (/^selecci[oó]n de f[uú]tbol de uruguay$/i.test(name)) return 'Uruguay (mayor)';
  return name;
}

function playerDetail(p) {
  const bio = p.bio ?? {};
  const now = Date.now();
  const own = state.data.matches.filter((m) => m.players.includes(p.id));
  const past = own.filter((m) => m.status === 'FINISHED').slice(-5).reverse();
  const upcoming = own.filter((m) => new Date(m.utcDate).getTime() > now && m.status !== 'FINISHED').slice(0, 3);
  const career = bio.career ?? [];
  const national = bio.nationalTeams ?? [];
  const age = ageFrom(p.birth);

  const sections = [
    h('h3', {}, 'Datos personales'),
    h('div', { class: 'facts' },
      fact('Edad', age != null ? `${age} años` : null),
      fact('Nacimiento', p.birth ? birthFmt.format(new Date(`${p.birth}T00:00:00Z`)) : null),
      fact('Lugar', bio.birthPlace),
      fact('Altura', bio.height ? `${(bio.height / 100).toFixed(2).replace('.', ',')} m` : null),
      fact('Posición', p.position),
    ),

    h('h3', {}, 'Temporada'),
    p.season.length
      ? h('table', { class: 'stats' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Competición'), h('th', { title: 'Partidos jugados' }, 'PJ'), h('th', { title: 'Goles' }, 'G'), h('th', { title: 'Asistencias' }, 'A'))),
          h('tbody', {}, p.season.map((s) => h('tr', {},
            h('td', {}, `${s.competition}${s.season ? ` ${s.season}` : ''}`),
            h('td', {}, s.playedMatches ?? '–'), h('td', {}, s.goals), h('td', {}, s.assists ?? 0),
          ))),
        )
      : h('p', { class: 'muted small' }, 'Sin goles esta temporada en las competiciones que seguimos.'),
    h('p', { class: 'note' }, 'Estadísticas disponibles solo para jugadores con al menos un gol.'),
  ];

  if (upcoming.length) sections.push(h('h3', {}, 'Próximos partidos'), h('ul', { class: 'results' }, upcoming.map((m) => matchLine(m, p, false))));
  if (past.length) sections.push(h('h3', {}, `Últimos resultados de ${p.team.shortName}`), h('ul', { class: 'results' }, past.map((m) => matchLine(m, p, true))));

  if (career.length) sections.push(h('h3', {}, 'Trayectoria'), timeline(career));
  if (national.length) sections.push(h('h3', {}, 'Selección'), timeline(national.map((s) => ({ ...s, team: nationalLabel(s.team) }))));
  if (career.length || national.length) sections.push(h('p', { class: 'note' }, 'Trayectoria según Wikidata; puede no estar al día.'));
  if (!p.bio) sections.push(h('p', { class: 'note' }, 'Todavía no tenemos la trayectoria de este jugador.'));

  sections.push(h('div', { class: 'pd-actions' },
    subscribeActions(`calendar/jugadores/${p.slug}.ics`, p.name),
    bio.wikipedia ? h('a', { class: 'btn ghost', href: bio.wikipedia, target: '_blank', rel: 'noopener' }, 'Wikipedia') : null,
  ));

  return [
    h('header', { class: 'pd-head' },
      h('h2', { id: 'pd-name' }, p.name),
      h('div', { class: 'sub' }, crest(p.team), `${p.team.shortName || p.team.name} · ${p.league.name}`),
      h('button', { class: 'pd-close', type: 'button', 'aria-label': 'Cerrar', onclick: () => closePlayer() }, '×'),
    ),
    h('div', { class: 'pd-body' }, sections),
  ];
}

const dialog = () => document.getElementById('player-dialog');

function showPlayerFromHash() {
  const slug = decodeURIComponent(location.hash.match(/^#jugador\/(.+)$/)?.[1] ?? '');
  const p = slug && state.data?.players.find((x) => x.slug === slug);
  const dlg = dialog();
  if (!p) {
    if (dlg.open) dlg.close();
    return;
  }
  document.getElementById('player-detail').replaceChildren(...playerDetail(p));
  document.title = `${p.name} · Legionarios UY`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}

function openPlayer(slug) {
  const target = `#jugador/${encodeURIComponent(slug)}`;
  // Si el hash ya es ese, no hay hashchange: abrir directo.
  if (location.hash === target) showPlayerFromHash();
  else location.hash = target;
}

function closePlayer() {
  if (location.hash.startsWith('#jugador/')) history.pushState(null, '', location.pathname + location.search);
  if (dialog().open) dialog().close();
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

  const dlg = dialog();
  dlg.addEventListener('close', () => {
    document.title = 'Legionarios UY · Cuándo juegan los uruguayos en el exterior';
    if (location.hash.startsWith('#jugador/')) history.pushState(null, '', location.pathname + location.search);
  });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  window.addEventListener('hashchange', showPlayerFromHash);
  showPlayerFromHash();
}

init();
