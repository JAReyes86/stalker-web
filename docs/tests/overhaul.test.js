import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeGmUsername, snapshotFilename} from '../barkeep.js';
import {generateCategoryLoot} from '../loot.js';
test('snapshot filenames are safe and use local 24-hour time', () => {
  assert.equal(normalizeGmUsername(' Kirilénko / GM '), 'kirilenko_gm');
  assert.equal(normalizeGmUsername('../'), 'gm');
  assert.equal(snapshotFilename('Kirilenko', new Date(2026, 11, 6, 23, 32)), 'trader_stock_kirilenko_12-06-26_2332.json');
});
test('single weapon limit applies to each searched body', () => {
  const weapon = {id:'weapon', name:'Weapon', weight:1, weight_kg:1, rarity:'common'};
  const data = {sources:{corpse:{label:'Corpse',roll_count:{min:3,max:3},category_weights:{weapons:1}}},items:{weapons:[weapon]}};
  const context = {source_type:'corpse', loot_parameters:{corpseWeapons:true, singleCorpseWeapon:true}};
  assert.equal(generateCategoryLoot(data, context, 2, () => 0).items[0].quantity, 2);
  context.loot_parameters.singleCorpseWeapon = false;
  assert.equal(generateCategoryLoot(data, context, 2, () => 0).items[0].quantity, 6);
});
