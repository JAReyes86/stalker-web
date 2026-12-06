import test from 'node:test';
import assert from 'node:assert/strict';
import {radioSpotifySource, radioSoundCloudSource} from '../pda-radio.js';

test('Spotify URLs and URIs identify supported embeds', () => {
  const id = '1234567890123456789012';
  for (const type of ['track', 'album', 'playlist', 'episode']) {
    assert.equal(radioSpotifySource(`spotify:${type}:${id}`), `spotify:${type}:${id}`);
    assert.equal(radioSpotifySource(`https://open.spotify.com/${type}/${id}?si=test`), `spotify:${type}:${id}`);
  }
  assert.equal(radioSpotifySource(`https://evil.test/track/${id}`), null);
  assert.equal(radioSpotifySource('spotify:artist:1234567890123456789012'), null);
});

test('SoundCloud accepts public paths and rejects other hosts', () => {
  for (const path of ['artist', 'artist/track', 'artist/sets/playlist']) {
    assert.equal(radioSoundCloudSource(`https://soundcloud.com/${path}`), `https://soundcloud.com/${path}`);
  }
  assert.equal(radioSoundCloudSource('https://soundcloud.com/'), null);
  assert.equal(radioSoundCloudSource('https://soundcloud.com.evil.test/artist'), null);
});
