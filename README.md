# Signage Tycoon ’99

A playable, in-memory prototype of a late-1990s British digital-signage
management game. Commission screens, run cables, manage playlists, and
keep the estate operating while the Authority records public attention.

**[Play Signage Tycoon ’99](https://cambridgemonorail.github.io/signage-tycoon-99/)**

**A Bench Too Far** is a five-minute Romsey shift. Programme the
entrance display, preview a full 15-second cycle, and keep the Authority's
order-collection seating and advertising counts within contract terms. Follow the opening ticket to redirect the first customer before starting the clock. Share airtime on one
display or add a second beside the benches. Fast forward runs the shift at
four times normal speed. New work orders pause the shift so you can investigate
a blue screen, a chewed shared cable, or a soiled panel.
Install the optional bench player, check its signal and commission it. Select
a player in the register for diagnostics, and dispatch an engineer for faults
that need an on-site visit. The closing report shows the
observed totals, contractual limits and distance from each target.

The original sandbox estates are still playable via **Open the other estates**
or [directly here](https://cambridgemonorail.github.io/signage-tycoon-99/estate.html).

Open `index.html` directly for offline play. To rebuild it from the TypeScript
sources and HTML template, run `node build.mjs` with Node 24 or newer. The
build uses no external dependencies and makes no network requests during play.

Qwen4 FP8 drafted the simulation, renderer and cable traversal. The
implementation and copy were reviewed, revised and playtested before release.

Run `node --test bench-contract.test.mjs` for the notice rules, preview and contract checks.

The playlist panel includes a comparison preview. Run the advert and
then the directions with the same three shoppers. The preview does not change
contract totals, money or time.

### Naming and setting

Questionable Software is the fictional developer. National Display Provision
Ltd. is the fictional employer. Use original names and designs for new
in-world companies, hardware, software, locations and characters. Check
proposed names for existing commercial use before adopting them. Keep the
setting recognisably British and grounded in 1999, with dry humour that
comes from the decisions and their consequences.
