"use strict";
/*
 * Game Hub server: landing page, all mini games and one shared score API.
 * No npm dependencies (Node >= 22: built-in http + node:sqlite).
 *
 *   GET  /                                  landing page
 *   GET  /shared/hub.js                     script every game includes
 *   GET  /games/<id>/...                    the games (static files)
 *   GET  /api/health                        health check
 *   GET  /api/games                         all games with stats
 *   GET  /api/games/<id>                    one game's manifest
 *   GET  /api/games/<id>/scores?board=&limit=&player=   leaderboard
 *   POST /api/games/<id>/scores             { board, player, score, details, proof }
 *   GET  /api/events                        live updates (Server-Sent Events)
 *
 * Proofs (move sequences etc.) are stored for verification only and never sent to browsers.
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { loadGames, publicManifest, BOARD_RE } = require("./lib/games");
const { openStore, importLegacyRackPusher } = require("./lib/store");

const PORT = +(process.env.PORT || 8080);
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const GAMES_DIR = process.env.GAMES_DIR || path.join(ROOT, "games");
const PUBLIC_DIR = path.join(ROOT, "public");
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const MAX_BODY = 64 * 1024;

const games = loadGames(GAMES_DIR);
const store = openStore(DATA_DIR);
importLegacyRackPusher(store, DATA_DIR);
// One-time data fix: Impossible Mission had one board ("main") before each jet got its own board.
store.db.prepare(`UPDATE scores SET board = json_extract(details, '$.plane')
  WHERE game = 'impossible-mission' AND board = 'main' AND json_extract(details, '$.plane') IN ('tornado', 'eurofighter')`).run();

/* ---------- validation ---------- */
// Free player names: anything printable, 1–24 characters, stored exactly as entered (trimmed).
function cleanPlayer(raw) {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return name.length >= 1 && [...name].length <= 24 && /^[^\p{C}]+$/u.test(name) ? name : null;
}
function cleanDetails(raw) {
  if (raw == null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {}, keys = Object.keys(raw);
  if (keys.length > 12) return null;
  for (const k of keys) {
    const v = raw[k];
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,30}$/.test(k)) return null;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "string" && v.length <= 64) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    else return null;
  }
  return out;
}

/** Runs the game's check. Returns { ok, score, details, verified } or { ok: false, error }. */
function check(m, board, body) {
  const details = cleanDetails(body.details);
  if (!details) return { ok: false, error: "details must be a flat object with up to 12 simple values" };
  if (m.verify === "module") {
    let r;
    try { r = m.module.verify({ board, score: body.score, details, proof: body.proof }); }
    catch (e) { console.error(`verify.js of ${m.id} threw:`, e); return { ok: false, error: "Verification failed" }; }
    if (!r || !r.ok) return { ok: false, error: "Score rejected: " + (r?.error || "verification failed") };
    if (!Number.isFinite(r.score)) return { ok: false, error: "verify.js returned no score" };
    return { ok: true, score: r.score, details: cleanDetails(r.details) || {}, verified: true };
  }
  const score = body.score;
  if (typeof score !== "number" || !Number.isFinite(score)) return { ok: false, error: "score must be a number" };
  if (m.verify === "bounds") {
    if (Number.isFinite(m.bounds.min) && score < m.bounds.min) return { ok: false, error: `Score rejected: below ${m.bounds.min}` };
    if (Number.isFinite(m.bounds.max) && score > m.bounds.max) return { ok: false, error: `Score rejected: above ${m.bounds.max}` };
  }
  return { ok: true, score, details, verified: false };
}

/* ---------- live updates (Server-Sent Events, no extra packages) ---------- */
const MAX_CLIENTS = 1000;
const clients = new Set();
function openEvents(req, res) {
  if (clients.size >= MAX_CLIENTS) return json(res, 503, { error: "Too many live connections" });
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store", "Connection": "keep-alive", "X-Accel-Buffering": "no" });
  res.write("retry: 5000\n\n");
  clients.add(res);
  req.on("close", () => clients.delete(res));
}
function broadcast(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}
// keep connections open through proxies and idle timeouts
setInterval(() => { for (const res of clients) res.write(": ping\n\n"); }, 25e3).unref();

/* ---------- rate limiting (in memory only) ---------- */
const buckets = new Map();
function limited(ip, kind, max, windowMs) {
  const key = kind + "|" + ip, now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start > windowMs) { b = { start: now, count: 0 }; buckets.set(key, b); }
  return ++b.count > max;
}
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (now - b.start > 15 * 60e3) buckets.delete(k); }, 60e3).unref();
const clientIp = req => TRUST_PROXY && req.headers["x-forwarded-for"]
  ? String(req.headers["x-forwarded-for"]).split(",")[0].trim() : (req.socket.remoteAddress || "?");

/* ---------- http helpers ---------- */
const SECURITY_HEADERS = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'self'";
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".m4a": "audio/mp4",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};
function json(res, status, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
function notFound(res) { res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); }

/** Serves a file below baseDir; refuses anything that escapes it or is hidden. */
function serveFile(res, baseDir, rel) {
  if (rel.split("/").some(seg => seg.startsWith("."))) return notFound(res);
  const file = path.resolve(baseDir, "." + path.sep + rel);
  if (file !== baseDir && !file.startsWith(baseDir + path.sep)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { ...SECURITY_HEADERS, "Content-Type": type, "Content-Length": st.size, "Cache-Control": "no-cache" };
    if (type.startsWith("text/html")) headers["Content-Security-Policy"] = CSP;
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, tooBig = false; const chunks = [];
    req.on("data", c => { size += c.length; if (size > MAX_BODY) tooBig = true; else chunks.push(c); });
    req.on("end", () => tooBig ? reject(Object.assign(new Error("too large"), { status: 413 })) : resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/* ---------- routes ---------- */
async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return notFound(res); }
  const ip = clientIp(req);

  // --- API ---
  if (p.startsWith("/api/")) {
    if (req.method === "GET" && limited(ip, "get", 600, 60e3)) return json(res, 429, { error: "Too many requests" });

    if (req.method === "GET" && p === "/api/health") return json(res, 200, { ok: true, games: games.size, live: clients.size });
    if (req.method === "GET" && p === "/api/events") return openEvents(req, res);

    if (req.method === "GET" && p === "/api/games") {
      const list = [...games.values()].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title)).map(m => {
        if (!m.leaderboard) return { ...publicManifest(m), stats: null, leader: null, leaders: [] };   // local scores only
        const stats = store.gameStats(m.id);
        const board = m.boards[0];
        const leader = store.top(m, board.id, 1)[0] || null;
        // #1 of every board (e.g. every RackPusher level, every Impossible Mission jet)
        const leaders = m.boards.map(b => {
          const l = store.top(m, b.id, 1)[0];
          return { board: b.id, boardName: b.name, leader: l ? { player: l.player, score: l.score, details: l.details } : null };
        });
        return { ...publicManifest(m), stats: { players: stats.players, plays: stats.plays, last: stats.last },
                 leader: leader && { ...leader, board: board.name }, leaders };
      });
      return json(res, 200, list);
    }

    const gm = p.match(/^\/api\/games\/([a-z0-9-]+)(\/scores)?$/);
    if (!gm) return json(res, 404, { error: "Not found" });
    const m = games.get(gm[1]);
    if (!m) return json(res, 404, { error: "Unknown game" });

    if (req.method === "GET" && !gm[2]) return json(res, 200, publicManifest(m));
    if (!m.leaderboard) return json(res, 404, { error: "This game has no global leaderboard" });

    if (req.method === "GET" && gm[2]) {
      const board = url.searchParams.get("board") || m.boards[0].id;
      if (!m.boardIds.has(board)) return json(res, 404, { error: "Unknown board" });
      const limit = Math.min(Math.max(+(url.searchParams.get("limit") || 10), 1), 100);
      const player = cleanPlayer(url.searchParams.get("player") || "");
      return json(res, 200, {
        game: m.id, board, boardName: m.boards.find(b => b.id === board).name, score: m.score,
        players: store.players(m.id, board), top: store.top(m, board, limit),
        me: player ? store.standing(m, board, player) : null,
      });
    }

    if (req.method === "POST" && gm[2]) {
      if (limited(ip, "post", 60, 10 * 60e3)) return json(res, 429, { error: "Too many submissions, please try again later" });
      let body;
      try { body = JSON.parse(await readBody(req)); }
      catch (e) { return json(res, e.status === 413 ? 413 : 400, { error: e.status === 413 ? "Request too large" : "Invalid request" }); }
      if (!body || typeof body !== "object") return json(res, 400, { error: "Invalid request" });
      const board = body.board == null ? m.boards[0].id : String(body.board);
      if (!BOARD_RE.test(board) || !m.boardIds.has(board)) return json(res, 404, { error: "Unknown board (different game version?)" });
      const player = cleanPlayer(body.player);
      if (!player) return json(res, 400, { error: "Player name: 1–24 characters" });
      if (body.proof != null && (typeof body.proof !== "string" || body.proof.length > 50000)) return json(res, 400, { error: "proof must be a string (max 50000 chars)" });

      const r = check(m, board, body);
      if (!r.ok) return json(res, 422, { error: r.error });

      const before = store.standing(m, board, player);
      const leaderBefore = store.top(m, board, 1)[0] || null;
      store.insert({ game: m.id, board, player, score: r.score, details: r.details, proof: body.proof, verified: r.verified, created: Date.now() });
      const after = store.standing(m, board, player);
      const personalBest = !before || after.date !== before.date;
      console.log(`score: ${m.id}/${board} "${player}" ${r.score} -> #${after.rank}`);
      const leaderAfter = store.top(m, board, 1)[0];
      broadcast("score", {
        game: m.id, gameTitle: m.title, board, boardName: m.boards.find(b => b.id === board).name,
        player, score: r.score, details: r.details, verified: r.verified, rank: after.rank, personalBest,
        newLeader: leaderAfter.player === player && personalBest && after.rank === 1 &&
                   !(leaderBefore && leaderBefore.player === player && leaderBefore.date === leaderAfter.date),
      });
      return json(res, 201, { accepted: true, score: r.score, details: r.details, verified: r.verified, personalBest,
        rank: after.rank, best: after, players: store.players(m.id, board) });
    }
    return json(res, 405, { error: "Method not allowed" });
  }

  if (req.method !== "GET" && req.method !== "HEAD") return notFound(res);

  // --- static ---
  if (p === "/" || p === "/index.html") return serveFile(res, PUBLIC_DIR, "index.html");
  if (p.startsWith("/shared/")) return serveFile(res, PUBLIC_DIR, p.slice(1));
  const sm = p.match(/^\/games\/([a-z0-9-]+)(\/.*)?$/);
  if (sm) {
    if (!games.has(sm[1])) return notFound(res);
    if (!sm[2]) { res.writeHead(301, { Location: `/games/${sm[1]}/` }); return res.end(); }   // relative paths need the slash
    const rel = sm[2] === "/" ? "index.html" : sm[2].slice(1);
    if (rel === "verify.js") return notFound(res);   // server-side code is never served
    return serveFile(res, games.get(sm[1]).dir, rel);
  }
  if (p === "/favicon.ico") { res.writeHead(204); return res.end(); }
  return notFound(res);
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => { console.error(err); if (!res.headersSent) json(res, 500, { error: "Server error" }); else res.end(); });
});
server.requestTimeout = 15e3;
server.listen(PORT, () => console.log(`Game Hub listening on port ${PORT} · ${games.size} games · data: ${DATA_DIR}`));

function shutdown() {
  console.log("Shutting down …");
  for (const res of clients) res.end();
  server.close(() => { store.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
