import test from 'node:test';
import assert from 'node:assert/strict';
import {sortViewerItems} from '../item-viewer.js';
const items = [{id:'b',name:'Beta',weight_kg:3,cost:'2,000₽',rarity:'rare'}, {id:'a',name:'Alpha',weight_kg:1,cost:20,rarity:'common'}, {id:'u',name:'Unknown',cost:'Unknown'}];
const ids = rows => rows.map(row=>row.id);
test('item sorting preserves default and handles direction and missing values', () => {
  assert.deepEqual(ids(sortViewerItems(items,'default',true)),['b','a','u']);
  assert.deepEqual(ids(sortViewerItems(items,'name')),['a','b','u']);
  assert.deepEqual(ids(sortViewerItems(items,'weight',true)),['b','a','u']);
  assert.deepEqual(ids(sortViewerItems(items,'price')),['a','b','u']);
  assert.deepEqual(ids(sortViewerItems(items,'rarity',true)),['b','a','u']);
  assert.deepEqual(ids(items),['b','a','u']);
});


test('DOLG and DLG both identify Duty armor', async () => {
  const {armorFactionKey} = await import('../item-viewer.js');
  assert.equal(armorFactionKey({faction:'DOLG'}), 'DLG');
  assert.equal(armorFactionKey({faction:'DLG'}), 'DLG');
  assert.equal(armorFactionKey({id:'exo_dolg_outfit'}), 'DLG');
  assert.equal(armorFactionKey({id:'ecolog_outfit_blue'}), 'ECO');
  assert.equal(armorFactionKey({id:'banditmerc_outfit'}), 'MRC');
  assert.equal(armorFactionKey({id:'merc_fighter_outfit'}), 'MRC');
  assert.equal(armorFactionKey({id:'ecolog_outfit_blue', faction:'MIL'}), 'MIL');
  assert.equal(armorFactionKey({id:'notecolog_outfit'}), 'unknown');
});
