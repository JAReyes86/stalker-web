import {bundledEncyclopedia} from './loot-fallback.js';

export async function initEncyclopedia(feedback) {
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
  const category = document.getElementById('encyclopedia-category');
  const search = document.getElementById('encyclopedia-search');
  const list = document.getElementById('encyclopedia-list');
  const detail = document.getElementById('encyclopedia-detail');
  const node = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
  for (const name of ['All', ...data.categories]) category.add(new Option(name, name === 'All' ? '' : name));
  let selected = null;
  let displayed;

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
    const title = [
      node('span','faction-tag',entry.category),
      node('h2','encyclopedia-title',entry.title),
      node('p','encyclopedia-subtitle',entry.subtitle || '')
    ];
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
      if (entry.image) detail.append(dossierImage(entry.image, `Intel image: ${entry.title}`, 'INTEL IMAGE UNAVAILABLE'));
    }
    if (entry.summary) detail.append(node('p','encyclopedia-summary',entry.summary));
    for (const paragraph of Array.isArray(entry.body) ? entry.body : []) detail.append(node('p','encyclopedia-paragraph',paragraph));
    const tags = node('div','encyclopedia-tags');
    for (const tag of Array.isArray(entry.tags) ? entry.tags : []) tags.append(node('span','faction-tag',tag));
    detail.append(tags);
  }
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const entries = data.entries.filter(e => e && (!category.value || e.category === category.value) && [e.title,e.category,e.subtitle,e.summary,...(Array.isArray(e.body)?e.body:[]),...(Array.isArray(e.tags)?e.tags:[])].join(' ').toLocaleLowerCase().includes(query));
    if (!entries.includes(selected)) selected = entries[0] || null;
    list.replaceChildren();
    if (!entries.length) list.append(node('p','hint encyclopedia-empty','No entries found.'));
    for (const entry of entries) {
      const button = node('button','encyclopedia-entry'); button.type = 'button';
      button.setAttribute('aria-pressed', String(entry === selected));
      button.append(node('strong','',entry.title),node('small','',entry.category));
      button.addEventListener('click', () => { selected = entry; render(); });
      list.append(button);
    }
    dossier(selected);
  }
  category.addEventListener('change', render);
  search.addEventListener('click', () => feedback());
  search.addEventListener('input', render);
  render();
}
