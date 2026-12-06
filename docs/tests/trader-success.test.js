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
  globalThis.fetch = async (url, options) => {
    requests.push(options);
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
    initBarkeep({items:{food:[{id:'beans',name:'Beans'}]}, getIcon:()=>null}, Promise.resolve(archive), ()=>{}, ()=>{});
    await new Promise(resolve => setTimeout(resolve, 0));
    elements.get('trader-add').click();
    elements.get('trader-add-form').listeners.submit({preventDefault(){}});
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.ok(state.traders.beard);
    // Select Barkeep and exercise both stock controls.
    elements.get('trader-list').children[0].click();
    const card = elements.get('barkeep-inventory').children[0].children[1].children[0];
    const controls = card.children[1].children.at(-1);
    controls.children[2].click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.equal(state.traders.barkeep.stock.beans, 13);
    // The synced render replaces the original controls.
    const newCard = elements.get('barkeep-inventory').children[0].children[1].children[0];
    newCard.children[1].children.at(-1).children[0].click();
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(elements.get('trader-sync-status').textContent, 'SYNCED');
    assert.equal(state.traders.barkeep.stock.beans, 12);
    assert.ok(requests.every(request => request.cache === 'no-store'));
  } finally { globalThis.setInterval = originalInterval; }
});

