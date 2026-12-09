# Agent handoff

Branch: `main`. Version 1.0.0 is the first tagged release. See git status and log for the current push state.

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
- `1190ede` — Remove unique weapons
- `cf5aec5` — Restyle taskboard
- `2160b75` — Remove Renegades

Use `git show --stat <hash>` for the authoritative modified-file lists.

## GM login and trader synchronization

- `docs/app.js` verifies the two-step login against `/auth/verify` on `https://stalkerbot-trader-proxy.janandreireyes86.workers.dev`. Step one checks the local username list; step two sends the shared upload key to the Worker. Login requires the service; offline users remain Standard. The key stays in memory for the session. A one-time versioned migration merges new default names into existing browser lists without replacing custom records; later local removals persist. Existing Primary entries are retained locally for safety, but Primary is not in the Worker default allowlist. The added legacy hash fields have no login password; the Worker upload key is used instead. Local GM list/password controls are legacy and do not change the Worker allowlist or key; add usernames on the Worker and in each browser's local list. The static-site role restrictions are view controls, not protection for publicly delivered code or data.
- Roster update verification: GM and Worker unit tests passed; served/file role smoke tests covered every default name, migration and persistent local removal. General browser smoke passed. In an isolated copy using committed loot data, the full suite had 90 passes and the same 3 known loot failures. The workspace contained an unrelated invalid, uncommitted loot JSON edit, which was left untouched.
- TSM loads the upstream trader snapshot when initialized, on GM login and on opening TSM. The Worker does not accept `file://` null origins; use a localhost server for login and sync. Changes save locally first and are debounced and serialized to `POST /snapshot` with the last revision. The bot checks revisions; a 409 or outage preserves local changes and reports a conflict/failure. Local edits made before a revision is known are not silently overwritten or uploaded: export a backup, compare against the server and resolve manually. `Check for updates`, local Import/Export and latest download remain available.
- Cloudflare dashboard: Workers & Pages → `stalkerbot-trader-proxy` → Edit code → paste `worker/worker.js`; Settings → Variables and Secrets → add secret `GM_UPLOAD_KEY` matching the Wispbyte bot `TRADER_GM_KEY`; optionally add comma-separated `GM_USERNAMES` (defaults Kiri, Marx, Kriz, Nero, Panzer, Zep, Vader, Mich and Roach); deploy and verify login/sync. No KV is required. See `worker/README.md` for the exact contract and limitations. This repo change does not deploy the Worker.
- **Security limitation:** the requested Wispbyte URL is HTTP, so the proxy forwards the upload key unencrypted on its upstream hop. Move the upstream to HTTPS before relying on it for sensitive stock or credentials. The shared key proves group membership, not individual identity. The upstream GET is public, and the bot must have `TRADER_GM_KEY` set to prevent direct unauthenticated writes. CORS and client tab hiding do not protect data.
- Verification: `python docs/build.py`, the Wispbyte Worker tests, and served/file/fallback browser smoke checks passed with a mocked proxy. `npm test`: 87 passed, 3 pre-existing loot failures (launcher ammo, retired factions, unique weapons).
- The live proxy GET was reachable and returned revision 0 during inspection, but it did not have the requested auth endpoint; direct HTTP access to Wispbyte timed out from this environment. No live deployment, credentials, or write was attempted. Worker-to-upstream connectivity and the live bot version/configuration remain unverified.

## Anomaly character import

- Selected MO2 profile `12-05-26-Stable`: 178 enabled mods. `scripts/import_anomaly_characters.py` overlays the unpacked base configs, loose game files, then enabled mods in MO2 priority order. It imported 69 new Encyclopedia characters and attached source material to 8 existing curated characters; 67 PDA entries and 49 usable profile candidates were found. Existing curated prose and artwork were retained.
- The audit in `ANOMALY_CHARACTER_AUDIT.md` records 133 placeholder/non-English profile bios, 140 missing or unresolved names/bios, 66 generic profiles, one ambiguous name (`psoglav`), 2,709 conflicting localization IDs, and 118 XML files the importer could not parse (mostly profile fragments/general definitions). These were not guessed, so the import is incomplete. Numeric game ranks and internal communities/classes are preserved as supplied, not translated into invented titles.
- The base config cache used was `.tmp-web-check/anomaly-configs/configs`. To refresh it, unpack `C:/ANOMALY/db/configs/configs.db0` with `C:/ANOMALY/tools/converter.exe` as in `scripts/import_item_prices.py`; then run `python scripts/import_anomaly_characters.py [unpacked-configs]`. Unpack `db/textures/textures_ui.db0` into `.tmp-web-check/anomaly-ui`, then run `python scripts/import_anomaly_portraits.py [unpacked-textures]` with Pillow installed. The texture pass added 57 atlas portraits; unmatched characters are text-only. Run both steps together and regenerate with `python docs/build.py`.
- Verification: `python docs/build.py`, three importer unit tests, the new Node dossier test, and served/file/fallback browser smoke checks passed. `npm test`: 79 passed, 3 pre-existing loot failures (launcher ammo, retired factions, unique weapons).
- These character dossiers are public site content; no authentication or role-based protection has been added. Commit locally only; do not push without an explicit release instruction.

## Snapshot service

The current client uses the Wispbyte proxy described above. The historical GitHub-backed `worker/snapshot-worker.mjs` and KV candidate are retained but are not connected to TSM.

## Audit and apps

- The local Magazines Redux definitions and their inherited sections supply defaults for 197 of 238 weapons, including an explicit Vz. 61 alternate alias. `scripts/import_magazine_defaults.py` reproduces the import. The remaining 41 have no verified compatible bonus-magazine record (many are melee, tube-fed, break-action, internal-magazine or otherwise unsupported); no unrelated random magazine is spawned for them while weapon drops are enabled.
- Restored 106 no-stat armor records with original metadata and icons; three Renegade armors were subsequently purged. `removed-armor-items.txt` now lists the 103 that remain restored. APS still excludes no-stat armor. `purged-items.txt` contains 27 faction-associated IDs (including the four Renegade items listed below) and 20 removed unique weapon IDs; they remain absent from the catalog and icon map. Old saved records are retained, and unreferenced legacy image files were not deleted.
- APS loads numeric armor ratings and catalog weapon PEN when available. The current weapon dataset has no PEN values, so selections require manual PEN input. Do not infer weapon stats or a unit conversion without an authoritative source.
- AHS no longer rolls or displays durability for recovered artifacts. The early Artefact Melting prototype is preserved at `feat/artefact-melting-prototype` and removed from the active app.
- Removed 110 non-base weapon variants (recorded in `purged-items.txt`, bringing total removed weapon IDs to 130) and deduplicated multi-part Letter documents (`1 of 2`, `1 of 3`, etc.) to single entries.
- Restored tiered armor rarities (`common`, `uncommon`, `rare`, `very_rare`, `legendary`) from `armor_tier` across all 233 armor entries.
- Taskboard uses eight categories and 16 locally authored GM-prompt objectives inspired by the local iTheon addon. Its responsive board shows four offers; accepting marks a row ASSIGNED and records it in roll history, and Next cycles to a different objective in the same category. Extracted game quest definitions, objective records, and reward records: **0**. The addon queries the running game rather than containing those definitions. The UI identifies the output as suggested prompts. Monolith is excluded from Taskboard issuers but remains available elsewhere.
- Radio loop/shuffle work with direct audio and supported YouTube/SoundCloud APIs. Spotify controls are disabled because its embedded player does not expose equivalent controls through the integration. Provider behavior should be verified against real services, not only the browser fakes.

Deferred by user: mutant weighting, North/South threat DCs and rare spawns; Encyclopedia region/location layout and custom sublocations.

## Current update

- Verification: `python docs/build.py`, armor tests, and served/file/fallback browser smoke passed, including rendered armor names and Quest Items.
- Item Viewer reads `docs/data/loot_tables.json` directly over HTTP with `cache: no-store`; `file://` and failed HTTP validation use the generated `loot-fallback.js` / `offline-app.js`. Recent commit `a717d32` omitted a JSON comma, causing HTTP to silently load the older fallback; repaired it, rebuilt, and added a visible fallback notice. `docs/data/items.json` is a separate legacy catalog, not the viewer armor source. `docs/data-manifest.json` lists auxiliary data; `docs/build.py` produces the `dist` copy and its manifest. No service worker or cache manifest was found. Serve with `python -m http.server 8000 --directory docs` (or rebuild and serve `dist`).
- Psy helmets now render in Quest Items. Restored Freedom Trenchcoat, the separate sheet 110 Raid variant and the unmatched sheet 12 jacket; preserved the removed Duty heavy outfit ID as a sheet 97 alias. Other removals in the recent armor commit were left as authored. The full unit suite has 92 passes and three failures: missing `ammo_vog-30`, a restored-armor test expecting the now-removed `trenchcoat_dolg_brown_outfit`, and `wpn_bm16_full` in the unique-weapon purge test.

- Verification: `python docs/build.py`, the armor update tests, and served/file/fallback browser smoke with Standard, Marx and Kiri switching passed. `npm test` had 90 passes and the three previously documented loot failures.
- PDA Radio scopes custom channels, playback progress and volume/loop/shuffle preferences to Standard or the authenticated GM username. Legacy radio data is imported into Standard. The Worker has no persistent per-user radio endpoint; the UI reports local storage and does not claim cross-device sync. The shared GM key is not individual authentication.
- Updated requested armor names/factions; sheet 112 is merged into `dolg_exo_outfit`, and the manual sheet 103 merge was repaired and completed. Sheet 110 is a distinct Raid variant with different stats; Duty exosuit variants retain their IDs and icons. Psy helmets were already in Quest Items. The previously uncommitted armor edits in `loot_tables.json` were incorporated.

- Item Viewer presents magazines separately from ammo while keeping the underlying loot pool and ammo economy modifier. Imported 109 Redux magazine costs; two conflicting definitions remain unpriced, documented in `ITEM_ASSET_AUDIT.md`. Reimport with `scripts/import_magazine_prices.py`.

- CS-3c (`sheet_armor_35`) reuses the CS-3a Crepis icon; 13 armor records remain without a valid catalog icon.

- Skat-9M (`sheet_armor_107`) reuses the Skat-9 Crepis icon; 13 armor records remain without a valid catalog icon.

- Corrected the four detector display names in the catalog and offline bundle; their IDs remain unchanged.

- Stash settings control multiple toolkits and weapons per search, including Tier 3 special rolls. Tier 2 and 3 can roll 2–4 of an eligible item; Tier 3 favors rarer items. Recovery-row search buttons open shared item details, with drop metadata as a fallback.

- Removed 13 redundant `money_*` bracket entries from the viewer and icon map; the seven ruble loot denominations remain. IDs are recorded in `purged-items.txt`.

- Binoculars (`wpn_binoc_inv`) moved from Weapon Attachments to Tools. NATO badges were added to Remington 700, Remington 870, Mossberg 590, Protecta, USAS-12 and Browning Hi-Power; Winchester 1300 received Warsaw Pact.
- The six indexed DeadEnvoy backpack icons are active and packaged. Crepis tool icons were already active; the prior backpack alternatives were omitted from the build because they were not referenced. The source and packaged catalogs and affected image paths were checked; before/after counts are in `ITEM_ASSET_AUDIT.md`.

- Added Crepis icons for `itm_gunsmith_tools`, `itm_firestarter`, and `itm_quick_release`; all other checked weapon, part, tool, ammo, device and backpack icons were already valid. Originally indexed six DeadEnvoy backpack alternatives; they are now active. See `ITEM_ASSET_AUDIT.md` for mappings and attribution.

- Backfilled Warsaw Pact and NATO weapon badges. Requested **M72** has no catalog record. **M98** was matched to `wpn_m98b`; the WA 2000 and XM8 records have no rarity values, so their requested rarity qualifiers could not be verified and no rarity was changed.
- Armor filters use spreadsheet `weight_class`, exact audited sheet-to-game matches, then base `kind` for restored outfits; IDs/names containing exo or nosorog are classified as Exo. Uncategorized suits: `ecolog_outfit_blue`, `ecolog_outfit_orange`, `ecolog_outfit_red`, `ecolog_outfit_white`, `ecolog_outfit_yello`, `scientific_outfit`. The 18 headgear records (`sheet_armor_121`, `sheet_armor_122`, `sheet_armor_123`, `sheet_armor_124`, `sheet_armor_125`, `sheet_armor_126`, `sheet_armor_127`, `sheet_armor_128`, `sheet_armor_129`, `sheet_armor_130`, `sheet_armor_131`, `sheet_armor_132`, `sheet_armor_133`, `sheet_armor_134`, `sheet_armor_135`, `sheet_armor_136`, `sheet_armor_137`, `sheet_armor_138`) have no requested armor subtype and remain under All.
- Weapon Attachment filters classify suppressors/silencers, sights/scopes, and grenade-launcher attachments. Binoculars moved to Tools; all remaining Weapon Attachments have an attachment category.

- Imported source names for 75 weapon parts and conditional compatibility for 119 weapons, including the enabled MRAA Protecta override. Weapon details show named part icons; 17 pistol parts have only placeholder source descriptions and nine weapons have no verified mapping. Details and provenance are in `ITEM_ASSET_AUDIT.md`.

- Crepis equipment atlas supplies 37 indexed armor/headgear icons, including 28 previously unmatched records; 13 armor icons remain unmatched. Added 28 descriptions, and clarified the two conflicted catalog descriptions without adopting unsupported effects. See `ITEM_ASSET_AUDIT.md` for grid coordinates and attribution.

- Extracted 39 armor icons from the base equipment atlas and imported 875 missing descriptions from base and loose mod English strings. Existing descriptions and valid icons were retained. See `ITEM_ASSET_AUDIT.md` for current mappings, unmatched armor icons, missing descriptions, ambiguities and sound attribution.
- Classic SFX menu click/scroll and DA-2 beep samples use existing sound settings; direct-file previews and failed loads use synthesized fallback.

- Food suffixes, document titles and three medical pack names were cleaned up without changing IDs. Mapkits 1–9 have numbered anomaly map labels: their existing names, IDs and assets do not establish a region, so region assignments remain open pending evidence.

- Removed `itm_actor_backpack`, `af_monolith`, `monolith_shard`, and `af_death_lamp_lead_box` from item pools and icon mappings; see `purged-items.txt`.
- Weapons have explicit category metadata and a selector shared with Armor and Weapon Attachments. Junk Artifact badge support is available but is not assigned to existing items. Radio ten-second controls use aligned icons.

## Latest UI update

- Settings uses segmented SFX volume controls; the existing `stalkerweb.sfx.v1` master mute and `stalkerweb.sfx-volume.v1` gain remain in use. Individual click, tab and startup toggles are stored in `stalkerweb.sfx-categories.v1`.
- Radio transport buttons use monochrome SVG symbols with accessible names. Loop and shuffle retain their existing provider restrictions and show their state through highlighting and symbols.
- Item Viewer sorts within each category group by default order, name, weight, price or rarity; direction and key are stored in `stalkerweb.item-sort.v1`. Missing numeric values sort last.

## Latest layout update

- Applications uses at most four columns, with two- and one-column narrow fallbacks. The Taskboard alone gives the history panel more desktop width; history totals do not wrap.
- Item Viewer category and sort controls align in height with a gap, and Warsaw Pact/NATO badges have distinct red/blue styles. Browser tests cover geometry at desktop and narrow sizes, history distance, and both badge styles.

## Removed Renegade item IDs

`patch_renegade`, `renegade_scientific_outfit`, `renegademerc_outfit`, `renegade_exo_outfit`. Renegade faction selectors, NPC/portrait pools, loot modifiers and stale icon aliases were also removed. Saved legacy contacts and trader stock remain intact.

## Removed unique weapon IDs

`wpn_ak74u_snag`, `wpn_desert_eagle_nimble`, `wpn_fn2000_nimble`, `wpn_fort_snag`, `wpn_g36_nimble`, `wpn_gauss_quest`, `wpn_groza_nimble`, `wpn_mp5_nimble`, `wpn_pkm_zulus`, `wpn_pm_actor`, `wpn_protecta_nimble`, `wpn_sig220_nimble`, `wpn_sig550_luckygun`, `wpn_spas12_nimble`, `wpn_svd_nimble`, `wpn_svu_nimble`, `wpn_toz34_bull`, `wpn_usp_nimble`, `wpn_vintorez_nimble`, `wpn_wincheaster1300_trapper`

## Verification

- `npm test` in `docs`: 78 passed, 3 failed. The same three failures occur at the baseline: missing `ammo_vog-30` and `wpn_bm16_full` present despite its purge listing (two tests).
- `python docs/build.py`: passed; offline bundle and packaged manifest regenerated.
- `python -m unittest discover -s tests -q` in `stalker-bot`: 90 passed.
- `node docs/tests/browser-smoke.mjs`: passed served, file, fallback, PDA and radio checks.
- Live Worker deployment, GitHub permissions and real streaming-provider loop/shuffle remain unverified.
