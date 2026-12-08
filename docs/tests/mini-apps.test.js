import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {factions,sampleNames} from '../sample-data.js';
import {generateTaskboard, taskboardTemplates} from '../engine.js';
test('taskboard respects scan bounds and allowed factions', () => {
  const offer=generateTaskboard(300,['Duty'],()=>.9999);
  assert.equal(offer.distance,300); assert.equal(offer.faction,'Duty');
  assert.throws(()=>generateTaskboard(301,['Duty']),/radius/);
  const next=generateTaskboard(300,['Duty'],()=>0,offer.category,offer.objective);
  assert.equal(next.category,offer.category); assert.notEqual(next.objective,offer.objective);
});


test('every task category can advance to a different objective', () => {
  for (const previous of taskboardTemplates) {
    const next=generateTaskboard(10,['Duty'],()=>0,previous.category,previous.objective);
    assert.equal(next.category,previous.category); assert.notEqual(next.objective,previous.objective);
  }
});

test('taskboard excludes Monolith and retired factions from issuer pools', () => {
  for (const random of [()=>0,()=>.5,()=>.9999]) {
    const offer=generateTaskboard(50,['monolith','renegade','sin','unisg','duty'],random);
    assert.equal(offer.faction,'duty');
  }
  assert.throws(()=>generateTaskboard(50,['monolith','renegade']),/eligible issuer/);
});

test('active faction data excludes Renegades while retaining Monolith', () => {
  const load = name => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  const names=load('npc_names.json'), portraits=load('stalker_portraits.json'), encyclopedia=load('encyclopedia.json');
  for (const pool of [factions, sampleNames.factions, names.factions, portraits]) {
    assert.equal(Object.hasOwn(pool,'renegade'), false); assert.ok(Object.hasOwn(pool,'monolith'));
  }
  assert.ok(!encyclopedia.entries.some(entry=>/renegad/i.test([entry.id,entry.title,...(entry.tags||[])].join(' '))));
  assert.ok(encyclopedia.entries.some(entry=>entry.id==='monolith'));
});

test('purged items stay out of all catalog pools and icon mappings', () => {
  const load = name => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  const tables = load('loot_tables.json'), icons = load('item_icons.json');
  const ids = ['itm_actor_backpack','af_monolith','monolith_shard','af_death_lamp_lead_box'];
  for (const id of ids) {
    assert.ok(!Object.hasOwn(icons, id));
    assert.ok(!Object.values(tables.items).flat().some(item => item.id === id));
    assert.ok(!Object.values(tables.viewer_items).flat().some(item => item.id === id));
  }
  assert.ok(tables.viewer_items.weapons.every(item => item.weapon_category));
  assert.ok(!Object.values(tables.viewer_items).flat().some(item => [item.tag, ...(item.tags || [])].includes('Junk Artifact')));
});
