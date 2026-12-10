# Spiele entwickeln

Jedes Spiel ist ein eigener Ordner unter `games/` und bleibt eine eigenständige HTML-Seite:
per Doppelklick geöffnet läuft es offline ohne Bestenliste, über den Game Hub ausgeliefert
bekommt es Namensabfrage, gemeinsame Bestenliste und Live-Updates.

- [Neues Spiel in 5 Schritten](#neues-spiel-in-5-schritten)
- [game.json](#gamejson)
- [Ohne globale Bestenliste](#ohne-globale-bestenliste)
- [Mehrere Bestenlisten](#mehrere-bestenlisten)
- [Schummelschutz](#schummelschutz)
- [hub.js – API für Spiele](#hubjs--api-für-spiele)
- [Live-Updates](#live-updates)
- [Score-API](#score-api)

Vorlage: [`games/ping/`](../games/ping/) ist das kleinste vollständige Beispiel. Die Kommentare
`1)` bis `4)` im Code markieren genau die Schritte unten.

---

## Neues Spiel in 5 Schritten

### 1. Ordner anlegen

```
games/mein-spiel/
├── index.html     das Spiel
└── game.json      Name, Beschreibung, Wertung
```

Der Ordnername ist die ID des Spiels: Kleinbuchstaben, Ziffern und Bindestriche.
Ordner, die mit `_` oder `.` beginnen, werden ignoriert – so lässt sich ein Spiel vorübergehend
ausblenden (`_mein-spiel`).

### 2. Hilfsskript einbinden

Im `<head>` der `index.html`:

```html
<script src="/shared/hub.js"></script>
```

Das bewirkt automatisch:

- Vor dem Spielstart fragt ein Dialog nach dem Namen (vorausgefüllt mit dem letzten Namen).
- Oben erscheint eine schmale Leiste: „← All games“, Spielername, 🏆 Bestenliste.
- Solange ein Dialog offen ist, kommen keine Tastendrücke beim Spiel an.

Per Doppelklick geöffnet fehlt das Skript, `window.GameHub` ist `undefined` und das Spiel läuft
ganz normal weiter.

### 3. Ergebnis einreichen

Am Ende einer Runde:

```js
const hub = window.GameHub || null;   // null when opened as a local file

if (hub) {
  const r = await hub.submitScore({ score: 1234, details: { level: 3 } });
  // r.ok, r.rank, r.players, r.personalBest, r.error, r.queued
}
```

Optional ein Knopf für die Bestenliste:

```js
if (hub) myButton.onclick = () => hub.showLeaderboard();
```

### 4. `game.json` anlegen

Minimal:

```json
{
  "title": "Mein Spiel",
  "description": "Kurzer Text für die Karte auf der Landing Page.",
  "icon": "🎯",
  "score": { "label": "Points", "order": "desc", "format": "int" }
}
```

### 5. Server neu starten

| Betrieb | Befehl |
|---|---|
| Docker | `docker compose restart` |
| Windows ohne Docker | Fenster schließen, `scripts\start-windows.cmd` neu starten |

Taucht das Spiel nicht auf, steht im Log `game skipped: …` mit dem Grund
(`docker compose logs` bzw. im Server-Fenster).

---

## game.json

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `title` | ja | Anzeigename |
| `description` | nein | Text auf der Karte |
| `icon` | nein | Emoji (`"🎯"`) oder Bilddatei im Spielordner (`"thumb.png"`) |
| `order` | nein | Reihenfolge auf der Landing Page (kleiner = weiter vorne) |
| `askPlayer` | nein | `false` = Namensdialog nur, wenn noch kein Name bekannt ist (Standard: immer fragen) |
| `leaderboard` | nein | `false` = keine globale Bestenliste, das Spiel führt nur seine eigene lokale – siehe [unten](#ohne-globale-bestenliste) |
| `verify` | nein | `"none"` (Standard), `"bounds"` oder `"module"` – siehe [Schummelschutz](#schummelschutz) |
| `bounds` | bei `bounds` | `{ "min": 100, "max": 3000 }` |
| `boards` | nein | mehrere Bestenlisten – siehe [unten](#mehrere-bestenlisten) |
| `score.label` | nein | Spaltenname, z. B. `"Points"`, `"Moves"`, `"Time"` |
| `score.order` | nein | `"desc"` = höher ist besser (Standard), `"asc"` = niedriger ist besser |
| `score.format` | nein | `"int"`, `"decimal"`, `"ms"`, `"seconds"`, `"time"` (Millisekunden als m:ss.cc) |
| `score.tiebreak` | nein | Gleichstand auflösen: `[{ "key": "pushes", "order": "asc" }]` – `key` ist ein Feld aus `details` |
| `score.columns` | nein | Zusatzspalten: `[{ "key": "best", "label": "Best", "format": "ms" }]` |

Rangfolge: erst `score`, dann die `tiebreak`-Felder, dann gewinnt, wer zuerst da war.
Pro Spieler zählt in jeder Bestenliste nur sein bestes Ergebnis. Spielernamen werden genau so
gespeichert, wie sie eingegeben wurden („Sandra“ und „sandra“ sind zwei Spieler).

---

## Ohne globale Bestenliste

Mit `"leaderboard": false` in der `game.json` erscheint das Spiel auf der Landing Page, hat aber
keine gemeinsame Bestenliste. Gedacht für fertige HTML-Spiele mit eigener lokaler Bestenliste,
die unverändert übernommen werden sollen. Vorlage: [`games/fly-the-mission/`](../games/fly-the-mission/).

```json
{
  "title": "Mein Spiel",
  "description": "Kurzer Text für die Karte.",
  "icon": "🧩",
  "leaderboard": false
}
```

- Die Karte zeigt nur „▶ Play“ und den Hinweis, dass die Bestenliste lokal ist.
- `hub.js` ist optional. Eingebunden bringt es nur die Leiste mit „← All games“, ohne
  Namensdialog und ohne 🏆. `submitScore()` liefert `{ ok: false, local: true }`.
- Der Server nimmt für das Spiel keine Ergebnisse an.

---

## Mehrere Bestenlisten

Für Level, Modi oder Schwierigkeitsgrade. Statisch in `game.json`:

```json
"boards": [
  { "id": "tornado", "name": "Tornado" },
  { "id": "eurofighter", "name": "Eurofighter" }
]
```

Beim Einreichen und Anzeigen die ID mitgeben:

```js
hub.submitScore({ board: "eurofighter", score: 900 });
hub.showLeaderboard({ board: "eurofighter" });
```

Ohne `boards` gibt es eine Liste mit der ID `main`. Mit `verify.js` kann das Modul die Listen
auch selbst liefern – RackPusher erzeugt so eine Liste pro Level. Die Landing Page zeigt bei
mehreren Listen den Platz 1 jeder Liste.

---

## Schummelschutz

| `verify` | Was der Server prüft | Geeignet für |
|---|---|---|
| `"none"` | nur Format und Länge | schnelle Spaßspiele |
| `"bounds"` | Score liegt zwischen `min` und `max` | Reaktions-, Zeit- und Echtzeitspiele |
| `"module"` | `verify.js` spielt die Runde nach und berechnet den Score selbst | Puzzles, Rundenspiele, alles mit vorhersehbarem Ablauf |

Ungeprüfte Ergebnisse sind in der Bestenliste dezent mit ○ markiert.

### verify.js

Liegt im Spielordner, läuft nur auf dem Server und wird nie an Browser ausgeliefert.

```js
"use strict";

// optional: boards from the module instead of game.json
function boards({ dir }) {
  return [{ id: "main", name: "Highscore" }];
}

// called for every submission; the submitted score is NOT trusted
function verify({ board, score, details, proof }) {
  const result = replayMyGame(proof);                      // your game rules
  if (!result.ok) return { ok: false, error: "invalid run" };
  return { ok: true, score: result.points, details: { level: result.level } };
}

module.exports = { boards, verify };
```

Im Spiel den Ablauf als `proof` mitschicken (Text, max. 50.000 Zeichen):

```js
hub.submitScore({ board, score, details, proof: "rrUlDDl…" });
```

Wichtig:

- `verify.js` muss dieselben Regeln haben wie das Spiel – Spiel ändern heißt `verify.js` mit ändern.
- `proof` wird gespeichert, aber **nie** über die API herausgegeben. Niemand kann Lösungen abschauen.
- Ein Fehler in `verify.js` wird abgefangen und geloggt, das Ergebnis dann abgelehnt.

---

## hub.js – API für Spiele

| Aufruf | Zweck |
|---|---|
| `GameHub.player` | aktueller Spielername |
| `GameHub.started` | Promise, erfüllt sobald der Name bestätigt ist (z. B. `await GameHub.started` vor einem Timer) |
| `GameHub.ready` | Promise, erfüllt sobald die `game.json` geladen ist |
| `GameHub.askPlayer()` | Namensdialog erneut zeigen |
| `GameHub.submitScore({ board, score, details, proof })` | Ergebnis einreichen; ohne Verbindung wird es gespeichert und später nachgereicht |
| `GameHub.showLeaderboard({ board })` | Bestenliste als Dialog, aktualisiert sich live |
| `GameHub.fetchLeaderboard({ board, limit })` | Bestenliste als Daten, für eine eigene Anzeige im Spiel |
| `GameHub.isModalOpen()` | `true`, solange ein Dialog offen ist |
| `GameHub.on("score", fn)` | jedes neue Ergebnis live: `{ game, board, player, score, rank, newLeader, … }` |
| `GameHub.on("player", fn)` | Name wurde geändert |
| `GameHub.live` | `true`, solange die Live-Verbindung steht |
| `GameHub.format(wert, "ms")` | Wert so formatieren wie in der Bestenliste |

`details`: flaches Objekt, max. 12 Felder; Werte sind Zahlen, kurze Texte (max. 64 Zeichen) oder
`true`/`false`. Spielernamen: 1–24 Zeichen, frei wählbar.

Beispiel für eine eigene Bestenlisten-Anzeige im Spiel (so macht es Impossible Mission):

```js
async function refreshBoard() {
  const d = await GameHub.fetchLeaderboard({ board: "tornado", limit: 10 });
  render(d.top);                 // [{ rank, player, score, details, verified }]
}
GameHub.on("score", e => { if (e.game === GameHub.gameId && e.board === "tornado") refreshBoard(); });
```

---

## Live-Updates

Der Server schickt jedes neue Ergebnis sofort an alle offenen Browser
(Server-Sent Events über `/api/events`):

- Karten auf der Landing Page und offene Bestenlisten aktualisieren sich von selbst.
- Bei einem neuen Platz 1 erscheint kurz eine Meldung.
- Der grüne Punkt in der Leiste zeigt, dass die Verbindung steht; sie baut sich nach
  Unterbrechungen selbst wieder auf.

Hinter einem nginx muss für `/api/events` das Puffern aus sein (`proxy_buffering off;`).

---

## Score-API

| Methode | Pfad | Zweck |
|---|---|---|
| GET | `/api/health` | Status |
| GET | `/api/games` | alle Spiele mit Statistik und Platz 1 jeder Liste |
| GET | `/api/games/<id>` | Manifest eines Spiels |
| GET | `/api/games/<id>/scores?board=&limit=&player=` | Bestenliste |
| POST | `/api/games/<id>/scores` | `{ board, player, score, details, proof }` |
| GET | `/api/events` | Live-Updates (Server-Sent Events) |
