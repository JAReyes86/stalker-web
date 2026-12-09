import {categoryLabel, isArtifactCategory, rarityLabel, kg, validCorpseFactions} from './loot.js';

const gmFields = {description:'Description', stats:'Stats', buffs:'Buffs', debuffs:'Debuffs'};

export const cleanItemText = value => typeof value === 'string'
  ? value.replace(/%c\[[^\]]*\]/gi, '').replace(/\\n/g, '\n').trim() : value;

function numericItemPrice(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return '';
  const match = /^(\d[\d,]*(?:\.\d+)?)\s*(?:₽|RU|RUB)?$/i.exec(String(value).trim());
  if (!match) return null;
  const price = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(price) ? price : null;
}
export function formatItemPrice(value) {
  const price = numericItemPrice(value);
  return price !== null && price !== '' ? `${price.toLocaleString('en-US', {maximumFractionDigits: 2})} RU` : '';
}
function adjustedPrices(item, category, economy) {
  const base = numericItemPrice(item.economy_price ?? item.cost);
  if (base === null || base === '') return null;
  const modifier = economy.categories[category === 'magazines' ? 'ammo' : category] ?? 1;
  return {buy: formatItemPrice(Math.round(base * modifier * economy.buy)), sell: formatItemPrice(Math.round(base * modifier * economy.sell))};
}

const isItemIcon = path => typeof path === 'string' &&
  /^assets\/(?:items|icons\/(?:devices|weapons|junk|ammo|armor|stalker2))\/(?:[\w .-]+\/)*[\w .-]+\.(png|webp)$/i.test(path) &&
  !path.split('/').some(part => part === '..' || part === '.');

export function validItemIcons(mapping) {
  return mapping && typeof mapping === 'object' && !Array.isArray(mapping) &&
    Object.values(mapping).every(isItemIcon);
}

export function validViewerItems(items, additions) {
  if (additions === undefined) return true;
  if (!additions || typeof additions !== 'object' || Array.isArray(additions)) return false;
  const ids = new Set(Object.values(items).flatMap(entries => entries.map(item => item.id)));
  for (const [category, entries] of Object.entries(additions)) {
    if (!/^[a-z][a-z0-9_]*$/.test(category) || !Array.isArray(entries) || !entries.length) return false;
    for (const item of entries) {
      if (typeof item?.id !== 'string' || !item.id.trim() || ids.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() ||
          (item.icon != null && !isItemIcon(item.icon)) ||
          (item.rarity != null && typeof item.rarity !== 'string') ||
          (item.magazine_bonus != null && typeof item.magazine_bonus !== 'boolean') ||
          (item.low_qty != null && typeof item.low_qty !== 'boolean') ||
          (item.magazine_capacity != null && (!Number.isSafeInteger(item.magazine_capacity) || item.magazine_capacity < 1)) ||
          !validCorpseFactions(item.corpse_factions) ||
          (item.description != null && typeof item.description !== 'string')) return false;
      ids.add(item.id);
    }
  }
  return true;
}

const isArtifactIcon = path => typeof path === 'string' &&
  /^assets\/icons\/artifacts\/[a-z0-9-]+\.(png|jpe?g|webp)$/.test(path);

export function validArtifacts(entries) {
  return Array.isArray(entries) && entries.every(item =>
    typeof item?.id === 'string' && item.id.trim() &&
    typeof item.name === 'string' && item.name.trim() &&
    typeof item.description === 'string' &&
    (item.rarity == null || typeof item.rarity === 'string') &&
    (item.icon == null || isArtifactIcon(item.icon)) &&
    (item.alternate_icons == null ||
      (Array.isArray(item.alternate_icons) && item.alternate_icons.every(isArtifactIcon)))) &&
    new Set(entries.map(item => item.id)).size === entries.length;
}

function itemElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function itemValue(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(itemValue).filter(Boolean).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value).map(([key, entry]) => {
      const text = itemValue(entry);
      return text ? `${rarityLabel(key)}: ${text}` : '';
    }).filter(Boolean).join('\n');
  }
  return cleanItemText(String(value));
}

export function itemVisual(category, icon, inDialog = false) {
  const visual = itemElement('div', inDialog ? 'item-visual item-dialog-visual' : 'item-visual');
  const placeholder = itemElement('span', 'item-placeholder', categoryLabel(category));
  visual.append(placeholder);
  if (icon) {
    const image = itemElement('img');
    image.alt = '';
    if (!inDialog) image.loading = 'lazy';
    image.addEventListener('load', () => { image.classList.add('loaded'); placeholder.hidden = true; }, {once:true});
    image.addEventListener('error', () => { image.remove(); placeholder.hidden = false; }, {once:true});
    visual.append(image);
    image.src = icon;
  }
  return visual;
}

export function itemDetails(fields) {
  const details = itemElement('dl', 'item-details');
  for (const [label, value] of fields) {
    const text = itemValue(value);
    if (text) details.append(itemElement('dt', '', label), itemElement('dd', '', text));
  }
  return details;
}

export const isVeryWornAmmo = item => /very\s+worn/i.test(item?.name || '') || /_verybad$/i.test(item?.id || '');

// Attachment notes are authored as bullet lists in weapon descriptions.
export function parseWeaponAttachments(description) {
  const match = /\bATTACHMENTS\s*:/i.exec(typeof description === 'string' ? description : '');
  if (!match) return {description, groups: []};
  const groups = new Map();
  for (const line of description.slice(match.index + match[0].length).split(/[\r\n]+/)) {
    const text = line.replace(/^\s*[•*\-]\s*/, '').trim();
    if (!text || /^none\b/i.test(text)) continue;
    const type = /suppressor|silencer|\bpbs[- ]?\d/i.test(text) ? 'suppressors' :
      /grenade launcher/i.test(text) ? 'launchers' : /scope|sight|optic/i.test(text) ? 'optics' : 'attachments';
    if (!groups.has(type)) groups.set(type, []);
    for (const part of text.split(/\s*,\s*/)) {
      const name = part.trim().replace(/\.$/, '');
      if (name) groups.get(type).push(name);
    }
  }
  return {description: description.slice(0, match.index).trim(), groups: [...groups]};
}

const attachmentAliases = [
  [/\b(?:ekp|kobra)\b/i, 'kobra'], [/\b1p29\b/i, '1p29'], [/\bpso[- ]?1m2[- ]?1\b/i, 'pso1m21'], [/\bpso[- ]?1\b/i, 'ps01'],
  [/\bacog\b/i, 'acog'], [/\bac10632\b/i, 'ac10632'], [/\beotech\b/i, 'eot'], [/\bc-more\b/i, 'c-more'],
  [/\bgp[- ]?25\b/i, 'wpn_addon_grenade_launcher'], [/\bm203\b/i, 'wpn_addon_grenade_launcher_m203'],
  [/\bpbs[- ]?1\b/i, 'wpn_sil_pbs1'], [/\bpbs[- ]?4\b/i, 'wpn_sil_pbs4'], [/\btgp[- ]?a\b/i, 'wpn_sil_tgp-a'],
  [/\batg\b/i, 'wpn_sil_atg'], [/\bkzrzp\b/i, 'wpn_sil_kzrzp'], [/\bgemtech\b/i, 'wpn_sil_gemtech'],
  [/\b9a[- ]?91\/vsk[- ]?94\b/i, 'wpn_sil_9a91'], [/\baps\s+suppressor/i, 'wpn_sil_aps'], [/\b6p9\s+suppressor/i, 'wpn_sil_6p9'],
  [/\bsr[- ]?25\s+(?:special\s+)?suppressor/i, 'wpn_sil_sr25'], [/\bsr[- ]?3m\s+suppressor/i, 'wpn_sil_vihr'],
  [/\b5\.56x45 compatible suppressor/i, 'wpn_sil_nato'], [/\b9x19 compatible suppressor/i, 'wpn_sil_9mm'],
  [/\.45 acp suppressor/i, 'wpn_sil_45'], [/\b5\.7x28 compatible suppressor/i, 'wpn_sil_57'],
  [/\bpo\s*4x34\b/i, 'wpn_addon_scope_po4x34'], [/\bpu\s+(?:special\s+)?scope/i, 'wpn_addon_scope_pu'], [/\bgalil\s+4x\s+scope/i, 'wpn_addon_scope_galil']
];
export function attachmentCatalogId(name) {
  return attachmentAliases.find(([pattern]) => pattern.test(name))?.[1] || '';
}

const armorFactionNames = {LNR:'Free Stalkers', BND:'Bandits', DLG:'Duty', FRE:'Freedom', MIL:'Military', MRC:'Mercenary', CLS:'Clear Sky', ECO:'Ecologists', MLT:'Monolith', 'N/A':'Unaffiliated'};
export const armorFactionKey = item => {
  const faction = typeof item.faction === 'string' ? item.faction.trim() : '';
  if (faction) return faction.toUpperCase() === 'DOLG' ? 'DLG' : faction;
  const id = typeof item.id === 'string' ? item.id : '';
  if (/(?:^|_)dolg(?:_|$)/i.test(id)) return 'DLG';
  if (/(?:^|_)ecolog(?:_|$)/i.test(id)) return 'ECO';
  if (/merc/i.test(id)) return 'MRC';
  return 'unknown';
};
const armorFaction = item => armorFactionNames[armorFactionKey(item)] || item.faction;
function armorFactionBadge(item) {
  const badge = itemElement('span', 'category-badge armor-faction-badge', armorFaction(item));
  badge.dataset.faction = armorFactionKey(item);
  return badge;
}

function itemCard(item, category, icon, open, economy) {
  const card = itemElement('button', 'item-card');
  card.type = 'button';
  card.dataset.itemId = item.id;
  card.addEventListener('click', () => open(item, category, icon));
  const info = itemElement('div', 'item-info');
  const badges = itemElement('div', 'item-badges');
  badges.append(itemElement('span', 'category-badge', categoryLabel(category)));
  if (item.artifact_class) badges.append(itemElement('span', 'category-badge', item.artifact_class === 'junk' ? 'Junk Artifact' : 'Functional Artifact'));
  if (item.rarity) {
    const rarity = itemElement('span', 'rarity-badge', rarityLabel(item.rarity));
    rarity.dataset.rarity = item.rarity;
    badges.append(rarity);
  }
  if (category === 'armor' && armorFaction(item)) badges.append(armorFactionBadge(item));
  if (category === 'weapons' && item.bloc) {
    const badge = itemElement('span', 'category-badge', item.bloc);
    if (item.bloc === 'Warsaw Pact') badge.dataset.bloc = 'warsaw';
    else if (item.bloc === 'NATO') badge.dataset.bloc = 'nato';
    badges.append(badge);
  }
  for (const tag of [item.tag, ...(Array.isArray(item.tags) ? item.tags : [])]) {
    if (typeof tag === 'string' && tag.toLowerCase() === 'junk artifact') {
      const badge = itemElement('span', 'category-badge', 'Junk Artifact');
      badge.dataset.tag = 'junk-artifact';
      badges.append(badge);
    }
  }
  if (item.anomaly_type) badges.append(itemElement('span', 'category-badge', item.anomaly_type));
  const heading = itemElement('div', 'item-card-heading');
  heading.append(itemElement('h3', '', item.name));
  const price = formatItemPrice(item.economy_price ?? item.cost);
  if (price) heading.append(itemElement('span', 'item-price', price));
  info.append(heading, itemElement('small', 'item-id', item.id), badges);
  const adjusted = adjustedPrices(item, category, economy);
  if (adjusted) {
    const prices = itemElement('div', 'item-adjusted-prices');
    prices.append(itemElement('span', '', `Buy ${adjusted.buy}`), itemElement('span', '', `Sell ${adjusted.sell}`));
    info.append(prices);
  }

  const summary = item.summary || item.note || item.description?.split(/[.!?]/)[0] || item.tag || categoryLabel(category);
  info.append(itemElement('p', 'item-summary', cleanItemText(summary)));
  if (Number.isFinite(item.weight_kg)) info.append(itemElement('small', '', kg(item.weight_kg)));
  card.append(itemVisual(category, icon), info);
  return card;
}

const rarityOrder = ['common','uncommon','rare','very_rare','unique','legendary'];
export function sortViewerItems(items, key, descending = false) {
  if (key === 'default') return [...items];
  const value = item => {
    if (key === 'name') return item.name || '';
    if (key === 'rarity') { const n = rarityOrder.indexOf(item.rarity); return n < 0 ? null : n; }
    const raw = key === 'weight' ? item.weight_kg : (item.economy_price ?? item.cost);
    if (raw == null || raw === '') return null;
    const text = String(raw).trim();
    const numeric = key === 'price' ? /^(\d[\d,]*(?:\.\d+)?)\s*(?:₽|RU|RUB)?$/i.exec(text) : /^(\d[\d,]*(?:\.\d+)?)$/.exec(text);
    return numeric ? Number(numeric[1].replace(/,/g, '')) : null;
  };
  return [...items].sort((a,b) => {
    const left = value(a), right = value(b);
    if (left == null || right == null) return left == null ? (right == null ? 0 : 1) : -1;
    const comparison = typeof left === 'string' ? left.localeCompare(right, undefined, {sensitivity:'base',numeric:true}) : left - right;
    return (descending ? -1 : 1) * comparison;
  });
}

export function initItemViewer(items, icons, feedback, artifacts = [], additions = {}, getEconomy = () => ({buy:1, sell:1, categories:{}})) {
  const dialog = document.getElementById('item-dialog');
  const content = document.getElementById('item-dialog-content');
  const closeButton = document.getElementById('item-dialog-close');
  let opener, tooltipTarget;
  const tooltip = itemElement('div', 'weapon-icon-tooltip');
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  dialog.append(tooltip);
  function hideTooltip() { tooltip.hidden = true; tooltipTarget = null; }
  function positionTooltip() {
    if (!tooltipTarget || tooltip.hidden) return;
    const icon = tooltipTarget.getBoundingClientRect(), bounds = dialog.getBoundingClientRect();
    const leftBound = Math.max(4, bounds.left + 4), rightBound = Math.min(innerWidth - 4, bounds.right - 4);
    if (icon.bottom <= bounds.top || icon.top >= bounds.bottom) { hideTooltip(); return; }
    tooltip.style.maxWidth = `${Math.max(0, rightBound - leftBound)}px`;
    const width = tooltip.offsetWidth;
    const center = icon.left + icon.width / 2;
    const left = Math.max(leftBound, Math.min(center - width / 2, rightBound - width));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${icon.top - tooltip.offsetHeight - 8}px`;
    tooltip.style.setProperty('--arrow-x', `${Math.max(8, Math.min(width - 8, center - left))}px`);
  }
  dialog.addEventListener('scroll', positionTooltip);
  window.addEventListener('resize', positionTooltip);
  dialog.addEventListener('close', hideTooltip);
  function compatibilityIcon(entry, className, fallbackCategory) {
    const target = itemIndex.get(entry.id);
    const tile = itemElement(target ? 'button' : 'span', `weapon-icon ${className}`);
    if (target) {
      tile.type = 'button';
      tile.addEventListener('click', () => { hideTooltip(); open(target.item, target.key, iconFor(target.item)); });
    } else tile.tabIndex = 0;
    tile.setAttribute('aria-label', entry.name);
    const path = target ? iconFor(target.item) : iconFor(entry);
    tile.append(itemVisual(target?.key || fallbackCategory, isItemIcon(path) ? path : null));
    const show = () => { tooltipTarget = tile; tooltip.textContent = entry.name; tooltip.hidden = false; positionTooltip(); };
    tile.addEventListener('mouseenter', show);
    tile.addEventListener('mouseleave', () => { if (document.activeElement !== tile) hideTooltip(); });
    tile.addEventListener('focus', show);
    tile.addEventListener('blur', hideTooltip);
    return tile;
  }
  function close() { if (dialog.open) dialog.close(); }
  closeButton.addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => { feedback('click'); opener?.focus({preventScroll:true}); });
  function open(item, category, icon) {
    hideTooltip();
    if (!dialog.open) opener = document.activeElement;
    document.getElementById('item-dialog-title').textContent = item.name;
    const visuals = itemElement('div', 'item-dialog-visuals');
    for (const path of [icon, ...(item.alternate_icons || [])]) {
      visuals.append(itemVisual(category, path, true));
    }
    const prices = adjustedPrices(item, category, getEconomy());
    const attachmentInfo = category === 'weapons' ? parseWeaponAttachments(item.description) : null;
    const fields = [
      ['Base price', formatItemPrice(item.economy_price ?? item.cost)], ['Buy', prices?.buy], ['Sell', prices?.sell], ['ID', item.id], ['Category', categoryLabel(category)], ['Rarity', item.rarity && rarityLabel(item.rarity)],
      ['Artifact classification', item.artifact_class === 'junk' ? 'Junk artifact' : item.artifact_class === 'functional' ? 'Functional artifact' : ''],
      ['Cost', !formatItemPrice(item.cost) ? item.cost : ''],
      ['Armor sheet name', category === 'armor' && item.sheet_name !== item.name ? item.sheet_name : ''], ['Anomaly type', item.anomaly_type], ['Weight class', item.weight_class], ['Faction', category === 'armor' ? armorFaction(item) : item.faction], ['Bloc', item.bloc], ['Tier', item.tier], ['Series', item.series],
      ['Weight', Number.isFinite(item.weight_kg) ? kg(item.weight_kg) : ''],
      ['Magazine capacity', Number.isSafeInteger(item.magazine_capacity) ? `${item.magazine_capacity} rounds` : ''],
      ['Amount', item.amount && (item.amount.min === item.amount.max ? item.amount.min : `${item.amount.min}–${item.amount.max}`)],
      ['Tags', [item.tag, item.tags]], ['Notes', [item.note, item.notes]],
      ...Object.entries(gmFields).map(([key, label]) => [label,
        isArtifactCategory(category) && key === 'stats' && Array.isArray(item.stats) ? item.stats.join('\n') : key === 'description' && attachmentInfo ? attachmentInfo.description : item[key]]),
      ['Perks and abilities', item.perks],
      ['Field applications', item.applications]
    ];
    const details = itemDetails(fields);
    if (category === 'armor' && armorFaction(item)) {
      const label = [...details.querySelectorAll('dt')].find(node => node.textContent === 'Faction');
      label?.nextElementSibling?.replaceChildren(armorFactionBadge(item));
    }
    content.replaceChildren(visuals, details);
    if (category === 'weapons') {
      for (const [title, entries, empty] of [
        ['Compatible ammunition', item.compatible_ammo, 'No ammunition listed.'],
        ['Compatible magazines', item.compatible_magazines, 'No detachable magazines listed.']
      ]) {
        const section = itemElement('section', 'weapon-compatibility');
        section.append(itemElement('h3', '', title));
        const list = itemElement('div', 'weapon-compatibility-list');
        const valid = Array.isArray(entries) ? entries.filter(entry => typeof entry?.name === 'string' && entry.name.trim() && (title !== 'Compatible ammunition' || !isVeryWornAmmo(entry))) : [];
        for (const entry of valid) {
          list.append(compatibilityIcon(entry, 'weapon-compatibility-entry', 'ammo'));
        }
        if (!valid.length) list.append(itemElement('p', 'hint', empty));
        section.append(list);
        content.append(section);
      }
    }
    if (attachmentInfo) {
      for (const [type, names] of attachmentInfo.groups) {
        const section = itemElement('section', 'weapon-compatibility');
        section.append(itemElement('h3', '', `Compatible ${type}`));
        const list = itemElement('div', 'weapon-compatibility-list');
        for (const name of names) {
          const id = attachmentCatalogId(name);
          list.append(compatibilityIcon({id, name}, 'weapon-attachment', 'weapon_attachments'));
        }
        section.append(list);
        content.append(section);
      }
    }
    if (category === 'weapons' && Array.isArray(item.compatible_parts)) {
      const compatible = item.compatible_parts.map(id => itemIndex.get(id)?.item).filter(Boolean);
      if (compatible.length) {
        const section = itemElement('section', 'weapon-parts');
        section.append(itemElement('h3', '', 'Compatible weapon parts'));
        const grid = itemElement('div', 'weapon-parts-grid');
        for (const part of compatible) {
          grid.append(compatibilityIcon(part, 'weapon-part', 'parts'));
        }
        section.append(grid);
        content.append(section);
      }
    }
    if (!dialog.open) dialog.showModal();
    feedback('click');
  }
  const groups = new Map(Object.keys(items).map(key => [key, []]));
  for (const key of Object.keys(additions)) if (!groups.has(key)) groups.set(key, []);
  if (groups.has('ammo')) groups.set('magazines', []);
  const viewerDestination = (item, key) => {
    const destination = groups.has(item.viewer_category) ? item.viewer_category : key;
    return destination === 'ammo' && item.id?.startsWith('mag_') ? 'magazines' : destination;
  };
  for (const [key, entries] of Object.entries(items)) {
    for (const item of entries) {
      const destination = viewerDestination(item, key);
      if (destination !== 'ammo' || !isVeryWornAmmo(item)) groups.get(destination).push(item);
    }
  }
  for (const [key, entries] of Object.entries(additions)) {
    for (const item of entries) {
      const destination = viewerDestination(item, key);
      if (destination !== 'ammo' || !isVeryWornAmmo(item)) groups.get(destination).push(item);
    }
  }
  if (artifacts.length) {
    const key = [...groups.keys()].find(isArtifactCategory) || 'artifacts';
    const importedIds = new Set(artifacts.map(item => item.id));
    groups.set(key, [...artifacts, ...(groups.get(key) || []).filter(item => !importedIds.has(item.id))]);
  }
  const itemIndex = new Map([...groups].flatMap(([key, entries]) => entries.map(item => [item.id, {item, key}])));
  for (const target of [...itemIndex.values()]) {
    for (const alias of [target.item.sheet_armor_id, ...(target.item.section_aliases || [])]) {
      if (alias && !itemIndex.has(alias)) itemIndex.set(alias, target);
    }
  }
  const iconFor = item => item.icon || (Object.hasOwn(icons, item.id) ? icons[item.id] : null);
  const category = document.getElementById('item-category');
  const search = document.getElementById('item-search');
  const sortKey = document.getElementById('item-sort-key'), sortDirection = document.getElementById('item-sort-direction');
  let descending = false;
  try { const saved = JSON.parse(localStorage.getItem('stalkerweb.item-sort.v1')); if (['default','name','weight','price','rarity'].includes(saved?.key)) sortKey.value = saved.key; if (typeof saved?.descending === 'boolean') descending = saved.descending; } catch {}
  const saveSort = () => { try { localStorage.setItem('stalkerweb.item-sort.v1', JSON.stringify({key:sortKey.value, descending})); } catch {} };
  const showDirection = () => { sortDirection.textContent = descending ? 'Descending ↓' : 'Ascending ↑'; sortDirection.setAttribute('aria-label', `Sort direction: ${descending ? 'descending' : 'ascending'}`); };
  showDirection();
  const weaponPanel = document.getElementById('weapon-categories');
  const weaponOptions = document.getElementById('weapon-category-options');
  let selectedSubcategory = '', selectedArmorFaction = '';
  const factionPanel = document.getElementById('armor-factions');
  const factionOptions = document.getElementById('armor-faction-options');
  const armorFactions = [...new Set((groups.get('armor') || []).map(armorFactionKey))]
    .sort((a, b) => (armorFactionNames[a] || (a === 'unknown' ? 'Unspecified' : a)).localeCompare(armorFactionNames[b] || (b === 'unknown' ? 'Unspecified' : b)));
  const categoryPanels = {
    weapons: {title:'Weapon categories', field:'weapon_category', labels:['Pistol', 'SMG', 'Rifle', 'Shotgun', 'Sniper Rifle', 'Machine Gun', 'Launcher', 'Melee']},
    armor: {title:'Armor categories', field:'armor_category', labels:['Light', 'Medium', 'Heavy', 'Exo', 'Headgear']},
    weapon_attachments: {title:'Weapon attachment categories', field:'attachment_category', labels:['Muzzle Attachments', 'Optics', 'Underbarrel Launchers']}
  };
  function updateCategoryPanel() {
    const config = categoryPanels[category.value];
    weaponPanel.hidden = !config;
    weaponOptions.replaceChildren();
    factionPanel.hidden = category.value !== 'armor';
    factionOptions.replaceChildren();
    if (category.value === 'armor') {
      for (const key of ['', ...armorFactions]) {
        const label = key ? (armorFactionNames[key] || (key === 'unknown' ? 'Unspecified' : key)) : 'All';
        const button = itemElement('button', '', label);
        button.type = 'button';
        button.dataset.armorFaction = key;
        button.addEventListener('click', () => { selectedArmorFaction = key; render(); });
        factionOptions.append(button);
      }
    }
    if (!config) return;
    weaponPanel.setAttribute('aria-label', config.title);
    weaponPanel.querySelector('strong').textContent = config.title;
    for (const label of ['All', ...config.labels]) {
      const button = itemElement('button', '', label);
      button.type = 'button';
      button.dataset.weaponCategory = label === 'All' ? '' : label;
      button.addEventListener('click', () => { selectedSubcategory = button.dataset.weaponCategory; render(); });
      weaponOptions.append(button);
    }
  }
  const list = document.getElementById('item-list');
  const status = document.getElementById('item-count');
  const total = [...groups.values()].reduce((count, entries) => count + entries.length, 0);
  for (const [key] of groups) category.add(new Option(categoryLabel(key), key));

  function render() {
    for (const button of weaponOptions.children) button.setAttribute('aria-pressed', String(button.dataset.weaponCategory === selectedSubcategory));
    for (const button of factionOptions.children) button.setAttribute('aria-pressed', String(button.dataset.armorFaction === selectedArmorFaction));
    const query = search.value.trim().toLowerCase();
    const fragment = document.createDocumentFragment();
    let count = 0;
    for (const [key, entries] of groups) {
      if (category.value && key !== category.value) continue;
      const matches = entries.filter(item => (!selectedSubcategory || !categoryPanels[key] || item[categoryPanels[key].field] === selectedSubcategory) &&
        (key !== 'armor' || !selectedArmorFaction || armorFactionKey(item) === selectedArmorFaction) && [item.name, item.id, item.sheet_name, item.sheet_armor_id, item.summary, item.anomaly_type,
        item.rarity && rarityLabel(item.rarity), item.tier, ...(item.section_aliases || [])]
        .some(value => typeof value === 'string' && value.toLowerCase().includes(query)));
      if (!matches.length) continue;
      const group = itemElement('section', 'item-group');
      const grid = itemElement('div', 'item-grid');
      for (const item of sortViewerItems(matches, sortKey.value, descending)) {
        grid.append(itemCard(item, key, iconFor(item), open, getEconomy()));
      }
      group.append(itemElement('h2', '', categoryLabel(key)), grid);
      fragment.append(group);
      count += matches.length;
    }
    if (!count) fragment.append(itemElement('p', 'item-empty', 'No items match your filters.'));
    list.replaceChildren(fragment);
    list.scrollTop = 0;
    status.textContent = `${count} of ${total} items`;
  }

  sortKey.addEventListener('change', () => { saveSort(); render(); });
  sortDirection.addEventListener('click', () => { descending = !descending; showDirection(); saveSort(); render(); });
  category.addEventListener('change', () => { selectedSubcategory = ''; selectedArmorFaction = ''; updateCategoryPanel(); render(); });
  search.addEventListener('input', render);
  updateCategoryPanel();
  render();

  return {
    refreshPrices() { const scroll = list.scrollTop; render(); list.scrollTop = scroll; },
    items: Object.fromEntries(groups),
    artifacts: [...groups].filter(([key]) => isArtifactCategory(key)).flatMap(([, entries]) =>
      entries.filter(item => item.name.trim())),
    getItem: id => itemIndex.get(id)?.item,
    getIcon: id => { const item = itemIndex.get(id)?.item; return item ? iconFor(item) : null; },
    openDetails(id, fallback) {
      const target = itemIndex.get(id);
      if (target) open(target.item, target.key, iconFor(target.item));
      else if (fallback?.name) {
        open(fallback, fallback.category || 'unknown', iconFor(fallback));
        content.prepend(itemElement('p', 'hint', 'Catalog match unavailable; showing recovered drop details.'));
      }
    },
    openById(id) {
      const target = itemIndex.get(id);
      if (!target) return;
      category.value = target.key;
      selectedSubcategory = ''; selectedArmorFaction = '';
      updateCategoryPanel();
      search.value = '';
      render();
      const card = list.querySelector(`[data-item-id="${CSS.escape(target.item.id)}"]`);
      list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top;
      card.focus({preventScroll:true});
      open(target.item, target.key, iconFor(target.item));
    }
  };
}
