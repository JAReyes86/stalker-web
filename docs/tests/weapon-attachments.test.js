import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseWeaponAttachments, attachmentCatalogId} from '../item-viewer.js';
const data=JSON.parse(readFileSync(new URL('../data/loot_tables.json',import.meta.url)));
const weapons=new Map(data.viewer_items.weapons.map(item => [item.id,item]));
test('attachment notes group AK and NATO optics, suppressors and launchers', () => {
  for (const [id, expected] of [['wpn_ak74',['kobra','1p29','ps01','wpn_sil_tgp-a','wpn_addon_grenade_launcher']], ['wpn_m4a1',['acog','ac10632','eot','wpn_sil_nato','wpn_addon_grenade_launcher_m203']]]) {
    const result=parseWeaponAttachments(weapons.get(id).description), groups=new Map(result.groups);
    assert.ok(!/ATTACHMENTS:/i.test(result.description));
    assert.ok(groups.has('optics') && groups.has('suppressors') && groups.has('launchers'));
    const ids=[...groups.values()].flat().map(attachmentCatalogId);
    for (const name of expected) assert.ok(ids.includes(name), `${id}: ${name}`);
  }
  const fallback=parseWeaponAttachments('Test\nATTACHMENTS:\n• None due to absent mount\n• Custom scope (integrated)');
  assert.deepEqual(fallback.groups, [['optics',['Custom scope (integrated)']]]);
  assert.equal(attachmentCatalogId('Custom scope (integrated)'), '');
});
