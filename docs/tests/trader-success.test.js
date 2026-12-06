import assert from 'node:assert/strict';
import test from 'node:test';
import {initBarkeep} from '../barkeep.js';

test('successful add and stock edits stay synced', async () => {
  class Element {
    constructor() { this.listeners = {}; this.dataset = {}; this.children = []; this.classList = {toggle(){}}; this.options = []; this.hidden = false; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    click() { this.listeners.click?.({}); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; this.options = []; }
    add(option) { this.options.push(option); this.value = option.value; }
    setAttribute() {} removeAttribute() {} focus() {} showModal() {} close() {}
  }
  const elements = new Map();
  globalThis.document = {getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); }, createElement() { return new Element(); }, querySelectorAll() { return []; }};
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  const storage = new Map([['stalkerweb.trader-sync.v1', JSON.stringify({url:'https://sync.example', key:''})]]);
  globalThis.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)};
  const originalInterval = globalThis.setInterval;
  globalThis.setInterval = () => 0;
  let state = {traders:{barkeep:{defaults:{beans:12},stock:{beans:12}}}, revision:0, updated_at:'now'};
  const requests = [];
  let failRender = false;
  let waitForGet;
  let responseOverride;
  globalThis.fetch = async (url, options) => {
    requests.push({url, ...options});
    if (options.method === 'GET' && waitForGet) await waitForGet;
    if (responseOverride) return responseOverride;
    if (options.method === 'POST') {
      const body = JSON.parse(options.body);
      for (const [id, patch] of Object.entries(body.traders)) {
        const record = state.traders[id] ??= {defaults:{},stock:{}};
        if (patch.defaults) record.defaults = patch.defaults;
        if (patch.stock) Object.assign(record.stock, patch.stock);
      }
      state.revision++;
      if (body.traders.beard) failRender = true;
    }
    return {ok:true, status:200, json:async () => structuredClone(state)};
  };
  const entries = {barkeep:{id:'barkeep', title:'Barkeep', category:'Characters'}, beard:{id:'beard', title:'Beard', category:'Characters'}};
  const archive = {getEntry(id) { if (failRender) { failRender = false; throw new Error("render failure"); } return entries[id]; }, getEntries:() => Object.values(entries)};
  try {
    initBarkeep({items:{food:[{id:'beans',name:'Beans'}, {id:'new-item',name:'New item'}, {id:'pending-item',name:'Pending item'}]}, getIcon:()=>null}, Promise.resolve(archive), ()=>{}, ()=>{});
    await new Promise(resolve => setTimeout(resolve, 0));
    elements.get('trader-add').click();
    elements.get('trader-add-form').listeners.submit({preventDefault(){}});
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.ok(state.traders.beard);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[1].method, 'POST');
    assert.equal(requests[1].url, 'https://sync.example/api/traders');
    assert.deepEqual(JSON.parse(requests[1].body), {traders:{beard:{defaults:{}, stock:{}}}, revision:0});
    // Select Barkeep and exercise both stock controls.
    elements.get('trader-list').children[0].click();
    const card = elements.get('barkeep-inventory').children[0].children[1].children[0];
    const controls = card.children[1].children.at(-1);
    controls.children[2].click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.equal(state.traders.barkeep.stock.beans, 13);
    assert.equal(requests[3].method, 'POST');
    assert.deepEqual(JSON.parse(requests[3].body), {traders:{barkeep:{stock:{beans:13}}}, revision:1});
    // The synced render replaces the original controls.
    const newCard = elements.get('barkeep-inventory').children[0].children[1].children[0];
    newCard.children[1].children.at(-1).children[0].click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.equal(state.traders.barkeep.stock.beans, 12);
    assert.equal(requests[5].method, 'POST');
    assert.deepEqual(JSON.parse(requests[5].body), {traders:{barkeep:{stock:{beans:12}}}, revision:2});
    elements.get('trader-manage').click();
    elements.get('trader-stock-save').click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(requests[7].method, 'POST');
    assert.deepEqual(JSON.parse(requests[7].body), {traders:{barkeep:{defaults:{beans:12}, stock:{beans:12}}}, revision:3});
    let releaseGet;
    waitForGet = new Promise(resolve => { releaseGet = resolve; });
    elements.get('trader-manage').click();
    elements.get('trader-item').value = 'new-item';
    document.getElementById('trader-default');
    elements.get('trader-default').value = '4';
    elements.get('trader-default').valueAsNumber = 4;
    elements.get('trader-item-add').click();
    assert.equal(elements.get('trader-item').value, '');
    elements.get('trader-stock-save').click();
    let saved = JSON.parse(storage.get('stalkerweb.traders.v1'));
    let queue = JSON.parse(storage.get('stalkerweb.trader-sync-queue.v1'));
    assert.equal(saved.barkeep.defaults['new-item'], 4);
    assert.equal(saved.barkeep.stock['new-item'], 4);
    assert.equal(queue.length, 1);
    assert.equal(queue[0].defaults['new-item'], 4);
    waitForGet = null;
    releaseGet();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(requests[9].method, 'POST');
    assert.equal(JSON.parse(requests[9].body).traders.barkeep.defaults['new-item'], 4);
    // Saving an item still selected in the picker also commits it.
    elements.get('trader-manage').click();
    elements.get('trader-item').value = 'pending-item';
    elements.get('trader-default').value = '2';
    elements.get('trader-default').valueAsNumber = 2;
    elements.get('trader-stock-save').click();
    saved = JSON.parse(storage.get('stalkerweb.traders.v1'));
    queue = JSON.parse(storage.get('stalkerweb.trader-sync-queue.v1'));
    assert.equal(saved.barkeep.defaults['pending-item'], 2);
    assert.equal(saved.barkeep.stock['pending-item'], 2);
    assert.equal(queue[0].defaults['pending-item'], 2);
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(requests[11].method, 'POST');
    assert.equal(JSON.parse(requests[11].body).traders.barkeep.stock['pending-item'], 2);
    assert.ok(requests.every(request => request.cache === 'no-store'));
    const beforeInvalid = storage.get('stalkerweb.traders.v1');
    for (const badState of [
      {traders:{}, revision:0},
      {traders:{barkeep:{defaults:{beans:12},stock:{}}}, revision:1},
      {traders:{barkeep:{defaults:{beans:12},stock:{beans:'bad'}}}, revision:1}
    ]) {
      responseOverride = {ok:true, status:200, json:async () => badState};
      elements.get('barkeep-app').click();
      await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(elements.get('trader-sync-status').textContent, 'SYNC ERROR');
      assert.equal(storage.get('stalkerweb.traders.v1'), beforeInvalid);
    }
    responseOverride = {ok:false, status:500};
    elements.get('barkeep-app').click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNC ERROR');
    responseOverride = null;
    // A selection change while the dialog is open must not redirect its draft.
    elements.get('trader-manage').click();
    elements.get('trader-list').children[1].click();
    elements.get('trader-stock-save').click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(state.traders.barkeep.defaults.beans);
    assert.deepEqual(state.traders.beard.defaults, {});
  } finally { globalThis.setInterval = originalInterval; }
});

