# PixelBoard 99

A playable, in-memory prototype of a late-1990s British digital-signage
management game. Commission screens, run cables, manage playlists, and
keep the estate operating while the Authority records public attention.

**[Play PixelBoard 99](https://cambridgemonorail.github.io/pixelboard99/)**

Romsey Retail Park starts paused. Lay cable from the green comms cabinet,
then build a screen beside the run. Press Play to advance time. The Contract
terms panel lists the targets, and **How to play** explains the controls.
Use **Estate file → New contract** to try King's Cross Concourse or The Legacy
Estate. Each playthrough lives in its browser tab.

Open `index.html` directly for offline play. To rebuild it from the TypeScript
sources and HTML template, run `node build.mjs` with Node 24 or newer. The
build uses no external dependencies and makes no network requests during play.

Qwen4 FP8 drafted the simulation, renderer and cable traversal. The
implementation and copy were reviewed, revised and playtested before release.
