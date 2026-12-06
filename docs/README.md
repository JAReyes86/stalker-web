# StalkerWeb

The GitHub Pages address is [StalkerWeb](https://jareyes86.github.io/stalker-web/).

Vanilla HTML, CSS and ES modules; no runtime dependencies, account, or framework. Trader sync can optionally use the StalkerBot backend. See `CHANGELOG.md` at the repository root for project history.

## Local preview

From the repository root:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open http://localhost:8000/docs/. Opening `docs/index.html` via `file://` uses the generated classic-script app and the full bundled loot tables without local fetches; the roster uses sample names in that mode. The roster loads imported names from `docs/data/` through its manifest; loot loads `docs/data/loot_tables.json` directly and falls back to a bundled copy if unavailable or invalid. To refresh names, copy the bot importer’s `data/npc_names.json` into `docs/data/` and ensure it is listed in `docs/data-manifest.json`. Zone time is real time in `Europe/Kyiv`, independent of the bot's campaign clock. The battery and signal indicators are decorative.

## Item icons

Place `Maid's Vanilla HD Icons` and `Data's New Junk HD Icons` under `STALKER RP FILES`. From the repository root, run the extractor with the same Python interpreter that has Pillow installed.

```powershell
python -m pip install Pillow
python scripts/extract_item_icons.py
```

If your Python version has no compatible Pillow build, use a supported Python version in a virtual environment. The script exits with a setup message and preserves existing output if Pillow or either pack is missing. Pass `--packs-dir` to point to a different parent folder.

The extractor reads DDS, PNG, WebP and TGA textures, LTX grids with inheritance, and XML grid definitions and English item labels. It defaults to 50 px inventory cells and honors explicit cell dimensions. It prefers Maid's main layout and uses Data's icons first for Junk, with Maid first for the other categories. Matching uses normalized item IDs, display names, and reviewed aliases in `scripts/item_icon_aliases.json`. It prints ambiguous or unmatched items for manual review, writes the selected PNG crops under `docs/assets/items/generated/`, and refreshes `docs/data/item_icons.json` and the offline app.

Put durable manual assignments in `docs/data/item_icon_overrides.json`. The keys are loot item IDs. Values may be a pack section such as `"data:nj_book1"` or `"maid:medkit"`, or a PNG/WebP path relative to `docs/` such as `"assets/items/custom/laptop.png"`. Rerun the extractor after changing the overrides or adding textures. It rewrites generated crops and leaves custom files and override entries in place. Unassigned items display their category in the icon slot.

## Deploy for free

Package the site for hosts without directory listings:

```powershell
python docs/build.py
python -m http.server 8001 --bind 127.0.0.1 --directory dist
```

Open http://localhost:8001/. This optional copy step creates `dist/` with a data manifest, allowlisted public JSON, and item icons referenced by the generated map. No database, clock state or secrets are copied. Rerun it whenever data changes. Do not deploy the entire bot repository as a public directory.

- **GitHub Pages:** in Settings → Pages, choose **Deploy from a branch** and select `main` and `/docs`. For an artifact deployment, use a Pages Actions workflow to build and upload `dist/`.
- **Cloudflare Pages:** connect the repository, select no framework, use build command `python3 docs/build.py` and output directory `dist`. Alternatively upload the generated `dist/` directory through Pages Direct Upload. No functions or paid services are required.

Tests: `node --test docs/tests/*.test.js` (Node 18+). The static site itself requires no Node installation.

## Public JSON contract

Keep files UTF-8 JSON. Web loot tables belong in `docs/data/loot_tables.json`. The copy script reads public files only from `docs/data/`. It maintains the deployment manifest. Invalid/missing datasets fall back independently. Source labels show which ones are samples. The bot importer produces the names schema below; transfer its output explicitly when updating the web roster. The web modules are Loot & Skinning, Applications, Stalker Roster, and Item viewer.

`npc_names.json`: all twelve canonical faction keys are required. Each value needs nonempty `first` and `last` string arrays, or a nonempty `monikers` string array. First/last pairs take precedence; moniker-only factions generate callsigns. Names are up to 150 characters per component. Optional `groups` contain compatible first/last pools; the roster selects a group before generating a name, preserving rank/title pairings.

```json
{"factions":{"loner":{"first":["Yuri"],"last":["Volkov"],"monikers":["Rust"]},"bandit":{"monikers":["Shiv"]},"duty":{"monikers":["Bastion"]},"freedom":{"monikers":["Haze"]},"military":{"monikers":["Falcon"]},"merc":{"monikers":["Rook"]},"clear_sky":{"monikers":["Reed"]},"ecologists":{"monikers":["Geiger"]},"monolith":{"monikers":["Pilgrim"]},"renegade":{"monikers":["Splinter"]},"sin":{"monikers":["Ash"]},"unisg":{"monikers":["Echo"]}}}
```

`docs/data/loot_tables.json` uses `sources` (`stash`, `corpse`, `mutant`) and seven item arrays: `junk`, `tool`, `money`, `parts`, `medical`, `mutant_parts`, `mutant_meat`. Each search rolls the source’s inclusive `roll_count`, selects a category using `category_weights`, then selects an item by its relative `weight`, with replacement. `rarity` is displayed as a readable badge and can also adjust item weights through the selected rank and tier modifiers. Optional inclusive `amount.min`–`amount.max` controls stack quantities, including ruble coins/notes. Quantities count the named units (for example, 3 × 10 Ruble note); `weight_kg` is per unit and is multiplied by quantity for the haul weight.

Mutant species are read from the `mutant_parts` and `mutant_meat` arrays, sorted, and offered alongside All Mutants. A selected species filters candidates before weighted selection. Categories without matching items are excluded before the category roll. The default mutant weights are 75 for parts and 25 for meat, with one or two draws per search. Meat tier, preparation and radiation details appear in the recovery report and copied text. Corpse faction increases the matching patch weight eightfold without excluding other items. Corpse rank and tier combine their category and rarity multipliers and add their roll bonuses; stash tiers apply their own modifiers. Higher selections favor useful categories and rarer items, including higher-denomination money. Missing or invalid modifier fields use neutral defaults. The tables contain no harvest DC or region filters. Item `note` and `tag` appear in the report and Discord copy text. Repeated item IDs aggregate within each report.

The Item viewer uses the same seven arrays. Item entries can also include `description`, `cost`, `stats`, `buffs`, and `debuffs`. These fields accept text, numbers, lists, or objects with named values.

After editing JSON or JS modules, run `python docs/build_offline.py` to regenerate `loot-fallback.js` and `offline-app.js`. `python docs/build.py` also regenerates these before packaging. HTTP uses the source ES modules; `file://` uses the same modules combined into a classic script. The legacy loot engine and its regression fixture are kept in this checkout. The former root item catalog is preserved in `archive/legacy-items.json` outside the published site.

## Export bot settings

In **Settings**, download `bot_config.json` and manually place it beside `bot.py` on the StalkerBot host.

## Trader sync

In **Settings → Trader Sync**, enter the StalkerBot base URL or full endpoint (for example `https://example.com/api/traders`) and its GM key if required, then save. The URL and key are stored in this browser only. Sync requires an HTTPS URL that reaches the endpoint without redirects. The tracker loads shared stock on opening and refreshes every 15 seconds while active. Its header reports synchronization, offline, and authentication status. Without a URL, stock stays local. If a configured server is unreachable or rejects the key, edits stay in local storage and are queued for that endpoint until synchronization succeeds. Revision conflicts are retried against the latest server state. Edits made while no URL is configured are local and are not automatically uploaded when a URL is later added.

## Session behavior

Generated drops and unpinned NPCs are temporary. Only the last 100 dice/check entries and up to 50 pinned NPCs are saved in this browser's localStorage, with separate versioned keys. Trader stock can optionally synchronize with StalkerBot as described below. Storage failures leave the session usable and show a notice. Clear Log deletes only roll history; contacts have individual Remove buttons. Clipboard buttons use the browser clipboard API with a manual fallback.

The bezel PWR light glows continuously. The footer link light pulses dimly in standby. NET and header signal lights flicker for 220 ms on actions. Reduced-motion preferences replace pulsing/flicker with steady light changes. These are local UI indicators, not network connectivity measurements. The header SFX toggle defaults on and saves its preference separately in `stalkerweb.sfx.v1`. Quiet relay chirps, mechanical clicks and generation rattles use native Web Audio synthesis with no downloaded audio. Audio unlocks on a pointer or keyboard gesture; muting or leaving the page stops pending sounds. Browsers without audio or storage remain usable.

The bezel's **INFO** button opens system information and the repository changelog. The PDA Radio skips unavailable playlist items and stops after a full consecutive pass of failures. A direct-audio preset in `docs/data/radio_stations.json` can include a `tracks` array of additional HTTPS audio URLs after its primary `url`.

Dice supports `NdX±M` (1–100 dice, 2–100000 sides, combined modifier ±10000). Skill checks use d20 + modifier ≥ DC. Armor checks reproduce only the PEN − BR classification: ≥0 full (100%), −1…−15 partial (50%), −16…−30 deflect (15%), below −30 ricochet (0%). These percentages precede any plate effects resolved by the GM.


Applications opens to a grid of tools. Trader Stock Tracker links Encyclopedia characters to inventories drawn from the Item Viewer. Add a trader and use Manage Stock to choose items and set default quantities; current stock and setups are stored in this browser. Restore defaults resets the selected trader to their configured quantities. Item names open Item Viewer details, and each trader links to their character dossier. Existing Barkeep stock is carried over. Open a tile to use its form and the shared roll history, then use **Back to Apps** to switch tools. Forms and history scroll inside the fixed viewport PDA. On mobile the active app appears above history.

Artifact hunting and randomized encounters use explicit web field rules (shown on each form), not imported bot tables. An artifact sweep rolls d20 + detector modifier: meet the selected tier DC (10/15/20, or custom) to detect; meet DC + 5 for safe extraction. Detection without that margin leaves extraction unsafe. An encounter check rolls d20 + threat modifier against the location DC (sheltered 18, open Zone 14, hostile 10): below DC is quiet, meeting DC finds a nearby contact, DC + 5 brings hostile contact. Positive threat modifiers increase danger; vigilance/concealment bonuses are entered as negative modifiers.

## Encyclopedia archive

Edit `docs/data/encyclopedia.json` to add category names to `categories` and dossiers to `entries`. Each entry needs a unique `id`, a matching `category`, `title`, `subtitle`, `summary`, an array of paragraph strings in `body`, and an array of `tags`. Optionally place an image in `docs/assets/encyclopedia/` and set `image` to a path relative to `docs/`, such as `assets/encyclopedia/barkeep.webp`. Omit it or use an empty string for a text-only dossier; a missing image displays an unavailable notice in the frame. Run `python docs/build_offline.py` after changes so the local-file version includes the new data.

## Character generator

The Stalker Roster uses all 25 jobs from *Stalker RP Stalker Jobs.md*. Edit `docs/data/stalker_jobs.json` to update a job title or description. Each faction favors two categories, and every job can appear in a roll.

`docs/data/stalker_portraits.json` indexes a selection of 74 Outfit Portraits 3D renders across all twelve factions, including 33 model IDs matched to Dux's Innumerable Character Kit. The PNGs in `docs/assets/portraits/3d/` were cropped using the pack's player and NPC texture descriptors. Each index entry carries its source model ID, a readable kit label, and a path relative to `docs/`. To update public job or portrait data, regenerate the local-file bundle with `python docs/build_offline.py`.

Lock **Outfit & Portrait** to keep the kit and its faction together on a reroll. **Copy Dossier** copies the profile as plain text. Pinned dossiers live in the same browser scratchpad as earlier pinned contacts.
