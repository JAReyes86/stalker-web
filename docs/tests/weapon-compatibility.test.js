import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const data = JSON.parse(readFileSync(new URL('../data/loot_tables.json', import.meta.url)));
const weapons = new Map(data.viewer_items.weapons.map(item => [item.id, item]));
test('weapon ammunition and magazine compatibility covers representative platforms', () => {
  for (const [weapon, ammo, magazine] of [
    ['wpn_ak74', 'ammo_5.45x39_ap', 'mag_ak_5.45x39_default'],
    ['wpn_m4a1', 'ammo_5.56x45_fmj', 'mag_nato_5.56x45_default'],
    ['wpn_mp5', 'ammo_9x19_fmj', 'mag_mp5_9x19_default'],
    ['wpn_pm', 'ammo_9x18_fmj', 'mag_pm_9x18_default']
  ]) {
    const item = weapons.get(weapon);
    assert.ok(item.compatible_ammo.some(entry => entry.id === ammo), weapon);
    assert.ok(item.compatible_magazines.some(entry => entry.id === magazine), weapon);
  }
  assert.ok(weapons.get('wpn_toz34').compatible_ammo.some(entry => entry.id === 'ammo_12x70_buck'));
  assert.deepEqual(weapons.get('wpn_toz34').compatible_magazines, []);
  for (const item of weapons.values()) for (const entry of [...item.compatible_ammo, ...item.compatible_magazines]) {
    assert.ok(entry.id && entry.name && !/undefined|null|verybad/i.test(entry.name));
  }
});


test('very worn ammunition is identified case-insensitively without hiding worn rounds', async () => {
  const {isVeryWornAmmo} = await import('../item-viewer.js');
  assert.ok(isVeryWornAmmo({name:'5.45 mm (VERY WORN)'}));
  assert.ok(isVeryWornAmmo({id:'ammo_545_verybad', name:'5.45 mm'}));
  assert.equal(isVeryWornAmmo({name:'5.45 mm (Worn)'}), false);
  assert.equal(isVeryWornAmmo({name:'5.45 mm FMJ'}), false);
});
