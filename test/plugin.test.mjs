import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createKino } from "../sdk/kino-shim.mjs";
import { loadPlugin } from "../sdk/sandbox.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(path.join(DIR, "kino-plugin.json"), "utf8"));

const COPIES = {
  title: "Copias disponibles",
  items: [
    { label: "TeleLatino • 1080p", arg: "copy-tl-1", quality: "1080p", height: 1080, durationSec: 8100, tmdbId: 123, kind: "movie", title: "Spider-Man" },
    { label: "Oleada TV • 720p", arg: "copy-ol-2", quality: "720p", height: 720, durationSec: 8100, tmdbId: 123, kind: "movie", title: "Spider-Man" },
  ],
};

async function makePlugin(tmdbFixture) {
  const fetchImpl = async (url, opts) => {
    const target = String(url || "");
    if (target.includes("/v2/copies")) {
      return new Response(JSON.stringify(COPIES), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
  };
  const { kino } = createKino(manifest, { fetchImpl, tmdbFixture, secretsFile: path.join(DIR, ".kino-secrets.json") });
  const { plugin } = await loadPlugin(path.join(DIR, manifest.entry), kino);
  return { kino, plugin };
}

test("resolve devuelve external con copyId y duración, sin secrets", async () => {
  const { plugin } = await makePlugin({});
  const ref = JSON.stringify({ v: 1, tmdbId: 123, copyId: "copy-tl-1", durationSec: 8100, alt: ["copy-ol-2"] });
  const res = await plugin.resolve(ref);
  assert.equal(res.external.protocol, "juanresolve-local");
  const inner = JSON.parse(res.external.ref);
  assert.equal(inner.copyId, "copy-tl-1");
  assert.equal(inner.durationSec, 8100);
  assert.deepEqual(inner.alt, ["copy-ol-2"]);
  assert.equal(inner.proxyToken, undefined);
});

test("play abre el menú de copias con etiqueta Fuente • Calidad y onTap", async () => {
  const { plugin } = await makePlugin({});
  const res = await plugin.screenEvent({
    name: "play",
    arg: JSON.stringify({ tmdbId: 123, kind: "movie", durationSec: 8100 }),
  });
  assert.ok(res.menu, "sin menu: " + JSON.stringify(res));
  assert.equal(res.menu.title, "Copias disponibles");
  assert.equal(res.menu.items.length, 2);
  assert.equal(res.menu.items[0].label, "TeleLatino • 1080p");
  assert.equal(res.menu.items[0].onTap.event, "select");
  assert.equal(JSON.parse(res.menu.items[0].arg).arg, "copy-tl-1");
});

test("select lanza go.play con el ref que JRLE espera", async () => {
  const { plugin } = await makePlugin({});
  const c = COPIES.items[0];
  const res = await plugin.screenEvent({ name: "select", arg: JSON.stringify(c) });
  assert.equal(res.go.play.id, "tmdb-123");
  assert.equal(res.go.play.kind, "movie");
  const ref = JSON.parse(res.go.play.ref);
  assert.equal(ref.copyId, "copy-tl-1");
  assert.equal(ref.durationSec, 8100);
});

test("open con route.args objeto abre la ficha y empuja detail", async () => {
  const fixture = {
    "/movie/123": { id: 123, title: "Spider-Man", backdrop_path: "/back.jpg", runtime: 145 },
    "/movie/123/credits": { crew: [], cast: [] },
    "/movie/123/images": { logos: [] },
  };
  const { plugin } = await makePlugin(fixture);
  const res = await plugin.screenEvent({ name: "open", route: { name: "main", args: { tmdbId: 123, kind: "movie" } } });
  assert.ok(res, "open devolvió null");
  assert.equal(res.route.push, "detail");
  assert.equal(res.state.detail.title, "Spider-Man");
});

test("episodes devuelve { series, episodes } con refs válidos", async () => {
  const fixture = {
    "/tv/50": { id: 50, name: "Serie X", vote_average: 8.1, first_air_date: "2024-01-01", genres: [{ name: "Drama" }] },
    "/tv/50/external_ids": { imdb_id: "tt1234567" },
    "/tv/50/season/1": { episodes: [{ episode_number: 1, name: "Piloto", overview: "Inicio" }, { episode_number: 2, name: "Dos" }] },
  };
  const { plugin } = await makePlugin(fixture);
  const res = await plugin.episodes(JSON.stringify({ v: 1, tmdbId: 50, kind: "series" }));
  assert.ok(res && Array.isArray(res.episodes), "sin episodes");
  assert.equal(res.episodes.length, 2);
  assert.equal(res.episodes[0].number, 1);
  assert.equal(res.episodes[0].season, 1);
  const epRef = JSON.parse(res.episodes[0].ref);
  assert.equal(epRef.kind, "episode");
  assert.equal(epRef.r, "tt1234567");
  assert.equal(res.series.ids.tmdb, 50);
});

test("detail dibuja backdrop, logo y botón Reproducir sin abrir la ficha de Kino", async () => {
  const fixture = {
    "/movie/123": {
      id: 123, title: "Spider-Man", vote_average: 8.4, release_date: "2026-01-01", runtime: 145,
      backdrop_path: "/back.jpg", overview: "Sinopsis", genres: [{ name: "Acción" }],
      release_dates: { results: [{ release_dates: [{ certification: "B" }] }] },
    },
    "/movie/123/credits": {
      crew: [{ job: "Director", name: "Destin Daniel Cretton" }],
      cast: [{ name: "Tom Holland" }, { name: "Zendaya" }],
    },
    "/movie/123/images": { logos: [{ iso_639_1: "es", file_path: "/logo.png" }] },
  };
  const { plugin } = await makePlugin(fixture);
  const d = await plugin.screenEvent({ name: "detail", arg: JSON.stringify({ tmdbId: 123, kind: "movie" }) });
  assert.equal(d.route.push, "detail");
  assert.equal(d.state.detail.backdrop, "https://image.tmdb.org/t/p/original/back.jpg");
  const tree = await plugin.screen({ state: { detail: d.state.detail }, route: { name: "detail" } });
  const dump = JSON.stringify(tree);
  assert.ok(dump.includes("https://image.tmdb.org/t/p/original/back.jpg"));
  assert.ok(dump.includes("https://image.tmdb.org/t/p/w500/logo.png"));
  assert.ok(dump.includes("Reproducir"));
  assert.ok(dump.includes("2 h 25 min"));
  assert.ok(dump.includes("Destin Daniel Cretton"));
  assert.equal(dump.includes('"go":{"title"'), false);
});
