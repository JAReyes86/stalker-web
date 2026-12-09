import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultGms, findGm, verifyGm, makeGm, removeGm, validRegistry, mergeDefaultGms} from '../gm-access.js';

test('username check is case insensitive and rejects unknown users', () => {
  assert.equal(findGm(defaultGms,'  mArX ')?.username,'Marx');
  assert.equal(findGm(defaultGms,'intruder'),undefined);
});
test('password check uses the registered salt and rejects wrong passwords', async () => {
  assert.equal(await verifyGm(defaultGms,'marx','Marx-ChangeMe-2026'),true);
  assert.equal(await verifyGm(defaultGms,'marx','incorrect'),false);
  assert.equal(await verifyGm(defaultGms,'missing','Marx-ChangeMe-2026'),false);
});
test('new users have salted hashes and removal preserves the final account', async () => {
  const gm = await makeGm('New GM','strong-passphrase');
  assert.notEqual(gm.hash,'strong-passphrase');
  assert.equal(await verifyGm([gm],'new gm','strong-passphrase'),true);
  assert.equal(validRegistry([gm]),true);
  assert.equal(validRegistry([gm,{...gm,username:'NEW GM'}]),false);
  assert.throws(() => removeGm([gm],'new gm'),/last GM/);
  assert.deepEqual(removeGm([gm,...defaultGms],'NEW GM'),defaultGms);
});

test('default roster merges into older registries without replacing custom records', async () => {
  const custom = await makeGm('Custom GM', 'test-password');
  const existing = {...defaultGms.find(g => g.username === 'Marx'), username:'mArX'};
  const merged = mergeDefaultGms([custom, existing]);
  assert.equal(merged[0], custom);
  assert.equal(merged[1], existing);
  assert.equal(merged.filter(g => g.username.toLowerCase() === 'marx').length, 1);
  for (const name of ['Kiri','Marx','Kriz','Nero','Panzer','Zep','Vader','Mich','Roach']) assert.ok(findGm(merged,name));
  assert.equal(findGm(defaultGms,'Primary'), undefined);
  assert.equal(validRegistry(merged), true);
  assert.deepEqual(mergeDefaultGms(merged), merged);
});

test('a full legacy registry survives the one-time default merge', () => {
  const existing = Array.from({length:100}, (_,i) => ({username:`Custom ${i}`, salt:'0'.repeat(32), hash:'1'.repeat(64)}));
  const merged = mergeDefaultGms(existing);
  assert.equal(merged.length,109);
  assert.ok(validRegistry(merged));
  assert.deepEqual(merged.slice(0,100),existing);
});
