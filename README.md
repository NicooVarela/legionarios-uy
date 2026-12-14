# Legionarios UY

Calendario web de los partidos de futbolistas uruguayos en el exterior, en hora de Uruguay.

- **Hoy juegan**: partidos por día, filtrables por competición.
- **Ficha del jugador** (tocando su nombre o "Ver ficha"): datos personales, estadísticas de la temporada,
  próximos partidos, últimos resultados del club y trayectoria en clubes y selección.
- **Calendarios .ics**: se siguen generando (uno general y uno por jugador) en `calendar/`, pero la web ya no muestra los botones para suscribirse.

## Cómo funciona

Sin backend ni base de datos. Un script (`scripts/fetch-data.mjs`) consulta la API gratuita de
[football-data.org](https://www.football-data.org), filtra los jugadores con nacionalidad uruguaya
de cada plantel, busca los partidos de sus clubes (últimos 3 días + próximos 30) y genera:

- `public/data/data.json`: lo que lee la web

Para la ficha también consulta los goleadores de cada competición (PJ, goles y asistencias) y
[Wikidata](https://www.wikidata.org) (trayectoria, altura, lugar de nacimiento), cruzando por
fecha de nacimiento y nombre.
- `public/calendar/todos.ics` y `public/calendar/jugadores/<jugador>.ics`

GitHub Actions corre el script cada 4 horas y publica `public/` en GitHub Pages.

Competiciones (plan gratis): Premier League, Championship, LaLiga, Serie A, Bundesliga, Ligue 1,
Eredivisie, Primeira Liga, Brasileirão y Champions League.

## Desarrollo local

Requiere Node 20+ y Python 3 (solo para el servidor estático).

```bash
npm run demo     # datos de ejemplo, sin token
npm run dev      # http://localhost:5173
```

Con datos reales (token gratis en https://www.football-data.org/client/register):

```bash
FOOTBALL_DATA_TOKEN=tu_token npm run fetch   # tarda ~2-3 min por el límite de 10 pedidos/min
```

## Publicar

1. Subir el repo a GitHub.
2. *Settings → Secrets and variables → Actions*: crear `FOOTBALL_DATA_TOKEN`.
3. *Settings → Pages → Source*: **GitHub Actions**.
4. *Actions → Actualizar datos y publicar → Run workflow*.

## Limitaciones conocidas

- Se muestra el partido del **club**: no confirma si el jugador es titular (el plan gratis no trae alineaciones).
- Ligas pagas en football-data.org: Argentina, MLS, México, Turquía, etc.
- Estadísticas de temporada solo para jugadores con al menos un gol (el plan gratis no trae
  minutos ni partidos jugados por jugador).
- La trayectoria de Wikidata puede estar desactualizada o faltar para jugadores poco conocidos.
- La nacionalidad viene de la API: jugadores con doble nacionalidad pueden figurar con la otra.
