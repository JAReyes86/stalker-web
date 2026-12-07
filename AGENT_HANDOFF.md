# Agent handoff

Branch: `feat/tsm-and-pda-overhaul`. No push or merge was performed. The pre-existing untracked image directories under `assets/encyclopedia/images/` remain untouched.

## Recent commits

- `1903319` — Update loot and PDA controls
- `2cb87be` — Update handoff notes
- `4504a8b` — Audit magazines and items
- `ee27cb6` — Add snapshot service
- `5ceb17b` — Map Vz 61 variant
- `1b01f20` — Add PDA tools and radio modes
- `049dcd5` — Update PDA controls
- `47f50fe` — Adjust PDA layouts
- `213fa4b` — Restore armor items

Use `git show --stat <hash>` for the authoritative modified-file lists.

## Snapshot service

`worker/snapshot-worker.mjs` implements authenticated upload and a latest pointer using server-side GitHub credentials. Configure and deploy it using `worker/README.md`; it has not been deployed and has not been exercised against a live GitHub repository. `GITHUB_TOKEN` and `GM_UPLOAD_KEY` are Worker secrets; `GITHUB_REPO`, `GITHUB_BRANCH` and `ALLOWED_ORIGIN` are Worker variables. The PDA stores the HTTPS Worker endpoint in `stalkerweb.snapshot-endpoint.v1`, the GM upload key in session-only `stalkerweb.snapshot-key.v1`, and the last loaded/downloaded export timestamp in `stalkerweb.snapshot-seen.v1`. Export downloads first and attempts upload if configured. Filename collisions within one minute are rejected; a failed latest-pointer update after the snapshot file is written requires manual repository repair or a later export.

## Audit and apps

- The local Magazines Redux definitions and their inherited sections supply defaults for 212 of 258 weapons, including an explicit Vz. 61 alternate alias. `scripts/import_magazine_defaults.py` reproduces the import. The remaining 46 have no verified compatible bonus-magazine record (many are melee, tube-fed, break-action, internal-magazine or otherwise unsupported); no unrelated random magazine is spawned for them while weapon drops are enabled.
- Restored all 106 no-stat armor records listed in `removed-armor-items.txt`, including their original metadata and icon mappings. That file now records restored IDs; none of its entries remain removed. APS still excludes no-stat armor. The 23 faction-associated IDs in `purged-items.txt` remain absent from the catalog and icon map. Old saved records are retained, and unreferenced legacy image files were not deleted.
- APS loads numeric armor ratings and catalog weapon PEN when available. The current weapon dataset has no PEN values, so selections require manual PEN input. Do not infer weapon stats or a unit conversion without an authoritative source.
- AHS durability stays within the result. Melting uses same-series families and GM-entered tiers; recharge and output are calculated locally and are not persisted to an inventory. The source artifact dataset does not consistently supply tiers.
- Taskboard uses eight categories inspired by the local iTheon addon and locally authored GM-prompt objectives/rewards. Extracted game quest definitions, objective records, and reward records: **0**. The addon queries the running game rather than containing those definitions. The UI identifies the output as suggested prompts.
- Radio loop/shuffle work with direct audio and supported YouTube/SoundCloud APIs. Spotify controls are disabled because its embedded player does not expose equivalent controls through the integration. Provider behavior should be verified against real services, not only the browser fakes.

Deferred by user: mutant weighting, North/South threat DCs and rare spawns; Encyclopedia region/location layout and custom sublocations; WPO part ID renames and weapon-to-part compatibility.

## Latest UI update

- Settings uses segmented SFX volume controls; the existing `stalkerweb.sfx.v1` master mute and `stalkerweb.sfx-volume.v1` gain remain in use. Individual click, tab and startup toggles are stored in `stalkerweb.sfx-categories.v1`.
- Radio transport buttons use monochrome SVG symbols with accessible names. Loop and shuffle retain their existing provider restrictions and show their state through highlighting and symbols.
- Item Viewer sorts within each category group by default order, name, weight, price or rarity; direction and key are stored in `stalkerweb.item-sort.v1`. Missing numeric values sort last.

## Latest layout update

- Applications uses at most four columns, with two- and one-column narrow fallbacks. The Taskboard alone gives the history panel more desktop width; history totals do not wrap.
- Item Viewer category and sort controls align in height with a gap, and Warsaw Pact/NATO badges have distinct red/blue styles. Browser tests cover geometry at desktop and narrow sizes, history distance, and both badge styles.

## Verification

- `npm test` in `docs`: 50 passed.
- `python docs/build.py`: passed; offline bundle and packaged manifest regenerated.
- `python -m unittest discover -s tests -q` in `stalker-bot`: 90 passed.
- `node docs/tests/browser-smoke.mjs`: passed served, file, fallback, PDA and radio checks.
- Live Worker deployment, GitHub permissions and real streaming-provider loop/shuffle remain unverified.
