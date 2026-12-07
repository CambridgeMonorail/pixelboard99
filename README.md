# Signage Tycoon ’99

A playable, in-memory prototype of a late-1990s British digital-signage
management game. Commission screens, run cables, manage playlists, and
keep the estate operating while the Authority records public attention.

**[Play Signage Tycoon ’99](https://cambridgemonorail.github.io/signage-tycoon-99/)**

The landing page introduces the job and shows how directions and adverts
share a screen. **Play** opens **A Bench Too Far**, the five-minute Romsey
shift. **How to play** shows the controls. The opening ticket sits beside the map on desktop.
Change the entrance screen so Jean waits where staff bring her parcel.
Watch her follow the message, then open the playlist. Try Half a Kitchen
and the directions with the same three shoppers to see who stops, how long
they watch and who misses the sign. The preview leaves the shift totals alone.

The estate map stays beside the shift desk on desktop. The clock, speed
controls and live totals sit above the map. Use **▶** to start or resume,
**Ⅱ** to pause and **»** to toggle 4× speed. Opening **How to play** pauses the shift.

- **Playlist** edits and tests the 15-second entrance programme.
- **Job inbox** opens for the bakery ticket and Graham's Millennium fax.
- **Players** commissions the optional bench display and opens on the
  affected player when a fault pauses the shift. During Keith's cable outage,
  an installed bakery display keeps its saved directions. If you used the
  entrance display, put out a temporary arrow while Dave is travelling.
- **Shift results** shows targets and recent observations. The closing
  Certificate of Adequacy records the outcome and any outstanding work.

When playtesting desktop layout, check the actual browser viewport at
1920 × 1080. Verify that the map, clock, controls, active job and its next action
fit together. Also check a narrower viewport for overflow and controls that
are pushed below the fold.

The original sandbox estates are still playable via **Open the other estates**
or [directly here](https://cambridgemonorail.github.io/signage-tycoon-99/estate.html).

Open `index.html` directly for offline play. To rebuild it from the TypeScript
sources and HTML template, run `node build.mjs` with Node 24 or newer. The
build uses no external dependencies and makes no network requests during play.

Qwen4 FP8 drafted the simulation, renderer and cable traversal. The
implementation and copy were reviewed, revised and playtested before release.

Run `node --test bench-contract.test.mjs` for the notice rules, preview and contract checks.

### Naming and setting

Questionable Software is the fictional developer. National Display Provision
Ltd. is the fictional employer. Use original names and designs for new
in-world companies, hardware, software, locations and characters. Check
proposed names for existing commercial use before adopting them. Keep the
setting recognisably British and grounded in 1999, with dry humour that
comes from the decisions and their consequences.
