# Item asset and description audit

## Magazine prices (2026-12-09)

Scanned all `.ltx` files in the supplied Anomaly Magazines Redux addon. All 111 catalog magazine IDs match source sections; 109 had a single consistent cost and were imported into `economy_price`. No catalog or priced source magazine was unmatched. `scripts/import_magazine_prices.py` reproduces the import and preserves positive existing prices.

Two source sections have conflicting costs and remain unpriced pending a choice of configuration: `mag_ak_5.56x45_modern` (1215 in `items/weapons/magazines2`, 1125 in `icon_override/magazines2`) and `mag_ak_7.62x39_modern` (1215 and 1465 respectively). Both files define full sections, so the active override cannot be established from these files alone.

Base sources: `C:/ANOMALY/db/configs/configs.db0` and `C:/ANOMALY/db/textures/textures_ui.db0`, unpacked with the game converter; English string tables and loose MO2 configs/string tables were also scanned. Inventory grid cells use 50 pixels. Matches use exact game sections or unique English outfit names. The prior headgear mappings below were replaced by Crepis versions where noted; other valid icons and all custom descriptions were retained.

## Prior base armor icon mappings

- `sheet_armor_7` (Firearm Enthusiast's Jacket) → `novice_outfit_camo`
- `sheet_armor_18` (Mercenary LC-S Suit) → `merc_scout_outfit`
- `sheet_armor_19` (Mercenary LC-F Suit) → `merc_fighter_outfit`
- `sheet_armor_21` (Fenced LC Suit) → `banditmerc_outfit`
- `sheet_armor_28` ("Voyager" Stalker Suit) → `travel_outfit`
- `sheet_armor_34` (SSP-99M Suit) → `ecolog_outfit_green`
- `sheet_armor_36` (Wind Of Freedom) → `svoboda_light_outfit`
- `sheet_armor_41` (Keeper of Freedom) → `nbc_freedom_outfit`
- `sheet_armor_43` ("Sunset" Tactical Suit) → `bandit_sun_outfit`
- `sheet_armor_46` (Sentinel Of Freedom) → `svoboda_heavy_outfit_2`
- `sheet_armor_48` ("Twilight" Tactical Suit) → `merc_sun_outfit`
- `sheet_armor_51` (Watchman Of Freedom) → `svoboda_scientific_outfit`
- `sheet_armor_52` (Guardian Of Freedom) → `svoboda_heavy_outfit`
- `sheet_armor_60` (Looted SEVA Suit) → `bandit_scientific_outfit`
- `sheet_armor_62` (Mercenary LCz Suit) → `merc_sunset_outfit`
- `sheet_armor_67` (CS-4a SEVA Suit) → `cs_scientific_outfit`
- `sheet_armor_68` (CS-4a Pathfinder) → `cs_scientific_outfit_good`
- `sheet_armor_71` (PS5-M Universal Protection) → `dolg_outfit`
- `sheet_armor_72` (ISRIT Guard Jumpsuit) → `ecolog_guard_outfit`
- `sheet_armor_73` (Mercenary LC Suit) → `merc_outfit`
- `sheet_armor_77` (PS5-9Md Scientific Guard Suit) → `dolg_scientific_red_outfit`
- `sheet_armor_78` (PS6-V Warrior Suit) → `dolg_voin_outfit`
- `sheet_armor_81` (Mercenary Pathfinder) → `merc_combat_scientific_outfit`
- `sheet_armor_83` (PS5-9Md Pathfinder) → `dolg_scientific_wood_outfit`
- `sheet_armor_87` (Hybrid Armoured Suit) → `hybrid_outfit`
- `sheet_armor_88` (IBAz Universal Protection) → `light_dolg_outfit`
- `sheet_armor_89` (Mercenary IBAz Suit) → `light_merc_outfit`
- `sheet_armor_91` (Defender of Freedom) → `light_freedom_outfit`
- `sheet_armor_92` (Military Stalker IBAz Suit) → `light_voen_outfit`
- `sheet_armor_95` (Exoskeleton) → `exo_outfit`
- `sheet_armor_121` (Bandana) → `helm_bandana`
- `sheet_armor_122` (Cloth Mask) → `helm_cloth_mask`
- `sheet_armor_123` (Balaclava) → `helm_rp_bala`
- `sheet_armor_127` (M40 Gas Mask) → `helm_m40`
- `sheet_armor_128` (M50z Gas Mask) → `helm_m50`
- `sheet_armor_129` (SSP-99 Screen Helmet) → `helm_protective`
- `sheet_armor_136` (Sphere M12 Helmet) → `helm_battle`
- `sheet_armor_137` (Sphere-08 Helmet) → `helm_tactic`
- `sheet_armor_138` (Exohelm) → `helm_exo`

## Crepis armor and headgear mappings

CR3PIS ICONS 3.0.6, by Crepis; vanilla equipment atlas, with coordinates indexed in `docs/data/crepis_armor_index.json` (50-pixel cells). Name matches include obvious spelling variants and model abbreviations. Crepis permits reuse with credit in its README. Existing custom icons remain unchanged; the nine earlier generated base headgear icons were deliberately replaced.

- `sheet_armor_14` (CS-1) → `cs_light_novice_outfit`; grid 116, 0, 2 × 3
- `sheet_armor_15` (CS-2a) → `cs_light_outfit`; grid 92, 24, 2 × 3
- `sheet_armor_44` (CS-2b Body Armor) → `cs_stalker_outfit`; grid 88, 12, 2 × 3
- `sheet_armor_50` (CS-3a Body Armor) → `cs_medium_outfit`; grid 92, 27, 2 × 3
- `sheet_armor_35` (CS-3c Body Armor) → reused the CS-3a `cs_medium_outfit` icon; grid 92, 27, 2 × 3, as requested.
- `sheet_armor_54` (Mercnary STS-W Suit) → `merc_wolven_outfit`; grid 90, 12, 2 × 3
- `sheet_armor_59` (Patchwork Closed Cycle Suit) → `bandit_scientific_dark_outfit`; grid 108, 27, 2 × 3
- `sheet_armor_61` (Monolith Patchwork Suit) → `monolith_scientific_light_outfit`; grid 108, 30, 2 × 3
- `sheet_armor_63` (Mercenary LTS-J Suit) → `merc_jackal_outfit`; grid 92, 6, 2 × 3
- `sheet_armor_64` (Mercenary MTS-C Suit) → `merc_coyote_outfit`; grid 92, 9, 2 × 3
- `sheet_armor_65` (Fenced PS5-M Uni. Protection) → `bandit_ps5_outfit`; grid 94, 12, 2 × 3
- `sheet_armor_69` (Deserter's B-5M Suit) → `specops_bandit_outfit`; grid 96, 11, 2 × 3
- `sheet_armor_74` (Mercenary SEVA Body Armor) → `merc_scientific_armored_outfit`; grid 108, 39, 2 × 3
- `sheet_armor_76` (PS5-9Md Universal Science Suit) → `dolg_scientific_outfit`; grid 108, 6, 2 × 3
- `sheet_armor_79` (Berill-5M Armored Suit) → `specops_outfit`; grid 96, 2, 2 × 3
- `sheet_armor_80` (Mercenary B-5M Suit) → `specops_merc_outfit`; grid 96, 14, 2 × 3
- `sheet_armor_82` (PS5-B Battle Armor) → `specops_dolg_outfit`; grid 96, 5, 2 × 3
- `sheet_armor_86` (Interceptor Body Armor) → `light_loner_outfit`; grid 98, 9, 2 × 3
- `sheet_armor_93` (Mercenary STS-N Suit) → `merc_nighthunter_outfit`; grid 90, 15, 2 × 3
- `sheet_armor_96` (Skat-9 Armored Suit) → `military_outfit`; grid 102, 0, 2 × 3
- `sheet_armor_107` (Skat-9M Armored Suit) → reused the Skat-9 `military_outfit` icon; grid 102, 0, 2 × 3, as requested.
- `sheet_armor_106` (Warrior of Freedom [Exo]) → `svoboda_exolight_outfit`; grid 110, 3, 2 × 3
- `sheet_armor_121` (Bandana) → `helm_bandana`; grid 80, 4, 2 × 2
- `sheet_armor_122` (Cloth Mask) → `helm_cloth_mask`; grid 80, 0, 2 × 2
- `sheet_armor_123` (Balaclava) → `helm_rp_bala`; grid 80, 2, 2 × 2
- `sheet_armor_124` (Respirator Half Mask) → `helm_resp`; grid 78, 0, 2 × 2
- `sheet_armor_125` (RPBF Gas Mask Kit) → `helm_respirator`; grid 78, 2, 2 × 2
- `sheet_armor_126` (GP-5 Gas Mas) → `helm_respirator_gp5`; grid 78, 6, 2 × 2
- `sheet_armor_127` (M40 Gas Mask) → `helm_m40`; grid 78, 8, 2 × 2
- `sheet_armor_128` (M50z Gas Mask) → `helm_m50`; grid 78, 14, 2 × 2
- `sheet_armor_129` (SSP-99 Screen Helmet) → `helm_protective`; grid 78, 10, 2 × 2
- `sheet_armor_130` (Surplus Steel Helmets) → `helm_hardhat`; grid 80, 8, 2 × 2
- `sheet_armor_131` (Gasmask PPM-88) → `helm_ppm88`; grid 78, 12, 2 × 2
- `sheet_armor_132` (GP-10z Mental Fortification Mask) → `helm_ranger`; grid 78, 16, 2 × 2
- `sheet_armor_134` (ACH-7 Headgear) → `helm_ach7`; grid 80, 6, 2 × 2
- `sheet_armor_135` (ACH-7EX Headgear) → `helm_ach7ex`; grid 80, 16, 2 × 2
- `sheet_armor_136` (Sphere M12 Helmet) → `helm_battle`; grid 80, 12, 2 × 2
- `sheet_armor_137` (Sphere-08 Helmet) → `helm_tactic`; grid 80, 10, 2 × 2
- `sheet_armor_138` (Exohelm) → `helm_exo`; grid 80, 18, 2 × 2

## Armor without a valid catalog icon

- `sheet_armor_13` — [MLT] Leather Jacket
- `sheet_armor_40` — PS5-NBC Enrionmental Protection
- `sheet_armor_90` — PSZ-5M Veteran Body Armor
- `sheet_armor_97` — PNB Heavy Hunting Armor
- `sheet_armor_98` — PNB Raid Outfit
- `sheet_armor_103` — PSZ-9d Command Armor
- `sheet_armor_104` — PSZ-7p Improvised Armor
- `sheet_armor_105` — PNB Woodland Heavy Armor [Exo]
- `sheet_armor_110` — PSZ-7p Improvised Raid Armor
- `sheet_armor_112` — PNB Exoskeleton
- `sheet_armor_114` — Warden of Freedom [ Exo]
- `sheet_armor_115` — Juggernaut of Freedom [Nosorog]
- `sheet_armor_133` — Modern Ballistic Helmet

## Records without a description

Lists reflect the source pools in `loot_tables.json`; artifact-guide records in `artifacts.json` may supply additional descriptions at runtime. Missing entries were not filled by guessing.

- `items.junk` (99): `itm_ball_peen_hammer`, `itm_leather_boots`, `itm_broken_detector`, `itm_deck_of_cards`, `itm_field_cutlery`, `itm_duct_tape`, `itm_empty_syringe`, `itm_broken_flashlight`, `itm_leather_gloves`, `itm_leather_belt`, `itm_industrial_grease`, `itm_hand_watch`, `itm_old_headlamp`, `itm_plastic_jar`, `itm_jewelry_box`, `itm_book`, `itm_telescopic_mirror`, `itm_acoustics_analyzer`, `itm_acoustics_sensor`, `itm_lada_alternator`, `itm_lada_radiator`, `itm_anomaly_sensor`, `itm_broken_pda`, `itm_bug_spray`, `itm_scientific_calculator`, `itm_car_battery`, `itm_soviet_control_panel`, `itm_copper_pipe`, `itm_chain_cross`, `itm_gold_chain`, `itm_gold_ring`, `itm_gold_tooth`, `itm_silver_chain`, `itm_silver_ring`, `itm_earbuds`, `itm_rop30_flare`, `itm_flash_drive_sensitive`, `itm_moskvich_fuel_pump`, `itm_geiger_scientific`, `itm_broken_glasses`, `itm_wool_gloves`, `itm_hammer`, `itm_keys`, `itm_latex_gloves`, `itm_motorola_razr_v3`, `itm_nokia_3310`, `itm_samsung_sgh_x495`, `itm_siemens_a35`, `itm_paper_note`, `itm_oscillation_sensor`, `itm_scientist_pda`, `itm_psy_emission_analyzer`, `itm_sandpaper`, `itm_wool_scarf`, `itm_screwdriver`, `itm_pliers`, `itm_old_rifle_sling`, `itm_pair_of_socks`, `itm_soviet_dosimeter`, `itm_sparkplug`, `itm_steel_bearing`, `itm_microwave_transformer`, `itm_leather_wallet`, `itm_wd40`, `itm_welding_tools`, `itm_welding_goggles`, `itm_small_photograph`, `itm_small_radio`, `itm_broken_radio`, `itm_rope`, `itm_steel_wool`, `itm_walkie_talkie`, `itm_bed_spread`, `itm_laptop`, `itm_synthetic_ropes`, `itm_camo_tarpaulin`, `itm_soaked_underwear`, `itm_military_radio`, `itm_briefcase`, `itm_military_shovel`, `itm_old_shovel`, `itm_map_smuggling`, `itm_map_secret_passages`, `itm_map_settlements`, `itm_map_zone`, `itm_newspaper`, `itm_old_newspaper`, `itm_mutant_analyzer`, `itm_personal_journal`, `itm_compression_bag`, `patch_stalker`, `patch_bandit`, `patch_dolg`, `patch_freedom`, `patch_ecolog`, `patch_csky`, `patch_killer`, `patch_army`, `patch_monolith`
- `items.tool` (16): `itm_bolts`, `itm_batteries`, `itm_maintenance_toolkit`, `itm_tailor_toolkit`, `itm_gunsmith_tools`, `itm_drug_kit`, `itm_army_kettle`, `itm_multifuel_stove`, `itm_cooking_kit`, `itm_sleeping_bag`, `itm_grooming_kit`, `itm_firestarter`, `itm_multitool`, `itm_matches`, `itm_swiss_knife`, `itm_quick_release`
- `items.money` (7): `rubles_coins`, `rubles_10`, `rubles_50`, `rubles_100`, `rubles_500`, `rubles_1000`, `rubles_5000`
- `items.parts` (24): `prt_fasteners`, `prt_resistors`, `prt_transistors`, `prt_capacitors`, `prt_copper_wire`, `prt_ammo_parts`, `prt_scrap_metal`, `prt_w_p_spring_1`, `prt_w_p_spring_2`, `prt_w_p_spring_3`, `prt_w_p_spring_4`, `prt_w_p_spring_5`, `prt_w_p_spring_6`, `prt_w_p_trigger_1`, `prt_w_p_trigger_2`, `prt_w_p_trigger_3`, `prt_w_p_trigger_4`, `prt_w_p_barrel_1`, `prt_w_p_barrel_2`, `prt_w_p_barrel_3`, `prt_w_p_barrel_4`, `prt_w_p_barrel_5`, `prt_w_p_barrel_6`, `prt_w_p_barrel_7`
- `items.mutant_parts` (16): `mutant_part_chimera_hide`, `mutant_part_controller_scalp`, `mutant_part_boar_pelt`, `mutant_part_burer_skin`, `mutant_part_pseudodog_fang`, `mutant_part_pseudodog_tail`, `mutant_part_pseudodog_fur`, `mutant_part_psydog_fur`, `mutant_part_flesh_hide`, `mutant_part_bloodsucker_skin`, `mutant_part_lurker_hide`, `mutant_part_pseudogiant_eye`, `mutant_part_pseudogiant_hand`, `mutant_part_pseudogiant_hide`, `mutant_part_psysucker_skin`, `mutant_part_zombie_hand`
- `viewer_items.ammo` (114): `ammo_338_federal`, `mag_frasier_11.43x23_default`, `mag_m82_12.7x55_default`, `mag_l96a1_7.62x51_default`, `mag_stanag_7.62x51_short`, `mag_vss_9x39_default`, `mag_pkp_pkm_default`, `mag_ots_9x39_default`, `mag_sig_5.56x45_sniper`, `mag_svd_7.62x54_extended`, `mag_val_9x39_default`, `ammo_20x70_buck`, `ammo_23_eco`, `ammo_23x75_barrikada`, `ammo_23x75_shrapnel`, `mag_vihr_9x39_default`, `mag_ak_5.45x39_extended`, `mag_nato_5.56x45_casket`, `ammo_9x21_sp10`, `mag_vepr_12x70_compact`, `mag_ash_12.7x55_extended`, `mag_saiga12s_12x70_extended`, `mag_nato_5.56x45_extended`, `mag_hinge_7.62x51_extended`, `mag_ak_5.45x39_fast`, `mag_nato_5.56x45_fast`, `mag_ak_7.62x39_fast`, `mag_stanag_7.62x51_fast`, `mag_196a1_7.62x54_alt`, `mag_nato_5.45x39_alt`, `mag_svt_7.62x39_alt`, `mag_t63_7.62x54_alt`, `mag_beretta_9x18_alt`, `mag_hpsa_9x18_alt`, `mag_cz75_9x18_alt`, `mag_glock_9x18_alt`, `mag_mp443_9x18_alt`, `mag_mp5_9x18_alt`, `mag_mp7_9x18_alt`, `mag_pp2000_9x18_alt`, `mag_vityaz_9x18_alt`, `mag_vz61_9x18_alt`, `mag_aps_9x19_alt`, `mag_fort_9x19_alt`, `mag_mp7_9x19_default`, `mag_oc_9x19_alt`, `mag_pm_9x19_alt`, `mag_pmm_9x19_alt`, `mag_bizon_9x19_alt`, `mag_m98b_300_default`, `mag_bolt_300_default`, `mag_deserteagal_default`, `mag_colt1911_default`, `mag_fnp45_default`, `mag_fnx45_default`, `mag_sig_11.43x23_default`, `mag_ump45_11.43x23_default`, `mag_usp_11.43x23_default`, `mag_ash_12.7x55_default`, `mag_vsk_12.7x55_default`, `mag_saiga12s_12x70_default`, `mag_usas12_12x70_default`, `mag_vepr_12x70_default`, `mag_ak_5.45x39_default`, `mag_ak_5.45x39_modern`, `mag_rpk_5.45x39_default`, `mag_ak_5.56x45_default`, `mag_ak_5.56x45_modern`, `mag_aug_5.56x45_default`, `mag_g36_5.56x45_default`, `mag_ace21_5.56x45_default`, `mag_m249_5.56x45_default`, `mag_sig_5.56x45_default`, `mag_nato_5.56x45_default`, `mag_fn57_default`, `mag_p90_5.7x28_default`, `mag_cz52_default`, `mag_tt33_7.62x25_default`, `mag_ak_7.62x39_modern`, `mag_ak_7.62x39_default`, `mag_rpd_7.62x39_default`, `mag_rpk_7.62x39_default`, `mag_t63_7.62x39_default`, `mag_galil_7.62x51_default`, `mag_hinge_7.62x51_default`, `mag_rem_7.62x51_default`, `mag_stanag_7.62x51_default`, `mag_sv98_7.62x54_default`, `mag_svd_7.62x54_default`, `mag_svt_7.62x54_default`, `mag_g43_7.92x33_default`, `mag_aps_9x18_default`, `mag_fort_9x18_default`, `mag_kiparis_9x18_default`, `mag_oc_9x18_default`, `mag_pm_9x18_default`, `mag_pmm_9x18_default`, `mag_bizon_9x18_defalt`, `mag_beretta_9x19_default`, `mag_hpsa_9x19_default`, `mag_cz75_9x19_default`, `mag_glock_9x19_default`, `mag_gsh18_9x19_default`, `mag_mp443_9x19_default`, `mag_mp5_9x19_default`, `mag_pp2000_9x19_default`, `mag_usp_9x19_default`, `mag_vityaz_9x19_default`, `mag_vz61_9x19_default`, `mag_walther_9x19_default`, `mag_vsk_9x39_default`, `mag_ppsh_7.62x25_default`, `mag_wa_7.62x51_default`, `ammo_vog-30`
- `viewer_items.documents` (5): `letter_ecologist_report`, `letter_freedom_manual`, `letter_memoirs`, `letter_monolith_prayer`, `letter_stalker_letter`
- `viewer_items.parts` (4): `prt_i_ceramic`, `prt_i_glass`, `prt_i_leather`, `prt_i_rubber`
- `viewer_items.quest_items` (6): `device_pda_zat_b5_dealer`, `drx_sl_quest_item_3`, `lx8_service_instruction`, `mlr_x8_copybook`, `mlr_x8_copybook_2`, `mlr_x8_documents`
- `viewer_items.weapon_attachments` (3): `wpn_addon_scope_g43`, `wpn_addon_scope`, `wpn_addon_scope_zf4`
- `viewer_items.armor` (20): `sheet_armor_13`, `sheet_armor_26`, `sheet_armor_35`, `sheet_armor_40`, `sheet_armor_55`, `sheet_armor_56`, `sheet_armor_57`, `sheet_armor_58`, `sheet_armor_90`, `sheet_armor_97`, `sheet_armor_98`, `sheet_armor_103`, `sheet_armor_104`, `sheet_armor_105`, `sheet_armor_107`, `sheet_armor_110`, `sheet_armor_112`, `sheet_armor_114`, `sheet_armor_115`, `sheet_armor_133`

## Resolved catalog description conflicts

- `af_black`: base and mod strings describe Black Stone or Death, while the catalog says Black Slug. The authored catalog description states only that it is an artefact and its effects are unverified; no source effects were assigned.
- `ammo_magnum_300`: the base section points to .338 Lapua while the catalog says .300 Magnum. The authored description identifies it as a .300 Magnum rifle cartridge and does not use the conflicting source text.

## Weapon parts and compatibility

The base `configs/items/settings/parts.ltx` `[con_parts_list]` is the source for conditional weapon-part lists; part names come from `configs/items/items/items_parts.ltx` and `configs/text/eng/st_items_parts.xml`. `scripts/import_weapon_parts.py` reproduces the import from unpacked configs. The selected MO2 `DATA EXTRACT` profile enables MRAA 1.4.6, whose `mod_parts_mraa_v1_dltx.ltx` supplies the Protecta mapping; this mapping is mod-specific. Other lists use the base configuration.

- 75 numbered placeholder part names were replaced with English source names, preserving the IDs and existing descriptions. The 17 pistol parts below have names but no usable description: the base string is a literal period, and no loose alternative was found.
- Parts with unresolved descriptions: `prt_w_p_spring_1`, `prt_w_p_spring_2`, `prt_w_p_spring_3`, `prt_w_p_spring_4`, `prt_w_p_spring_5`, `prt_w_p_spring_6`, `prt_w_p_trigger_1`, `prt_w_p_trigger_2`, `prt_w_p_trigger_3`, `prt_w_p_trigger_4`, `prt_w_p_barrel_1`, `prt_w_p_barrel_2`, `prt_w_p_barrel_3`, `prt_w_p_barrel_4`, `prt_w_p_barrel_5`, `prt_w_p_barrel_6`, `prt_w_p_barrel_7`.
- Nine catalog weapons have no source mapping: `wpn_axe`, `wpn_gauss`, `wpn_knife`, `wpn_m79`, `wpn_p90`, `wpn_rg-6`, `wpn_rpd`, `wpn_rpg7`, `wpn_xm8`. No compatibility was inferred for them.

## Additional Crepis and DeadEnvoy icon audit

- Scanned weapons, weapon parts, tools, ammunition, devices and outfit attachments; after the changes, all 584 catalog icon references in those groups passed image decoding. Existing valid icons were retained.
- Three previously missing tools now use Crepis 3.0.6 `ui_icon_equipment.dds` crops: `itm_gunsmith_tools` → `itm_ammokit` (grid 6,54,2,1), `itm_firestarter` → `matches` (7,32,1,1), and `itm_quick_release` → `itm_actor_backpack` (14,48,1,1). These matches follow exact English item names in base game string tables. The last reference is an atlas source section, not a restored catalog ID.
- DeadEnvoy's `ico_backpacks.ltx` and `ui_backpacks.dds` match `itm_backpack`, `equ_small_pack`, `equ_small_military_pack`, `equ_military_pack`, `equ_tourist_pack`, and `kit_hunt`. All six now use the indexed DeadEnvoy crops as active catalog icons; the previous valid S.T.A.L.K.E.R. 2 files remain available in the repository. Coordinates are indexed in `docs/data/icon_pack_index.json`, and all six active paths are copied to the packaged site. No catalog backpack was unmatched.
- Sources: CR3PIS ICONS 3.0.6 by Crepis; DeadEnvoy's Icons (Backpacks) by DeadEnvoy. `scripts/import_extra_icons.py` reproduces the indexed crops using Pillow. The supplied DeadEnvoy pack did not include a license file; attribution alone does not establish redistribution terms.

## Build icon verification (2026-12-08)

The earlier Crepis tool icons were active in the catalog and offline fallback; the DeadEnvoy backpack crops were indexed but not active, so packaging correctly omitted them. The six backpack paths are now active in the catalog and included in the build. The source catalog and packaged catalog match, and each affected source and packaged image was decoded and compared byte-for-byte.

| Item Viewer category | Before valid / total | After valid / total |
| --- | ---: | ---: |
| Weapons | 128 / 128 | 128 / 128 |
| Parts (including weapon parts) | 134 / 134 | 134 / 134 |
| Tools | 72 / 72 | 73 / 73 |
| Ammo | 207 / 207 | 207 / 207 |
| Devices | 25 / 25 | 25 / 25 |
| Outfit attachments (including backpacks) | 22 / 22 | 22 / 22 |
| Weapon attachments | 34 / 34 | 33 / 33 |

Binoculars moved from Weapon Attachments to Tools, accounting for the changed totals. All requested groups had valid icon files before this pass; existing Crepis and S.T.A.L.K.E.R. 2 files were retained except for the explicitly activated DeadEnvoy backpack mappings.

## Audio attribution

The following files were copied from `C:/ANOMALY MO2/mods/Classic SFX & Music Pack - [ Bazingarrey ]/gamedata/sounds`:

- `ui_menu_click.ogg` → `assets/sounds/ui/menu-click.ogg`
- `ui_menu_scroll.ogg` → `assets/sounds/ui/menu-scroll.ogg`
- `detectors/da-2_beep1.ogg` → `assets/sounds/detectors/da-2-beep.ogg`

UI samples use the existing click/tab and master settings. Detector playback uses the existing Echo setting and master mute. Direct-file or failed sample loading falls back to synthesized audio. Source filenames and mod attribution do not establish redistribution rights.
