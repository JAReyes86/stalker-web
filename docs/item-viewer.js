import {categoryLabel, isArtifactCategory, rarityLabel, kg} from './loot.js';

const gmFields = {description:'Description', cost:'Cost', stats:'Stats', buffs:'Buffs', debuffs:'Debuffs'};

export function validItemIcons(mapping) {
  return mapping && typeof mapping === 'object' && !Array.isArray(mapping) &&
    Object.values(mapping).every(path => typeof path === 'string' &&
      /^assets\/(?:items|icons\/devices)\/(?:[\w .-]+\/)*[\w .-]+\.(png|webp)$/i.test(path) &&
      !path.split('/').some(part => part === '..' || part === '.'));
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
  return String(value).trim();
}

function itemCard(item, category, icon, open) {
  const card = itemElement('button', 'item-card');
  card.type = 'button';
  card.dataset.itemId = item.id;
  card.addEventListener('click', () => open(item, category, icon));
  const visual = itemElement('div', 'item-visual');
  const placeholder = itemElement('span', 'item-placeholder', categoryLabel(category));
  visual.append(placeholder);
  if (icon) {
    const image = itemElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('load', () => { image.classList.add('loaded'); placeholder.hidden = true; }, {once:true});
    image.addEventListener('error', () => { image.remove(); placeholder.hidden = false; }, {once:true});
    visual.append(image);
    image.src = icon;
  }

  const info = itemElement('div', 'item-info');
  const badges = itemElement('div', 'item-badges');
  badges.append(itemElement('span', 'category-badge', categoryLabel(category)));
  if (item.rarity) {
    const rarity = itemElement('span', 'rarity-badge', rarityLabel(item.rarity));
    rarity.dataset.rarity = item.rarity;
    badges.append(rarity);
  }
  info.append(itemElement('h3', '', item.name), itemElement('small', 'item-id', item.id), badges);

  const summary = item.summary || item.note || item.description?.split(/[.!?]/)[0] || item.tag || categoryLabel(category);
  info.append(itemElement('p', 'item-summary', summary));
  if (Number.isFinite(item.weight_kg)) info.append(itemElement('small', '', kg(item.weight_kg)));
  card.append(visual, info);
  return card;
}

export function initItemViewer(items, icons, feedback) {
  const dialog = document.getElementById('item-dialog');
  const content = document.getElementById('item-dialog-content');
  const closeButton = document.getElementById('item-dialog-close');
  let opener;
  function close() { if (dialog.open) dialog.close(); }
  closeButton.addEventListener('click', close);
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => { feedback('click'); opener?.focus({preventScroll:true}); });
  function open(item, category, icon) {
    opener = document.activeElement;
    document.getElementById('item-dialog-title').textContent = item.name;
    const visual = itemElement('div', 'item-visual item-dialog-visual');
    const placeholder = itemElement('span', 'item-placeholder', categoryLabel(category));
    visual.append(placeholder);
    if (icon) {
      const image = itemElement('img');
      image.alt = '';
      image.addEventListener('load', () => { image.classList.add('loaded'); placeholder.hidden = true; });
      image.addEventListener('error', () => { image.remove(); placeholder.hidden = false; });
      visual.append(image);
      image.src = icon;
    }
    const details = itemElement('dl', 'item-details');
    const fields = [
      ['ID', item.id], ['Category', categoryLabel(category)], ['Rarity', item.rarity && rarityLabel(item.rarity)],
      ['Weight', Number.isFinite(item.weight_kg) ? kg(item.weight_kg) : ''],
      ['Amount', item.amount && (item.amount.min === item.amount.max ? item.amount.min : `${item.amount.min}–${item.amount.max}`)],
      ['Tags', [item.tag, item.tags]], ['Notes', [item.note, item.notes]],
      ...Object.entries(gmFields).map(([key, label]) => [label, item[key]])
    ];
    for (const [label, value] of fields) {
      const text = itemValue(value);
      if (text) details.append(itemElement('dt', '', label), itemElement('dd', '', text));
    }
    content.replaceChildren(visual, details);
    dialog.showModal();
    feedback('click');
  }
  const groups = new Map(Object.keys(items).map(key => [key, []]));
  for (const [key, entries] of Object.entries(items)) {
    for (const item of entries) groups.get(groups.has(item.viewer_category) ? item.viewer_category : key).push(item);
  }
  const itemIndex = new Map([...groups].flatMap(([key, entries]) => entries.map(item => [item.id, {item, key}])));
  const iconFor = id => Object.hasOwn(icons, id) ? icons[id] : null;
  const category = document.getElementById('item-category');
  const search = document.getElementById('item-search');
  const list = document.getElementById('item-list');
  const status = document.getElementById('item-count');
  const total = [...groups.values()].reduce((count, entries) => count + entries.length, 0);
  for (const [key] of groups) category.add(new Option(categoryLabel(key), key));

  function render() {
    const query = search.value.trim().toLowerCase();
    const fragment = document.createDocumentFragment();
    let count = 0;
    for (const [key, entries] of groups) {
      if (category.value && key !== category.value) continue;
      const matches = entries.filter(item => [item.name, item.id, item.summary]
        .some(value => typeof value === 'string' && value.toLowerCase().includes(query)));
      if (!matches.length) continue;
      const group = itemElement('section', 'item-group');
      const grid = itemElement('div', 'item-grid');
      for (const item of matches) {
        grid.append(itemCard(item, key, iconFor(item.id), open));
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

  category.addEventListener('change', render);
  search.addEventListener('input', render);
  render();

  return {
    artifacts: [...groups].filter(([key]) => isArtifactCategory(key)).flatMap(([, entries]) =>
      entries.filter(item => item.name.trim())),
    getItem: id => itemIndex.get(id)?.item,
    openById(id) {
      const target = itemIndex.get(id);
      if (!target) return;
      category.value = target.key;
      search.value = '';
      render();
      const card = list.querySelector(`[data-item-id="${CSS.escape(id)}"]`);
      list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top;
      card.focus({preventScroll:true});
      open(target.item, target.key, iconFor(id));
    }
  };
}
