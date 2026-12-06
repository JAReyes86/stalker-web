import {categoryLabel, kg, rarityLabel} from './loot.js';
import {itemVisual} from './item-viewer.js';

// Default policy only: item and character data always come from their catalogs.
export const barkeepDefaults = {
  beans:12, beer:12, bread:12, breadold:5, chili:6, chocolate:8, chocolate_p:6,
  conserva:10, corn:8, drink_crow:8, energy_drink:10, kolbasa:8, mineral_water:12,
  mre:5, nj_mre_snack1:4, nj_mre_mc3:4, nj_mre_mc1:4, nj_mre_mc2:4,
  nj_mre_snack2:4, nuts:8, protein:6, raisins:8, ration_ru:4, ration_ukr:4,
  salmon:6, sausage:8, tea:8, tomato:6, tushonka:10, vodka:10, vodka_quality:4,
  vodka2:6, water_drink:12, medkit:6, bandage:12, tourniquet:6
};
const storageKey = 'stalkerweb.traders.v1';
const oldStorageKey = 'stalkerweb.barkeep-stock.v1';
const validCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 999999;
const validMap = value => value && typeof value === 'object' && !Array.isArray(value);
const cleanCounts = value => Object.fromEntries(Object.entries(validMap(value) ? value : {}).filter(([, count]) => validCount(count)));

export function normalizeTraderApiUrl(value) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value.trim())) return '';
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return '';
    const path = url.pathname.replace(/\/+$/, '');
    url.pathname = path.endsWith('/api/traders') ? path : `${path}/api/traders`;
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

export function initBarkeep(viewer, encyclopedia, showEncyclopedia, toast) {
  const get = id => document.getElementById(id);
  const tile = get('barkeep-app'), launcher = get('roll-apps'), workspace = get('barkeep-workspace');
  const inventory = get('barkeep-inventory'), rail = get('trader-list');
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  let saved, legacy;
  try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
  try { legacy = JSON.parse(localStorage.getItem(oldStorageKey)); } catch {}
  const registry = {};
  if (validMap(saved)) for (const [id, record] of Object.entries(saved)) {
    if (validMap(record) && validMap(record.defaults)) {
      const defaults = cleanCounts(record.defaults), current = cleanCounts(record.stock);
      registry[id] = {defaults, stock:Object.fromEntries(Object.entries(defaults).map(([item, count]) => [item, Object.hasOwn(current, item) ? current[item] : count]))};
    }
  }
  if (!Object.hasOwn(registry, 'barkeep')) {
    const old = cleanCounts(legacy);
    registry.barkeep = {defaults:{...barkeepDefaults}, stock:Object.fromEntries(Object.entries(barkeepDefaults).map(([id, count]) => [id, Object.hasOwn(old, id) ? old[id] : count]))};
  }
  const configKey = 'stalkerweb.trader-sync.v1', queueKey = 'stalkerweb.trader-sync-queue.v1';
  let config = {}, queue = [], busy = false, generation = 0;
  try { config = JSON.parse(localStorage.getItem(configKey)) || {}; } catch {}
  try { queue = JSON.parse(localStorage.getItem(queueKey)) || []; } catch {}
  config = {url:normalizeTraderApiUrl(config.url), key:typeof config.key === 'string' ? config.key : ''};
  queue = Array.isArray(queue) ? queue.filter(op => normalizeTraderApiUrl(op?.url)) : [];
  for (const op of queue) op.url = normalizeTraderApiUrl(op.url);
  const status = state => { const badge = get('trader-sync-status'); badge.textContent = state; badge.dataset.state = state; };
  const cache = () => { try { localStorage.setItem(storageKey, JSON.stringify(registry)); localStorage.setItem(queueKey, JSON.stringify(queue)); } catch { toast('Browser storage unavailable. Changes last until refresh.'); } };
  const apply = (target, op) => {
    if (op.type === 'add') { if (!target[op.id]) target[op.id] = {defaults:{}, stock:{}}; }
    else if (target[op.id] && op.type === 'count' && Object.hasOwn(target[op.id].defaults, op.item)) {
      target[op.id].stock[op.item] = Math.max(0, Math.min(999999, target[op.id].stock[op.item] + op.delta));
    } else if (target[op.id] && op.type === 'reset') target[op.id].stock = {...target[op.id].defaults};
    else if (target[op.id] && op.type === 'setup') {
      const old = target[op.id].stock; target[op.id].defaults = {...op.defaults};
      target[op.id].stock = Object.fromEntries(Object.entries(op.defaults).map(([id, count]) => [id, Object.hasOwn(old, id) ? old[id] : count]));
    }
  };
  const save = op => { if (config.url && op) queue.push({...op, url:config.url}); cache(); if (config.url) sync(); };
  async function sync() {
    if (!config.url || busy) return;
    busy = true; const current = generation, url = config.url, key = config.key || '';
    status('SYNCING...');
    try {
      const request = async (method, body) => {
        const options = {method, cache:'no-store', redirect:'error', signal:AbortSignal.timeout(8000)};
        if (body) {
          options.headers = {'Content-Type':'application/json'};
          if (key) options.headers['X-GM-Key'] = key;
          options.body = JSON.stringify(body);
        }
        let response;
        try { response = await fetch(url, options); }
        catch { throw new Error('offline'); }
        if (response.status === 401 || response.status === 403) throw new Error('auth');
        return response;
      };
      const readState = async response => {
        if (!response.ok) throw new Error('sync');
        const remote = await response.json();
        if (!validMap(remote?.traders) || !Number.isSafeInteger(remote.revision) || remote.revision < 0 ||
            Object.values(remote.traders).some(record => !validMap(record) || !validMap(record.defaults) || !validMap(record.stock) ||
              Object.values(record.defaults).some(count => !validCount(count)) ||
              Object.values(record.stock).some(count => !validCount(count)) ||
              Object.keys(record.defaults).some(id => !Object.hasOwn(record.stock, id)))) throw new Error('sync');
        return remote;
      };
      let remote = await readState(await request('GET'));
      let conflicts = 0;
      while (current === generation && queue.some(op => op.url === url)) {
        const op = queue.find(op => op.url === url);
        const state = structuredClone(remote.traders); apply(state, op);
        const record = state[op.id];
        if (!record || (op.type === 'count' && !Object.hasOwn(record.stock, op.item))) throw new Error('sync');
        const patch = op.type === 'count' ? {stock:{[op.item]:record.stock[op.item]}} : op.type === 'reset' ? {stock:record.stock} : {defaults:record.defaults, stock:record.stock};
        const response = await request('POST', {traders:{[op.id]:patch}, revision:remote.revision});
        if (response.status === 409) {
          if (++conflicts > 5) throw new Error('sync');
          remote = await readState(await request('GET'));
          continue;
        }
        remote = await readState(response);
        conflicts = 0;
        queue.splice(queue.indexOf(op), 1);
        cache();
      }
      if (current !== generation) return;
      if (!Object.keys(remote.traders).length) throw new Error('sync');
      const changed = JSON.stringify(registry) !== JSON.stringify(remote.traders);
      if (changed) {
        for (const id of Object.keys(registry)) delete registry[id];
        Object.assign(registry, remote.traders);
      }
      cache();
      status('SYNCED');
      try {
        if (archive && (!registry[selected] || !archive.getEntry(selected))) selected = Object.keys(registry).find(id => archive.getEntry(id)?.category === 'Characters');
        if (changed && archive && selected) render();
      } catch (error) { console.error('Unable to render synced traders', error); }
    } catch (error) { if (current === generation) status(error.message === 'auth' ? 'AUTH ERROR' : error.message === 'offline' ? 'LOCAL / OFFLINE' : 'SYNC ERROR'); }
    finally { busy = false; if (current !== generation && config.url) sync(); }
  }
  const urlInput = get('trader-api-url'), keyInput = get('trader-gm-key');
  urlInput.value = config.url || ''; keyInput.value = config.key || '';
  get('trader-sync-save').addEventListener('click', () => {
    const url = normalizeTraderApiUrl(urlInput.value);
    if (urlInput.value.trim() && !url) { toast('Enter an HTTPS API URL.'); return; }
    urlInput.value = url;
    config = {url, key:keyInput.value}; generation++;
    try { localStorage.setItem(configKey, JSON.stringify(config)); } catch { toast('Browser storage unavailable. Settings last until refresh.'); }
    status('LOCAL / OFFLINE'); if (config.url) sync();
    toast('Trader sync settings saved.');
  });
  setInterval(() => { if (!workspace.hidden && !document.getElementById('dice').hidden && config.url) sync(); }, 15000);
  const items = new Map(Object.entries(viewer.items).flatMap(([category, group]) => group.map(item => [item.id, {item, category}])));
  let archive, selected = 'barkeep', draft = {}, draftTrader;
  const portrait = (entry, className) => {
    if (!entry.image) return node('span', className + ' trader-placeholder', '◈');
    const img = node('img', className); img.src = entry.image; img.alt = ''; return img;
  };
  function renderRail() {
    rail.replaceChildren();
    for (const id of Object.keys(registry)) {
      const entry = archive.getEntry(id);
      if (!entry || entry.category !== 'Characters') continue;
      const button = node('button', 'trader-rail-entry'); button.type = 'button'; button.dataset.traderId = id;
      button.setAttribute('aria-pressed', String(id === selected));
      button.append(portrait(entry, 'trader-rail-portrait'), node('span', '', entry.title));
      button.addEventListener('click', () => { selected = id; render(); });
      rail.append(button);
    }
  }
  function renderInventory() {
    const record = registry[selected]; inventory.replaceChildren();
    for (const [category, group] of Object.entries(viewer.items)) {
      const available = group.filter(item => Object.hasOwn(record.defaults, item.id));
      if (!available.length) continue;
      const section = node('section', 'item-group'), grid = node('div', 'item-grid');
      section.append(node('h2', '', categoryLabel(category)), grid);
      for (const item of available) {
        const card = node('article', 'item-card barkeep-card'); card.dataset.itemId = item.id;
        const info = node('div', 'item-info'), title = node('button', 'barkeep-item-name', item.name);
        title.type = 'button'; title.addEventListener('click', () => viewer.openDetails(item.id));
        const badges = node('div', 'item-badges'); badges.append(node('span', 'category-badge', categoryLabel(category)));
        if (item.rarity) badges.append(node('span', 'rarity-badge', rarityLabel(item.rarity)));
        info.append(title, badges);
        if (item.cost != null) info.append(node('div', 'barkeep-price', `Cost: ${item.cost}`));
        if (Number.isFinite(item.weight_kg)) info.append(node('small', '', kg(item.weight_kg)));
        const controls = node('div', 'barkeep-stock'), minus = node('button', '', '−'), plus = node('button', '', '+'), count = node('output', 'barkeep-count');
        minus.type = plus.type = 'button';
        minus.setAttribute('aria-label', `Decrease stock of ${item.name}`); plus.setAttribute('aria-label', `Increase stock of ${item.name}`);
        count.setAttribute('aria-label', `Stock of ${item.name}`); count.setAttribute('aria-live', 'polite');
        const update = () => { const amount = record.stock[item.id]; count.textContent = amount === 0 ? '0 · Out of stock' : `${amount} in stock`; card.classList.toggle('out-of-stock', amount === 0); };
        minus.addEventListener('click', () => { record.stock[item.id] = Math.max(0, record.stock[item.id] - 1); update(); save({type:'count', id:selected, item:item.id, delta:-1}); });
        plus.addEventListener('click', () => { record.stock[item.id] = Math.min(999999, record.stock[item.id] + 1); update(); save({type:'count', id:selected, item:item.id, delta:1}); });
        controls.append(minus, count, plus); info.append(controls);
        card.append(itemVisual(category, viewer.getIcon(item.id)), info); grid.append(card); update();
      }
      inventory.append(section);
    }
    if (!inventory.children.length) inventory.append(node('p', 'hint', 'No stock configured. Use Manage Stock to add items.'));
    inventory.scrollTop = 0;
  }
  function render() {
    const entry = archive.getEntry(selected);
    renderRail(); get('trader-name').textContent = entry.title;
    const image = get('barkeep-portrait'); image.hidden = !entry.image;
    if (entry.image) { image.src = entry.image; image.alt = entry.title; } else { image.removeAttribute('src'); image.alt = ''; }
    get('barkeep-lore').hidden = false;
    renderInventory();
  }
  function renderSetup() {
    const container = get('trader-stock-setup'); container.replaceChildren();
    for (const [id, count] of Object.entries(draft)) {
      const found = items.get(id); if (!found) continue;
      const row = node('div', 'trader-setup-row');
      const label = node('label', '', found.item.name); const input = node('input');
      input.type = 'number'; input.min = '0'; input.max = '999999'; input.required = true; input.value = count;
      input.setAttribute('aria-label', `Default stock of ${found.item.name}`);
      input.addEventListener('input', () => { draft[id] = input.value === '' ? null : input.valueAsNumber; });
      const remove = node('button', '', 'Remove'); remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${found.item.name}`);
      remove.addEventListener('click', () => { delete draft[id]; renderSetup(); });
      row.append(label, input, remove); container.append(row);
    }
    if (!container.children.length) container.append(node('p', 'hint', 'No items configured yet.'));
  }
  tile.addEventListener('click', () => { launcher.hidden = true; workspace.hidden = false; inventory.scrollTop = 0; get('barkeep-title').focus({preventScroll:true}); sync(); });
  get('barkeep-back').addEventListener('click', () => { workspace.hidden = true; launcher.hidden = false; tile.focus({preventScroll:true}); });
  get('barkeep-lore').addEventListener('click', () => { showEncyclopedia(); archive.openById(selected); });
  get('barkeep-reset').addEventListener('click', () => { registry[selected].stock = {...registry[selected].defaults}; save({type:'reset', id:selected}); renderInventory(); });
  get('trader-add').addEventListener('click', () => {
    const select = get('trader-character'); select.replaceChildren();
    for (const entry of archive.getEntries('Characters').filter(entry => !Object.hasOwn(registry, entry.id))) select.add(new Option(entry.title, entry.id));
    get('trader-add-submit').disabled = !select.options.length;
    get('trader-add-hint').textContent = select.options.length ? 'Choose a character, then set up their stock.' : 'All Encyclopedia characters are already linked.';
    get('trader-add-dialog').showModal();
  });
  get('trader-add-form').addEventListener('submit', event => {
    event.preventDefault(); const id = get('trader-character').value;
    if (!id || Object.hasOwn(registry, id) || archive.getEntry(id)?.category !== 'Characters') return;
    registry[id] = {defaults:{}, stock:{}}; selected = id; save({type:'add', id}); get('trader-add-dialog').close(); render(); get('trader-manage').click();
  });
  get('trader-manage').addEventListener('click', () => { draftTrader = selected; draft = {...registry[selected].defaults}; get('trader-item').value = ''; renderSetup(); get('trader-stock-dialog').showModal(); });
  const addSelectedItem = () => {
    const id = get('trader-item').value, input = get('trader-default');
    if (!items.has(id)) { toast('Choose an item to add.'); return false; }
    if (input.value === '' || !validCount(input.valueAsNumber)) { input.reportValidity(); return false; }
    draft[id] = input.valueAsNumber; get('trader-item').value = ''; renderSetup();
    return true;
  };
  get('trader-item-add').addEventListener('click', addSelectedItem);
  get('trader-stock-save').addEventListener('click', () => {
    if (get('trader-item').value && !addSelectedItem()) return;
    if (Object.values(draft).some(value => !validCount(value))) { toast('Enter whole default quantities from 0 to 999999.'); return; }
    const record = registry[draftTrader];
    if (!record) { toast('This trader is no longer available.'); return; }
    const previous = record.stock;
    record.defaults = {...draft}; record.stock = Object.fromEntries(Object.entries(draft).map(([id, count]) => [id, Object.hasOwn(previous, id) ? previous[id] : count]));
    save({type:'setup', id:draftTrader, defaults:{...draft}}); get('trader-stock-dialog').close(); renderInventory();
  });
  for (const button of document.querySelectorAll('[data-close-trader-dialog]')) button.addEventListener('click', () => get(button.dataset.closeTraderDialog).close());
  get('trader-stock-cancel').addEventListener('click', () => get('trader-stock-dialog').close());
  encyclopedia.then(result => {
    archive = result;
    const select = get('trader-item');
    for (const [category, group] of Object.entries(viewer.items)) {
      const optgroup = node('optgroup'); optgroup.label = categoryLabel(category);
      for (const item of group) optgroup.append(new Option(item.name, item.id));
      select.append(optgroup);
    }
    render(); tile.disabled = false;
  });
}
