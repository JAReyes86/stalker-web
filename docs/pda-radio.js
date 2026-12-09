import {bundledRadioStations} from './loot-fallback.js';

const radioStorageKey = 'stalkerweb.radio.custom.v1';
const progressKey = 'stalkerweb.radio.progress.v1';
const deadFrequency = bundledRadioStations.find(item => item.url === null);
const youtubeHosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'];

function radioYouTubeSource(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || !youtubeHosts.includes(host)) return null;
    const [, page, pathId] = url.pathname.split('/');
    const id = host === 'youtu.be' ? page : page === 'watch' ? url.searchParams.get('v') :
      ['embed', 'live'].includes(page) ? pathId : null;
    const list = url.searchParams.get('list');
    const videoId = /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
    const playlistId = /^[a-zA-Z0-9_-]+$/.test(list || '') ? list : null;
    const validPage = host === 'youtu.be' || ['watch', 'embed', 'live', 'playlist'].includes(page);
    if (!validPage || (!videoId && !playlistId)) return null;
    const position = Number(url.searchParams.get('index'));
    const index = Number.isSafeInteger(position) && position > 0 ? position - 1 : undefined;
    return {videoId, playlistId, index, live: host !== 'youtu.be' && page === 'live'};
  } catch { return null; }
}

export function radioYouTubeId(value) {
  return radioYouTubeSource(value)?.videoId ?? null;
}

export function radioSpotifySource(value) {
  if (typeof value !== 'string') return null;
  const uri = /^spotify:(track|album|playlist|episode):([a-zA-Z0-9]{22})$/.exec(value);
  if (uri) return `spotify:${uri[1]}:${uri[2]}`;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com' || url.username || url.password) return null;
    const match = /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|episode)\/([a-zA-Z0-9]{22})\/?$/.exec(url.pathname);
    return match ? `spotify:${match[1]}:${match[2]}` : null;
  } catch { return null; }
}

export function radioSoundCloudSource(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'].includes(url.hostname.toLowerCase()) || url.username || url.password || !/^\/[^/]+(?:\/[^/]+)*\/?$/.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}

let spotifyApi, soundCloudApi;
function loadSpotify() {
  if (spotifyApi) return spotifyApi;
  spotifyApi = new Promise((resolve, reject) => {
    const previous = window.onSpotifyIframeApiReady;
    const script = document.createElement('script');
    const timer = setTimeout(fail, 12000);
    function fail() { clearTimeout(timer); window.onSpotifyIframeApiReady = previous; script.remove(); reject(new Error('Spotify unavailable')); }
    window.onSpotifyIframeApiReady = api => { clearTimeout(timer); window.onSpotifyIframeApiReady = previous; resolve(api); previous?.(api); };
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => { spotifyApi = null; throw error; });
  return spotifyApi;
}
function loadSoundCloud() {
  if (window.SC?.Widget) return Promise.resolve();
  if (soundCloudApi) return soundCloudApi;
  soundCloudApi = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timer = setTimeout(fail, 12000);
    function fail() { clearTimeout(timer); script.remove(); reject(new Error('SoundCloud unavailable')); }
    script.onload = () => { clearTimeout(timer); window.SC?.Widget ? resolve() : fail(); };
    script.onerror = fail;
    script.src = 'https://w.soundcloud.com/player/api.js';
    script.async = true;
    document.head.append(script);
  }).catch(error => { soundCloudApi = null; throw error; });
  return soundCloudApi;
}

let youtubeApi;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve();
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement('script');
    const cleanup = () => {
      clearTimeout(timer);
      window.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error('YouTube unavailable'));
    };
    const timer = setTimeout(fail, 12000);
    window.onYouTubeIframeAPIReady = () => { cleanup(); resolve(); previous?.(); };
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  }).catch(error => { youtubeApi = null; throw error; });
  return youtubeApi;
}

function radioStreamUrl(value) {
  if (radioSpotifySource(value)) return value;
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (youtubeHosts.includes(url.hostname.toLowerCase()) && !radioYouTubeSource(value)) return null;
    if (url.hostname.toLowerCase() === 'open.spotify.com' && !radioSpotifySource(value)) return null;
    if (['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'].includes(url.hostname.toLowerCase()) && !radioSoundCloudSource(value)) return null;
    return url.href;
  } catch { return null; }
}

function radioDirectTracks(station) {
  const alternates = Array.isArray(station.tracks) ? station.tracks : [];
  return [...new Set([station.url, ...alternates].map(radioStreamUrl).filter(url =>
    url && !radioYouTubeSource(url) && !radioSpotifySource(url) && !radioSoundCloudSource(url)))];
}

function radioFreqLabel(freq) {
  if (!freq) return '— MHz';
  return /\bMHz$/i.test(freq) ? freq : `${freq} MHz`;
}

function radioSeekTarget(time, delta, start, end) {
  const target = Math.max(start, Math.min(time + delta, end));
  return Number.isFinite(target) && Math.abs(target - time) > 0.05 ? target : null;
}

function radioStatic(context, volume) {
  const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let noise = 0;
  for (let i = 0; i < samples.length; i++) {
    noise = 0.82 * noise + 0.18 * (2 * Math.random() - 1);
    const swell = 0.68 + 0.25 * Math.sin(i * 4 * Math.PI / samples.length);
    samples[i] = noise * swell + (Math.random() < 0.001 ? 0.25 : 0);
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = buffer;
  source.loop = true;
  filter.type = 'bandpass';
  filter.frequency.value = 1400;
  gain.gain.value = volume * 0.6;
  return {source, filter, gain};
}

export function initPdaRadio(feedback, toast, session = {}) {
  const get = id => document.getElementById(`radio-${id}`);
  const select = get('station');
  const play = get('play');
  const stopButton = get('stop');
  const pause = get('pause');
  const back = get('back');
  const forward = get('forward');
  const previous = get('previous');
  const nextTrack = get('next');
  const interference = get('interference');
  const playerSlot = get('player-slot');
  const feedMessage = get('feed-message');
  const volume = get('volume');
  const remove = get('remove');
  const dialog = get('dialog');
  const form = get('form');
  const name = get('custom-name');
  const freq = get('custom-freq');
  const url = get('custom-url');
  const status = get('status');
  const panel = document.getElementById('radio');
  const level = () => Number(volume.value) / 100;
  const localFile = location.protocol === 'file:';
  let defaults = localFile ? bundledRadioStations : [deadFrequency];
  let station = deadFrequency;
  let loopMode = 'off', shuffle = false;
  const loopButton = get('loop'), shuffleButton = get('shuffle');
  const renderModes = () => {
    const loopLabel = ({off:'Loop off', playlist:'Loop playlist', track:'Loop current track'})[loopMode];
    const shuffleLabel = `Shuffle ${shuffle ? 'on' : 'off'}`;
    loopButton.dataset.mode = loopMode; shuffleButton.dataset.mode = shuffle ? 'on' : 'off';
    loopButton.setAttribute('aria-label', loopLabel); shuffleButton.setAttribute('aria-label', shuffleLabel);
    shuffleButton.setAttribute('aria-pressed', String(shuffle));
    const unsupported = Boolean(radioSpotifySource(station.url));
    loopButton.disabled = shuffleButton.disabled = unsupported;
    loopButton.title = loopLabel + (unsupported ? ' — controlled in Spotify' : '');
    shuffleButton.title = shuffleLabel + (unsupported ? ' — controlled in Spotify' : '');
    attempt?.setModes?.(loopMode, shuffle);
  };
  loopButton.addEventListener('click', () => { loopMode = ({off:'playlist',playlist:'track',track:'off'})[loopMode]; renderModes(); savePreferences(); });
  shuffleButton.addEventListener('click', () => { shuffle = !shuffle; renderModes(); savePreferences(); });
  let custom = [];
  let attempt;
  let staticContext;
  let account = "standard";
  const scoped = key => `${key}.${encodeURIComponent(account)}`;
  let progress = {activeId: null, stations: {}};
  function savePreferences() { try { localStorage.setItem(scoped("stalkerweb.radio.preferences.v1"), JSON.stringify({volume: volume.value, loopMode, shuffle})); } catch {} }
  function loadAccount() {
    let prefs = {}; try { prefs = JSON.parse(localStorage.getItem(scoped("stalkerweb.radio.preferences.v1"))) || {}; } catch {}
    volume.value = String(Number.isFinite(Number(prefs.volume)) && prefs.volume != null ? Math.max(0, Math.min(100, Number(prefs.volume))) : 50);
    loopMode = ["off", "playlist", "track"].includes(prefs.loopMode) ? prefs.loopMode : "off"; shuffle = prefs.shuffle === true;
    progress = {activeId: null, stations: {}}; custom = [];
  try {
    const saved = JSON.parse(localStorage.getItem(scoped(progressKey)) || (account === "standard" ? localStorage.getItem(progressKey) : null));
    if (saved && typeof saved === 'object' && saved.stations && typeof saved.stations === 'object') progress = saved;
  } catch {}
  }
  const writeProgress = () => { try { localStorage.setItem(scoped(progressKey), JSON.stringify(progress)); } catch {} };
  const savedFor = item => {
    const saved = progress.stations[item.id];
    if (!saved || saved.url !== item.url) return {playlistIndex: 0, positionSeconds: 0};
    return {playlistIndex: Number.isSafeInteger(saved.playlistIndex) && saved.playlistIndex >= 0 ? saved.playlistIndex : 0,
      positionSeconds: Number.isFinite(saved.positionSeconds) && saved.positionSeconds >= 0 ? saved.positionSeconds : 0};
  };
  function saveProgress() {
    if (attempt?.snapshot) progress.stations[station.id] = {url: station.url, ...attempt.snapshot()};
    writeProgress();
  }
  function trackReadout(title, index = -1, count = 0) {
    const prefix = index >= 0 && (count > 1 || !count) ? `TRACK ${String(index + 1).padStart(2, '0')}${count ? ` / ${String(count).padStart(2, '0')}` : ''} — ` : '';
    get('track').textContent = prefix + (title || station.name);
    get('track').title = get('track').textContent;
  }
  function loadCustom() {
  try {
    const saved = JSON.parse(localStorage.getItem(scoped(radioStorageKey)) || (account === "standard" ? localStorage.getItem(radioStorageKey) : null));
    if (Array.isArray(saved)) {
      custom = saved.filter(item => item && typeof item.id === 'string' && item.id.startsWith('custom-') &&
        typeof item.name === 'string' && typeof item.freq === 'string' && radioStreamUrl(item.url));
    }
  } catch {}

  }
  loadAccount(); loadCustom();

  function saveFrequencies() {
    try { localStorage.setItem(scoped(radioStorageKey), JSON.stringify(custom)); }
    catch { toast('Browser storage unavailable. Frequency changes last until reload.'); }
  }

  function setStatus(value) {
    if (status.textContent !== value) status.textContent = value;
    panel.dataset.radioStatus = value;
    syncMeter();
    syncTransport();
  }

  function syncMeter() {
    // Keep the media path intact for cross-origin streams and embedded players.
    panel.toggleAttribute('data-radio-meter', panel.dataset.radioStatus === 'ON AIR' &&
      station.url !== null && level() > 0 && !attempt?.isMuted?.());
  }

  function syncTransport() {
    play.disabled = Boolean(attempt?.playing);
    stopButton.disabled = !attempt || attempt.stopped;
    pause.disabled = !attempt?.playing || !attempt?.pause;
    back.disabled = attempt?.seekTarget?.(-10) == null;
    forward.disabled = attempt?.seekTarget?.(10) == null;
    const tracks = attempt?.tracks?.();
    previous.disabled = !tracks?.previous;
    nextTrack.disabled = !tracks?.next;
  }

  function showFeedMessage(message) {
    feedMessage.textContent = message;
    feedMessage.hidden = !message;
  }

  function listStations() {
    select.replaceChildren(...[...defaults, ...custom].map(item =>
      new Option(`${radioFreqLabel(item.freq)} · ${item.name}`, item.id)));
    const grid = get('custom-grid');
    grid.replaceChildren(...custom.map(item => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'radio-custom-tile';
      button.textContent = `♫ ${item.name}`; button.setAttribute('aria-label', `Tune to ${item.name}`);
      button.addEventListener('click', () => tune(item)); return button;
    }));
    grid.hidden = !custom.length;
    renderStation();
  }

  function renderStation() {
    select.value = station.id;
    renderModes();
    trackReadout(station.name);
    const frequencyLabel = get('frequency');
    frequencyLabel.textContent = frequencyLabel.title = radioFreqLabel(station.freq);
    const stationName = get('name');
    stationName.textContent = stationName.title = station.name;
    const tag = get('tag');
    tag.textContent = tag.title = station.tag;
    remove.hidden = !custom.includes(station);
    showFeedMessage(radioSpotifySource(station.url) ? 'Connecting to Spotify…' :
      radioSoundCloudSource(station.url) ? 'Connecting to SoundCloud…' :
      radioYouTubeSource(station.url) ? 'Connecting to YouTube…' :
      station.url === null ? 'Procedural static' : 'Audio-only frequency');
  }

  function dispose(value = 'STANDBY') {
    saveProgress();
    const old = attempt;
    attempt = null;
    if (old) {
      clearTimeout(old.timer);
      old.dispose?.();
    }
    setStatus(value);
  }

  function start(autoplay = true) {
    const saved = savedFor(station);
    const current = {playing: autoplay, stopped: !autoplay};
    attempt = current;
    let consecutiveFailures = 0;
    const settle = (value, playing = false) => {
      if (attempt !== current) return;
      clearTimeout(current.timer);
      current.timer = undefined;
      current.playing = playing;
      setStatus(value);
    };
    const lost = () => { if (attempt === current) dispose('SIGNAL LOST'); };
    const onAir = () => settle('ON AIR', true);
    const wait = timeout => {
      if (attempt !== current) return;
      current.playing = true;
      current.stopped = false;
      setStatus('TUNING...');
      current.timer ??= setTimeout(() => {
        if (current.retry) settle('SIGNAL LOST');
        else lost();
      }, timeout);
    };
    const skipUnavailable = (count, index, advance, unavailable) => {
      if (attempt !== current) return;
      if (count < 2) { unavailable(); return; }
      if (++consecutiveFailures >= count) {
        dispose('SIGNAL LOST');
        showFeedMessage('No playable tracks found. Select Play to retry or tune to another frequency.');
        return;
      }
      const resume = current.playing;
      clearTimeout(current.timer);
      current.timer = undefined;
      if (resume) wait(12000);
      toast('SIGNAL LOST — Skipping unavailable track…');
      advance((index + 1) % count, resume);
    };

    try {
      const youtube = radioYouTubeSource(station.url);
      if (youtube) {
        const {videoId, playlistId, index, live} = youtube;
        const initialIndex = progress.stations[station.id]?.url === station.url ? saved.playlistIndex : (index ?? 0);
        const playlist = {listType: 'playlist', list: playlistId, index: initialIndex, startSeconds: saved.positionSeconds};
        let trackIndex = initialIndex, position = saved.positionSeconds, trackCount = 0;
        let player;
        let ready = false;
        let poll;
        const unavailable = () => {
          if (attempt !== current) return;
          dispose('SIGNAL BLOCKED');
          showFeedMessage('YouTube unavailable. Select Play to retry.');
        };
        current.snapshot = () => ({playlistIndex: trackIndex, positionSeconds: position});
        current.setModes = (loop, shuffled) => { if (ready && playlistId) { player.setLoop?.(loop === 'playlist'); player.setShuffle?.(shuffled); } };
        const refreshTrack = () => {
          if (!ready) return;
          const tracks = player.getPlaylist?.();
          trackCount = tracks?.length || 0;
          if (trackCount && trackIndex >= trackCount) { trackIndex = 0; position = 0; playlist.index = 0; playlist.startSeconds = 0; player.cuePlaylist(playlist); saveProgress(); }
          const value = player.getPlaylistIndex?.();
          if (playlistId && Number.isInteger(value) && value >= 0) {
            if (value !== trackIndex) { trackIndex = value; position = 0; saveProgress(); }
          }
          const time = player.getCurrentTime?.();
          if (Number.isFinite(time) && time >= 0 && current.playing && player.getPlayerState?.() === 1) {
            if (time > position) consecutiveFailures = 0;
            position = time;
          }
          trackReadout(player.getVideoData?.()?.title, playlistId ? trackIndex : -1, trackCount);
        };
        current.play = () => {
          wait(12000);
          if (ready) player.playVideo();
        };
        current.pause = () => { if (ready) { settle('PAUSED'); player.pauseVideo(); } };
        current.setVolume = value => { if (ready) player.setVolume(value * 100); };
        current.isMuted = () => ready && (player.isMuted?.() || player.getVolume?.() === 0);
        const cue = () => {
          if (playlistId) player.cuePlaylist(playlist);
          else player.cueVideoById(videoId);
        };
        current.reset = () => {
          refreshTrack();
          current.stopped = true;
          position = 0; playlist.index = trackIndex; playlist.startSeconds = 0; saveProgress();
          if (ready) {
            player.stopVideo();
            cue();
          }
          settle('STANDBY');
        };
        current.seekTarget = delta => {
          if (!ready || current.stopped || live || player.getVideoData?.()?.isLive) return null;
          const duration = player.getDuration();
          return duration > 0 ? radioSeekTarget(player.getCurrentTime(), delta, 0, duration) : null;
        };
        current.seek = time => player.seekTo(time, true);
        current.tracks = () => {
          if (!ready) return;
          const length = player.getPlaylist()?.length ?? 0;
          const position = player.getPlaylistIndex();
          return {previous: position > 0 && length > 1, next: position >= 0 && position < length - 1};
        };
        current.skip = direction => {
          consecutiveFailures = 0;
          wait(12000);
          if (direction === 'next') player.nextVideo();
          else player.previousVideo();
        };
        current.dispose = () => {
          clearInterval(poll);
          if (player) {
            try { if (ready) player.stopVideo(); } catch {}
            try { player.destroy(); } catch {}
          }
          playerSlot.replaceChildren();
        };
        if (autoplay) wait(12000);
        showFeedMessage('Connecting to YouTube…');
        loadYouTube().then(() => {
          if (attempt !== current) return;
          try {
            playerSlot.replaceChildren(Object.assign(document.createElement('div'), {id: 'radio-player'}));
            player = new window.YT.Player('radio-player', {
              height: '100%', width: '100%', videoId,
              playerVars: {
                playsinline: 1,
                origin: location.origin === 'null' ? undefined : location.origin,
                ...(playlistId && {listType: 'playlist', list: playlistId})
              },
              events: {
                onReady: event => {
                  if (attempt !== current) return;
                  ready = true;
                  current.retry = true;
                  event.target.setVolume(level() * 100);
                  current.setModes(loopMode, shuffle);
                  if (current.playing) {
                    if (playlistId) player.loadPlaylist(playlist);
                    else { if (saved.positionSeconds) player.seekTo(saved.positionSeconds, true); player.playVideo(); }
                  } else if (playlistId) cue();
                  else if (saved.positionSeconds) player.cueVideoById({videoId, startSeconds: saved.positionSeconds});
                  refreshTrack();
                  if (attempt === current) poll = setInterval(() => { refreshTrack(); syncTransport(); syncMeter(); }, 1000);
                },
                onStateChange: event => {
                  if (attempt !== current) return;
                  if (event.data === 1) {
                    current.stopped = false;
                    onAir();
                  } else if (!current.stopped) {
                    if (event.data === 2 && !consecutiveFailures) settle('PAUSED');
                    else if (event.data === 0 && !consecutiveFailures && loopMode === 'track') { player.seekTo(0, true); player.playVideo(); }
                    else if (event.data === 0 && !consecutiveFailures && !current.tracks()?.next) settle('STANDBY');
                    else if (event.data === 3) wait(12000);
                  }
                  refreshTrack();
                  if (event.data === 2 || event.data === 0) saveProgress();
                  syncTransport();
                },
                onError: event => {
                  if (attempt !== current) return;
                  const length = playlistId && event.target.getPlaylist?.()?.length || 0;
                  const failed = event.target.getPlaylistIndex?.();
                  skipUnavailable(length, Number.isInteger(failed) && failed >= 0 ? failed : trackIndex, (next, resume) => {
                    trackIndex = next;
                    position = 0;
                    playlist.index = next;
                    playlist.startSeconds = 0;
                    saveProgress();
                    if (resume) event.target.playVideoAt(next);
                    else cue();
                  }, unavailable);
                },
                onAutoplayBlocked: () => { if (current.playing) settle('PRESS PLAY'); }
              }
            });
            showFeedMessage('');
          } catch { unavailable(); }
        }).catch(unavailable);
        return;
      }
      const spotify = radioSpotifySource(station.url);
      const soundcloud = radioSoundCloudSource(station.url);
      if (spotify || soundcloud) {
        let controller, ready = false, position = saved.positionSeconds * 1000, duration = 0, count = 0, index = saved.playlistIndex;
        const soundPlayed = new Set([index]);
        let soundTitle = station.name;
        let widgetVolume = level() * 100;
        let nextVolumeCheck = 0;
        let soundRevision = 0;
        let soundErrorTimer;
        current.snapshot = () => ({playlistIndex: Math.max(0, index), positionSeconds: Math.max(0, position / 1000)});
        const unavailable = () => {
          if (attempt !== current) return;
          dispose('SIGNAL BLOCKED');
          showFeedMessage(`${spotify ? 'Spotify' : 'SoundCloud'} unavailable. Select Play to retry.`);
        };
        current.play = () => { current.stopped = false; wait(12000); if (ready) controller.play(); };
        current.pause = () => { if (ready) { settle('PAUSED'); controller.pause(); } };
        current.reset = () => {
          current.stopped = true;
          if (ready) {
            controller.pause();
            if (soundcloud) controller.seekTo(0);
            // Spotify has no stop method; pause preserves the current position.
          }
          position = 0; saveProgress();
          settle('STANDBY');
        };
        current.dispose = () => {
          clearTimeout(soundErrorTimer);
          if (controller) {
            try { controller.pause(); } catch {}
            if (spotify) { try { controller.destroy(); } catch {} }
          }
          playerSlot.replaceChildren();
        };
        if (soundcloud) {
          current.setVolume = value => {
            widgetVolume = value * 100;
            if (ready) controller.setVolume(widgetVolume);
          };
          current.isMuted = () => widgetVolume === 0;
          current.seekTarget = delta => ready && !current.stopped && duration > 0 ? radioSeekTarget(position, delta * 1000, 0, duration) : null;
          current.seek = value => { position = value; controller.seekTo(value); syncTransport(); };
          current.tracks = () => ({previous: ready && index > 0, next: ready && index >= 0 && index < count - 1});
          current.skip = direction => {
            consecutiveFailures = 0;
            if (direction === 'next') controller.next();
            else controller.prev();
          };
        }
        if (autoplay) wait(12000);
        showFeedMessage(`Connecting to ${spotify ? 'Spotify' : 'SoundCloud'}…`);
        const refreshSound = () => {
          const revision = ++soundRevision;
          const fresh = () => attempt === current && revision === soundRevision;
          controller.getCurrentSoundIndex(value => { if (fresh() && Number.isInteger(value) && value >= 0) { if (index !== value) { index = value; position = 0; saveProgress(); } trackReadout(soundTitle, index, count); syncTransport(); } });
          controller.getCurrentSound(sound => { if (fresh()) { soundTitle = sound?.title || station.name; trackReadout(soundTitle, index, count); } });
          controller.getDuration(value => { if (fresh()) { duration = value || 0; syncTransport(); } });
        };
        (spotify ? loadSpotify() : loadSoundCloud()).then(api => {
          if (attempt !== current) return;
          const element = document.createElement(spotify ? 'div' : 'iframe');
          element.id = 'radio-player';
          playerSlot.replaceChildren(element);
          if (spotify) {
            api.createController(element, {uri: spotify, width: '100%', height: '100%'}, instance => {
              if (attempt !== current) { instance.destroy(); return; }
              controller = instance;
              controller.addListener('ready', () => {
                if (attempt !== current) return;
                ready = true; current.retry = true; showFeedMessage('');
                if (current.playing) controller.play();
                syncTransport();
              });
              controller.addListener('playback_started', () => {
                if (attempt === current) { current.stopped = false; onAir(); }
              });
              controller.addListener('playback_update', event => {
                if (attempt !== current || current.stopped) return;
                if (Number.isFinite(event.data.position)) position = event.data.position;
                if (event.data.isPaused) saveProgress();
                if (event.data.isBuffering) wait(12000);
                else if (event.data.isPaused) settle('PAUSED');
                else onAir();
              });
            });
          } else {
            element.title = 'SoundCloud player';
            element.allow = 'autoplay';
            element.src = `https://w.soundcloud.com/player/?${new URLSearchParams({url: soundcloud, visual: 'true'})}`;
            controller = window.SC.Widget(element);
            const events = window.SC.Widget.Events;
            controller.bind(events.READY, () => {
              if (attempt !== current) return;
              ready = true; current.retry = true; controller.setVolume(level() * 100); showFeedMessage('');
              controller.getSounds(sounds => {
                if (attempt !== current) return;
                count = sounds?.length || 0;
                if (count && index >= count) { index = 0; position = 0; saveProgress(); }
                if (index > 0) controller.skip(index);
                if (position > 0) controller.seekTo(position);
                refreshSound();
                if (current.playing) controller.play();
              });
              syncTransport();
            });
            controller.bind(events.PLAY, () => { if (attempt === current) { current.stopped = false; refreshSound(); onAir(); } });
            controller.bind(events.PAUSE, () => { if (attempt === current && !current.stopped && !consecutiveFailures) { settle('PAUSED'); saveProgress(); } });
            controller.bind(events.PLAY_PROGRESS, event => {
              if (attempt !== current) return;
              if (current.playing && event.currentPosition > position) consecutiveFailures = 0;
              position = event.currentPosition;
              syncTransport();
              const now = performance.now();
              if (now < nextVolumeCheck) return;
              nextVolumeCheck = now + 750;
              controller.getVolume?.(value => {
                if (attempt !== current || !Number.isFinite(value)) return;
                widgetVolume = value;
                syncMeter();
              });
            });
            controller.bind(events.FINISH, () => {
              if (attempt !== current) return;
              if (loopMode === 'track') { controller.seekTo(0); controller.play(); return; }
              if (shuffle && count > 1) {
                soundPlayed.add(index);
                let remaining = Array.from({length:count}, (_, i) => i).filter(i => !soundPlayed.has(i));
                if (!remaining.length && loopMode === 'playlist') { soundPlayed.clear(); soundPlayed.add(index); remaining = Array.from({length:count}, (_, i) => i).filter(i => i !== index); }
                if (remaining.length) { const next = remaining[Math.floor(Math.random() * remaining.length)]; soundPlayed.add(next); controller.skip(next); controller.play(); return; }
                controller.pause(); settle('STANDBY'); return;
              }
              if (loopMode === 'playlist' && index >= count - 1 && count) { controller.skip(0); controller.play(); return; }
              refreshSound();
              if (!consecutiveFailures && index >= count - 1) settle('STANDBY');
            });
            if (events.ERROR) controller.bind(events.ERROR, () => {
              if (attempt !== current || soundErrorTimer !== undefined) return;
              if (count < 2) { unavailable(); return; }
              // A widget can emit ERROR before PLAY updates its current sound.
              const recover = failed => {
                if (soundErrorTimer !== timer) return;
                clearTimeout(timer);
                soundErrorTimer = undefined;
                skipUnavailable(count, Number.isInteger(failed) && failed >= 0 ? failed : index, (next, resume) => {
                  soundRevision++;
                  index = next;
                  position = duration = 0;
                  saveProgress();
                  trackReadout(station.name, index, count);
                  controller.skip(next);
                  if (resume) controller.play();
                }, unavailable);
              };
              const timer = setTimeout(recover, 250);
              soundErrorTimer = timer;
              controller.getCurrentSoundIndex(recover);
            });
          }
        }).catch(unavailable);
        return;
      }
      wait(12000);
      if (station.url === null) {
        const Context = window.AudioContext || window.webkitAudioContext;
        staticContext ??= new Context();
        const {source, filter, gain} = radioStatic(staticContext, level());
        current.setVolume = value => gain.gain.setTargetAtTime(value * 0.6, staticContext.currentTime, 0.03);
        current.dispose = () => {
          try { source.stop(); } catch {}
          source.disconnect();
          filter.disconnect();
          gain.disconnect();
        };
        source.connect(filter).connect(gain).connect(staticContext.destination);
        source.start();
        staticContext.resume().then(onAir, lost);
        return;
      }

      const tracks = radioDirectTracks(station);
      let trackIndex = saved.playlistIndex < tracks.length ? saved.playlistIndex : 0;
      const played = new Set([trackIndex]);
      let media, listeners, resumeAt = saved.playlistIndex === trackIndex ? saved.positionSeconds : 0;
      current.snapshot = () => ({playlistIndex: trackIndex, positionSeconds: resumeAt || media?.currentTime || 0});
      current.reset = () => {
        current.stopped = true;
        resumeAt = 0;
        media.pause();
        try { media.currentTime = 0; } catch {}
        saveProgress();
        settle('STANDBY');
      };
      current.play = () => {
        wait(12000);
        const signal = listeners.signal;
        media.play().catch(error => {
          if (signal.aborted || current.stopped || error.name === 'AbortError') return;
          if (error.name === 'NotAllowedError') settle('PRESS PLAY');
          else trackFailed();
        });
      };
      current.pause = () => media.pause();
      current.setVolume = value => { media.volume = value; };
      current.isMuted = () => media.muted || media.volume === 0;
      current.seekTarget = delta => {
        const time = media.currentTime;
        for (let i = 0; i < media.seekable.length; i++) {
          const start = media.seekable.start(i);
          const end = media.seekable.end(i);
          if (time >= start && time <= end) return radioSeekTarget(time, delta, start, end);
        }
        return null;
      };
      current.seek = time => { media.currentTime = time; };
      current.dispose = () => {
        if (!media) return;
        listeners.abort();
        media.pause();
        media.removeAttribute('src');
        media.load();
      };
      current.tracks = () => ({previous: trackIndex > 0, next: trackIndex < tracks.length - 1});
      current.skip = direction => {
        consecutiveFailures = 0;
        openTrack(trackIndex + (direction === 'next' ? 1 : -1), current.playing);
      };
      const trackFailed = () => {
        if (!current.stopped) skipUnavailable(tracks.length, trackIndex, openTrack, lost);
      };
      function openTrack(index, resume, position = 0) {
        current.dispose();
        trackIndex = index;
        resumeAt = position;
        // Each track owns its media element so delayed events cannot skip another track.
        media = new Audio();
        listeners = new AbortController();
        const listen = (event, handler) => media.addEventListener(event, handler, {signal: listeners.signal});
        listen('playing', onAir);
        listen('volumechange', syncMeter);
        listen('pause', () => { if (!media.error && !current.stopped) { settle('PAUSED'); saveProgress(); } });
        listen('loadedmetadata', () => {
          if (resumeAt && Number.isFinite(media.duration)) media.currentTime = Math.min(resumeAt, media.duration);
          resumeAt = 0;
        });
        listen('waiting', () => { if (!media.paused) wait(5000); });
        listen('stalled', () => { if (!media.paused) wait(5000); });
        listen('error', trackFailed);
        listen('ended', () => {
          if (loopMode === 'track') { openTrack(trackIndex, true); return; }
          if (shuffle && tracks.length > 1) {
            let remaining = tracks.map((_, index) => index).filter(index => !played.has(index));
            if (!remaining.length && loopMode === 'playlist') { played.clear(); played.add(trackIndex); remaining = tracks.map((_, index) => index).filter(index => index !== trackIndex); }
            if (remaining.length) { const next = remaining[Math.floor(Math.random() * remaining.length)]; played.add(next); openTrack(next, true); return; }
          } else if (current.tracks().next) { played.add(trackIndex + 1); openTrack(trackIndex + 1, true); return; }
          else if (loopMode === 'playlist') { played.clear(); played.add(0); openTrack(0, true); return; }
          dispose();
        });
        for (const event of ['loadedmetadata', 'progress', 'seeked']) listen(event, syncTransport);
        let lastTime = 0;
        listen('timeupdate', () => {
          if (!media.paused && !media.seeking && media.currentTime > lastTime) {
            consecutiveFailures = 0;
            onAir();
          }
          lastTime = media.currentTime;
          syncTransport();
        });
        media.volume = level();
        media.src = tracks[trackIndex];
        trackReadout(station.name, trackIndex, tracks.length);
        saveProgress();
        if (resume) current.play();
        else syncTransport();
      }
      openTrack(trackIndex, autoplay, resumeAt);
    } catch { lost(); }
  }

  function tune(next) {
    if (!next || next === station) return;
    const wasPlaying = Boolean(attempt?.playing);
    dispose();
    station = next;
    progress.activeId = station.id; writeProgress();
    renderStation();
    feedback('squelch');
    if (wasPlaying || radioYouTubeSource(station.url) || radioSpotifySource(station.url) || radioSoundCloudSource(station.url)) start(wasPlaying);
  }

  select.addEventListener('change', () => tune([...defaults, ...custom].find(item => item.id === select.value)));
  play.addEventListener('click', () => { if (attempt?.play) attempt.play(); else start(); });
  pause.addEventListener('click', () => attempt?.pause?.());
  stopButton.addEventListener('click', () => { if (attempt?.reset) attempt.reset(); else dispose(); });
  for (const [button, delta] of [[back, -10], [forward, 10]]) {
    button.addEventListener('click', () => {
      const target = attempt?.seekTarget?.(delta);
      if (target != null) attempt.seek(target);
    });
  }
  for (const [button, direction] of [[previous, 'previous'], [nextTrack, 'next']]) {
    button.addEventListener('click', () => {
      if (attempt?.tracks?.()?.[direction]) attempt.skip(direction);
    });
  }
  interference.addEventListener('click', () => {
    interference.setAttribute('aria-checked', String(interference.getAttribute('aria-checked') === 'false'));
  });
  const segments = get('volume-segments');
  for (let i = 1; i <= 10; i++) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'radio-volume-segment';
    button.setAttribute('aria-label', `Set radio volume to ${i * 10}%`);
    button.addEventListener('click', () => setVolume(i * 10)); segments.append(button);
  }
  function syncVolume() {
    get('volume-value').textContent = `${volume.value}%`;
    [...segments.children].forEach((button, index) => button.classList.toggle('active', Number(volume.value) >= (index + 1) * 10));
    attempt?.setVolume?.(level()); syncMeter();
  }
  function setVolume(value) { volume.value = String(Math.max(0, Math.min(100, value))); syncVolume(); savePreferences(); }
  get('volume-down').addEventListener('click', () => setVolume(Number(volume.value) - 10));
  get('volume-up').addEventListener('click', () => setVolume(Number(volume.value) + 10));
  volume.addEventListener('input', () => { syncVolume(); savePreferences(); });
  syncVolume();
  setInterval(() => { if (attempt?.playing) saveProgress(); }, 4000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(); });
  window.addEventListener('beforeunload', saveProgress);
  window.addEventListener('pagehide', () => dispose());
  window.addEventListener('pageshow', event => {
    if (event.persisted && (radioYouTubeSource(station.url) || radioSpotifySource(station.url) || radioSoundCloudSource(station.url))) start(false);
  });

  get('add').addEventListener('click', () => dialog.showModal());
  get('cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    form.reset();
    name.setCustomValidity('');
    url.setCustomValidity('');
  });
  form.addEventListener('input', event => event.target.setCustomValidity(''));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const streamUrl = radioStreamUrl(url.value.trim());
    name.setCustomValidity(name.value.trim() ? '' : 'Enter a station name.');
    url.setCustomValidity(streamUrl ? '' : 'Enter a valid HTTPS stream, YouTube, SoundCloud or Spotify URL, or Spotify URI.');
    if (!form.reportValidity()) return;
    const item = {
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: name.value.trim(), freq: freq.value.trim(), url: streamUrl, tag: 'CUSTOM STREAM'
    };
    custom.push(item);
    saveFrequencies();
    listStations();
    tune(item);
    dialog.close();
  });
  remove.addEventListener('click', () => {
    const removedId = station.id;
    custom = custom.filter(item => item !== station);
    saveFrequencies();
    tune(defaults.find(item => item.url === null) ?? defaults[0]);
    delete progress.stations[removedId]; writeProgress();
    listStations();
    select.focus({preventScroll: true});
  });

  const restoreStation = () => { const found = [...defaults, ...custom].find(item => item.id === progress.activeId); if (found && found !== station) tune(found); listStations(); };
  window.addEventListener("stalkerweb-gm-change", () => {
    saveProgress(); dispose();
    account = session.username ? `gm:${session.username.trim().toLowerCase()}` : "standard";
    loadAccount(); loadCustom(); station = deadFrequency;
    restoreStation(); renderStation(); syncVolume(); renderModes();
  });
  restoreStation();
  if (localFile) return;
  fetch('data/radio_stations.json').then(response => {
    if (!response.ok) throw new Error('Radio catalog unavailable');
    return response.json();
  }).then(items => {
    const streams = items.filter(item => item && typeof item.id === 'string' &&
      item.id !== deadFrequency.id && !item.id.startsWith('custom-') &&
      typeof item.name === 'string' && typeof item.freq === 'string' &&
      typeof item.tag === 'string' && radioStreamUrl(item.url));
    defaults = [deadFrequency, ...streams];
  }).catch(() => { defaults = bundledRadioStations; }).then(restoreStation);
}
