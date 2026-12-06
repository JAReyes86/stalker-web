import {pick} from './engine.js';
import {factions} from './sample-data.js';

const preferredJobs = {
  loner: [1, 3], bandit: [3, 4], duty: [0, 2], freedom: [0, 1],
  military: [0, 2], merc: [0, 4], clear_sky: [1, 5], ecologists: [2, 5],
  monolith: [0, 5], renegade: [3, 4], sin: [4, 5], unisg: [0, 5]
};
const startingHooks = [
  [
    'The last squad they escorted left a sealed PDA in their pack. Someone at Rostok wants it back.',
    'A former partner has called in a favor at the checkpoint where their squad went missing.'
  ],
  [
    'Their hand-drawn route marks a shelter that moves after every Emission. They need a second witness.',
    'They found fresh bootprints leading out of a tunnel that has been sealed for years.'
  ],
  [
    'A scavenged PDA still receives a nightly message addressed to its missing owner.',
    'Their camp has one working detector left, and someone has offered them a suspiciously cheap replacement.'
  ],
  [
    'A client paid double for an unmarked crate and vanished before naming a drop point.',
    'Their next delivery is addressed to a camp that has been abandoned since the last Emission.'
  ],
  [
    'Two clients bought the same dead-drop coordinates. One has just asked to meet in person.',
    'A stolen ledger lists their callsign beside a debt they never took on.'
  ],
  [
    'A scanner near the marsh transmits readings only when nobody is watching it.',
    'Their notes describe tomorrow’s anomaly readings in handwriting that looks exactly like their own.'
  ]
];

export function initRoster({jobs, portraits, nameFor, read, save, copy, toast, feedback, make}) {
  const get = id => document.getElementById(id);
  const factionPool = get('npc-faction');
  const roll = get('generate-npc');
  const copyDossier = get('copy-dossier');
  const pinDossier = get('pin-dossier');
  const portrait = get('npc-portrait');
  const fallback = get('portrait-fallback');
  const lockButtons = [...document.querySelectorAll('[data-roster-lock]')];
  const locks = new Set();
  const pinKey = 'stalkerweb.npcs.v1';
  const allJobs = jobs.flatMap((group, index) => group.jobs.map(job => ({
    ...job, category: group.category, categoryIndex: index
  })));
  let profile;
  let chosenFaction = factionPool.value;
  let pins = read(pinKey).filter(pin => pin && [pin.id, pin.name, pin.faction, pin.note].every(value =>
    typeof value === 'string') && (typeof pin.dossier === 'string' || typeof pin.rank === 'string')).slice(0, 50);

  function dossierText({name, faction, job, kit, hook}) {
    return [
      name, `Faction: ${factions[faction]}`, `Job: ${job.title} (${job.category})`, job.description,
      `Outfit: ${kit?.label || 'Uncatalogued field kit'}`,
      `Starting hook: ${hook}`
    ].join('\n');
  }

  function updateControls() {
    factionPool.disabled = locks.has('faction') || locks.has('kit');
    factionPool.value = factionPool.disabled ? profile.faction : chosenFaction;
    roll.disabled = ['name', 'job', 'kit', 'hook'].every(field => locks.has(field));
    pinDossier.disabled = pins.some(pin => pin.id === profile.id);
    pinDossier.textContent = pinDossier.disabled ? 'Dossier Pinned' : 'Pin Dossier';
  }

  function renderPins() {
    const root = get('pinned-npcs');
    root.replaceChildren();
    get('pin-count').textContent = `${pins.length} / 50`;
    if (!pins.length) root.append(make('p', 'hint', 'No pinned contacts.'));
    for (const pin of pins) {
      const row = make('div', 'pin-row');
      const text = make('div', '', pin.name);
      const faction = factions[pin.faction] || pin.faction;
      text.append(make('small', '', [faction, pin.jobTitle || pin.rank].filter(Boolean).join(' / ')), make('p', '', pin.note));
      const actions = make('div', 'pin-actions');
      const copyButton = make('button', 'text-button', 'Copy');
      const remove = make('button', 'text-button', 'Remove');
      copyButton.setAttribute('aria-label', `Copy ${pin.name}`);
      remove.setAttribute('aria-label', `Remove ${pin.name}`);
      copyButton.addEventListener('click', () => copy(pin.dossier ?? `${pin.name}\nFaction: ${faction}\nRank: ${pin.rank}\n${pin.note}`));
      remove.addEventListener('click', () => {
        pins = pins.filter(contact => contact.id !== pin.id);
        save(pinKey, pins);
        renderPins();
        updateControls();
      });
      actions.append(copyButton, remove);
      row.append(text, actions);
      root.append(row);
    }
  }

  function showPortrait(visible) {
    portrait.hidden = !visible;
    fallback.hidden = visible;
  }

  function renderDossier() {
    const {name, faction, job, kit, hook} = profile;
    get('dossier-name').textContent = name;
    get('dossier-faction').textContent = factions[faction];
    get('dossier-category').textContent = job.category;
    get('dossier-job').textContent = job.title;
    get('dossier-description').textContent = job.description;
    get('dossier-kit').textContent = kit?.label || 'Uncatalogued field kit';
    get('dossier-hook').textContent = hook;
    if (!kit) {
      portrait.removeAttribute('src');
      showPortrait(false);
    } else if (portrait.getAttribute('src') !== kit.image) {
      showPortrait(false);
      portrait.alt = `${factions[faction]} portrait wearing ${kit.label}`;
      portrait.src = kit.image;
    }
    updateControls();
  }

  function generate() {
    const faction = locks.has('faction') || locks.has('kit') ? profile.faction :
      factionPool.value || pick(Object.keys(factions));
    const availableJobs = allJobs.filter(job => job !== profile?.job);
    // Favor roles associated with the faction while keeping every job in the pool.
    const typicalJobs = availableJobs.filter(job => preferredJobs[faction].includes(job.categoryIndex));
    const job = locks.has('job') ? profile.job :
      pick(typicalJobs.length && Math.random() < 0.75 ? typicalJobs : availableJobs);
    const kits = portraits[faction] || [];
    const otherKits = kits.filter(kit => kit.id !== profile?.kit?.id);
    const hooks = startingHooks[job.categoryIndex].filter(hook => hook !== profile?.hook);
    profile = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      name: locks.has('name') ? profile.name : nameFor(faction),
      faction,
      job,
      kit: locks.has('kit') ? profile.kit : pick(otherKits.length ? otherKits : kits),
      hook: locks.has('hook') ? profile.hook : pick(hooks)
    };
    renderDossier();
  }

  portrait.addEventListener('load', () => showPortrait(portrait.naturalWidth > 0));
  portrait.addEventListener('error', () => showPortrait(false));
  factionPool.addEventListener('change', () => { chosenFaction = factionPool.value; });
  for (const button of lockButtons) {
    button.disabled = false;
    button.addEventListener('click', () => {
      const field = button.dataset.rosterLock;
      if (locks.has(field)) locks.delete(field);
      else locks.add(field);
      button.setAttribute('aria-pressed', String(locks.has(field)));
      updateControls();
    });
  }
  roll.addEventListener('click', () => {
    generate();
    feedback('generate');
  });
  copyDossier.disabled = false;
  copyDossier.addEventListener('click', () => copy(dossierText(profile)));
  pinDossier.addEventListener('click', () => {
    if (pins.length >= 50) {
      toast('Scratchpad full. Remove a contact first (50 maximum).');
      return;
    }
    const {id, name, faction, job, hook} = profile;
    pins.unshift({id, name, faction, jobTitle: job.title, note: hook, dossier: dossierText(profile)});
    save(pinKey, pins);
    renderPins();
    updateControls();
  });
  generate();
  renderPins();
}
