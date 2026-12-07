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
