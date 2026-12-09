# Changelog

All notable changes to StalkerBot and StalkerWeb are documented here, following
the Keep a Changelog categories: Added, Changed, Removed, and Fixed.

Historical entries use dated milestones, newest first; milestones on the same date follow commit order.
Dates follow the repository's Asia/Manila calendar. Add future changes under
Unreleased, then move them into a dated release or milestone when delivered.

## [Unreleased]

### Fixed

- Repaired invalid catalog JSON and regenerated the bundled Item Viewer data so recent armor edits appear. Psy helmets now display under Quest Items, and the viewer identifies a fallback catalog when live data fails to load.

## [1.0.0] - 2026-12-09

### Changed

- PDA Radio stores custom channels, playback progress and preferences separately for each GM and Standard mode. The current Worker has no radio persistence, so channels remain local to the browser.
- Updated the requested armor names, factions and sheet matches, retaining distinct Duty variants and moving matched PNB stats to its game item.

- Updated the default GM roster and merged new default names into existing browser registries without overwriting custom entries.

- TSM uses the Wispbyte trader proxy and revision-aware debounced sync after GM upload-key verification; offline and conflicting edits remain in local storage. The proxy source requires deployment and its upstream HTTP connection is unencrypted.

- Item Viewer separates Magazines from Ammo and displays 109 unambiguous magazine prices from Anomaly Magazines Redux; two conflicting source prices remain unassigned.

- Added per-stash multiple-toolkit and multiple-weapon settings, higher-tier item stacks, and stronger Tier 3 rarity weights. Recovery rows now open Item Viewer details.
- Moved Binoculars to Tools, filled additional weapon bloc badges, and activated the indexed DeadEnvoy backpack icons in the catalog and packaged build.
- Filled three missing tool icons from Crepis and indexed DeadEnvoy backpack alternatives, subsequently activated in the catalog.
- Backfilled weapon bloc badges and added Armor and Weapon Attachments category selectors in Item Viewer.
- Item Viewer shows sourced compatible part icons in weapon details and uses Anomaly display names for numbered weapon parts.
- Added Crepis armor and headgear icons and sourced descriptions for 28 previously unmatched armor entries; clarified the Black Slug and .300 Magnum catalog descriptions.
- Added 39 base-atlas armor icons and 875 sourced item descriptions where records had none; unmatched records are listed in `ITEM_ASSET_AUDIT.md`.
- PDA clicks, tab cues and Echo detection use attributed Classic SFX samples with synthesized fallbacks.
- Cleaned Item Viewer food, document, mapkit and medical pack display names. Numbered anomaly maps retain neutral labels where their regions are unknown.
- Item Viewer adds category selectors and a ready Junk Artifact tag style.
- Renamed Trader Stock Tracker to **Trader Stock Manager (TSM)**. GMs can save a
  filename-safe username and export signed, timestamped JSON snapshots; a
  configurable snapshot service supports upload, latest download and update
  status while keeping the GitHub write token on the server.
- Refreshed the Item Viewer with compact sorting, faction and weapon-bloc tags,
  and higher-contrast Unique and Legendary rarity styles. The 106 previously
  removed no-stat armor entries and their original icons were restored; three
  Renegade armors were subsequently purged. The 103 remaining restored IDs
  are recorded in `removed-armor-items.txt` for audit.
- Reorganized the Applications launcher and Encyclopedia: the archive opens
  on specific categories and shares artifact descriptions with the Item Viewer.
  Application documentation now covers the available PDA utilities.
- APS can load numeric armor ratings from the Item Viewer; weapon PEN remains
  manual when the catalog has no value. AHS recovery results no longer roll or
  display artifact durability.
- Removed 110 non-base weapon variants (camouflage, faction, custom, old/new,
  and alternate variants) from the catalog and icon map, keeping base weapons
  intact and recording removed IDs in `purged-items.txt`.
- Deduplicated multi-part Letter documents (`1 of 2`, `1 of 3`, etc.) to a
  single entry per letter with part suffixes stripped from titles and IDs.
- Restored tiered armor rarities (`common`, `uncommon`, `rare`, `very_rare`,
  `legendary`) in `loot_tables.json` based on `armor_tier` instead of defaulting
  all armors to `rare`.
- PDA Radio now includes a user-music grid, segmented volume controls, symbolic
  transport buttons, and loop/shuffle modes where the player integration supports
  them. Spotify playback modes remain controlled in its embedded player.
- Settings has segmented interface-sound volume controls and independently
  saved click, tab and startup-chime preferences alongside the master SFX mute.
- StalkerWeb builds and runs from its own repository with its web data, tests and icon tools.
- The PDA Radio Signal Feed now has an animated CRT interference filter with a
  rolling sync bar, scanlines, brief tearing, and tinted edges. The Zone
  interference switch turns the filter on or off without blocking player controls.
- Five signal bars beside the PDA Radio status animate during unmuted playback
  and settle when the source pauses, stops, or drops offline. The bezel's PWR LED
  now has a soft green bloom alongside the NET activity light.

### Added

- Added a two-step local GM view gate, Standard navigation and settings restrictions, and browser-local GM registry management. This is a convenience control only; public site code and data remain accessible and the snapshot Worker retains separate authentication.

- Imported 69 Anomaly characters from PDA dossiers and gameplay profiles and added source entries to 8 existing curated characters, with 57 extracted portrait crops. The extraction audit records unresolved and ambiguous profiles.

- An iTheon-inspired **PDA Taskboard** with nearby
  generated GM prompts, assignable rows and same-category task cycling.
  Monolith operatives are excluded as issuers.
- A configurable snapshot Worker with separate GM upload authentication and
  server-side GitHub credentials. Deployment, secrets, and live GitHub verification
  are still required; see `worker/README.md`.
- This repository-wide changelog and a link from the root README.
- An INFO button on the PDA bezel opens system information and this changelog.

### Removed

- Removed 13 redundant bracketed Money catalog entries and their icon mappings; ruble denominations remain available.
- The early Artefact Melting prototype is isolated on `feat/artefact-melting-prototype`.
- Actor Backpack, Monolith, Monolith Shard and Cased Death Lamp were removed from item pools.
- Sin, UNISG and Renegades from active faction and item pools, and 20 named or unique
  single-instance weapons from the Item Viewer and its loot/index data; the
  affected IDs are recorded in `purged-items.txt`. Removed the Grizzly detector,
  Very Worn ammo entries, Lead Box Closed, and Weather Radar from the specified
  pools, and moved the specified mutant meats and bolts to Food and Tools.

### Fixed

- CS-3c Body Armor now reuses the CS-3a icon.
- Skat-9M Armored Suit now reuses the Skat-9 suit icon.
- Corrected the Echo, Bear, Veles and Svarog detector catalog display names.
- Radio ten-second transport icons now align without overlapping labels.
- Dead-stalker searches with a selected faction include its patch and can be
  limited to one weapon per body. Bonus magazines use verified weapon defaults from the local Magazines
  Redux data; unmapped weapons do not receive an unrelated random magazine.
- The bezel's green PWR bloom stays lit in standby.
- PDA Radio skips unavailable YouTube, SoundCloud, and direct-audio playlist
  tracks, shows an on-screen notice, and stops when a full pass fails.

Mutant spawn weighting, North/South threat DCs and rare spawns; expanded
Encyclopedia locations; and Weapon Parts Overhaul ID/compatibility work remain
deferred. See `AGENT_HANDOFF.md` for current verification and setup details.

## 2026-12-05 — Loot modifiers and category badges

### Added

- Category badges in recovery cards and copied reports distinguish Junk, Tool,
  Money, Parts, Medical, and Mutant Parts.
- Stash Tier selectors for Basic Cache, Standard Stash, and High-Value / Secure
  searches; Dead Stalker Faction, Rank, and Loot Tier selectors for corpse loot.
- Data-driven stash and corpse modifiers in `docs/data/loot_tables.json`, with
  regression and browser smoke coverage for the new controls.

### Fixed

- Rank and tier now affect draw counts, category weights, and rarity weights.
  Higher selections favor useful supplies and rarer items, including larger
  ruble denominations; missing or invalid modifier fields use neutral defaults.
- Corpse faction now increases the matching faction patch's selection weight
  eightfold. Loot faction choices omit UNISG, which has no matching patch in
  these tables, and use readable Mercenary and Ecologist labels.
- Selected search modifiers appear in recovery headings and copied output, and
  the generated offline app includes the same behavior as the HTTP app.

## 2026-12-05 — Full web loot tables and offline support

### Added

- `docs/data/loot_tables.json` with **193 items**: 104 Junk, 19 Tool, 7 Money,
  7 Parts, 15 Medical, and 41 Mutant Parts, spanning stash, corpse, and mutant
  sources.
- A category-based loot engine in `docs/loot.js`: weighted category and item
  selection, stack quantities, repeated-item aggregation, rarity labels,
  per-item weight, total haul weight, and item notes/tags in reports.
- Mutant species skinning filters generated from the dataset, including an
  All Mutants option; species filtering happens before item selection.
- `docs/bootstrap.js`, `docs/build_offline.py`, and generated
  `docs/offline-app.js` / `docs/loot-fallback.js` for opening `docs/index.html`
  directly with `file://`, using the full bundled loot tables and sample roster
  names. HTTP deployments retain ES modules and imported roster data.
- Loot validation, deterministic engine tests, and browser smoke scenarios for
  HTTP and direct-file operation.

### Changed

- Web loot loads the dedicated public table with a bundled fallback. The build
  regenerates offline assets before packaging; the legacy pool engine remains
  available for older datasets and regression tests.
- Category-based searches hide legacy harvest-DC and region controls that their
  schema does not use.

## 2026-12-05 — Reactive PDA lights and sound

### Added

- Reactive bezel LEDs through `docs/pda-feedback.js`: visible, focused pages
  glow online, inactive pages enter standby, and interactions trigger a brief
  activity flicker. Reduced-motion preferences use steady light changes.
- Procedural Web Audio API effects through `PdaAudio` in `docs/pda-audio.js`,
  including relay chirps, clicks, and generation rattles, with a bezel/header
  SFX mute toggle and a saved browser preference.
- Audio tests covering gesture-based activation, muting, and unavailable audio
  or storage. Muting or leaving the page stops pending sounds.

## 2026-12-05 — Fixed-height PDA and unified Roll System

### Added

- A **Roll System** dropdown with Standard Dice & Skill Check, Armor &
  Penetration System, Artifact Hunting System, and Randomized Encounter System.
- Artifact sweeps using d20 plus detector modifier against a tier/custom DC,
  with safe extraction at DC + 5; encounter checks using d20 plus threat
  modifier against location DCs, with quiet, nearby, and hostile outcomes.

### Changed

- Locked the handheld PDA to the viewport height with no outer page scrolling
  across Loot & skinning, Dice & checks, and Stalker roster. Forms, recovery
  reports, contacts, and history scroll inside their panels.
- Replaced stacked dice forms with one selected system, a shared latest result,
  and shared saved history; mobile places the active system above history.
- Presented the existing penetration calculator as the **Armor & Penetration
  System (APS)**, comparing Effective PEN with Effective BR: full penetration
  at a difference of 0 or greater (100% damage), partial penetration/spalling
  from −1 to −15 (50%), deflection/blunt trauma from −16 to −30 (15%), and
  ricochet below −30 (0%). Plate effects remain for the GM to resolve.

## 2026-12-05 — Minute-level Zone clock and faster chatter

### Added

- Persistent last-successful-NPC-activity tracking and `PDA_IDLE_MINUTES`
  (default 10) to gate the automatic +1 RP hour bump.
- Centralized pacing configuration in `pacing.py`: independent dispatches wait
  **10–300 seconds** by default, and chained replies wait **2–4 seconds**.
  Environment overrides are validated as positive, finite min/max pairs.

### Changed

- Moved from hour-oriented dispatch progression to minute-level `HH:MM` time:
  live chatter advances one RP minute per elapsed real minute, retaining
  sub-minute remainders and carrying through midnight into the next day.
- A scheduled +1 hour bump occurs only after at least the configured inactivity
  window. The idle bump resets the minute anchor to avoid counting the same
  elapsed gap twice; only successful delivery refreshes activity.
- Dispatch scheduling waits once at startup and again after each completed
  dispatch/conversation, so long chains do not accumulate catch-up starters.
- README examples distinguish configurable dispatch limits from the 300-second
  default maximum; a 1,200-second maximum is an optional example override.

### Removed

- The old `CLOCK_TEST_MINUTES` scheduler override; dispatch min/max settings
  now control pacing.

### Fixed

- Refreshed timestamps before each delivery attempt and webhook fallback;
  serialized conversations and idle decisions prevent hour jumps within chains.
- Existing clock state migrates without resetting RP time. Restarting preserves
  activity age without adding offline minutes; pause/resume and time corrections
  reset the elapsed-minute anchor.
- Preserved discord.py rate-limit handling and added up to three send attempts
  for surfaced HTTP 429 / `RateLimited` errors, respecting `Retry-After` or
  `retry_after`. Exhausted webhook rate limits defer delivery without bypassing
  the limit through the bot channel; exhausted sends abort remaining replies.

## 2026-12-05 — Compact faction-styled radio cards

### Added

- `factions.py` as the central mapping for faction labels, aliases, accent
  colors, and patch filenames, plus 11 `.webp` faction patches in
  `assets/patches/`.
- Optional public patch hosting through `PDA_PATCH_BASE_URL`, with text-only
  fallback for missing assets, invalid URLs, or factions without supplied patches.

### Changed

- Redesigned standalone dispatches, chained replies, and time corrections as
  compact `[HH:MM] - Stalker Name, Faction` author rows with dialogue beneath,
  faction color accents, and optional small patch icons.

### Removed

- Repeated Day / Daylight metadata, titles, footers, fields, and large thumbnails
  from NPC cards, improving readability across multi-turn conversations.

## 2026-12-05 — Imported NPC names and multi-turn PDA chatter

### Added

- A repeatable, dependency-free XML/Lua importer in
  `scripts/build_pda_data.py` for S.T.A.L.K.E.R. Anomaly and Ultimate Dialogue
  Expansion reference datasets, including nested `gamedata` discovery,
  legacy-encoding recovery, and malformed-record handling without executing Lua.
- Structured `data/npc_names.json`, `data/pda_chatter.json`, and
  `data/pda_import_report.json`; imported names are mirrored to
  `docs/data/npc_names.json` for the web roster.
- Twelve faction name pools with compatible title/rank subgroups. The checked-in
  import contains 1,622 standalone dispatches and 947 conversations, including
  alternating-speaker and ordered group-response flows.
- Conversation planning with persistent speakers, source metadata, name-token
  substitution, serialized delivery, and chain abortion on failed delivery.

### Changed

- Bot pool loading prefers root `data/`, then `docs/data/`, then built-in
  fallbacks. Autonomous chatter excludes unresolved placeholders and
  game-state-dependent dialogue.
- The web roster uses imported faction names while preserving compatible
  first/last-name subgroups.

### Removed

- StalkerWeb's Messages tab, browser newsfeed simulation, and sample chatter,
  leaving the three tabletop tabs and reserving ambient broadcasts for Discord.

## 2026-12-05 — StalkerWeb launch and architecture split

### Added

- **StalkerWeb**, a browser-only handheld PDA companion, initially in `web/`
  and then moved to `docs/` for GitHub Pages. Vanilla HTML, CSS, and JavaScript
  provide loot/skinning, dice and skill checks, penetration calculations, and
  faction-based NPC generation without a backend or Discord connection.
- Local browser roll history (up to 100 entries), pinned roster contacts (up to
  50), clipboard reports, sample-data fallbacks, public JSON contracts, engine
  tests, and an optional `docs/build.py` static packaging step that copies only
  allowlisted public datasets.
- A lightweight bot `newsfeed.py`, automated `#pda-newsfeed` chatter, optional
  webhook posting with generated stalker usernames and channel fallback, and
  the private `/zonetime` status command.

### Changed

- Split interactive GM/player utilities into StalkerWeb and atmospheric campaign
  timekeeping / automated dispatches into **StalkerBot**, a Python Discord daemon
  documented for Wispbyte or equivalent hosting. `bot.py` loads only the clock
  cog, and guild command synchronization replaces the legacy command list.
- Consolidated browser combat math around PEN − BR outcome classification from
  the former bot engine; the web calculator does not reproduce the full attack,
  durability, and inventory workflow.
- Browser time shows live Europe/Kyiv time independently of the bot's persistent
  campaign clock; the applications do not synchronize clocks.

### Removed

- Bot combat/attack, item lookup, loot/skinning, character/inventory, and
  visibility-settings commands, along with `cogs/combat.py`, `cogs/loot.py`,
  `cogs/settings.py`, `combat.py`, `loot.py`, and `database.py`.
- SQLite from the running daemon and the obsolete `STALKERBOT_DB_PATH` setting.
  Existing local databases remain untouched for archival use.
- The superseded `web/` directory after its contents moved to `docs/`.

## 2026-12-04 — Dynamic bot loot and shared PDA responses

### Added

- A SQLite-backed dynamic looting system with JSON-seeded weighted pools,
  container and dead-stalker searches, mutant harvesting checks, and loot
  modifiers for faction, rank, region, and tier.
- Character registration/selection, skinning modifiers, and persistent
  inventories, plus loot and command regression tests.
- Shared PDA-styled command embeds and errors in `pda.py`, per-user public/private
  visibility preferences, and the `/settings visibility` command.
- Ignore rules for secrets, generated/runtime files, and local databases.

### Changed

- Clock and combat responses adopted shared PDA formatting and visibility
  handling. Runtime clock state was removed from version control.

## 2026-12-02 — Initial Discord bot and tabletop engine

### Added

- Python Discord bot startup with dotenv configuration, guild-scoped slash
  command synchronization, and clock/combat cogs.
- Persistent Zone day/time, atmospheric newsfeed dispatches, and GM commands
  `/setchannel`, `/settime`, `/advancetime`, and `/pausetime`, initially using
  randomized 2–4 real-hour scheduling.
- A combat engine and `/attack` workflow covering accuracy, dice damage,
  effective armor resistance, penetration/spalling outcomes, plate effects,
  armor wear, and item autocomplete; `/checkitem` exposed the item catalog.
- Initial weapon, ammunition, armor, and plate data, dependency declarations,
  and setup documentation.
