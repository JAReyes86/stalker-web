import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const archive = JSON.parse(await readFile(new URL('../data/encyclopedia.json', import.meta.url), 'utf8'));
test('Anomaly dossiers preserve curated characters and expose clean source text', () => {
  const characters = archive.entries.filter(entry => entry.category === 'Characters');
  assert.equal(new Set(archive.entries.map(entry => entry.id)).size, archive.entries.length);
  const barkeep = characters.find(entry => entry.id === 'barkeep');
  assert.ok(barkeep.body.length && barkeep.image && barkeep.anomaly_bio.length);
  const ashot = characters.find(entry => entry.anomaly_pda_id === 'encyclopedia_characters_ashot');
  assert.ok(ashot.anomaly_bio.join(' ').includes('Freedom'));
  for (const entry of characters) {
    for (const text of entry.anomaly_bio || []) assert.doesNotMatch(text, /%c\[|\\n/);
    for (const profile of entry.anomaly_profiles || []) assert.ok(profile.id && profile.bio);
  }
});
