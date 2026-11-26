"use strict";
/*
 * RackPusher server-side check.
 * The game submits the full move sequence (u/d/l/r = walk, uppercase = push).
 * The server replays it with the same rules as the game and counts moves and
 * pushes itself, so a made-up score is rejected.
 * Must stay identical to the rules in index.html.
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

/** FNV-1a 32 bit over the level map; same function as in the browser. */
function levelHash(map) {
  const s = map.join("\n");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

let LEVELS = [];   // [{ id, name, map }]

/** Boards = levels, read from the game's own index.html (between the LEVELS markers). */
function boards({ dir }) {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const m = html.match(/\/\*LEVELS_START\*\/([\s\S]*?)\/\*LEVELS_END\*\//);
  if (!m) throw new Error("LEVELS markers not found in index.html");
  const levels = vm.runInNewContext("(" + m[1] + ")", Object.create(null), { timeout: 1000 });
  LEVELS = levels.map((l, i) => ({ id: levelHash(l.map), name: `Level ${i + 1}: ${l.name}`, map: l.map }));
  return LEVELS.map(({ id, name }) => ({ id, name }));
}

const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };

function replay(map, solution) {
  if (typeof solution !== "string" || !/^[udlrUDLR]{1,20000}$/.test(solution)) return { ok: false, error: "invalid move sequence" };
  const h = map.length, w = Math.max(...map.map(r => r.length));
  const solid = new Uint8Array(w * h), door = new Map(), bay = new Map(), pad = new Map();
  const racks = new Set(), gens = new Set();
  let player = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = map[y][x] || " ", i = y * w + x;
    if (c === "#" || c === "O") solid[i] = 1;
    if (c === ".") bay.set(i, "A"); if (c === ":") bay.set(i, "B");
    if (c === "a") pad.set(i, "A"); if (c === "b") pad.set(i, "B");
    if (c === "A" || c === "B") door.set(i, c);
    if (c === "$") racks.add(i); if (c === "G") gens.add(i);
    if (c === "@") player = i;
  }
  let pushes = 0;
  const powered = c => { for (const g of gens) if (pad.get(g) === c) return true; return false; };
  const occupied = i => racks.has(i) || gens.has(i) || player === i;
  const closedDoor = i => door.has(i) && !(powered(door.get(i)) || occupied(i));
  const blocked = (x, y) => x < 0 || y < 0 || x >= w || y >= h || solid[y * w + x] === 1;
  const won = () => { for (const [b] of bay) if (!racks.has(b)) return false; for (const [p] of pad) if (!gens.has(p)) return false; return true; };

  for (let k = 0; k < solution.length; k++) {
    if (won()) return { ok: false, error: "moves after the level was already solved" };
    const [dx, dy] = DIRS[solution[k].toLowerCase()];
    const x = player % w, y = (player / w) | 0, nx = x + dx, ny = y + dy;
    if (blocked(nx, ny)) return { ok: false, error: `move ${k + 1} walks into a wall` };
    const n = ny * w + nx;
    if (closedDoor(n)) return { ok: false, error: `move ${k + 1} walks into a locked door` };
    const set = racks.has(n) ? racks : gens.has(n) ? gens : null;
    if (set) {
      const bx = nx + dx, by = ny + dy, b = by * w + bx;
      if (blocked(bx, by) || racks.has(b) || gens.has(b) || closedDoor(b)) return { ok: false, error: `move ${k + 1}: object cannot be pushed` };
      set.delete(n); set.add(b); pushes++;
    }
    player = n;
  }
  if (!won()) return { ok: false, error: "these moves do not solve the level" };
  return { ok: true, moves: solution.length, pushes };
}

/** Called by the hub for every submission. The submitted score/details are ignored and recomputed. */
function verify({ board, proof }) {
  const level = LEVELS.find(l => l.id === board);
  if (!level) return { ok: false, error: "unknown level" };
  const r = replay(level.map, proof);
  if (!r.ok) return r;
  return { ok: true, score: r.moves, details: { moves: r.moves, pushes: r.pushes } };
}

module.exports = { boards, verify };
