import {bundledRadioStations} from './loot-fallback.js';

const radioStorageKey = 'stalkerweb.radio.custom.v1';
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
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (youtubeHosts.includes(url.hostname.toLowerCase()) && !radioYouTubeSource(value)) return null;
    return url.href;
  } catch { return null; }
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

export function initPdaRadio(feedback, toast) {
  const get = id => document.getElementById(`radio-${id}`);
  const select = get('station');
  const play = get('play');
  const stopButton = get('stop');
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
  let custom = [];
  let attempt;
  let staticContext;
  try {
    const saved = JSON.parse(localStorage.getItem(radioStorageKey));
    if (Array.isArray(saved)) {
      custom = saved.filter(item => item && typeof item.id === 'string' && item.id.startsWith('custom-') &&
        typeof item.name === 'string' && typeof item.freq === 'string' && radioStreamUrl(item.url));
    }
  } catch {}

  function saveFrequencies() {
    try { localStorage.setItem(radioStorageKey, JSON.stringify(custom)); }
    catch { toast('Browser storage unavailable. Frequency changes last until reload.'); }
  }

  function setStatus(value) {
    if (status.textContent !== value) status.textContent = value;
    panel.dataset.radioStatus = value;
    syncTransport();
  }

  function syncTransport() {
    play.disabled = Boolean(attempt?.playing);
    stopButton.disabled = !attempt || attempt.stopped;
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
    renderStation();
  }

  function renderStation() {
    select.value = station.id;
    get('frequency').textContent = radioFreqLabel(station.freq);
    get('name').textContent = station.name;
    get('tag').textContent = station.tag;
    remove.hidden = !custom.includes(station);
    showFeedMessage(radioYouTubeSource(station.url) ? 'Connecting to YouTube…' :
      station.url === null ? 'Procedural static' : 'Audio-only frequency');
  }

  function dispose(value = 'STANDBY') {
    const old = attempt;
    attempt = null;
    if (old) {
      clearTimeout(old.timer);
      old.dispose?.();
    }
    setStatus(value);
  }

  function start(autoplay = true) {
    const current = {playing: autoplay, stopped: !autoplay};
    attempt = current;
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

    try {
      const youtube = radioYouTubeSource(station.url);
      if (youtube) {
        const {videoId, playlistId, index, live} = youtube;
        const playlist = {listType: 'playlist', list: playlistId, index};
        let player;
        let ready = false;
        let poll;
        const unavailable = () => {
          if (attempt !== current) return;
          dispose('SIGNAL BLOCKED');
          showFeedMessage('YouTube unavailable. Select Play to retry.');
        };
        current.play = () => {
          wait(12000);
          if (ready) player.playVideo();
        };
        current.setVolume = value => { if (ready) player.setVolume(value * 100); };
        const cue = () => {
          if (playlistId) player.cuePlaylist(playlist);
          else player.cueVideoById(videoId);
        };
        current.reset = () => {
          current.stopped = true;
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
                  if (current.playing) {
                    if (playlistId) player.loadPlaylist(playlist);
                    else player.playVideo();
                  } else if (playlistId) cue();
                  if (attempt === current) poll = setInterval(syncTransport, 1000);
                },
                onStateChange: event => {
                  if (attempt !== current) return;
                  if (event.data === 1) {
                    current.stopped = false;
                    onAir();
                  } else if (!current.stopped) {
                    if (event.data === 2) settle('PAUSED');
                    else if (event.data === 0 && !current.tracks()?.next) settle('STANDBY');
                    else if (event.data === 3) wait(12000);
                  }
                  syncTransport();
                },
                onError: () => settle('SIGNAL BLOCKED'),
                onAutoplayBlocked: () => { if (current.playing) settle('PRESS PLAY'); }
              }
            });
            showFeedMessage('');
          } catch { unavailable(); }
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

      // Each tune owns its media element so delayed events cannot affect a new station.
      const media = new Audio();
      const listeners = new AbortController();
      current.play = () => {
        wait(12000);
        media.play().catch(lost);
      };
      current.setVolume = value => { media.volume = value; };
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
        listeners.abort();
        media.pause();
        media.removeAttribute('src');
        media.load();
      };
      const listen = (event, handler) => media.addEventListener(event, handler, {signal: listeners.signal});
      listen('playing', onAir);
      listen('pause', () => settle('PAUSED'));
      listen('waiting', () => { if (!media.paused) wait(5000); });
      listen('stalled', () => { if (!media.paused) wait(5000); });
      listen('error', lost);
      listen('ended', () => dispose());
      for (const event of ['loadedmetadata', 'progress', 'seeked']) listen(event, syncTransport);
      let lastTime = 0;
      listen('timeupdate', () => {
        if (!media.paused && !media.seeking && media.currentTime > lastTime) onAir();
        lastTime = media.currentTime;
        syncTransport();
      });
      media.volume = level();
      media.src = station.url;
      current.play();
    } catch { lost(); }
  }

  function tune(next) {
    if (!next || next === station) return;
    const wasPlaying = Boolean(attempt?.playing);
    dispose();
    station = next;
    renderStation();
    feedback('squelch');
    if (wasPlaying || radioYouTubeSource(station.url)) start(wasPlaying);
  }

  select.addEventListener('change', () => tune([...defaults, ...custom].find(item => item.id === select.value)));
  play.addEventListener('click', () => { if (attempt?.play) attempt.play(); else start(); });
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
  volume.addEventListener('input', () => attempt?.setVolume(level()));
  window.addEventListener('pagehide', () => dispose());
  window.addEventListener('pageshow', event => {
    if (event.persisted && radioYouTubeSource(station.url)) start(false);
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
    url.setCustomValidity(streamUrl ? '' : 'Enter a valid HTTPS stream, YouTube video or playlist URL.');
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
    custom = custom.filter(item => item !== station);
    saveFrequencies();
    tune(defaults.find(item => item.url === null) ?? defaults[0]);
    listStations();
    select.focus({preventScroll: true});
  });

  listStations();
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
  }).catch(() => { defaults = bundledRadioStations; }).then(listStations);
}
