"use strict";
/*
 * Game registry: every folder in games/ that contains index.html + game.json is a game.
 * Optional verify.js in the folder lets the server check submissions itself.
 */
const fs = require("node:fs");
const path = require("node:path");

const ID_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/;
const BOARD_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const FORMATS = new Set(["int", "decimal", "ms", "seconds", "time"]);

function fail(id, msg) { throw new Error(`game "${id}": ${msg}`); }

function normalizeManifest(id, raw) {
  const m = {
    id,
    title: String(raw.title || id),
    description: String(raw.description || ""),
    icon: String(raw.icon || "🎮"),
    order: Number.isFinite(raw.order) ? raw.order : 100,
    askPlayer: raw.askPlayer !== false,
    leaderboard: raw.leaderboard !== false,   // false: no global leaderboard, the game keeps its own local one
    verify: raw.verify || "none",
    bounds: raw.bounds || null,
    boards: null,
    score: {
      label: String(raw.score?.label || "Score"),
      order: raw.score?.order === "asc" ? "asc" : "desc",
      format: raw.score?.format || "int",
      tiebreak: [],
      columns: [],
    },
  };
  if (!FORMATS.has(m.score.format)) fail(id, `unknown score.format "${m.score.format}"`);
  if (!["module", "bounds", "none"].includes(m.verify)) fail(id, `verify must be "module", "bounds" or "none"`);
  for (const t of raw.score?.tiebreak || []) {
    if (!KEY_RE.test(t.key || "")) fail(id, `invalid tiebreak key "${t.key}"`);
    m.score.tiebreak.push({ key: t.key, order: t.order === "desc" ? "desc" : "asc" });
  }
  for (const c of raw.score?.columns || []) {
    if (!KEY_RE.test(c.key || "")) fail(id, `invalid column key "${c.key}"`);
    m.score.columns.push({ key: c.key, label: String(c.label || c.key), format: FORMATS.has(c.format) ? c.format : "int" });
  }
  if (Array.isArray(raw.boards)) m.boards = raw.boards.map(b => ({ id: String(b.id), name: String(b.name || b.id) }));
  if (m.verify === "bounds" && !(m.bounds && (Number.isFinite(m.bounds.min) || Number.isFinite(m.bounds.max))))
    fail(id, `verify "bounds" needs bounds.min and/or bounds.max`);
  return m;
}

/** Loads all games. Broken games are skipped with a log message so one mistake doesn't take the hub down. */
function loadGames(gamesDir) {
  const games = new Map();
  if (!fs.existsSync(gamesDir)) return games;
  for (const id of fs.readdirSync(gamesDir).sort()) {
    const dir = path.join(gamesDir, id);
    if (!fs.statSync(dir).isDirectory() || id.startsWith(".") || id.startsWith("_")) continue;
    try {
      if (!ID_RE.test(id)) fail(id, "folder name must be lowercase letters, digits and dashes");
      if (!fs.existsSync(path.join(dir, "index.html"))) fail(id, "index.html missing");
      const manifestFile = path.join(dir, "game.json");
      if (!fs.existsSync(manifestFile)) fail(id, "game.json missing");
      const m = normalizeManifest(id, JSON.parse(fs.readFileSync(manifestFile, "utf8")));
      m.dir = dir;
      if (m.verify === "module") {
        const file = path.join(dir, "verify.js");
        if (!fs.existsSync(file)) fail(id, `verify "module" needs verify.js`);
        delete require.cache[require.resolve(file)];
        m.module = require(file);
        if (typeof m.module.verify !== "function") fail(id, "verify.js must export verify()");
        if (typeof m.module.boards === "function") m.boards = m.module.boards({ dir }).map(b => ({ id: String(b.id), name: String(b.name || b.id) }));
      }
      if (m.boards) for (const b of m.boards) if (!BOARD_RE.test(b.id)) fail(id, `invalid board id "${b.id}"`);
      if (!m.boards || !m.boards.length) m.boards = [{ id: "main", name: "Highscore" }];
      m.boardIds = new Set(m.boards.map(b => b.id));
      games.set(id, m);
      console.log(m.leaderboard
        ? `game loaded: ${id} (${m.boards.length} board${m.boards.length === 1 ? "" : "s"}, verify: ${m.verify})`
        : `game loaded: ${id} (local scores only)`);
    } catch (e) {
      console.error(`game skipped: ${e.message}`);
    }
  }
  return games;
}

/** Public part of a manifest (sent to browsers). */
function publicManifest(m) {
  const iconIsFile = /\.(png|jpe?g|gif|svg|webp)$/i.test(m.icon);
  return {
    id: m.id, title: m.title, description: m.description, order: m.order,
    icon: iconIsFile ? null : m.icon, iconUrl: iconIsFile ? `/games/${m.id}/${m.icon}` : null,
    url: `/games/${m.id}/`, askPlayer: m.askPlayer, leaderboard: m.leaderboard, verify: m.verify, score: m.score, boards: m.boards,
  };
}

module.exports = { loadGames, publicManifest, BOARD_RE };
