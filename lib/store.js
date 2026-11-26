"use strict";
/*
 * Score storage (SQLite, built into Node). One table for all games.
 * Ranking order comes from each game's manifest: primary score, then tiebreak
 * keys from the details JSON, then the earlier submission wins.
 */
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function openStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "hub.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS scores (
      id       INTEGER PRIMARY KEY,
      game     TEXT    NOT NULL,
      board    TEXT    NOT NULL,
      player   TEXT    NOT NULL,
      score    REAL    NOT NULL,
      details  TEXT    NOT NULL DEFAULT '{}',
      proof    TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      created  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scores_board  ON scores(game, board, score);
    CREATE INDEX IF NOT EXISTS idx_scores_player ON scores(game, board, player);
  `);

  // ORDER BY clause per game (keys are validated in games.js, so interpolation is safe)
  const orderCache = new Map();
  function orderBy(m) {
    if (!orderCache.has(m.id)) {
      const parts = [`score ${m.score.order === "asc" ? "ASC" : "DESC"}`];
      for (const t of m.score.tiebreak) parts.push(`json_extract(details, '$.${t.key}') ${t.order === "desc" ? "DESC" : "ASC"}`);
      parts.push("created ASC");
      orderCache.set(m.id, parts.join(", "));
    }
    return orderCache.get(m.id);
  }
  // best entry per player, ranked
  const rankedSql = m => `
    WITH best AS (
      SELECT player, score, details, verified, created FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY player ORDER BY ${orderBy(m)}) AS rn
        FROM scores WHERE game = :game AND board = :board
      ) WHERE rn = 1
    )
    SELECT *, ROW_NUMBER() OVER (ORDER BY ${orderBy(m)}) AS rank FROM best`;

  const stmts = new Map();
  const prep = (key, sql) => { if (!stmts.has(key)) stmts.set(key, db.prepare(sql)); return stmts.get(key); };
  const row = r => r && ({ rank: r.rank, player: r.player, score: r.score, details: JSON.parse(r.details), verified: !!r.verified, date: r.created });

  return {
    db,
    top(m, board, limit) {
      return prep(`top|${m.id}`, `${rankedSql(m)} ORDER BY rank LIMIT :limit`).all({ game: m.id, board, limit }).map(row);
    },
    standing(m, board, player) {
      return row(prep(`me|${m.id}`, `SELECT * FROM (${rankedSql(m)}) WHERE player = :player`).get({ game: m.id, board, player }));
    },
    players(gameId, board) {
      return prep("players", `SELECT COUNT(DISTINCT player) AS n FROM scores WHERE game = :game AND board = :board`).get({ game: gameId, board }).n;
    },
    gameStats(gameId) {
      return prep("gstats", `SELECT COUNT(DISTINCT player) AS players, COUNT(*) AS plays, MAX(created) AS last FROM scores WHERE game = :game`).get({ game: gameId });
    },
    insert(e) {
      prep("insert", `INSERT INTO scores (game, board, player, score, details, proof, verified, created)
                      VALUES (:game, :board, :player, :score, :details, :proof, :verified, :created)`)
        .run({ ...e, details: JSON.stringify(e.details || {}), proof: e.proof ?? null, verified: e.verified ? 1 : 0 });
    },
    close() { db.close(); },
  };
}

/**
 * One-time import of scores from the old standalone RackPusher server.
 * Put its scores.db into the data folder as legacy-rackpusher.db; it is renamed after import.
 */
function importLegacyRackPusher(store, dataDir) {
  const file = path.join(dataDir, "legacy-rackpusher.db");
  if (!fs.existsSync(file)) return;
  const old = new DatabaseSync(file, { readOnly: true });
  const rows = old.prepare("SELECT level, name, moves, pushes, solution, created FROM scores").all();
  old.close();
  store.db.exec("BEGIN");
  for (const r of rows) store.insert({ game: "rackpusher", board: r.level, player: r.name, score: r.moves,
    details: { moves: r.moves, pushes: r.pushes }, proof: r.solution, verified: true, created: r.created });
  store.db.exec("COMMIT");
  fs.renameSync(file, file + ".imported");
  for (const ext of ["-wal", "-shm"]) if (fs.existsSync(file + ext)) fs.renameSync(file + ext, file + ".imported" + ext);
  console.log(`imported ${rows.length} legacy RackPusher scores`);
}

module.exports = { openStore, importLegacyRackPusher };
