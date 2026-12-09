import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultGms, findGm, verifyGm, makeGm, removeGm, validRegistry} from '../gm-access.js';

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
