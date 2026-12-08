const echoRecording = 'assets/sounds/detectors/da-2-beep.ogg';
const uiRecordings = {click:'assets/sounds/ui/menu-click.ogg', tab:'assets/sounds/ui/menu-scroll.ogg'};

export class PdaAudio {
  constructor(host = globalThis) {
    this.host = host;
    this.enabled = true;
    this.volume = 1;
    this.categories = {click:true, tab:true, boot:true};
    try { const stored = JSON.parse(host.localStorage?.getItem('stalkerweb.sfx-categories.v1')); for (const key of Object.keys(this.categories)) if (typeof stored?.[key] === 'boolean') this.categories[key] = stored[key]; } catch {}
    try { const stored = host.localStorage?.getItem('stalkerweb.sfx-volume.v1'); if (stored !== null && stored !== undefined && Number.isFinite(Number(stored))) this.volume = Math.min(1, Math.max(0, Number(stored))); } catch {}
    try { this.enabled = host.localStorage?.getItem('stalkerweb.sfx.v1') !== 'off'; } catch {}
  }

  unlock() {
    if (!this.enabled) return;
    try {
      const Context = this.host.AudioContext || this.host.webkitAudioContext;
      if (!Context) return;
      if (!this.context || this.context.state === 'closed') {
        this.context = new Context();
        this.master = this.context.createGain();
        this.master.gain.value = 0.32 * this.volume;
        this.master.connect(this.context.destination);
        // A separate, limited bus gives the startup chord presence without
        // changing the level of the PDA's everyday mechanical sounds.
        this.bootGain = this.context.createGain();
        this.bootGain.gain.value = 0.85 * this.volume;
        if (this.context.createDynamicsCompressor) {
          this.bootLimiter = this.context.createDynamicsCompressor();
          this.bootLimiter.threshold.value = -10;
          this.bootLimiter.knee.value = 8;
          this.bootLimiter.ratio.value = 12;
          this.bootLimiter.attack.value = 0.003;
          this.bootLimiter.release.value = 0.18;
          this.bootGain.connect(this.bootLimiter);
          this.bootLimiter.connect(this.context.destination);
        } else this.bootGain.connect(this.context.destination);
        // Reuse a short noise buffer for every mechanical contact.
        this.noise = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * 0.04), this.context.sampleRate);
        const samples = this.noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      this.loadUiClips();
      if (this.context.state === 'suspended' && (!this.resuming || this.bootPending)) {
        this.resuming = Promise.resolve(this.context.resume()).then(() => {
          this.resuming = null;
          const pending = this.pending;
          const echo = this.pendingEcho;
          this.pending = null;
          this.pendingEcho = null;
          if (this.bootPending && this.enabled) { this.bootPending = false; this.play('boot'); }
          else if (pending) this.play(pending);
          if (echo) this.playEcho(echo);
        }, () => { this.resuming = null; this.pending = null; this.pendingEcho = null; });
      } else if (this.context.state === 'running' && this.bootPending) {
        this.bootPending = false;
        this.play('boot');
      }
    } catch { /* Unsupported/restricted environments must never interrupt the UI. */ }
  }

  loadUiClips() {
    if (this.host.location?.protocol === 'file:' || !this.host.fetch || !this.context.decodeAudioData || this.uiClips) return;
    this.uiClips = {};
    for (const [kind, path] of Object.entries(uiRecordings)) {
      this.host.fetch(path).then(response => response.ok ? response.arrayBuffer() : null)
        .then(bytes => bytes && this.context.decodeAudioData(bytes))
        .then(buffer => { if (buffer) this.uiClips[kind] = buffer; }).catch(() => {});
    }
  }

  requestBoot() {
    if (!this.enabled || !this.categories.boot) return;
    this.bootPending = true;
    this.unlock();
  }

  setCategory(key, enabled) {
    if (!Object.hasOwn(this.categories, key)) return;
    this.categories[key] = Boolean(enabled);
    if (key === 'boot' && !enabled) this.bootPending = false;
    if (this.pending === key && !enabled) this.pending = null;
    try { this.host.localStorage?.setItem('stalkerweb.sfx-categories.v1', JSON.stringify(this.categories)); } catch {}
  }

  setVolume(value) {
    if (!Number.isFinite(value)) return;
    this.volume = Math.min(1, Math.max(0, value));
    if (this.master) this.master.gain.value = 0.32 * this.volume;
    if (this.bootGain) this.bootGain.gain.value = 0.85 * this.volume;
    try { this.host.localStorage?.setItem('stalkerweb.sfx-volume.v1', String(this.volume)); } catch {}
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    try { this.host.localStorage?.setItem('stalkerweb.sfx.v1', enabled ? 'on' : 'off'); } catch {}
    // Cut off scheduled rattles too; do not replay them when sound is re-enabled.
    if (!enabled) { this.bootPending = false; this.silence(); }
    else this.unlock();
  }

  silence() {
    this.pending = null;
    this.stopEcho();
    try { this.context?.suspend()?.catch(() => {}); } catch {}
    for (const source of this.sources || []) { try { source.stop(); } catch {} }
    this.sources?.clear();
  }

  stopEcho() {
    this.pendingEcho = null;
    this.echoPlayback = null;
    for (const source of this.echoSources || []) { try { source.stop(); } catch {} }
    this.echoSources?.clear();
  }

  playEcho(signal) {
    this.stopEcho();
    if (!this.enabled || signal === 'none') return;
    this.unlock();
    if (this.context?.state !== 'running') {
      if (this.resuming) this.pendingEcho = signal;
      return;
    }
    const clip = this.loadEchoClip();
    if (!clip) {
      this.scheduleEcho(signal);
      return;
    }
    const playback = {};
    this.echoPlayback = playback;
    clip.then(buffer => {
      if (this.echoPlayback === playback && this.context.state === 'running') this.scheduleEcho(signal, buffer);
    });
  }

  loadEchoClip() {
    // Local file previews cannot reliably fetch neighboring assets.
    if (this.host.location?.protocol === 'file:' || !this.host.fetch || !this.context.decodeAudioData) return;
    this.echoClip ??= (async () => {
      const response = await this.host.fetch(echoRecording);
      if (!response.ok) return null;
      return this.context.decodeAudioData(await response.arrayBuffer());
    })().catch(() => null);
    return this.echoClip;
  }

  scheduleEcho(signal, clip) {
    const strong = signal === 'strong';
    const count = strong ? 5 : 2;
    const spacing = strong ? 0.15 : 0.46;
    const volume = strong ? 0.17 : 0.065;
    const now = this.context.currentTime;
    this.echoSources ??= new Set();
    try {
      for (let i = 0; i < count; i++) {
        const time = now + i * spacing;
        const source = clip ? this.echoSample(time, volume, clip) : this.voice(time, 0.045, volume, strong ? 1050 : 560);
        this.echoSources.add(source);
      }
    } catch {
      this.stopEcho();
      if (clip) this.scheduleEcho(signal);
    }
  }

  echoSample(time, volume, clip) {
    const source = this.context.createBufferSource();
    const envelope = this.context.createGain();
    source.buffer = clip;
    envelope.gain.value = volume;
    source.connect(envelope);
    envelope.connect(this.master);
    source.start(time);
    this.trackVoice(source, envelope);
    return source;
  }

  voice(time, duration, volume, frequency, noise = false, boot = false) {
    const ctx = this.context;
    const source = noise ? ctx.createBufferSource() : ctx.createOscillator();
    const envelope = ctx.createGain();
    let filter;
    if (noise) {
      source.buffer = this.noise;
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = frequency;
      source.connect(filter);
      filter.connect(envelope);
    } else {
      source.type = 'sine';
      source.frequency.setValueAtTime(frequency, time);
      if (!boot) source.frequency.exponentialRampToValueAtTime(frequency * 0.65, time + duration);
      source.connect(envelope);
    }
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(volume, time + (boot ? 0.14 : 0.002));
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    envelope.connect(boot ? this.bootGain : this.master);
    source.start(time);
    source.stop(time + duration);
    this.trackVoice(source, envelope, filter);
    return source;
  }

  trackVoice(source, envelope, filter) {
    this.sources ??= new Set();
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      this.echoSources?.delete(source);
      source.disconnect(); filter?.disconnect(); envelope.disconnect();
    };
  }

  play(kind = 'click') {
    if (!this.enabled || this.categories[kind] === false) return;
    if (this.context?.state !== 'running') {
      // The first keyboard action may arrive before resume() resolves.
      if (this.resuming) this.pending = kind;
      return;
    }
    try {
      const now = this.context.currentTime;
      // Bound overlapping voices during rapid input.
      const last = kind === 'squelch' ? 'lastSquelch' : 'lastPlay';
      if (now - (this[last] ?? -1) < 0.045) return;
      this[last] = now;
      if (this.uiClips?.[kind]) { this.echoSample(now, 0.32, this.uiClips[kind]); return; }
      const tick = (offset, gain = 0.12) => {
        this.voice(now + offset, 0.022, gain, 1100, true);
        this.voice(now + offset, 0.035, gain * 0.7, 135);
      };
      if (kind === 'squelch') {
        this.voice(now, 0.037, 0.2, 3600, true);
        this.voice(now + 0.028, 0.04, 0.12, 2400, true);
        this.voice(now + 0.062, 0.034, 0.08, 1300, true);
      } else if (kind === 'boot') {
        // Warm, sustained chord with a soft upper shimmer.
        for (const [offset, duration, gain, frequency] of [
          [0, 1.05, 0.22, 261.63], [0.04, 1.1, 0.19, 329.63],
          [0.08, 1.15, 0.17, 392], [0.14, 1.05, 0.13, 523.25],
          [0.20, 0.9, 0.07, 659.25]
        ]) this.voice(now + offset, duration, gain, frequency, false, true);
      } else if (kind === 'generate') {
        for (const offset of [0, 0.035, 0.083, 0.12, 0.18, 0.235]) tick(offset, 0.075);
        this.voice(now + 0.29, 0.12, 0.10, 205);
      } else if (kind === 'tab') {
        tick(0, 0.08);
        this.voice(now, 0.055, 0.10, 290);
        this.voice(now + 0.065, 0.07, 0.08, 210);
      } else tick(0);
    } catch { /* Includes partial Web Audio implementations in headless browsers. */ }
  }
}
