import {categoryLabel, kg, rarityLabel} from './loot.js';
import {itemVisual} from './item-viewer.js';

// Only the stock policy lives here; names, icons and item metadata come from the viewer.
export const barkeepDefaults = {
  beans:12, beer:12, bread:12, breadold:5, chili:6, chocolate:8, chocolate_p:6,
  conserva:10, corn:8, drink_crow:8, energy_drink:10, kolbasa:8, mineral_water:12,
  mre:5, nj_mre_snack1:4, nj_mre_mc3:4, nj_mre_mc1:4, nj_mre_mc2:4,
  nj_mre_snack2:4, nuts:8, protein:6, raisins:8, ration_ru:4, ration_ukr:4,
  salmon:6, sausage:8, tea:8, tomato:6, tushonka:10, vodka:10, vodka_quality:4,
  vodka2:6, water_drink:12, medkit:6, bandage:12, tourniquet:6
};
const storageKey = 'stalkerweb.barkeep-stock.v1';

export function initBarkeep(viewer, encyclopedia, showEncyclopedia, toast) {
  const get = id => document.getElementById(id);
  const tile = get('barkeep-app'), launcher = get('roll-apps'), workspace = get('barkeep-workspace');
  const inventory = get('barkeep-inventory');
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  const stock = Object.fromEntries(Object.entries(barkeepDefaults).map(([id, initial]) =>
    [id, Number.isSafeInteger(stored[id]) && stored[id] >= 0 ? stored[id] : initial]));
  const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(stock)); } catch { toast('Browser storage unavailable. Changes last until refresh.'); } };
  const node = (tag, cls, text) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  for (const [category, items] of Object.entries(viewer.items)) {
    const available = items.filter(item => Object.hasOwn(barkeepDefaults, item.id));
    if (!available.length) continue;
    const group = node('section', 'item-group');
    const grid = node('div', 'item-grid');
    group.append(node('h2', '', categoryLabel(category)), grid);
    for (const item of available) {
      const card = node('article', 'item-card barkeep-card');
      card.dataset.itemId = item.id;
      const info = node('div', 'item-info');
      const title = node('button', 'barkeep-item-name', item.name);
      title.type = 'button';
      title.addEventListener('click', () => viewer.openDetails(item.id));
      const badges = node('div', 'item-badges');
      badges.append(node('span', 'category-badge', categoryLabel(category)));
      if (item.rarity) badges.append(node('span', 'rarity-badge', rarityLabel(item.rarity)));
      info.append(title, badges);
      if (item.cost != null) info.append(node('div', 'barkeep-price', `Cost: ${item.cost}`));
      if (Number.isFinite(item.weight_kg)) info.append(node('small', '', kg(item.weight_kg)));
      const controls = node('div', 'barkeep-stock');
      const minus = node('button', '', '−'), plus = node('button', '', '+');
      const count = node('output', 'barkeep-count');
      minus.type = plus.type = 'button';
      minus.setAttribute('aria-label', `Decrease stock of ${item.name}`);
      plus.setAttribute('aria-label', `Increase stock of ${item.name}`);
      count.setAttribute('aria-label', `Stock of ${item.name}`);
      count.setAttribute('aria-live', 'polite');
      const update = () => {
        count.textContent = stock[item.id] === 0 ? '0 · Out of stock' : `${stock[item.id]} in stock`;
        card.classList.toggle('out-of-stock', stock[item.id] === 0);
      };
      minus.addEventListener('click', () => { stock[item.id] = Math.max(0, stock[item.id] - 1); update(); save(); });
      plus.addEventListener('click', () => { stock[item.id] = Math.min(Number.MAX_SAFE_INTEGER, stock[item.id] + 1); update(); save(); });
      get('barkeep-reset').addEventListener('click', () => { stock[item.id] = barkeepDefaults[item.id]; update(); });
      controls.append(minus, count, plus);
      info.append(controls);
      card.append(itemVisual(category, viewer.getIcon(item.id)), info);
      grid.append(card);
      update();
    }
    inventory.append(group);
  }
  get('barkeep-reset').addEventListener('click', save);
  tile.addEventListener('click', () => {
    launcher.hidden = true; workspace.hidden = false;
    inventory.scrollTop = 0; get('barkeep-title').focus({preventScroll:true});
  });
  get('barkeep-back').addEventListener('click', () => {
    workspace.hidden = true; launcher.hidden = false; tile.focus({preventScroll:true});
  });
  encyclopedia.then(archive => {
    const entry = archive.getEntry('barkeep');
    if (!entry) return;
    if (entry.image) { const portrait = get('barkeep-portrait'); portrait.src = entry.image; portrait.alt = entry.title; portrait.hidden = false; }
    const link = get('barkeep-lore');
    link.hidden = false;
    link.addEventListener('click', () => { showEncyclopedia(); archive.openById(entry.id); });
  });
}
