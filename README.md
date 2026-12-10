# Game Hub

Eine kleine Spielesammlung fürs lokale Netz: eine Landing Page, mehrere Browser-Minispiele und eine
**gemeinsame Live-Bestenliste** für alle Spiele. Läuft als Docker-Container oder direkt mit Node.js
unter Windows – auch komplett **offline**, ohne npm-Pakete und ohne externe Dienste.

![Landing Page](docs/images/landing.png)

## Inhalt

- [Funktionen](#funktionen)
- [Spiele](#spiele)
- [Installation mit Docker](#installation-mit-docker)
- [Installation mit Docker – offline](#installation-mit-docker--offline)
- [Installation unter Windows ohne Docker](#installation-unter-windows-ohne-docker)
- [Installation unter Linux ohne Docker](#installation-unter-linux-ohne-docker)
- [Offline-Paket erzeugen](#offline-paket-erzeugen)
- [Betrieb](#betrieb)
- [Neue Spiele hinzufügen](#neue-spiele-hinzufügen)
- [Sicherheit](#sicherheit)
- [Projektstruktur](#projektstruktur)

## Funktionen

- **Landing Page** mit allen Spielen, Platz 1 jeder Bestenliste und Live-Statistik
- **Name vor dem Spielstart** – frei wählbar, kein Login, auf jedem PC wiederverwendbar
- **Eine Bestenliste pro Spiel**, bei Bedarf mehrere (z. B. pro Level oder Spielmodus)
- **Live-Updates**: neue Ergebnisse erscheinen sofort auf allen offenen Bildschirmen, ein neuer
  Platz 1 wird kurz eingeblendet
- **Schummelschutz pro Spiel wählbar**: Server spielt die Runde nach, prüft Grenzwerte oder nichts
- **Offline-fähig**: Ergebnisse ohne Verbindung werden im Browser gepuffert und später nachgereicht;
  jedes Spiel funktioniert auch per Doppelklick als einzelne HTML-Datei
- **Schlank**: Node.js mit eingebautem HTTP-Server und SQLite, keine Abhängigkeiten

![Bestenliste im Spiel](docs/images/leaderboard.png)

## Spiele

| Spiel | Beschreibung | Wertung |
|---|---|---|
| **RackPusher** | Sokoban im Rechenzentrum: Generatoren andocken, Stromkreise schalten, Server-Racks auf ihre Plätze schieben. 9 Level. | Eine Bestenliste pro Level, wenigste Züge gewinnen. Vom Server durch Nachspielen geprüft. |
| **Ping!** | Reaktionstest: so schnell wie möglich reagieren, wenn die Server-Lampe grün wird. Kleinstes Beispiel für eigene Spiele. | Durchschnitt aus 5 Runden in ms, Grenzwert-Prüfung. |
| **Impossible Mission** | Retro-Weltraum-Shooter mit Tornado oder Eurofighter, Asteroiden, Feindjägern und Power-ups. | Eine Bestenliste pro Jet, Grenzwert-Prüfung. |
| **ITP – The Game** | Breakout-Variante aus derselben Reihe fürs Projektteam: mit der Papierkugel die „Infinite Test Procedures“ eine nach der anderen erledigen – Einzelseiten, geheftete Dokumente, Ordner und Prozeduren, die sich immer weiter vermehren. Kaum ist eine ITP erledigt, wartet schon die nächste: Sie heißen nicht umsonst *infinite*. | Eine Bestenliste, höchste Punktzahl gewinnt, erreichtes Level als Zusatzspalte. Grenzwert-Prüfung. |
| **Fly the Mission** (Platzhalter) | Mission im Kampfjet: in der Luft am Tanker betanken, Ziele hinter den feindlichen Linien bombardieren und gegnerische Jets mit Ausweichmanövern, Flares und Chaff abschütteln. Noch ein Platzhalter: die Spiel-HTML wird später als `games/fly-the-mission/index.html` eingesetzt. | Keine globale Bestenliste, das Spiel führt nur seine lokale. |

## Installation mit Docker

Voraussetzung: Docker mit Compose-Plugin (Docker Engine unter Linux oder Docker Desktop).

```bash
git clone <repo-url> game-hub
cd game-hub
docker compose up -d --build
```

Danach im Browser: **http://\<server\>:8080**

| Aktion | Befehl |
|---|---|
| Logs ansehen | `docker compose logs -f` |
| Neu starten (z. B. nach neuem Spiel) | `docker compose restart` |
| Stoppen (Daten bleiben erhalten) | `docker compose down` |
| Nach Code-Änderungen neu bauen | `docker compose up -d --build` |

Andere Portnummer: in `docker-compose.yml` z. B. `"80:8080"` eintragen.

## Installation mit Docker – offline

Für Rechner ohne Internet. Benötigt wird das [Offline-Paket](#offline-paket-erzeugen)
(`offline/docker/game-hub-image.tar`, liegt per Git LFS im Repository oder wird selbst erzeugt).

1. Projektordner inklusive `offline/docker/game-hub-image.tar` auf den Zielrechner kopieren.
2. Image laden und starten:

```bash
cd game-hub
docker load -i offline/docker/game-hub-image.tar
docker compose up -d
```

Wichtig: hier **ohne** `--build`, Compose nimmt dann das geladene Image. Das Tar-Archiv enthält
auch das Node.js-Basis-Image, deshalb funktioniert später auch `docker compose build` offline
(nur `--pull` nicht).

Docker selbst muss auf dem Zielrechner bereits installiert sein.

## Installation unter Windows ohne Docker

Läuft direkt mit Node.js (Version 22 oder neuer). Keine Administratorrechte nötig, außer für die
Firewall-Freigabe.

### 1. Node.js bereitstellen – eine der drei Möglichkeiten

| Variante | Vorgehen |
|---|---|
| **Offline-Paket** (empfohlen ohne Internet) | `offline\windows\node-v24.x.x-win-x64.zip` in den Projektordner legen. Das Startskript entpackt es beim ersten Start nach `runtime\`. Nichts wird installiert. |
| **Installieren mit winget** | `winget install OpenJS.NodeJS.LTS` |
| **Installieren von Hand** | Installer von [nodejs.org](https://nodejs.org) (LTS) ausführen |

### 2. Starten

Doppelklick auf **`scripts\start-windows.cmd`**. Das Fenster zeigt die Adresse an:
**http://localhost:8080**. Schließen des Fensters stoppt den Server.

Andere Portnummer: in einer Eingabeaufforderung `set PORT=9000` und dann
`scripts\start-windows.cmd` ausführen.

Die Ergebnisse liegen in `data\hub.db` im Projektordner.

### 3. Für andere Rechner im Netz freigeben

In einer **Administrator**-Eingabeaufforderung:

```bat
netsh advfirewall firewall add rule name="Game Hub (TCP 8080)" dir=in action=allow protocol=TCP localport=8080 profile=private,domain
```

Danach ist der Hub unter `http://<PC-Name>:8080` erreichbar. Ist das Netzwerk in Windows als
„Öffentlich“ eingestuft, unter *Einstellungen → Netzwerk und Internet → Eigenschaften* auf
„Privat“ umstellen.

### 4. Optional: automatisch bei der Anmeldung starten

```bat
schtasks /Create /TN "Game Hub" /SC ONLOGON /TR "\"C:\Pfad\zu\game-hub\scripts\start-windows.cmd\""
```

Entfernen: `schtasks /Delete /TN "Game Hub" /F`

## Installation unter Linux ohne Docker

```bash
# Node.js 22 oder neuer muss installiert sein
cd game-hub
node --disable-warning=ExperimentalWarning server.js
```

Als Dienst mit systemd, z. B. `/etc/systemd/system/game-hub.service`:

```ini
[Unit]
Description=Game Hub
After=network.target

[Service]
WorkingDirectory=/opt/game-hub
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server.js
Environment=PORT=8080
Restart=on-failure
User=gamehub

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now game-hub
```

## Offline-Paket erzeugen

Einmalig auf einem Windows-Rechner mit Internet:

```bat
scripts\build-offline-bundle.cmd
```

Das Skript erzeugt in `offline\`:

| Datei | Inhalt |
|---|---|
| `windows\node-v24.x.x-win-x64.zip` | portables Node.js für Windows, Prüfsumme gegen nodejs.org verifiziert |
| `docker\game-hub-image.tar` | Docker-Image des Game Hub inklusive Node.js-Basis-Image |
| `SHA256SUMS.txt` | Prüfsummen aller Dateien |

Für das Docker-Image wird Docker gebraucht (unter Windows oder in WSL). Nur Node.js:
`scripts\build-offline-bundle.cmd -SkipDocker`. Unter Linux:

```bash
docker pull node:24-alpine
docker compose build
docker save -o offline/docker/game-hub-image.tar game-hub:latest node:24-alpine
```

Die Binärdateien liegen per Git LFS im Repository (siehe `.gitattributes`). Wer das Repository
klont, braucht dafür Git LFS (`git lfs install`, bei Git für Windows schon enthalten). Details: [offline/README.md](offline/README.md).

## Betrieb

### Konfiguration

| Variable | Standard | Bedeutung |
|---|---|---|
| `PORT` | `8080` | Port des Servers |
| `DATA_DIR` | `./data` (Docker: `/data`) | Speicherort der Datenbank |
| `GAMES_DIR` | `./games` (Docker: `/app/games`) | Ordner mit den Spielen |
| `TRUST_PROXY` | `0` | `1`, wenn ein Reverse Proxy davor steht (für das Rate-Limit) |

### Backup

**Docker** – die Datenbank liegt im Volume `hub-data`:

```bash
docker compose stop
docker cp game-hub:/data/. ./backup/
docker compose start
```

**Windows/Linux ohne Docker** – Server stoppen und den Ordner `data/` kopieren.

### Einträge löschen

Alle Einträge eines Spielers in einem Spiel (Docker):

```bash
docker compose exec game-hub node --disable-warning=ExperimentalWarning -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/hub.db');console.log(db.prepare('DELETE FROM scores WHERE game = ? AND player = ?').run('ping', 'Name hier'))"
```

Übersicht aller Spieler:

```bash
docker compose exec game-hub node --disable-warning=ExperimentalWarning -e "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync('/data/hub.db');console.table(db.prepare('SELECT game, player, COUNT(*) AS runs FROM scores GROUP BY game, player ORDER BY game, runs DESC').all())"
```

Ohne Docker dieselben Befehle mit `node` im Projektordner und `data/hub.db` als Pfad.

### Reverse Proxy

Für HTTPS oder einen eigenen Hostnamen einen Reverse Proxy davor setzen, in
`docker-compose.yml` `TRUST_PROXY=1` setzen und den Port nur lokal veröffentlichen
(`"127.0.0.1:8080:8080"`). Bei nginx für die Live-Updates `proxy_buffering off;` setzen.

## Neue Spiele hinzufügen

Kurzfassung: Ordner `games/<name>/` mit `index.html` und `game.json` anlegen, im Spiel
`<script src="/shared/hub.js"></script>` einbinden, am Rundenende `GameHub.submitScore({ score })`
aufrufen, Server neu starten. Bei Docker ist `games/` eingebunden, ein Neubau ist nicht nötig.

Ausführlich mit allen Optionen: **[docs/spiele-entwickeln.md](docs/spiele-entwickeln.md)**

### Spiel ohne globale Bestenliste (Platzhalter „Fly the Mission“)

Für fertige HTML-Spiele, die ihre eigene lokale Bestenliste mitbringen, gibt es den Ordner
`games/fly-the-mission/`:

1. Die HTML-Datei des Spiels als `games/fly-the-mission/index.html` hineinkopieren (die vorhandene
   Platzhalter-Datei überschreiben). Am Spiel muss nichts geändert werden.
2. In `games/fly-the-mission/game.json` bei Bedarf Titel, Beschreibung und Icon anpassen.
   `"leaderboard": false` bleibt stehen.
3. Server neu starten.

Ohne globale Bestenliste gibt es keine Namensabfrage, keinen 🏆-Knopf und auf der Landing Page nur
den Hinweis „High scores are kept on this PC only“. Optional bringt
`<script src="/shared/hub.js"></script>` im `<head>` die Leiste mit „← All games“ ins Spiel.
Den Ordner bei Bedarf umbenennen (Kleinbuchstaben, Ziffern, Bindestriche); für weitere solche
Spiele den Ordner kopieren.

## Sicherheit

- Namen und Texte werden immer als reiner Text angezeigt, nie als HTML. Datenbankzugriffe laufen
  nur über Parameter, nie über zusammengesetzte Befehle.
- Ausgeliefert werden nur die Landing Page, `hub.js` und Dateien aus den Spielordnern. Versteckte
  Dateien, `verify.js` und alles außerhalb sind gesperrt.
- Rate-Limit: 60 Einsendungen pro 10 Minuten und Adresse; Anfragen bis 64 KB; Namen bis 24 Zeichen.
- Container: läuft als normaler Benutzer, schreibgeschütztes Dateisystem (nur `/data` beschreibbar),
  `games/` nur lesend eingebunden.
- Schreibrechte für den Ordner `games/` sollte nur haben, wer Spiele verwalten darf.
- Grenzen: Es gibt keinen Login, jeder kann unter jedem Namen spielen. Bei Spielen mit
  Grenzwert-Prüfung oder ohne Prüfung lassen sich Ergebnisse fälschen; wo das zählt, das
  Nachspielen per `verify.js` nutzen.
- Gespeichert werden nur Spielername, Ergebnis, Spielablauf (bei nachgespielten Spielen) und
  Zeitpunkt. IP-Adressen werden nur kurzzeitig im Arbeitsspeicher für das Rate-Limit gehalten.

## Projektstruktur

```
game-hub/
├── server.js                  Webserver, Score-API, Live-Updates
├── lib/
│   ├── games.js               lädt die Spiele und ihre game.json
│   └── store.js               SQLite-Datenbank
├── public/
│   ├── index.html             Landing Page
│   └── shared/hub.js          Hilfsskript für alle Spiele
├── games/
│   ├── rackpusher/            index.html, game.json, verify.js
│   ├── ping/                  index.html, game.json (Vorlage)
│   ├── impossible-mission/    index.html, game.json
│   ├── itp/                   index.html, game.json
│   └── fly-the-mission/       Platzhalter, nur lokale Bestenliste
├── scripts/
│   ├── start-windows.cmd      Start unter Windows ohne Docker
│   └── build-offline-bundle.* erzeugt das Offline-Paket
├── offline/                   Offline-Paket (Binärdateien per Git LFS)
├── docs/                      Entwickler-Doku und Bilder
├── Dockerfile
└── docker-compose.yml
```
