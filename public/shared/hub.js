/*
 * Game Hub client script.
 *
 * Every game includes it with one line:
 *     <script src="/shared/hub.js"></script>
 *
 * When the game is served by the hub, this script
 *   - asks for the player's name before the game starts,
 *   - adds a slim bar on top (back to the hub, player name, leaderboard),
 *   - submits scores (queued while offline) and shows the live leaderboard.
 * When the game is opened as a local file the script is missing,
 * window.GameHub is undefined and the game simply runs standalone.
 *
 * API (all optional for a game):
 *   GameHub.ready                      Promise: manifest loaded
 *   GameHub.started                    Promise<name>: player confirmed their name
 *   GameHub.player                     current player name ("" if none yet)
 *   GameHub.askPlayer()                Promise<name>: show the name dialog
 *   GameHub.submitScore({ board, score, details, proof })   Promise<result>
 *   GameHub.showLeaderboard({ board }) open the leaderboard dialog
 *   GameHub.fetchLeaderboard({ board, limit })               Promise<data>
 *   GameHub.isModalOpen()              true while a hub dialog is open
 *   GameHub.live                       true while the live connection is up
 *   GameHub.on("score" | "player", fn) live score events / name changes
 *   GameHub.format(value, format)      "int" | "decimal" | "ms" | "seconds" | "time"
 *
 * Games with "leaderboard": false in game.json keep only their own local high score list:
 * no name prompt, no 🏆 button, submitScore() answers { ok: false, local: true }.
 */
(function () {
  "use strict";
  if (window.GameHub) return;

  /* ---------- storage ---------- */
  const PREFIX = "gamehub.";
  const store = {
    get(k, d) { try { const v = localStorage.getItem(PREFIX + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) {} },
  };

  const match = location.pathname.match(/^\/games\/([a-z0-9-]+)\//);
  const gameId = match ? match[1] : null;
  const listeners = { score: [], player: [] };
  const emit = (type, data) => listeners[type].forEach(fn => { try { fn(data); } catch (e) { console.error(e); } });

  /* ---------- styles (prefixed, so they never clash with a game) ---------- */
  const css = `
  .gh-bar{all:initial;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;align-self:stretch;
    height:34px;padding:0 12px;background:#0b0f14;border-bottom:1px solid #2d3540;color:#c9d1d9;
    font:13px/1 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;position:relative;z-index:2147482000}
  .gh-bar *{box-sizing:border-box;font:inherit}
  .gh-bar a,.gh-bar button{all:unset;cursor:pointer;color:#c9d1d9;padding:5px 8px;border-radius:6px;white-space:nowrap}
  .gh-bar a:hover,.gh-bar button:hover{background:#1f2630;color:#fff}
  .gh-bar .gh-title{flex:1;text-align:center;color:#8b949e;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .gh-bar .gh-live{width:7px;height:7px;border-radius:50%;background:#3d444d;display:inline-block;margin-right:6px;vertical-align:middle}
  .gh-bar .gh-live.on{background:#3fb950;box-shadow:0 0 6px #3fb950}
  .gh-ov{position:fixed;inset:0;z-index:2147483000;background:rgba(8,12,18,.8);backdrop-filter:blur(3px);
    display:flex;align-items:center;justify-content:center;padding:16px;
    font:14px/1.45 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:#e6edf3}
  .gh-card{background:#1f2630;border:1px solid #2d3540;border-radius:14px;padding:22px 24px;width:100%;max-width:420px;
    box-shadow:0 20px 60px rgba(0,0,0,.5);max-height:90vh;overflow:auto;text-align:center}
  .gh-card h2{margin:4px 0 6px;font-size:21px;color:#e6edf3}
  .gh-card p{margin:4px 0;color:#8b949e}
  .gh-card input{width:100%;box-sizing:border-box;margin-top:14px;font:inherit;font-size:17px;color:#e6edf3;background:#0d1117;
    border:1px solid #2d3540;border-radius:9px;padding:10px 12px;text-align:center;user-select:text;-webkit-user-select:text}
  .gh-card input:focus{outline:none;border-color:#39c5f0}
  .gh-btn{font:inherit;color:#e6edf3;background:#252e3a;border:1px solid #2d3540;border-radius:8px;padding:8px 14px;cursor:pointer}
  .gh-btn:hover{border-color:#46515f}
  .gh-btn.gh-primary{background:#238636;border-color:#2ea043}
  .gh-btn:disabled{opacity:.45;cursor:default}
  .gh-row{display:flex;gap:8px;justify-content:center;margin-top:16px;flex-wrap:wrap}
  .gh-err{color:#ffb3ad;min-height:18px;font-size:13px;margin-top:6px}
  .gh-nav{display:flex;align-items:center;gap:8px;margin:10px 0}
  .gh-nav select{flex:1;min-width:0;font:inherit;color:#e6edf3;background:#0d1117;border:1px solid #2d3540;border-radius:8px;padding:6px 8px}
  .gh-nav .gh-btn{padding:6px 11px}
  .gh-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;text-align:left}
  .gh-table th{font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:#8b949e;font-weight:600;padding:4px 6px}
  .gh-table td{padding:6px;border-top:1px solid #2d3540}
  .gh-table .n{text-align:right}
  .gh-table .p{max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .gh-table tr.me td{color:#3fb950;font-weight:700}
  .gh-table tr.flash td{animation:gh-flash 1.6s ease-out}
  .gh-table .gap td{text-align:center;color:#8b949e;border-top:none;padding:2px}
  .gh-unv{color:#8b949e;font-size:11px;margin-left:4px;cursor:help}
  .gh-foot{font-size:12px;color:#8b949e;margin-top:10px}
  @keyframes gh-flash{0%{background:rgba(57,197,240,.35)}100%{background:transparent}}
  .gh-toast{position:fixed;left:50%;top:44px;transform:translateX(-50%);z-index:2147483100;max-width:92vw;
    background:#161b22;border:1px solid #2ea043;color:#aff5b4;border-radius:10px;padding:8px 14px;
    font:13px/1.4 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.45);
    opacity:0;transition:opacity .3s, transform .3s;pointer-events:none}
  .gh-toast.show{opacity:1;transform:translateX(-50%) translateY(4px)}`;
  const styleEl = document.createElement("style");
  styleEl.textContent = css;
  (document.head || document.documentElement).appendChild(styleEl);

  /* ---------- helpers ---------- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function format(v, fmt) {
    if (typeof v !== "number" || !isFinite(v)) return String(v ?? "–");
    switch (fmt) {
      case "decimal": return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
      case "ms": return Math.round(v).toLocaleString() + " ms";
      case "seconds": return v.toFixed(2) + " s";
      case "time": { const t = Math.max(0, Math.round(v)), m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, c = Math.floor(t / 10) % 100;
        return `${m}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`; }
      default: return Math.round(v).toLocaleString();
    }
  }
  const cleanName = n => String(n || "").normalize("NFC").replace(/\s+/g, " ").trim();
  const validName = n => n.length >= 1 && [...n].length <= 24 && /^[^\p{C}]+$/u.test(n);

  async function api(path, opts) {
    const res = await fetch(path, opts);
    let data = {};
    try { data = await res.json(); } catch (e) {}
    return { status: res.status, ok: res.ok, data };
  }

  /* ---------- manifests ---------- */
  const manifests = new Map();
  async function getManifest(id) {
    if (!manifests.has(id)) manifests.set(id, api(`/api/games/${id}`).then(r => r.ok ? r.data : null).catch(() => null));
    return manifests.get(id);
  }
  const ready = gameId ? getManifest(gameId) : Promise.resolve(null);

  /* ---------- modal dialogs ---------- */
  let modal = null;   // { root, onKey }
  function openModal(card, onKey) {
    closeModal();
    const root = el("div", "gh-ov");
    root.appendChild(card);
    root.addEventListener("mousedown", e => { if (e.target === root) onKey && onKey({ key: "Escape", synthetic: true }); });
    document.body.appendChild(root);
    modal = { root, onKey };
  }
  function closeModal() { if (modal) { modal.root.remove(); modal = null; } }
  // While a dialog is open, keyboard input must not reach the game (typing "wasd" into the name field
  // would otherwise move the player). Default actions such as typing still happen.
  for (const type of ["keydown", "keyup", "keypress"]) {
    window.addEventListener(type, e => {
      if (!modal) return;
      if (type === "keydown" && modal.onKey) modal.onKey(e);
      e.stopImmediatePropagation();
    }, true);
  }

  /* ---------- player ---------- */
  let player = store.get("player", "");
  function setPlayer(name) {
    name = cleanName(name);
    if (!validName(name)) return false;
    player = name; store.set("player", name);
    renderBar(); emit("player", name);
    return true;
  }
  function askPlayer(opts = {}) {
    return new Promise(resolve => {
      const card = el("div", "gh-card");
      card.appendChild(el("div", null, "👤")).style.fontSize = "30px";
      card.appendChild(el("h2", null, opts.title || "Who's playing?"));
      card.appendChild(el("p", null, opts.subtitle || "Your name appears on the leaderboard."));
      const input = el("input");
      input.maxLength = 40; input.value = player; input.placeholder = "Your name";
      input.setAttribute("autocomplete", "nickname"); input.setAttribute("aria-label", "Your name");
      card.appendChild(input);
      const err = el("div", "gh-err");
      card.appendChild(err);
      const row = el("div", "gh-row");
      const ok = el("button", "gh-btn gh-primary", opts.button || "Start");
      row.appendChild(ok); card.appendChild(row);
      const confirm = () => {
        if (!setPlayer(input.value)) { err.textContent = "Please enter a name (1–24 characters)."; input.focus(); return; }
        closeModal(); resolve(player);
      };
      ok.onclick = confirm;
      openModal(card, e => {
        if (e.key === "Enter") { if (!e.synthetic) e.preventDefault(); confirm(); }
        else if (e.key === "Escape" && player) { closeModal(); resolve(player); }
      });
      setTimeout(() => { input.focus(); input.select(); }, 0);
    });
  }

  /* ---------- hub bar ---------- */
  let bar = null, liveDot = null, nameBtn = null;
  function renderBar() { if (nameBtn) nameBtn.textContent = "👤 " + (player || "Set name"); }
  async function buildBar() {
    if (!gameId) return;
    const m = await ready;
    bar = el("div", "gh-bar");
    const back = el("a", null, "← All games"); back.href = "/";
    const title = el("div", "gh-title");
    liveDot = el("span", "gh-live"); liveDot.title = "Live updates";
    title.appendChild(liveDot); title.appendChild(document.createTextNode(m ? m.title : ""));
    nameBtn = el("button"); nameBtn.title = "Change name"; nameBtn.onclick = () => askPlayer({ button: "Save" });
    if (m && m.leaderboard === false) bar.append(back, title);   // local scores only: no name, no leaderboard
    else {
      const board = el("button", null, "🏆"); board.title = "Leaderboard"; board.onclick = () => showLeaderboard({});
      bar.append(back, title, nameBtn, board);
    }
    document.body.insertBefore(bar, document.body.firstChild);
    renderBar();
    if (live.connected) liveDot.classList.add("on");
  }

  /* ---------- scores (with offline queue) ---------- */
  async function post(game, body) {
    return api(`/api/games/${game}/scores`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  async function submitScore({ board, score, details, proof, game = gameId } = {}) {
    if (!game) return { ok: false, error: "Not running inside the game hub" };
    const gm = await getManifest(game);
    if (gm && gm.leaderboard === false) return { ok: false, local: true, error: "This game has no global leaderboard" };
    if (!player) await askPlayer({ button: "Submit" });
    const body = { board, player, score, details, proof };
    try {
      const r = await post(game, body);
      if (r.status === 201) { flushQueue(); return { ok: true, ...r.data }; }
      return { ok: false, status: r.status, error: r.data.error || `Server error (${r.status})` };
    } catch (e) {
      const q = store.get("queue", []); q.push({ game, body }); store.set("queue", q.slice(-100));
      return { ok: false, queued: true, error: "No connection. The score will be sent automatically later." };
    }
  }
  let flushing = false;
  async function flushQueue() {
    if (flushing) return; flushing = true;
    try {
      let q = store.get("queue", []);
      while (q.length) {
        try { await post(q[0].game, q[0].body); } catch (e) { break; }   // still offline
        q = q.slice(1); store.set("queue", q);                            // sent or rejected: drop it
      }
    } finally { flushing = false; }
  }
  window.addEventListener("online", flushQueue);

  /* ---------- leaderboard ---------- */
  function fetchLeaderboard({ game = gameId, board, limit = 10 } = {}) {
    const q = new URLSearchParams({ limit: String(limit) });
    if (board) q.set("board", board);
    if (player) q.set("player", player);
    return api(`/api/games/${game}/scores?${q}`).then(r => { if (!r.ok) throw new Error(r.data.error || "Failed"); return r.data; });
  }

  let boardView = null;   // { game, board, refresh }
  async function showLeaderboard({ game = gameId, board } = {}) {
    if (!game) return;
    const m = await getManifest(game);
    if (m && m.leaderboard === false) return;   // local scores only
    const card = el("div", "gh-card");
    card.appendChild(el("h2", null, "🏆 " + (m ? m.title : "Leaderboard")));
    const nav = el("div", "gh-nav");
    const prev = el("button", "gh-btn", "◀"), next = el("button", "gh-btn", "▶"), sel = el("select");
    const boards = m ? m.boards : [{ id: board || "main", name: "Highscore" }];
    for (const b of boards) { const o = el("option", null, b.name); o.value = b.id; sel.appendChild(o); }
    nav.append(prev, sel, next);
    if (boards.length > 1) card.appendChild(nav);
    const body = el("div");
    card.appendChild(body);
    const row = el("div", "gh-row");
    const close = el("button", "gh-btn gh-primary", "Close");
    row.appendChild(close); card.appendChild(row);

    let current = board && boards.some(b => b.id === board) ? board : boards[0].id;
    let req = 0;
    const info = t => { body.replaceChildren(el("p", "gh-foot", t)); };
    async function load(flashPlayer) {
      sel.value = current;
      const my = ++req;
      if (!flashPlayer) info("Loading …");
      let data;
      try { data = await fetchLeaderboard({ game, board: current, limit: 10 }); }
      catch (e) { if (my === req) info("Leaderboard unavailable (offline?)."); return; }
      if (my !== req) return;
      if (!data.top.length) { info("No scores yet. Be the first!"); return; }
      const t = el("table", "gh-table");
      const head = el("tr");
      const cols = [["#", "n"], ["Player", ""], [data.score.label, "n"], ...data.score.columns.map(c => [c.label, "n"])];
      for (const [label, cls] of cols) head.appendChild(el("th", cls, label));
      t.appendChild(el("thead")).appendChild(head);
      const tb = el("tbody");
      const addRow = (r, isMe) => {
        const tr = el("tr", isMe ? "me" : "");
        if (flashPlayer && r.player === flashPlayer) tr.classList.add("flash");
        tr.appendChild(el("td", "n", r.rank));
        const name = el("td", "p", r.player);
        if (!r.verified && m && m.verify !== "module") { const u = el("span", "gh-unv", "○"); u.title = "Not verified by the server"; name.appendChild(u); }
        tr.appendChild(name);
        tr.appendChild(el("td", "n", format(r.score, data.score.format)));
        for (const c of data.score.columns) tr.appendChild(el("td", "n", format(r.details[c.key], c.format)));
        tb.appendChild(tr);
      };
      data.top.forEach(r => addRow(r, r.player === player));
      if (data.me && data.me.rank > data.top.length) {
        const gap = el("tr", "gap"); const td = el("td", null, "⋯"); td.colSpan = cols.length; gap.appendChild(td); tb.appendChild(gap);
        addRow(data.me, true);
      }
      t.appendChild(tb);
      const foot = el("p", "gh-foot",
        `${data.players} player${data.players === 1 ? "" : "s"} · ` +
        (m && m.verify === "module" ? "✓ every score is verified by the server" : "○ scores are not verified by the server") +
        (live.connected ? " · live" : ""));
      body.replaceChildren(t, foot);
    }
    const step = d => { const i = boards.findIndex(b => b.id === current); current = boards[(i + d + boards.length) % boards.length].id; load(); };
    prev.onclick = () => step(-1); next.onclick = () => step(1);
    sel.onchange = () => { current = sel.value; load(); };
    const done = () => { boardView = null; closeModal(); };
    close.onclick = done;
    openModal(card, e => {
      if (e.key === "Escape" || e.key === "Enter") { if (!e.synthetic) e.preventDefault(); done(); }
      else if (e.key === "ArrowLeft" && boards.length > 1) { e.preventDefault(); step(-1); }
      else if (e.key === "ArrowRight" && boards.length > 1) { e.preventDefault(); step(1); }
    });
    boardView = { game, get board() { return current; }, refresh: load };
    load();
  }

  /* ---------- live updates ---------- */
  const live = { connected: false };
  let toastEl = null, toastTimer = null;
  function toast(text) {
    if (!toastEl) { toastEl = el("div", "gh-toast"); document.body.appendChild(toastEl); }
    toastEl.textContent = text; toastEl.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 4000);
  }
  function connectLive() {
    if (!("EventSource" in window)) return;
    const es = new EventSource("/api/events");
    es.onopen = () => { live.connected = true; if (liveDot) liveDot.classList.add("on"); };
    es.onerror = () => { live.connected = false; if (liveDot) liveDot.classList.remove("on"); };   // reconnects by itself
    es.addEventListener("score", ev => {
      let d; try { d = JSON.parse(ev.data); } catch (e) { return; }
      emit("score", d);
      if (boardView && boardView.game === d.game && boardView.board === d.board) boardView.refresh(d.player);
      // announce a new #1 in this game (or anywhere, on the landing page), but not your own
      if (d.newLeader && d.player !== player && (!gameId || gameId === d.game))
        toast(`🏆 ${d.player} is the new #1 in ${d.gameTitle}${d.boardName && d.boardName !== "Highscore" ? " · " + d.boardName : ""}`);
    });
  }

  /* ---------- start ---------- */
  let resolveStarted;
  const started = new Promise(r => { resolveStarted = r; });
  async function init() {
    connectLive();
    flushQueue();
    if (!gameId) { resolveStarted(player); return; }
    await buildBar();
    const m = await ready;
    if (m && m.leaderboard === false) { resolveStarted(player); return; }   // local scores only: no name needed
    if (m && m.askPlayer === false && player) { resolveStarted(player); return; }
    resolveStarted(await askPlayer({ subtitle: m ? `${m.title} · your name appears on the leaderboard.` : undefined }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

  window.GameHub = {
    gameId, ready, started, format,
    get player() { return player; },
    get live() { return live.connected; },
    setPlayer, askPlayer, submitScore, fetchLeaderboard, showLeaderboard,
    isModalOpen: () => !!modal,
    on(type, fn) { if (listeners[type]) listeners[type].push(fn); },
  };
})();
