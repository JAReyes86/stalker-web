import {bundledRadioStations} from './loot-fallback.js';

const radioStorageKey = 'stalkerweb.radio.custom.v1';
const deadFrequency = bundledRadioStations.find(item => item.url === null);

export function radioYouTubeId(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    let id;
    if (host === 'youtu.be') id = url.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)) {
      const parts = url.pathname.split('/');
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else if (parts[1] === 'live' || parts[1] === 'embed') id = parts[2];
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id || '') ? id : null;
  } catch { return null; }
}

let youtubeApi;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve();
  if (youtubeApi) return youtubeApi;
  youtubeApi = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { previous?.(); resolve(); };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => { script.remove(); reject(new Error('YouTube unavailable')); };
    document.head.append(script);
  }).catch(error => { youtubeApi = null; throw error; });
  return youtubeApi;
}

function radioStreamUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname.toLowerCase()) && !radioYouTubeId(value)) return null;
    return url.href;
  } catch { return null; }
}

function radioFreqLabel(freq) {
  if (!freq) return '— MHz';
  return /\bMHz$/i.test(freq) ? freq : `${freq} MHz`;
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
    play.textContent = attempt ? 'Pause' : 'Play';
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
    get('feed').hidden = !radioYouTubeId(station.url);
  }

  function stop(value = 'STANDBY') {
    const old = attempt;
    attempt = null;
    if (old) {
      clearTimeout(old.timer);
      old.stop?.();
    }
    setStatus(value);
  }

  function start() {
    const current = {};
    attempt = current;
    const lost = () => { if (attempt === current) stop('SIGNAL LOST'); };
    const onAir = () => {
      if (attempt !== current) return;
      clearTimeout(current.timer);
      current.timer = undefined;
      setStatus('ON AIR');
    };
    const wait = timeout => {
      if (attempt !== current || current.timer !== undefined) return;
      setStatus('TUNING...');
      current.timer = setTimeout(lost, timeout);
    };
    wait(12000);

    try {
      const videoId = radioYouTubeId(station.url);
      if (videoId) {
        let player;
        let ready = false;
        current.setVolume = value => { if (ready) player.setVolume(value * 100); };
        current.stop = () => {
          if (player) {
            try { if (ready) player.stopVideo(); player.destroy(); } catch {}
          }
          get('feed').replaceChildren(Object.assign(document.createElement('h2'), {textContent: 'Signal Feed'}), Object.assign(document.createElement('div'), {id: 'radio-player'}));
        };
        loadYouTube().then(() => {
          if (attempt !== current) return;
          try {
            player = new window.YT.Player('radio-player', {
              height: '240', width: '100%', videoId,
              playerVars: {playsinline: 1, origin: location.origin === 'null' ? undefined : location.origin},
              events: {
                onReady: event => {
                  if (attempt !== current) return;
                  ready = true;
                  event.target.setVolume(level() * 100);
                  event.target.loadVideoById(videoId);
                },
                onStateChange: event => {
                  if (attempt !== current) return;
                  if (event.data === 1) onAir();
                  else if (event.data === 2 || event.data === 0) stop();
                  else if (event.data === 3) wait(12000);
                },
                onError: () => { if (attempt === current) stop('SIGNAL BLOCKED'); },
                onAutoplayBlocked: () => { if (attempt === current) stop('SIGNAL BLOCKED'); }
              }
            });
          } catch { if (attempt === current) stop('SIGNAL BLOCKED'); }
        }).catch(() => { if (attempt === current) stop('SIGNAL BLOCKED'); });
        return;
      }
      if (station.url === null) {
        const Context = window.AudioContext || window.webkitAudioContext;
        staticContext ??= new Context();
        const {source, filter, gain} = radioStatic(staticContext, level());
        current.setVolume = value => gain.gain.setTargetAtTime(value * 0.6, staticContext.currentTime, 0.03);
        current.stop = () => {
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
      current.setVolume = value => { media.volume = value; };
      current.stop = () => {
        listeners.abort();
        media.pause();
        media.removeAttribute('src');
        media.load();
      };
      const listen = (event, handler) => media.addEventListener(event, handler, {signal: listeners.signal});
      listen('playing', onAir);
      listen('waiting', () => wait(5000));
      listen('stalled', () => wait(5000));
      listen('error', lost);
      listen('ended', lost);
      let lastTime = 0;
      listen('timeupdate', () => {
        if (!media.paused && media.currentTime > lastTime) onAir();
        lastTime = media.currentTime;
      });
      media.volume = level();
      media.src = station.url;
      media.play().catch(lost);
    } catch { lost(); }
  }

  function tune(next) {
    if (!next || next === station) return;
    const wasPlaying = Boolean(attempt);
    stop();
    station = next;
    renderStation();
    feedback('squelch');
    if (wasPlaying) start();
  }

  select.addEventListener('change', () => tune([...defaults, ...custom].find(item => item.id === select.value)));
  play.addEventListener('click', () => { if (attempt) stop(); else start(); });
  volume.addEventListener('input', () => attempt?.setVolume(level()));
  window.addEventListener('pagehide', () => stop());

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
    url.setCustomValidity(streamUrl ? '' : 'Enter a valid HTTPS stream or YouTube video URL.');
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
