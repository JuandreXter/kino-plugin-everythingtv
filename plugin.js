const IMG = "https://image.tmdb.org/t/p/";
const API = "https://juandrexter.dev.ar/jrle/v1/v2";
const PROTOCOL = "juanresolve-local";
const IMDB_REPO = "kinotvapp/kino-plugin-imdb-api";

function proxyToken() {
  try {
    return kino.secret("proxyToken");
  } catch (_) {
    return "";
  }
}

async function worker(path, body) {
  const tok = proxyToken();
  const headers = { "Content-Type": "application/json" };
  if (tok) headers["X-Proxy-Token"] = tok;
  const res = await kino.fetch(API + path, {
    method: "POST",
    headers,
    body: JSON.stringify(body || {}),
    timeoutMs: 8000,
  });
  if (!res || !res.ok) return null;
  return res.json();
}

async function tmdb(path, params) {
  await null;
  if (typeof kino.tmdb !== "function") return {};
  try {
    return await kino.tmdb(path, params);
  } catch (_) {
    return {};
  }
}

function parseRef(ref) {
  if (ref && typeof ref === "object") return ref;
  try {
    const o = JSON.parse(String(ref || "{}"));
    return o && typeof o === "object" ? o : {};
  } catch (_) {
    return {};
  }
}

function runtimeText(min) {
  const n = Number(min) || 0;
  if (!n) return "";
  const h = Math.floor(n / 60);
  const m = n % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

function toItem(t, fallbackKind) {
  const kind = t.media_type === "tv" || fallbackKind === "series" ? "series" : "movie";
  const id = Number(t.id) || 0;
  const title = String(t.title || t.name || "").slice(0, 200);
  return {
    id: "tmdb-" + id,
    title,
    kind,
    poster: t.poster_path ? IMG + "w500" + t.poster_path : "",
    backdrop: t.backdrop_path ? IMG + "w1280" + t.backdrop_path : "",
    year: String((t.release_date || t.first_air_date || "").slice(0, 4)),
    overview: String(t.overview || "").slice(0, 600),
    open: { screen: { args: { tmdbId: id, kind } } },
    ref: JSON.stringify({ v: 1, tmdbId: id, kind }),
  };
}

async function detail(tmdbId, kind) {
  const p = kind === "series" ? "/tv/" : "/movie/";
  const [info, credits, images, ext] = await Promise.all([
    tmdb(p + tmdbId),
    tmdb(p + tmdbId + "/credits"),
    tmdb(p + tmdbId + "/images"),
    tmdb(p + tmdbId + "/external_ids"),
  ]);
  const logos = images.logos || [];
  const logo = (logos.find((l) => l.iso_639_1 === "es") || logos[0] || {}).file_path;
  const cert = (info.release_dates?.results || [])
    .flatMap((r) => r.release_dates || [])
    .find((d) => d.certification)?.certification || "B";
  return {
    tmdbId: Number(tmdbId),
    kind,
    title: info.title || info.name || "",
    imdbId: String((info.imdb_id || (ext && ext.imdb_id) || "")).trim(),
    backdrop: info.backdrop_path ? IMG + "original" + info.backdrop_path : "",
    logo: logo ? IMG + "w500" + logo : "",
    vote: Number(info.vote_average || 0).toFixed(1),
    year: String((info.release_date || info.first_air_date || "").slice(0, 4)),
    runtime: runtimeText(info.runtime || info.episode_run_time?.[0]),
    cert,
    genres: (info.genres || []).map((g) => g.name).join(" · "),
    overview: String(info.overview || "").slice(0, 900),
    director: (credits.crew || []).find((c) => c.job === "Director")?.name || "",
    cast: (credits.cast || []).slice(0, 12).map((c) => c.name).filter(Boolean),
  };
}

function bar(title, leading) {
  return {
    type: "AppBar",
    title,
    titleEn: title,
    mergeWithKinoBar: true,
    dense: true,
    leading,
  };
}

function backButton() {
  return {
    type: "IconButton",
    icon: "arrow_back",
    labelText: "Atrás",
    labelTextEn: "Back",
    onPressed: { event: "back" },
  };
}

function detailView(d) {
  const arg = JSON.stringify({
    tmdbId: d.tmdbId, kind: d.kind, durationSec: 7200,
    title: d.title || "", year: d.year || "", r: d.imdbId || "",
  });
  const backdrop = d.backdrop
    ? { type: "Image", url: d.backdrop, aspect: "16:9", fit: "cover" }
    : { type: "Text", text: d.title || "EverythingTV", style: "h2" };
  const logo = d.logo
    ? { type: "Image", url: d.logo, aspect: "banner", fit: "contain" }
    : { type: "Text", text: d.title || "EverythingTV", style: "h2" };
  const chips = ["★ " + d.vote, d.year, d.runtime, d.cert, "Desde Latino"]
    .filter((s) => s.replace("★ ", "").trim())
    .map((s) => ({ type: "Text", text: s, style: "caption" }));

  return {
    type: "Scaffold",
    appBar: bar(d.title || "EverythingTV", backButton()),
    body: {
      type: "SingleChildScrollView",
      children: [{
        type: "Column",
        padding: 16,
        gap: 12,
        children: [
          { type: "Stack", children: [backdrop, logo, {
            type: "IconButton", icon: "play", labelText: "Reproducir",
            labelTextEn: "Play", onPressed: { event: "play", arg },
          }] },
          { type: "Row", wrap: true, gap: 8, children: chips },
          { type: "Row", gap: 12, children: [
            { type: "ElevatedButton", labelText: "Reproducir", labelTextEn: "Play",
              icon: "play", onPressed: { event: "play", arg } },
            { type: "IconButton", icon: "favorite", labelText: "Favorito",
              labelTextEn: "Favorite", onPressed: { event: "fav", arg: JSON.stringify(d) } },
            { type: "IconButton", icon: "playlist_add", labelText: "Añadir a lista",
              labelTextEn: "Add to list", onPressed: { event: "fav", arg: JSON.stringify(d) } },
          ] },
          { type: "Button", variant: "secondary", labelText: "Descargar",
            labelTextEn: "Download", icon: "download", onPressed: { event: "play", arg } },
          d.genres ? { type: "Text", text: d.genres, style: "p" } : null,
          d.overview ? { type: "Text", text: d.overview, style: "p" } : null,
          { type: "Text", text: "Más", style: "h3" },
          d.director ? { type: "Text", text: "Dirección: " + d.director, style: "p" } : null,
          d.cast.length ? { type: "Text", text: "Reparto: " + d.cast.join(", "), style: "p" } : null,
          { type: "Text", text: "Reparto", style: "h3" },
          { type: "Row", wrap: true, gap: 8,
            children: d.cast.slice(0, 8).map((n) => ({ type: "Text", text: n, style: "caption" })) },
        ].filter(Boolean),
      }],
    },
  };
}

function mainView(state) {
  const rows = state.rows || [];
  const children = [{ type: "Text", text: "EverythingTV", style: "h1" }];
  for (const row of rows) {
    if (row.items && row.items.length) {
      children.push({
        type: "Column",
        gap: 8,
        children: [
          { type: "Text", text: row.title, style: "h3" },
          { type: "titleRail", title: row.title, items: row.items },
        ],
      });
    }
  }
  if (!rows.length) children.push({ type: "Skeleton", kind: "block" });
  return {
    type: "Scaffold",
    appBar: bar("EverythingTV", {
      type: "IconButton", icon: "close", labelText: "Cerrar", labelTextEn: "Close",
      onPressed: { close: true },
    }),
    body: { type: "SingleChildScrollView", children: [{ type: "Column", padding: 16, gap: 16, children }] },
  };
}

export async function home() {
  const [trending, movies, series] = await Promise.all([
    tmdb("/trending/all/week"),
    tmdb("/movie/popular"),
    tmdb("/tv/popular"),
  ]);
  return [
    { id: "etv-trending", title: "Tendencias", items: (trending.results || []).slice(0, 20).map((t) => toItem(t)) },
    { id: "etv-movies", title: "Películas", items: (movies.results || []).slice(0, 20).map((t) => toItem(t, "movie")) },
    { id: "etv-series", title: "Series", items: (series.results || []).slice(0, 20).map((t) => toItem(t, "series")) },
  ];
}

export async function section({ tab } = {}) {
  const tabs = [{ id: "todo", label: "Todo" }, { id: "pelis", label: "Películas" }, { id: "series", label: "Series" }];
  const chosen = tabs.some((t) => t.id === tab) ? tab : "todo";
  const rows = await home();
  const picked = chosen === "todo" ? rows : rows.filter((r) =>
    (chosen === "pelis" && r.id === "etv-movies") || (chosen === "series" && r.id === "etv-series"));
  const first = picked.find((r) => r.items.length);
  return {
    tabs,
    tab: chosen,
    hero: first && first.items[0]
      ? { title: first.items[0].title, text: "Catálogo unificado con copias por fuente y calidad", image: first.items[0].backdrop }
      : { title: "EverythingTV", text: "Catálogo unificado con copias por fuente y calidad" },
    rows: picked,
  };
}

export async function search({ q } = {}) {
  const query = String(q || "").trim();
  if (!query) return { items: [] };
  const data = await tmdb("/search/multi", { query, include_adult: false });
  return { items: (data.results || []).filter((t) => t.media_type === "movie" || t.media_type === "tv").map((t) => toItem(t)) };
}

export async function browse(ref = "{}", cursor = null) {
  await null;
  const o = parseRef(ref);
  const p = o.kind === "series" ? "/discover/tv" : "/discover/movie";
  const data = await tmdb(p, { sort_by: "popularity.desc" });
  return { items: (data.results || []).slice(0, 30).map((t) => toItem(t, o.kind)) };
}

export async function episodes(ref = "{}") {
  await null;
  const o = parseRef(ref);
  const id = Number(o.tmdbId) || 0;
  const season = Number(o.season) || 1;
  if (!id) return { episodes: [] };
  const [info, ext, data] = await Promise.all([
    tmdb(`/tv/${id}`),
    tmdb(`/tv/${id}/external_ids`),
    tmdb(`/tv/${id}/season/${season}`),
  ]);
  const imdbId = String((info.external_ids && info.external_ids.imdb_id) || (ext && ext.imdb_id) || "").trim();
  const seriesTitle = String(info.name || o.title || "").trim();
  const eps = (data.episodes || []).map((e) => {
    const num = Number(e.episode_number) || 0;
    const epTitle = String(e.name || `Episodio ${num}`);
    const refObj = {
      v: 1, tmdbId: id, kind: "episode", season, episode: num,
      title: epTitle,
      seriesTitle,
      r: imdbId,
    };
    return {
      season,
      number: num,
      ref: JSON.stringify(refObj),
      title: epTitle,
      still: e.still_path ? IMG + "w500" + e.still_path : "",
      overview: String(e.overview || "").slice(0, 400),
      airDate: e.air_date || "",
    };
  });
  return {
    series: {
      title: seriesTitle,
      poster: info.poster_path ? IMG + "w500" + info.poster_path : "",
      backdrop: info.backdrop_path ? IMG + "w1280" + info.backdrop_path : "",
      overview: String(info.overview || "").slice(0, 900),
      ids: imdbId ? { tmdb: id, imdb: imdbId } : { tmdb: id },
      genres: (info.genres || []).map((g) => g.name),
      year: String((info.first_air_date || "").slice(0, 4)),
      rating: Number(info.vote_average) || 0,
    },
    episodes: eps,
  };
}

export async function resolve(ref = "{}", options) {
  await null;
  const o = parseRef(ref);
  const tmdbId = Number(o.tmdbId) || 0;
  if (!tmdbId) return null;
  let copyId = String(o.copyId || "");
  let alt = Array.isArray(o.alt) ? o.alt.slice(0, 8) : [];
  let title = String(o.title || "");
  let year = String(o.year || "");
  let r = String(o.r || o.imdb || "");
  const kind = o.kind === "series" ? "series" : o.kind === "episode" ? "episode" : "movie";
  const durationSec = Number(o.durationSec) || 7200;
  if (!copyId) {
    const data = await worker("/copies", {
      tmdbId, kind: kind === "episode" ? "series" : kind, title, year, r, durationSec,
    });
    const items = (data && data.items) || [];
    if (!items.length) return null;
    copyId = String(items[0].arg || "");
    alt = items.slice(1).map((x) => String(x.arg || "")).filter(Boolean).slice(0, 8);
    if (!title) title = String(items[0].title || "");
    if (!year) year = String(items[0].year || "");
    if (!r) r = String(items[0].r || "");
  }
  if (!copyId) return null;
  return {
    external: {
      protocol: PROTOCOL,
      ref: JSON.stringify({
        v: 1,
        tmdbId,
        kind,
        title,
        seriesTitle: String(o.seriesTitle || ""),
        year,
        r,
        copyId,
        durationSec,
        alt,
        season: Number(o.season) || 0,
        episode: Number(o.episode) || 0,
      }),
    },
  };
}

export async function trailer(ref = "{}") {
  await null;
  const { tmdbId } = parseRef(ref);
  if (!tmdbId || typeof kino.plugins !== "object") return null;
  try {
    const t = await kino.plugins.call("imdb", "trailer", { tmdbId });
    if (!t || !Array.isArray(t.sources) || !t.sources.length) return null;
    return {
      sources: t.sources.slice(0, 8),
      headers: t.headers,
      thumbnail: t.thumbnail,
      durationMs: t.durationMs,
      expiresInSeconds: t.expiresInSeconds,
      title: t.title,
    };
  } catch (_) {
    return null;
  }
}

export async function screen({ state = {}, route = {} }) {
  await null;
  if (route.name === "detail" && state.detail) return detailView(state.detail);
  return mainView(state);
}

export async function screenEvent({ name, arg, state = {}, route = {}, installed = {} } = {}) {
  await null;
  if (name === "open") {
    const a = parseRef(route.args || state.openArgs);
    if (a && a.tmdbId) {
      const d = await detail(a.tmdbId, a.kind || "movie");
      return { state: { detail: d }, route: { push: "detail" } };
    }
    const rows = await home();
    return { state: { rows } };
  }
  if (name === "back") return { route: { pop: true } };
  if (name === "detail") {
    const a = parseRef(arg);
    const d = await detail(a.tmdbId || arg, a.kind || "movie");
    return { state: { detail: d }, route: { push: "detail" } };
  }
  if (name === "play" || name === "download") {
    const a = parseRef(arg);
    const tmdbId = Number(a.tmdbId) || 0;
    if (!tmdbId) return { toast: "Título no disponible" };
    const data = await worker("/copies", {
      tmdbId,
      kind: a.kind || "movie",
      title: String(a.title || ""),
      year: String(a.year || ""),
      r: String(a.r || ""),
      durationSec: Number(a.durationSec) || 7200,
    });
    const items = (data && data.items) || [];
    if (!items.length) return { toast: "Sin copias disponibles" };
    return {
      menu: {
        title: data.title || "Copias disponibles",
        items: items.map((c) => ({
          label: String(c.label || "Copia"),
          icon: "play",
          arg: JSON.stringify(c),
          onTap: { event: "select", arg: JSON.stringify(c) },
        })),
      },
    };
  }
  if (name === "select") {
    const c = parseRef(arg);
    const tmdbId = Number(c.tmdbId) || 0;
    if (!tmdbId || !c.arg) return { toast: "Copia no disponible" };
    const copyRef = {
      v: 1,
      tmdbId,
      kind: c.kind || "movie",
      title: String(c.title || ""),
      year: String(c.year || ""),
      r: String(c.r || ""),
      copyId: String(c.arg),
      durationSec: Number(c.durationSec) || 7200,
      alt: Array.isArray(c.alt) ? c.alt : [],
    };
    return {
      go: {
        play: {
          ref: JSON.stringify(copyRef),
          kind: copyRef.kind,
          id: "tmdb-" + tmdbId,
          title: String(c.title || "").slice(0, 200),
        },
      },
    };
  }
  if (name === "fav") {
    const a = parseRef(arg);
    if (a.tmdbId) {
      try { kino.storage.set("fav:" + a.tmdbId, "1"); } catch (_) {}
    }
    return { toast: "Guardado" };
  }
  return null;
}
