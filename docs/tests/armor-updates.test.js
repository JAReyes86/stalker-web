import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const data=JSON.parse(readFileSync(new URL('../data/loot_tables.json',import.meta.url)));
const armor=new Map(data.viewer_items.armor.map(item=>[item.id,item]));
test('armor corrections retain identities, faction assignments, sheet stats and headgear',()=>{
  for (const id of ['sheet_armor_6','sheet_armor_13','sheet_armor_133','sheet_armor_114']) assert.equal(armor.has(id),false);
  for (const [id,name,faction] of [
    ['cs_stalker_proto_exo_outfit','CS-2b Proto-Exoskeleton','CLS'],['cs_medium_outfit','CS-3a Body Armor','CLS'],
    ['military_proto_exo_outfit','Skat-9 Proto-Exoskeleton Suit','MIL'],['stalker_proto_exo_outfit','Sunrise Proto-Exoskeleton Suit','LNR'],
    ['monolith_proto_exo_outfit','Monolith Proto-Exoskeleton Suit','MLT'],['monolith_exo_outfit','Monolith Exoskeleton','MLT'],
    ['monolith_nosorog_outfit','Monolith Nosorog','MLT'],['svoboda_light_proto_exo_outfit','Wind of Freedom Proto-Exoskeleton Suit','FRE'],
    ['svoboda_exo_outfit','Warden of Freedom [Exo]','FRE'],['bandit_novice_outfit_alt','Bandit Novice Suit','BND'],['monolith_nbc_outfit','Monolith NBC Suit','MLT']
  ]) {assert.equal(armor.get(id).name,name);assert.equal(armor.get(id).faction,faction);}
  for(const [id,faction] of [['cs_exolight_outfit','CLS'],['cs_heavy_outfit','CLS'],['bandit_exolight_outfit','BND'],['redline_novice_outfit','BND'],['monolith_exolight_outfit','MLT']]) assert.equal(armor.get(id).faction,faction);
  for(const key of ['stats','weight_class','tier','weight_kg','armor_tier','armor_category']) assert.deepEqual(armor.get('cs_heavy_outfit')[key],armor.get('sheet_armor_35')[key]);
  assert.equal(armor.get('svoboda_exo_outfit').sheet_armor_id,'sheet_armor_114');
  for(const item of armor.values()) if(item.weight_class==='Helmets') assert.equal(item.armor_category,'Headgear');
  for(const id of ['bad_psy_helmet','good_psy_helmet']) {const item=data.viewer_items.quest_items.find(i=>i.id===id);assert.equal(item.viewer_category,'quest_items');assert.equal(item.armor_category,'Headgear');}
});

test('Duty sheet matches preserve game icons and distinct variant stats',()=>{
  for (const [id, sheet] of [['dolg_pantsir_outfit','sheet_armor_104'],['dolg_heavy_proto_exo_outfit','sheet_armor_103'],['dolg_exo_outfit','sheet_armor_112'],['exo_dolg_wood_outfit','sheet_armor_105']]) {
    const item=armor.get(id); assert.equal(item.sheet_armor_id,sheet); assert.ok(item.icon); assert.ok(item.stats); assert.ok(item.weight_kg);
  }
  assert.equal(armor.has('sheet_armor_103'),false); assert.equal(armor.has('sheet_armor_112'),false);
  assert.ok(armor.has('sheet_armor_110'));
  for(const id of ['exo_dolg_outfit','exo_dolg_wood_outfit','exo_dolg_urban_outfit','exo_dolg_red_outfit']) assert.ok(armor.get(id).icon);
  assert.equal(armor.get('nbc_dolg_outfit').name,'PS5-NBC Environmental Protection');
});

test('recent armor names, factions and quest placement reach the catalog',()=>{
  for(const [id,name] of [['cs_light_novice_outfit','CS-1 Light Novice Outfit'],['cs_light_outfit','CS-2a Light Stalker Suit'],['trenchcoat_freedom_brown_outfit','Freedom Trenchcoat']]) assert.equal(armor.get(id).name,name);
  assert.equal(armor.get('trenchcoat_freedom_brown_outfit').faction,'FRE');
  assert.ok(armor.get('sheet_armor_97').section_aliases.includes('dolg_heavy_outfit'));
  assert.ok(armor.get('sheet_armor_12').stats);
  for(const id of ['bad_psy_helmet','good_psy_helmet']) assert.equal(armor.has(id),false);
});
