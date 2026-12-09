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
export const normalizeGmUsername = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'gm';
export function snapshotFilename(username, date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `trader_stock_${normalizeGmUsername(username)}_${pad(date.getMonth()+1)}-${pad(date.getDate())}-${pad(date.getFullYear()%100)}_${pad(date.getHours())}${pad(date.getMinutes())}.json`;
}
const oldStorageKey = 'stalkerweb.barkeep-stock.v1';
const validCount = value => Number.isSafeInteger(value) && value >= 0 && value <= 999999;
const validMap = value => value && typeof value === 'object' && !Array.isArray(value);
const cleanCounts = value => Object.fromEntries(Object.entries(validMap(value) ? value : {}).filter(([, count]) => validCount(count)));

function traderRecord(record) {
  const defaults = cleanCounts(record.defaults);
  return {...record, defaults, stock:{...defaults, ...cleanCounts(record.stock)}};
}

function importTraders(json) {
  const traders = JSON.parse(json)?.traders;
  if (!validMap(traders) || !Object.hasOwn(traders, 'barkeep')) {
    throw new Error('Choose a trader JSON file that includes Barkeep.');
  }
  const records = Object.entries(traders);
  const validCounts = counts => validMap(counts) && Object.entries(counts).every(
    ([item, count]) => item.trim() && validCount(count)
  );
  for (const [id, record] of records) {
    if (!id.trim() || !validMap(record) || !validCounts(record.defaults) || !validCounts(record.stock)) {
      throw new Error('Each trader needs defaults and stock with whole quantities from 0 to 999999.');
    }
  }
  return Object.fromEntries(records.map(([id, record]) => [id, traderRecord(record)]));
}

export function initBarkeep(viewer, encyclopedia, showEncyclopedia, toast, sync = {}) {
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
  let registry = Object.create(null);
  if (validMap(saved)) {
    for (const [id, record] of Object.entries(saved)) {
      if (validMap(record) && validMap(record.defaults)) registry[id] = traderRecord(record);
    }
  }
  if (!Object.hasOwn(registry, 'barkeep')) {
    const stock = cleanCounts(legacy);
    registry.barkeep = {defaults:{...barkeepDefaults}, stock:{...barkeepDefaults, ...stock}};
  }
  let scheduleSync = () => {};
  const save = (localEdit = true) => {
    if (localEdit) scheduleSync();
    try {
      localStorage.setItem(storageKey, JSON.stringify(registry));
      return true;
    } catch {
      toast('Browser storage unavailable. Changes last until refresh.');
      return false;
    }
  };
  const items = new Map(Object.entries(viewer.items).flatMap(([category, group]) => group.map(item => [item.id, {item, category}])));
  let archive, selected = 'barkeep', draft = {};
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
        minus.addEventListener('click', () => { record.stock[item.id] = Math.max(0, record.stock[item.id] - 1); update(); save(); });
        plus.addEventListener('click', () => { record.stock[item.id] = Math.min(999999, record.stock[item.id] + 1); update(); save(); });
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
  tile.addEventListener('click', () => { launcher.hidden = true; workspace.hidden = false; inventory.scrollTop = 0; get('barkeep-title').focus({preventScroll:true}); loadLatest(); });
  get('barkeep-back').addEventListener('click', () => { workspace.hidden = true; launcher.hidden = false; tile.focus({preventScroll:true}); });
  get('barkeep-lore').addEventListener('click', () => { showEncyclopedia(); archive.openById(selected); });
  get('barkeep-reset').addEventListener('click', () => { registry[selected].stock = {...registry[selected].stock, ...registry[selected].defaults}; save(); renderInventory(); });
  const snapshotStatus = get('trader-sync-status');
  const markerKey = 'stalkerweb.snapshot-seen.v1';
  const syncKey = 'stalkerweb.trader-sync.v2';
  const session = sync.session || {username:'', key:''};
  const base = sync.proxyBase || 'https://stalkerbot-trader-proxy.janandreireyes86.workers.dev';
  let persisted = {}; try { persisted = JSON.parse(localStorage.getItem(syncKey) || '{}'); } catch {}
  let revision = Number.isSafeInteger(persisted.revision) ? persisted.revision : null;
  let dirty = !!persisted.dirty || (!!saved && revision === null);
  let conflict = false, timer, inflight = false, generation = 0, latestSnapshot = null;
  const persistSync = () => { try { localStorage.setItem(syncKey,JSON.stringify({revision,dirty})); } catch {} };
  const seen = () => { try { return localStorage.getItem(markerKey) || ''; } catch { return ''; } };
  const markSeen = value => { try { localStorage.setItem(markerKey, value); } catch {} };
  function downloadSnapshot(filename, payload) {
    const file = new Blob([JSON.stringify(payload, null, 2) + '\n'], {type:'application/json'});
    const link = node('a'); link.href = URL.createObjectURL(file); link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const validSnapshot = result => Number.isSafeInteger(result?.revision) && result.revision >= 0 && validMap(result.traders);
  async function checkLatest() {
    snapshotStatus.textContent = 'Checking for snapshots…';
    try {
      const response = await fetch(base + '/snapshot/latest',{cache:'no-store'});
      if (response.status === 404) { snapshotStatus.textContent = 'No snapshot exists yet; using local stock.'; return null; }
      if (!response.ok) throw Error();
      const result = await response.json();
      if (!validSnapshot(result)) throw Error();
      importTraders(JSON.stringify(result));
      latestSnapshot = result;
      snapshotStatus.textContent = revision === result.revision ? 'Latest snapshot is up to date.' : 'Newer snapshot available.';
      return result;
    } catch { snapshotStatus.textContent = 'Offline or service unavailable; using local stock.'; return null; }
  }
  async function loadLatest() {
    const result = await checkLatest(); if (!result) return;
    const incoming = importTraders(JSON.stringify(result));
    if (dirty) {
      if (revision === null && JSON.stringify(incoming) === JSON.stringify(registry)) { dirty = false; }
      else { conflict = revision !== result.revision; snapshotStatus.textContent = conflict ? 'Local changes conflict with server; export a backup before resolving.' : 'Local changes pending sync.'; persistSync(); if (!conflict && session.key) scheduleSync(); return; }
    }
    registry = incoming; revision = result.revision; conflict = false; persistSync(); save(false);
    if (!Object.hasOwn(registry, selected)) selected = 'barkeep';
    if (archive) render();
    snapshotStatus.textContent = 'Latest trader stock loaded.';
  }
  async function pushChanges() {
    clearTimeout(timer);
    if (!dirty || conflict || inflight || !session.key || !session.username) return;
    if (revision === null) { snapshotStatus.textContent = 'Local changes need a server revision; export a backup before resolving.'; return; }
    inflight = true; const started = generation;
    const payload = JSON.stringify({traders:registry,revision});
    snapshotStatus.textContent = 'Syncing trader stock…';
    try {
      const response = await fetch(base + '/snapshot',{method:'POST',headers:{'Content-Type':'application/json','X-GM-Key':session.key,'X-GM-User':session.username},body:payload});
      if (response.status === 409) { conflict = true; snapshotStatus.textContent = 'Sync conflict: local changes retained. Export a backup and review the latest snapshot.'; return; }
      if (!response.ok) throw Error();
      const result = await response.json(); if (!validSnapshot(result)) throw Error();
      revision = result.revision; dirty = generation !== started; persistSync();
      snapshotStatus.textContent = dirty ? 'Local changes pending sync.' : 'Trader stock synced.';
    } catch { snapshotStatus.textContent = 'Sync failed; local changes retained.'; }
    finally { inflight = false; if (dirty && generation !== started && !conflict) timer = setTimeout(pushChanges,800); }
  }
  scheduleSync = () => { dirty = true; generation++; persistSync(); clearTimeout(timer); if (session.key && !conflict) timer = setTimeout(pushChanges,800); };
  window.addEventListener('stalkerweb-gm-change', () => { clearTimeout(timer); if (session.key) loadLatest(); });
  get('trader-check').addEventListener('click', checkLatest);
  get('trader-latest').addEventListener('click', async () => {
    const result = await checkLatest(); if (!result) return;
    downloadSnapshot(snapshotFilename(session.username || 'gm'), result);
    markSeen(result.updated_at || ''); snapshotStatus.textContent = 'Latest snapshot downloaded.';
  });
  get('trader-export').addEventListener('click', () => {
    const now = new Date();
    const signature = {exported_by:normalizeGmUsername(session.username || 'gm'), exported_at:now.toISOString(), format:'stalkerweb.trader-stock.v1'};
    downloadSnapshot(snapshotFilename(session.username || 'gm', now), {signature, traders:registry});
    markSeen(signature.exported_at); snapshotStatus.textContent = 'Local snapshot downloaded.';
  });
  const importButton = get('trader-import'), importFile = get('trader-import-file');
  importButton.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', async () => {
    const file = importFile.files[0];
    if (!file) return;
    importButton.disabled = true;
    try {
      const raw = await file.text();
      const imported = importTraders(raw);
      if (!window.confirm('Replace this browser’s trader stock with the selected file?')) return;
      get('trader-add-dialog').close();
      get('trader-stock-dialog').close();
      registry = imported;
      try { const exportedAt = JSON.parse(raw)?.signature?.exported_at; if (Number.isFinite(Date.parse(exportedAt))) markSeen(exportedAt); } catch {}
      if (!Object.hasOwn(registry, selected)) selected = 'barkeep';
      if (save()) toast('Trader stock imported.');
      render();
    } catch (error) {
      toast(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message);
    } finally {
      importFile.value = '';
      importButton.disabled = false;
    }
  });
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
    registry[id] = {defaults:{}, stock:{}}; selected = id; save(); get('trader-add-dialog').close(); render(); get('trader-manage').click();
  });
  get('trader-manage').addEventListener('click', () => { draft = {...registry[selected].defaults}; get('trader-item').value = ''; renderSetup(); get('trader-stock-dialog').showModal(); });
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
    const record = registry[selected];
    const stock = {...record.stock};
    for (const id of Object.keys(record.defaults)) {
      if (!Object.hasOwn(draft, id)) delete stock[id];
    }
    registry[selected] = traderRecord({...record, defaults:draft, stock});
    save(); get('trader-stock-dialog').close(); renderInventory();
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
    render(); tile.disabled = false; loadLatest();
  });
}
