import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeTraderApiUrl} from '../barkeep.js';

test('trader sync accepts a base host or endpoint with trailing slashes', () => {
  const endpoint = 'https://sync.example/api/traders';
  for (const value of ['https://sync.example', 'https://sync.example///', endpoint, ` ${endpoint}/// `]) {
    assert.equal(normalizeTraderApiUrl(value), endpoint);
  }
  assert.equal(normalizeTraderApiUrl('https://sync.example/bot/'), 'https://sync.example/bot/api/traders');
  for (const value of ['', undefined, 'https://', 'http://localhost:8080/', 'ftp://sync.example', 'https://user:pass@sync.example']) {
    assert.equal(normalizeTraderApiUrl(value), '');
  }
});
