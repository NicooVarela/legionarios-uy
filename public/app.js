const TZ = 'America/Montevideo';
const DAYS_BEFORE = 1;
const DAYS_AFTER = 7;

// ---------- Formatos ----------
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
const dowFmt = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', weekday: 'short' });
const longDayFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const headDayFmt = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const shortDateFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, day: 'numeric', month: 'short' });
const birthFmt = new Intl.DateTimeFormat('es-UY', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const updatedFmt = new Intl.DateTimeFormat('es-UY', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });

const dayKey = (date) => dayKeyFmt.format(new Date(date));
const keyToDate = (key) => new Date(`${key}T12:00:00Z`);
const addDays = (key, n) => new Date(keyToDate(key).getTime() + n * 86400000).toISOString().slice(0, 10);
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const POS_ABBR = { Arquero: 'ARQ', Defensa: 'DEF', Mediocampista: 'MED', Delantero: 'DEL' };
const LIVE = new Set(['IN_PLAY', 'PAUSED', 'LIVE']);
const STATUS_LABEL = { FINISHED: 'Final', POSTPONED: 'Postergado', CANCELLED: 'Cancelado', SUSPENDED: 'Suspendido' };
const TITLE = 'Legionarios UY · Cuándo juegan los uruguayos en el exterior';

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

/** Ícono SVG a partir de paths fijos definidos en este archivo. */
function icon(paths, cls) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
const ICON_CHEVRON = ['M6 15l6-6 6 6'];
const ICON_BACK = ['M15 5l-7 7 7 7'];
const ICON_SEARCH = ['M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z', 'M20 20l-4.6-4.6'];

const state = {
  data: null,
  players: new Map(),
  day: dayKey(new Date()),
  league: '',
  query: '',
  playerLeague: '',
  collapsed: new Set(),
  playerTab: 'perfil',
  lastSlug: null,
  lastView: null,
  internalNav: 0, // navegaciones dentro del sitio (para el botón Volver)
};

// ---------- Piezas comunes ----------

function crest(team) {
  if (team?.crest) return h('img', { class: 'crest', src: team.crest, alt: '', loading: 'lazy' });
  const initials = (team?.shortName || team?.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 3);
  return h('span', { class: 'crest fallback', 'aria-hidden': 'true' }, initials);
}

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function statusText(m) {
  if (LIVE.has(m.status)) return 'En vivo';
  return STATUS_LABEL[m.status] ?? timeFmt.format(new Date(m.utcDate));
}

function playersOf(m) {
  return m.players.map((id) => state.players.get(id)).filter(Boolean);
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

const playerHash = (p) => `#/jugador/${encodeURIComponent(p.slug)}`;

function playerChip(p) {
  return h('button', {
    class: 'pchip', type: 'button', title: `Ver ficha de ${p.name}`,
    onclick: (e) => { e.stopPropagation(); go(playerHash(p)); },
  }, h('span', { class: 'pos' }, POS_ABBR[p.position] ?? '·'), p.name);
}

function filterChips(options, current, onPick) {
  return h('div', { class: 'chips-row', role: 'group', 'aria-label': 'Filtrar por competición' },
    options.map(([value, label]) => h('button', {
      class: 'filter', type: 'button', 'aria-pressed': String(current === value),
      onclick: () => onPick(value),
    }, label)),
  );
}

function usedCompetitions() {
  const used = new Set(state.data.matches.map((m) => m.competition.code));
  return state.data.competitions.filter((c) => used.has(c.code));
}

function brandHeader(title, sub) {
  return h('header', { class: 'top' },
    h('div', {},
      h('div', { class: 'brand' }, 'Legionarios ', h('b', {}, 'UY')),
      h('h1', {}, title),
      h('p', { class: 'sub' }, sub),
    ),
  );
}

// ---------- Pantalla: Partidos ----------

function visibleMatches() {
  return state.data.matches.filter((m) => !state.league || m.competition.code === state.league);
}

function dayStrip() {
  const today = dayKey(new Date());
  const withMatches = new Set(visibleMatches().map((m) => dayKey(m.utcDate)));
  const buttons = [];
  for (let i = -DAYS_BEFORE; i <= DAYS_AFTER; i++) {
    const key = addDays(today, i);
    const label = i === 0 ? 'Hoy' : i === 1 ? 'Mañ' : i === -1 ? 'Ayer' : dowFmt.format(keyToDate(key)).replace('.', '');
    const has = withMatches.has(key);
    buttons.push(h('button', {
      class: 'day', type: 'button', 'aria-pressed': String(key === state.day),
      'aria-label': `${headDayFmt.format(keyToDate(key))}${has ? '' : ', sin partidos'}`,
      onclick: () => { state.day = key; render(); },
    },
      h('span', { class: 'num' }, Number(key.slice(8))),
      h('span', { class: 'dow' }, label),
      h('span', { class: `dot${has ? '' : ' off'}` }),
    ));
  }
  const strip = h('nav', { class: 'days', 'aria-label': 'Elegir día' }, buttons);
  requestAnimationFrame(() => {
    const sel = strip.querySelector('[aria-pressed="true"]');
    if (sel) strip.scrollLeft = sel.offsetLeft - strip.clientWidth / 2 + sel.clientWidth / 2;
  });
  return strip;
}

/** Partido destacado del día: en vivo > próximo > último terminado. */
function featured(matches) {
  const now = Date.now();
  return (
    matches.find((m) => LIVE.has(m.status)) ??
    matches.find((m) => new Date(m.utcDate).getTime() > now && m.status !== 'FINISHED') ??
    [...matches].reverse().find((m) => m.status === 'FINISHED') ??
    matches[0]
  );
}

function heroCard(m) {
  const live = LIVE.has(m.status);
  const showScore = live || m.status === 'FINISHED';
  const side = (team, role) => h('div', { class: 'side' },
    h('div', { class: 'crest-xl' }, crest(team)),
    h('div', { class: 'tname' }, team.shortName || team.name),
    h('div', { class: 'role' }, role),
  );
  const ps = playersOf(m);
  return h('button', {
    class: 'hero', type: 'button',
    'aria-label': `${m.home.name} contra ${m.away.name}. Ver ficha de ${ps[0]?.name ?? ''}`,
    onclick: () => ps[0] && go(playerHash(ps[0])),
  },
    h('div', { class: 'comp' }, m.competition.name),
    h('div', { class: 'round' }, m.matchday ? `Fecha ${m.matchday}` : ''),
    h('div', { class: 'board' },
      side(m.home, 'Local'),
      h('div', {},
        h('div', { class: 'score' }, showScore ? `${m.score.home ?? 0} : ${m.score.away ?? 0}` : timeFmt.format(new Date(m.utcDate))),
        h('span', { class: `pill${live ? ' live' : ''}` }, live ? 'En vivo' : showScore ? statusText(m) : 'Hora UY'),
      ),
      side(m.away, 'Visitante'),
    ),
    h('div', { class: 'uy' }, ps.map((p) => h('span', {}, `🇺🇾 ${p.name}`))),
  );
}

function matchCard(m) {
  const ps = playersOf(m);
  const uyTeams = new Set(ps.map((p) => p.team.id));
  const live = LIVE.has(m.status);
  const showScore = live || m.status === 'FINISHED';
  const row = (team, score) => h('div', { class: `trow${uyTeams.has(team.id) ? ' uyteam' : ''}` },
    h('div', { class: 'crest-md' }, crest(team)),
    h('div', { class: 'n' }, team.shortName || team.name),
    showScore ? h('div', { class: 's' }, score ?? '') : null,
  );
  return h('article', { class: `card match${live ? ' live' : ''}` },
    h('div', { class: 'meta' },
      h('span', {}, m.matchday ? `Fecha ${m.matchday}` : m.competition.name),
      h('span', { class: live ? 'live' : '' }, statusText(m)),
    ),
    row(m.home, m.score.home),
    h('div', { class: 'vs' }, 'vs'),
    row(m.away, m.score.away),
    h('div', { class: 'uy-chips' }, ps.map(playerChip)),
  );
}

function viewMatches() {
  const dayMatches = visibleMatches().filter((m) => dayKey(m.utcDate) === state.day);
  const today = dayKey(new Date());
  const dayLabel = state.day === today ? 'Hoy' : capitalize(headDayFmt.format(keyToDate(state.day)));

  const content = [
    brandHeader('Calendario', 'Uruguayos en el exterior · hora de Uruguay'),
    filterChips(
      [['', 'Todas'], ...usedCompetitions().map((c) => [c.code, c.name])],
      state.league,
      (v) => { state.league = v; render(); },
    ),
    dayStrip(),
  ];

  if (!dayMatches.length) {
    const next = visibleMatches().find((m) => dayKey(m.utcDate) > state.day);
    content.push(h('div', { class: 'card empty', style: 'margin-top:20px' },
      h('p', {}, `${dayLabel}: ningún uruguayo juega.`),
      next ? h('button', { class: 'btn', type: 'button', onclick: () => { state.day = dayKey(next.utcDate); render(); } },
        `Ir al ${longDayFmt.format(new Date(next.utcDate))}`) : null,
    ));
    return content;
  }

  const top = featured(dayMatches);
  content.push(
    h('div', { class: 'section-title' }, LIVE.has(top.status) ? 'En vivo' : 'Destacado', h('small', {}, dayLabel)),
    heroCard(top),
  );

  // Agrupar por competición, en el orden en que aparecen.
  const groups = new Map();
  for (const m of dayMatches) {
    if (!groups.has(m.competition.code)) groups.set(m.competition.code, { comp: m.competition, items: [] });
    groups.get(m.competition.code).items.push(m);
  }
  for (const { comp, items } of groups.values()) {
    const open = !state.collapsed.has(comp.code);
    content.push(
      h('button', {
        class: 'group-head', type: 'button', 'aria-expanded': String(open),
        onclick: () => { open ? state.collapsed.add(comp.code) : state.collapsed.delete(comp.code); render(); },
      },
        comp.emblem ? h('img', { src: comp.emblem, alt: '' }) : null,
        h('span', { class: 'gname' }, comp.name),
        h('span', { class: 'gcount' }, `${items.length} ${items.length === 1 ? 'partido' : 'partidos'}`),
        icon(ICON_CHEVRON, 'chev'),
      ),
      open ? h('div', { class: 'cards' }, items.map(matchCard)) : null,
    );
  }
  return content;
}

// ---------- Pantalla: Jugadores ----------

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function nextMatchOf(player) {
  const now = Date.now() - 2 * 3600000;
  return state.data.matches.find((m) => m.players.includes(player.id) && new Date(m.utcDate).getTime() > now && m.status !== 'FINISHED');
}

function avatar(p) {
  return h('div', { class: 'avatar', 'aria-hidden': 'true' }, initialsOf(p.name), h('span', { class: 'mini' }, crest(p.team)));
}

function playerRow(p) {
  const next = nextMatchOf(p);
  return h('button', { class: 'card prow', type: 'button', onclick: () => go(playerHash(p)) },
    avatar(p),
    h('div', { class: 'info' },
      h('div', { class: 'pname' }, p.name),
      h('div', { class: 'psub' }, [p.position, p.team.shortName || p.team.name].filter(Boolean).join(' · ')),
    ),
    h('div', { class: 'next' },
      next ? [h('b', {}, timeFmt.format(new Date(next.utcDate))), shortDateFmt.format(new Date(next.utcDate))] : 'Sin partidos',
    ),
  );
}

function renderPlayerList(list) {
  const q = norm(state.query.trim());
  const items = state.data.players
    .filter((p) => !state.playerLeague || p.league.code === state.playerLeague)
    .filter((p) => !q || norm(p.name).includes(q) || norm(p.team.name).includes(q))
    .map((p) => ({ p, next: nextMatchOf(p)?.utcDate ?? '9999' }))
    // Primero los que juegan antes.
    .sort((a, b) => a.next.localeCompare(b.next) || a.p.name.localeCompare(b.p.name, 'es'))
    .map(({ p }) => p);
  list.replaceChildren(...(items.length ? items.map(playerRow) : [h('p', { class: 'card empty' }, 'No hay jugadores que coincidan.')]));
}

function viewPlayers() {
  const leagues = [...new Map(state.data.players.map((p) => [p.league.code, p.league.name])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const list = h('div', { class: 'plist' });
  const input = h('input', {
    type: 'search', placeholder: 'Buscar jugador o club', 'aria-label': 'Buscar jugador o club',
    oninput: (e) => { state.query = e.target.value; renderPlayerList(list); },
  });
  input.value = state.query;
  renderPlayerList(list);
  return [
    brandHeader('Jugadores', `${state.data.players.length} uruguayos en las ligas que seguimos`),
    h('label', { class: 'search' }, icon(ICON_SEARCH), input),
    filterChips([['', 'Todas'], ...leagues], state.playerLeague, (v) => { state.playerLeague = v; render(); }),
    list,
  ];
}

// ---------- Pantalla: Ficha ----------

function ageFrom(birth) {
  if (!birth) return null;
  const b = new Date(`${birth}T00:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  if (now.getUTCMonth() < b.getUTCMonth() || (now.getUTCMonth() === b.getUTCMonth() && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

function nationalLabel(name) {
  const sub = name.match(/sub-?\s?(\d+)/i);
  if (sub) return `Uruguay Sub-${sub[1]}`;
  if (/ol[ií]mpic/i.test(name)) return 'Uruguay Olímpica';
  if (/^selecci[oó]n de f[uú]tbol de uruguay$/i.test(name)) return 'Uruguay (mayor)';
  return name;
}

const kv = (k, v) => h('div', { class: 'kv' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v ?? '–'));
const fact = (k, v) => (v ? h('div', { class: 'card fact' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v)) : null);

function resultBadge(m, teamId) {
  if (m.score.home == null) return h('span', { class: 'badge' }, '–');
  const mine = m.home.id === teamId ? m.score.home : m.score.away;
  const theirs = m.home.id === teamId ? m.score.away : m.score.home;
  const [cls, txt, label] = mine > theirs ? ['W', 'G', 'Ganó'] : mine < theirs ? ['L', 'P', 'Perdió'] : ['D', 'E', 'Empató'];
  return h('span', { class: `badge ${cls}`, 'aria-label': label }, txt);
}

function resultLine(m, p, past) {
  const d = new Date(m.utcDate);
  const vs = past && m.score.home != null
    ? `${m.home.shortName} ${m.score.home}-${m.score.away} ${m.away.shortName}`
    : `${m.home.shortName} vs ${m.away.shortName}`;
  return h('div', { class: 'rline' },
    past ? resultBadge(m, p.team.id) : h('span', { class: 'badge', 'aria-hidden': 'true' }, '⚽'),
    h('div', { class: 'what' }, vs, h('small', {}, m.competition.name)),
    h('div', { class: 'when' }, shortDateFmt.format(d), past ? null : h('div', {}, timeFmt.format(d))),
  );
}

function timeline(stints, mapName = (n) => n) {
  return h('ol', { class: 'card timeline' },
    stints.map((s, i) => {
      const last = i === stints.length - 1;
      const yrs = !s.from ? '' : !s.to ? `${s.from} – actualidad` : s.from === s.to ? `${s.from}` : `${s.from} – ${s.to}`;
      return h('li', { class: !s.to && last ? 'current' : null },
        h('div', {}, h('div', { class: 'yrs' }, yrs), h('div', { class: 'tn' }, mapName(s.team))),
        s.apps != null || s.goals != null
          ? h('div', { class: 'tnums' }, h('b', {}, s.apps ?? '–'), ' PJ', h('br'), h('b', {}, s.goals ?? '–'), ' G')
          : null,
      );
    }),
  );
}

function tabPerfil(p) {
  const bio = p.bio ?? {};
  const totals = p.season.reduce((a, s) => ({ pj: a.pj + (s.playedMatches ?? 0), g: a.g + s.goals, as: a.as + (s.assists ?? 0) }), { pj: 0, g: 0, as: 0 });
  const age = ageFrom(p.birth);
  const next = nextMatchOf(p);
  const out = [
    h('div', { class: 'card pcard' },
      h('span', { class: 'ghost', 'aria-hidden': 'true' }, initialsOf(p.name)),
      kv('Edad', age != null ? `${age} años` : null),
      kv('Posición', p.position),
      kv('Partidos (temp.)', p.season.length ? totals.pj : null),
      kv('Goles · Asist.', `${totals.g} · ${totals.as}`),
    ),
    h('div', { class: 'facts' },
      fact('País', '🇺🇾 Uruguay'),
      fact('Nacimiento', p.birth ? birthFmt.format(new Date(`${p.birth}T00:00:00Z`)) : null),
      fact('Lugar', bio.birthPlace),
      fact('Altura', bio.height ? `${bio.height} cm` : null),
      fact('Club', p.team.shortName || p.team.name),
      fact('Liga', p.league.name),
    ),
  ];
  if (next) {
    out.push(h('div', { class: 'section-title' }, 'Próximo partido', h('small', {}, capitalize(longDayFmt.format(new Date(next.utcDate))))), matchCard(next));
  }
  return out;
}

function tabTemporada(p) {
  const now = Date.now();
  const own = state.data.matches.filter((m) => m.players.includes(p.id));
  const past = own.filter((m) => m.status === 'FINISHED').slice(-5).reverse();
  const upcoming = own.filter((m) => new Date(m.utcDate).getTime() > now && m.status !== 'FINISHED').slice(0, 3);
  const out = [];
  if (p.season.length) {
    out.push(h('div', { class: 'statgrid' }, p.season.map((s) => h('div', { class: 'card stat' },
      h('div', { class: 'c' }, s.competition, h('small', {}, s.season ? ` · ${s.season}` : '')),
      h('div', { class: 'nums' },
        h('div', {}, h('b', {}, s.playedMatches ?? '–'), h('span', {}, 'Partidos')),
        h('div', {}, h('b', {}, s.goals), h('span', {}, 'Goles')),
        h('div', {}, h('b', {}, s.assists ?? 0), h('span', {}, 'Asistencias')),
      ),
    ))));
  } else {
    out.push(h('div', { class: 'card empty' }, 'Sin goles esta temporada en las competiciones que seguimos.'));
  }
  out.push(h('p', { class: 'note' }, 'Estadísticas disponibles solo para jugadores con al menos un gol.'));
  if (upcoming.length) out.push(h('div', { class: 'section-title' }, 'Próximos partidos'), h('div', { class: 'card rlist' }, upcoming.map((m) => resultLine(m, p, false))));
  if (past.length) out.push(h('div', { class: 'section-title' }, 'Últimos resultados', h('small', {}, p.team.shortName)), h('div', { class: 'card rlist' }, past.map((m) => resultLine(m, p, true))));
  return out;
}

function tabTrayectoria(p) {
  const bio = p.bio ?? {};
  const career = bio.career ?? [];
  const national = bio.nationalTeams ?? [];
  if (!career.length && !national.length) return [h('div', { class: 'card empty' }, 'Todavía no tenemos la trayectoria de este jugador.')];
  const out = [];
  if (career.length) out.push(h('div', { class: 'section-title', style: 'margin-top:4px' }, 'Clubes'), timeline(career));
  if (national.length) out.push(h('div', { class: 'section-title' }, 'Selección'), timeline(national, nationalLabel));
  out.push(h('p', { class: 'note' }, 'Según Wikidata; puede no estar al día.'));
  return out;
}

const PLAYER_TABS = [['perfil', 'Perfil', tabPerfil], ['temporada', 'Temporada', tabTemporada], ['trayectoria', 'Trayectoria', tabTrayectoria]];

function viewPlayer(p) {
  const body = h('div', { role: 'tabpanel', id: 'ptab-panel' });
  const tabs = h('div', { class: 'ptabs', role: 'tablist' });
  const select = (id) => {
    state.playerTab = id;
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.id === id));
    body.replaceChildren(...PLAYER_TABS.find((t) => t[0] === id)[2](p).filter(Boolean));
  };
  for (const [id, label] of PLAYER_TABS) {
    tabs.append(h('button', { class: 'ptab', type: 'button', role: 'tab', 'data-id': id, 'aria-controls': 'ptab-panel', onclick: () => select(id) }, label));
  }
  select(state.playerTab);
  return [
    h('div', { class: 'pbar' },
      h('button', {
        class: 'back', type: 'button', 'aria-label': 'Volver',
        onclick: () => (state.internalNav > 0 ? history.back() : go('#/jugadores')),
      }, icon(ICON_BACK)),
      h('h1', {}, p.name),
      h('div', { class: 'club', title: p.team.name }, crest(p.team)),
    ),
    tabs,
    body,
  ];
}

// ---------- Router ----------

function route() {
  const hash = location.hash;
  // Acepta también links viejos (#jugador/slug).
  const player = hash.match(/^#\/?jugador\/(.+)$/);
  if (player) return { view: 'player', slug: decodeURIComponent(player[1]) };
  if (hash.startsWith('#/jugadores')) return { view: 'players' };
  return { view: 'matches' };
}

function render() {
  const { view, slug } = route();
  const main = document.getElementById('view');
  const changed = view !== state.lastView || (slug ?? null) !== state.lastSlug;
  let content;
  let title = TITLE;
  if (view === 'player') {
    const p = state.data.players.find((x) => x.slug === slug);
    if (!p) {
      content = [h('div', { class: 'card empty', style: 'margin-top:40px' }, 'No encontramos ese jugador.', h('br'), h('a', { class: 'btn', href: '#/jugadores' }, 'Ver jugadores'))];
    } else {
      if (slug !== state.lastSlug) state.playerTab = 'perfil';
      content = viewPlayer(p);
      title = `${p.name} · Legionarios UY`;
    }
  } else if (view === 'players') {
    content = viewPlayers();
  } else {
    content = viewMatches();
  }
  main.replaceChildren(...content.flat().filter(Boolean));
  document.title = title;
  for (const tab of document.querySelectorAll('.tab')) {
    const active = tab.dataset.tab === (view === 'player' ? 'players' : view);
    tab.classList.toggle('active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (changed) {
    // Dos veces: el navegador puede reajustar el scroll después del cambio de hash.
    window.scrollTo(0, 0);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }
  state.lastView = view;
  state.lastSlug = slug ?? null;
}

async function init() {
  try {
    const res = await fetch('data/data.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    state.data = await res.json();
  } catch {
    document.getElementById('view').replaceChildren(h('p', { class: 'card empty', style: 'margin-top:40px' }, 'No se pudieron cargar los datos. Probá de nuevo en un rato.'));
    return;
  }
  state.players = new Map(state.data.players.map((p) => [p.id, p]));
  document.getElementById('demo-banner').hidden = !state.data.demo;
  document.getElementById('updated').textContent = `Actualizado: ${updatedFmt.format(new Date(state.data.generatedAt))}`;
  window.addEventListener('hashchange', () => { state.internalNav++; render(); });
  render();
}

init();
