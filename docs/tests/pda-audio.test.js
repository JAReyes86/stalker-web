import test from 'node:test';
import assert from 'node:assert/strict';
import {PdaAudio} from '../pda-audio.js';

function environment(stored = null) {
  const sources = [], values = new Map([['stalkerweb.sfx.v1', stored]]);
  class Context {
    constructor() { this.state = 'suspended'; this.currentTime = 1; this.sampleRate = 44100; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { return {gain:{value:0,setValueAtTime(){},linearRampToValueAtTime(value){this.peak=value;},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}; }
    createBuffer() { return {getChannelData:() => new Float32Array(1764)}; }
    createBiquadFilter() { return {frequency:{},connect(){},disconnect(){}}; }
    createBufferSource() { return this.createOscillator(); }
    createOscillator() {
      const node = {frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(envelope){this.envelope=envelope;},disconnect(){},start(time){this.startTime=time;},stop(time){this.stopTime=time;}};
      sources.push(node);
      return node;
    }
  }
  return {sources, values, host:{AudioContext:Context,localStorage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}}};
}

test('audio is lazy, defaults on, and schedules distinct bounded sounds after unlock', () => {
  const {host,sources} = environment(), audio = new PdaAudio(host);
  audio.play('generate');
  assert.equal(audio.context, undefined);
  audio.unlock();
  assert.equal(audio.context.state, 'running');
  audio.play('click');
  assert.equal(sources.length, 2);
  audio.play('generate'); // Rapid duplicate events are coalesced.
  assert.equal(sources.length, 2);
  audio.context.currentTime += 1;
  audio.play('tab');
  assert.equal(sources.length, 6);
  audio.context.currentTime += 1;
  audio.play('generate');
  assert.equal(sources.length, 19);
  audio.play('squelch');
  assert.equal(sources.length, 22);
  for (const source of sources) assert.ok(source.stopTime > source.startTime);
});

test('mute persists, stops scheduled voices, and survives a fresh instance', async () => {
  const {host,sources,values} = environment(), audio = new PdaAudio(host);
  audio.unlock(); audio.play('generate'); audio.setEnabled(false);
  await Promise.resolve();
  assert.equal(values.get('stalkerweb.sfx.v1'), 'off');
  assert.ok(sources.every(source=>source.stopTime === undefined));
  assert.equal(audio.sources.size, 0);
  const muted = new PdaAudio(host);
  muted.unlock();
  muted.play('squelch');
  assert.equal(muted.context, undefined);
  audio.setEnabled(true);
  assert.equal(values.get('stalkerweb.sfx.v1'), 'on');
  assert.equal(audio.context.state, 'running');
});

test('missing APIs, denied storage, rejected resume and partial audio fail silently', async () => {
  const denied = {getItem(){throw Error('denied');},setItem(){throw Error('denied');}};
  for (const host of [{}, {localStorage:denied}, {AudioContext:class {constructor(){throw Error('blocked');}}}]) {
    const audio = new PdaAudio(host);
    assert.doesNotThrow(()=>{audio.unlock();audio.play();audio.setEnabled(false);audio.setEnabled(true);});
  }
  const {host} = environment();
  host.AudioContext.prototype.resume = () => Promise.reject(Error('blocked'));
  const audio = new PdaAudio(host);
  audio.unlock();
  await new Promise(resolve=>setImmediate(resolve));
  audio.context.state = 'running';
  audio.context.createOscillator = () => {throw Error('unavailable');};
  assert.doesNotThrow(()=>audio.play());
});

test('silence cuts pending generation audio on blur and allows a later unlock', async () => {
  const {host} = environment(), audio = new PdaAudio(host);
  audio.unlock(); audio.play('generate'); audio.silence();
  await Promise.resolve();
  assert.equal(audio.context.state, 'suspended');
  assert.equal(audio.sources.size, 0);
  audio.unlock();
  assert.equal(audio.context.state, 'running');
});

test('Echo ticks are bounded and a reroll or cancellation stops the previous cadence', async () => {
  const {host,sources} = environment();
  const audio = new PdaAudio(host);
  audio.playEcho('none');
  assert.equal(sources.length, 0);
  audio.playEcho('unstable');
  const weak = sources.slice();
  assert.equal(weak.length, 2);
  audio.playEcho('strong');
  const strong = sources.slice(weak.length);
  assert.equal(strong.length, 5);
  assert.ok(strong[1].startTime - strong[0].startTime < weak[1].startTime - weak[0].startTime);
  assert.ok(strong[0].envelope.gain.peak > weak[0].envelope.gain.peak);
  assert.ok(weak.every(source => source.stopTime === undefined));
  audio.stopEcho();
  assert.ok(strong.every(source => source.stopTime === undefined));

  let resume;
  await audio.resuming;
  audio.silence();
  audio.context.resume = () => new Promise(resolve => {
    resume = () => { audio.context.state = 'running'; resolve(); };
  });
  audio.playEcho('strong');
  audio.setEnabled(false);
  resume();
  await audio.resuming;
  assert.equal(sources.length, 7);
});

test('Echo falls back on a bad recording and discards a canceled load', async () => {
  const {host,sources} = environment();
  let finishDecode;
  host.AudioContext.prototype.decodeAudioData = () => new Promise((_, reject) => {
    finishDecode = reject;
  });
  host.fetch = async path => ({ok:path.includes('da-2-beep'),arrayBuffer:async () => new ArrayBuffer(0)});
  const audio = new PdaAudio(host);
  audio.playEcho('strong');
  audio.stopEcho();
  await new Promise(resolve => setImmediate(resolve));
  finishDecode(new Error('Unsupported recording'));
  await audio.echoClip;
  assert.equal(sources.length, 0);

  audio.playEcho('unstable');
  await audio.echoClip;
  assert.equal(sources.length, 2);
  assert.ok(sources.every(source => source.type === 'sine'));
});

test('the first keyboard action waits for resume, and blur discards pending audio', async () => {
  const {host,sources} = environment();
  let finishResume;
  host.AudioContext.prototype.resume = function () {
    return new Promise(resolve => { finishResume = () => { this.state = 'running'; resolve(); }; });
  };
  const audio = new PdaAudio(host);
  audio.unlock(); audio.play('tab');
  assert.equal(sources.length, 0);
  finishResume(); await Promise.resolve();
  assert.equal(sources.length, 4);
  audio.silence(); audio.unlock(); audio.play('generate'); audio.silence();
  finishResume(); await Promise.resolve();
  assert.equal(sources.length, 4);
});


test('boot retries blocked autoplay on a gesture, uses a limiter, and respects mute', async () => {
  const {host,sources} = environment();
  let attempts = 0, limiter;
  host.AudioContext.prototype.createDynamicsCompressor = () => limiter = {
    threshold:{}, knee:{}, ratio:{}, attack:{}, release:{}, connect(){}
  };
  host.AudioContext.prototype.resume = function () {
    attempts++;
    if (attempts === 1) return Promise.reject(new Error('NotAllowedError'));
    this.state = 'running'; return Promise.resolve();
  };
  const audio = new PdaAudio(host);
  audio.requestBoot();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sources.length, 0);
  assert.equal(audio.bootPending, true);
  audio.unlock();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sources.length, 5);
  assert.equal(audio.bootPending, false);
  assert.equal(limiter.ratio.value, 12);
  audio.setEnabled(false);
  audio.requestBoot(); audio.unlock();
  assert.equal(sources.length, 5);
});

test('volume persists and controls both interface and startup gains', () => {
  const {host,values} = environment(), audio = new PdaAudio(host);
  audio.setVolume(.5);
  assert.equal(values.get('stalkerweb.sfx-volume.v1'), '0.5');
  const restored = new PdaAudio(host);
  restored.unlock();
  assert.equal(restored.master.gain.value, .16);
  assert.equal(restored.bootGain.gain.value, .425);
  restored.setVolume(0);
  assert.equal(restored.master.gain.value, 0);
  assert.equal(restored.bootGain.gain.value, 0);
});

test('sound categories persist independently without changing the master mute', () => {
  const {host,values,sources} = environment(), audio = new PdaAudio(host);
  audio.setCategory('click', false); audio.setCategory('boot', false);
  assert.deepEqual(JSON.parse(values.get('stalkerweb.sfx-categories.v1')), {click:false,tab:true,boot:false});
  const restored = new PdaAudio(host); restored.requestBoot();
  assert.equal(restored.bootPending, undefined);
  restored.unlock(); restored.play('click'); assert.equal(sources.length, 0);
  restored.play('tab'); assert.ok(sources.length > 0);
  assert.equal(restored.enabled, true);
  restored.setEnabled(false); assert.equal(values.get('stalkerweb.sfx.v1'),'off');
  assert.equal(restored.categories.tab,true);
});

test('sampled UI sounds honor category, volume and mute settings', async () => {
  const {host,sources} = environment();
  host.fetch = async () => ({ok:true, arrayBuffer:async () => new ArrayBuffer(0)});
  host.AudioContext.prototype.decodeAudioData = async () => ({});
  const audio = new PdaAudio(host);
  audio.unlock();
  await new Promise(resolve => setImmediate(resolve));
  audio.setVolume(.5); audio.play('click');
  assert.equal(sources.length, 1);
  assert.equal(audio.master.gain.value, .16);
  audio.setCategory('tab', false); audio.play('tab');
  assert.equal(sources.length, 1);
  audio.setEnabled(false); audio.play('click');
  assert.equal(sources.length, 1);
});
