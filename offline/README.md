# Offline-Paket

Dieser Ordner enthält alles, was für eine Installation **ohne Internet** gebraucht wird.
Die großen Dateien liegen per **Git LFS** im Repository (vor dem Klonen `git lfs install` ausführen)
oder werden mit `scripts\build-offline-bundle.cmd` selbst erzeugt.

```
offline/
├── windows/node-v24.x.x-win-x64.zip   portables Node.js für die Windows-Installation ohne Docker
├── docker/game-hub-image.tar          Docker-Image des Game Hub inkl. Node.js-Basis-Image
└── SHA256SUMS.txt                     Prüfsummen
```

## Erzeugen (einmalig, mit Internet)

Unter Windows im Projektordner:

```bat
scripts\build-offline-bundle.cmd
```

Das Skript lädt das portable Node.js von nodejs.org (mit Prüfsummen-Kontrolle), baut das
Docker-Image und speichert beides hier. Nur einen Teil erzeugen:

```bat
scripts\build-offline-bundle.cmd -SkipDocker    :: nur Node.js
scripts\build-offline-bundle.cmd -SkipNode      :: nur Docker-Image
```

Ohne Windows lässt sich das Docker-Image auch direkt erzeugen:

```bash
docker pull node:24-alpine
docker compose build
docker save -o offline/docker/game-hub-image.tar game-hub:latest node:24-alpine
```

## Verwenden

Siehe [README](../README.md): Abschnitte „Docker offline“ und „Windows ohne Docker“.

## Prüfen

```powershell
Get-FileHash offline\docker\game-hub-image.tar -Algorithm SHA256   # Windows
```
```bash
cd offline && sha256sum -c SHA256SUMS.txt                           # Linux
```
