# Agent handoff

Branch: `feat/tsm-and-pda-overhaul`. Do not merge or push. Existing untracked image directories under `assets/encyclopedia/images/` were preserved.

## Local commits

- `745cfc8` — Update PDA tools and item pools: initial partial implementation in `docs/app.js`, `barkeep.js`, `index.html`, `loot.js`, `encyclopedia.js`, `styles.css`, `data/loot_tables.json`, generated `loot-fallback.js` and `offline-app.js`, README and tests.

## Completed in this pass

- Local TSM export has a signature and timestamped filename. Settings stores a normalized GM username in `stalkerweb.gm-username.v1`. Trader storage and import remain compatible.
- `singleCorpseWeapon` is persisted in `stalkerweb.loot-parameters.v1` and limits regular weapon draws per body.
- AHS reports an independently rolled 20–70 durability on a recovery. Grizzly was removed from the AHS selector.
- Encyclopedia no longer has an All category. Unique and Legendary badge colors were adjusted.
- Viewer data removes Very Worn ammunition, Lead Box Closed and Weather Radar; the specified meat and bolts were moved. No armor was deleted and no UNISG/Sin items were purged yet, so the requested removed-armor and faction-item ID lists are currently empty.
- Offline JS bundles regenerated with `python docs/build_offline.py`.

## Remaining work

The requested overhaul is incomplete. Implement secure GitHub snapshot upload, latest download and version indicator; complete UNISG/Sin purge and compatibility audit; detector cleanup and armor icon/stat consolidation with full deleted ID lists; faction/bloc metadata and rarity assignments; compatible weapon magazines and guaranteed faction patches; artifact description integration and application documentation; APS integration, melting app and Taskboard; radio and SFX volume features. Rebuild manifests and all bundles after data work. Recheck the existing smoke test and update it for every intended UI change.

The local iTheon addon README describes querying dynamic game tasks. Its scripts/UI and translations should be examined for extractable categories, but no task definitions, objectives or reward records have yet been extracted or counted. Do not represent an invented pool as extracted data; preserve its MIT attribution if copying substantial portions.

Mutant spawn weighting/DCs and Encyclopedia region/location work remain deferred until the two user files are ready. The untracked image assets have not been integrated.

## Verification

- `npm test` in `docs`: 40 passed.
- `python -m unittest discover -s tests -q` in `stalker-bot`: 90 passed.
- `node docs/tests/browser-smoke.mjs`: passed HTTP, file, fallback and radio phases.
- Full data verification, generated manifest refresh, and snapshot deployment/configuration are outstanding.

