# Agent handoff

Branch: `feat/tsm-and-pda-overhaul`. Not pushed. The requested overhaul remains incomplete; do not push until it is finished and its tests pass. Existing untracked encyclopedia image directories were preserved.

## Local commits

- `745cfc8` — Update PDA tools and item pools
- `26187ab` — Add handoff notes (superseded by this file)
- `1903319` — Update loot and PDA controls

The latest commit changes `docs/data/{loot_tables,artifacts,npc_names,stalker_portraits}.json`, `docs/{app,barkeep,encyclopedia,item-viewer,loot,pda-audio,pda-feedback,pda-radio,roster,sample-data}.js`, HTML/CSS, generated offline bundles, README and tests. See `git show --stat 1903319` for the authoritative list.

## Implemented

- Local TSM export signature and timestamped filename; normalized GM username stored in `stalkerweb.gm-username.v1`. Existing trader storage/import keys retained.
- The single-weapon option is stored in `stalkerweb.loot-parameters.v1`. A faction patch is guaranteed for each corpse. Corpse bonus magazines use explicit weapon-family mappings; unmatched weapons receive no bonus. The mapping remains incomplete and requires a catalog-wide audit.
- AHS reports an independently rolled 20–70 durability on recovery; Grizzly was removed from AHS. The specified Very Worn ammo and devices were removed; specified meats and bolts moved.
- Removed 106 no-stat armors; their full IDs are in `removed-armor-items.txt`. Nine recognizable matching armor icons were reused. Removed 23 identified faction-related items; IDs are in `purged-items.txt`. The removal needs a further full audit of all source files and saved-data compatibility.
- Armor faction labels display expanded names; selected weapon families have bloc tags. Oasis and Death Lamp are Legendary; Nimble weapons are Unique. Remaining weapon tags require audit.
- Encyclopedia artifact entries draw descriptions from the Item Viewer dataset; the All category was removed.
- Added persisted sound effects volume under `stalkerweb.sfx-volume.v1`, a custom radio music grid, and segmented radio volume buttons.
- `python docs/build.py` regenerated offline bundles and packaged assets.

## Remaining work

Implement secure GitHub snapshot upload, latest download and version indicator; finish the full faction purge audit, armor icon review and faction/bloc classification; complete the compatible-magazine mapping; expand application documentation; implement APS integration, melting app and Taskboard; implement radio loop and shuffle. Rebuild bundles and manifests, run all tests, then push the requested branch. The current web tests do not establish that the complete requested overhaul is done.

The iTheon addon README describes querying dynamic game tasks; no task definitions, objectives or reward records have been extracted or counted yet (count: 0). Inspect its sources and available local game data before designing the pool. Do not represent invented tasks as extracted; preserve MIT attribution when copying substantial material.

Deferred by the user: mutant spawn weighting, North/South threat DCs and rare mutant spawn rules; Encyclopedia region/location layout and custom locations; WPO part ID renames and weapon-to-part compatibility. Untracked image assets remain untouched.

## Verification

- `npm test` in `docs`: 44 passed.
- `python docs/build.py`: passed.
- Bot unittest suite: 90 passed. Browser smoke test: passed HTTP, file, fallback and radio phases.

