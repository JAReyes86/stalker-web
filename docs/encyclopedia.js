import {bundledEncyclopedia} from './loot-fallback.js';

export async function initEncyclopedia(feedback, itemViewer, openItem) {
  let data = bundledEncyclopedia;
  if (location.protocol !== 'file:') {
    try {
      const response = await fetch('data/encyclopedia.json', {cache:'no-store'});
      if (response.ok) {
        const candidate = await response.json();
        if (Array.isArray(candidate.categories) && Array.isArray(candidate.entries)) data = candidate;
      }
    } catch { /* Keep the bundled archive available offline. */ }
  }
  // Artifact dossiers use the same records as the Item Viewer, including offline mode.
  const artifacts = itemViewer.artifacts || [];
  const existingArtifacts = new Map(data.entries.filter(entry => entry.category === 'Artifacts').map(entry => [entry.title.toLocaleLowerCase(), entry]));
  const otherEntries = data.entries.filter(entry => entry.category !== 'Artifacts');
  const artifactEntries = artifacts.map(item => {
    const existing = existingArtifacts.get(item.name.toLocaleLowerCase());
    return {id:existing?.id || `artifact-entry:${item.id}`, category:'Artifacts', title:item.name,
      subtitle:[item.anomaly_type, item.tier].filter(Boolean).join(' // '),
      summary:item.description || item.summary || '', body:[item.applications, item.notes].filter(value => typeof value === 'string' && value.trim()),
      tags:[item.anomaly_type, item.rarity].filter(Boolean), image:item.icon,
      references:{[item.name]:`item:${item.id}`}};
  });
  data = {...data, entries:[...otherEntries, ...artifactEntries]};
  const category = document.getElementById('encyclopedia-category');
  const categoryList = document.getElementById('encyclopedia-category-list');
  const search = document.getElementById('encyclopedia-search');
  const list = document.getElementById('encyclopedia-list');
  const detail = document.getElementById('encyclopedia-detail');
  const node = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
  const archive = new Map(data.entries.filter(Boolean).map(entry => [entry.id, entry]));
  for (const name of data.categories.filter(name => name !== 'All')) category.add(new Option(name, name));
  for (const option of category.options) {
    const button = node('button', 'encyclopedia-category', option.textContent);
    button.type = 'button';
    button.addEventListener('click', () => { category.value = option.value; render(); });
    categoryList.append(button);
  }
  let selected = null;
  let displayed;

  const entryBody = entry => Array.isArray(entry.body) ? entry.body : [];
  const entryTags = entry => Array.isArray(entry.tags) ? entry.tags : [];
  const searchQuery = () => search.value.trim().toLocaleLowerCase();
  function matchSearch(entry, query) {
    return !query || [entry.title, entry.category, entry.subtitle, entry.summary, entry.anomaly_pda_id,
      ...(entry.anomaly_bio || []), ...(entry.anomaly_profiles || []).flatMap(profile => [profile.id, profile.community, profile.rank, profile.role, profile.bio]), ...entryBody(entry), ...entryTags(entry)]
      .join(' ').toLocaleLowerCase().includes(query);
  }

  function openEntry(entry) {
    if (category.value && category.value !== entry.category) category.value = entry.category;
    if (!matchSearch(entry, searchQuery())) search.value = '';
    selected = entry;
    const button = render();
    list.scrollTop += button.getBoundingClientRect().top - list.getBoundingClientRect().top;
    detail.focus({preventScroll:true});
    feedback();
  }

  function proseRenderer(entry) {
    // Map the wording of this entry to stable IDs in either catalog.
    const links = new Map();
    for (const [label, target] of Object.entries(entry.references || {})) {
      if (!label || typeof target !== 'string') continue;
      const [kind, id] = target.split(':');
      if (kind === 'entry' && id !== entry.id && archive.has(id)) {
        const destination = archive.get(id);
        links.set(label.toLowerCase(), {href:'#encyclopedia-detail', title:destination.title, open:() => openEntry(destination)});
      } else if (kind === 'item') {
        const item = itemViewer.getItem(id);
        if (item) links.set(label.toLowerCase(), {href:'#items', title:item.name, open:() => openItem(id)});
      }
    }
    const labels = [...links.keys()].sort((a, b) => b.length - a.length);
    const pattern = labels.length && new RegExp(
      '\\b(?:' + labels.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'gi'
    );
    return (className, text) => {
      const paragraph = node('p', className);
      let offset = 0;
      for (const match of pattern ? text.matchAll(pattern) : []) {
        const destination = links.get(match[0].toLowerCase());
        const link = node('a', 'encyclopedia-reference', match[0]);
        link.href = destination.href;
        link.title = destination.title;
        link.addEventListener('click', event => { event.preventDefault(); destination.open(); });
        paragraph.append(text.slice(offset, match.index), link);
        offset = match.index + match[0].length;
      }
      paragraph.append(text.slice(offset));
      return paragraph;
    };
  }

  function dossierImage(path, alt, unavailable) {
    const frame = node('figure','encyclopedia-photo');
    const fallback = node('span','encyclopedia-photo-fallback',unavailable);
    frame.append(fallback);
    if (path) {
      const img = node('img');
      img.alt = alt;
      fallback.hidden = true;
      img.addEventListener('error', () => { img.hidden = true; fallback.hidden = false; }, {once:true});
      frame.prepend(img);
      img.src = path;
    }
    return frame;
  }

  function dossier(entry) {
    if (entry === displayed) return;
    displayed = entry;
    detail.replaceChildren();
    detail.scrollTop = 0;
    if (!entry) { detail.append(node('p','hint','No matching entries. Adjust your filters to search the archive.')); return; }
    const title = [node('span','faction-tag',entry.category), node('h2','encyclopedia-title',entry.title)];
    if (entry.subtitle) title.push(node('p','encyclopedia-subtitle',entry.subtitle));
    if (entry.category === 'Factions') {
      const header = node('header','encyclopedia-faction-header');
      const identity = node('div');
      identity.append(...title);
      const patch = dossierImage(entry.image, `${entry.title} faction patch`, 'PATCH UNAVAILABLE');
      patch.classList.add('encyclopedia-patch');
      header.append(identity, patch);
      detail.append(header);
    } else {
      detail.append(...title);
      if (entry.image || entry.category === 'Anomalies') {
        const photo = dossierImage(entry.image, `Intel image: ${entry.title}`, 'INTEL IMAGE UNAVAILABLE');
        if (entry.category === 'Regions') photo.classList.add('encyclopedia-region-photo');
        detail.append(photo);
      }
    }
    const prose = proseRenderer(entry);
    if (entry.summary) detail.append(prose('encyclopedia-summary', entry.summary));
    for (const paragraph of entryBody(entry)) detail.append(prose('encyclopedia-paragraph', paragraph));
    if (entry.anomaly_bio?.length) {
      detail.append(node('h3', '', 'Anomaly PDA entry'));
      for (const paragraph of entry.anomaly_bio) detail.append(prose('encyclopedia-paragraph', paragraph));
    }
    for (const profile of entry.anomaly_profiles || []) {
      const metadata = [profile.id, profile.community && `Community: ${profile.community}`,
        profile.rank && `Rank: ${profile.rank}`, profile.role && `Role: ${profile.role}`].filter(Boolean).join(' · ');
      detail.append(node('p', 'hint', metadata));
      if (profile.bio && !entry.anomaly_bio?.includes(profile.bio)) detail.append(prose('encyclopedia-paragraph', profile.bio));
    }
    if (entryTags(entry).length) {
      const tags = node('div','encyclopedia-tags');
      for (const tag of entryTags(entry)) tags.append(node('span','faction-tag',tag));
      detail.append(tags);
    }
  }
  function render() {
    for (const [index, button] of [...categoryList.children].entries()) {
      button.setAttribute('aria-pressed', String(category.options[index].value === category.value));
    }
    const query = searchQuery();
    const entries = data.entries.filter(entry => entry && (!category.value || entry.category === category.value) && matchSearch(entry, query));
    if (!entries.includes(selected)) selected = entries[0] || null;
    list.replaceChildren();
    if (!entries.length) list.append(node('p','hint encyclopedia-empty','No entries found.'));
    let selectedButton;
    for (const entry of entries) {
      const button = node('button','encyclopedia-entry'); button.type = 'button';
      button.setAttribute('aria-pressed', String(entry === selected));
      if (entry === selected) selectedButton = button;
      button.append(node('strong','',entry.title));
      button.addEventListener('click', () => { selected = entry; render(); });
      list.append(button);
    }
    dossier(selected);
    return selectedButton;
  }
  category.addEventListener('change', render);
  search.addEventListener('click', () => feedback());
  search.addEventListener('input', render);
  render();
  return {
    getEntry: id => archive.get(id),
    getEntries: category => [...archive.values()].filter(entry => entry.category === category),
    openById: id => { const entry = archive.get(id); if (entry) openEntry(entry); }
  };
}
