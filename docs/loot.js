// Multipliers are relative weights, applied only for selected source modifiers.
export const rarityLabel = value => value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const categoryLabels = {junk:'Junk', tool:'Tool', money:'Money', parts:'Parts', medical:'Medical', mutant_parts:'Mutant Parts', mutant_meat:'Mutant Meat'};
export const categoryLabel = value => categoryLabels[value] || (value ? rarityLabel(value) : 'Unknown');
export const isArtifactCategory = category => /^art[ei]facts?$/.test(category);
export const kg = value => `${Number(value.toFixed(3))} kg`;
const rangeOK = r => r && Number.isSafeInteger(r.min) && Number.isSafeInteger(r.max) && r.min >= 1 && r.max >= r.min && r.max <= 100000;
const positive = n => Number.isFinite(n) && n > 0;
const validChance = value => Number.isFinite(value) && value >= 0 && value <= 1;

export const defaultLootParameters = Object.freeze({
  corpseToolkits: false,
  stashToolkits: true,
  multipleStashToolkits: true,
  multipleStashWeapons: true,
  corpseWeapons: true,
  singleCorpseWeapon: false,
  corpseScience: true
});

const isToolkit = item => /\btool ?kits?\b/i.test(item.name) || /gunsmith|drug[_ -]?(?:making|kit)/i.test(item.id + ' ' + item.name);
const patchFactions = {
  patch_stalker: 'loner', patch_bandit: 'bandit', patch_dolg: 'duty', patch_freedom: 'freedom',
  patch_army: 'military', patch_killer: 'merc', patch_csky: 'clear_sky', patch_ecolog: 'ecologists',
  patch_monolith: 'monolith'
};
const scientificEquipment = new Set([
  'itm_scientific_calculator', 'itm_scientist_pda', 'detector_anomaly', 'detector_scientific',
  'medkit_scientic', 'stimpack_scientic'
]);
export const validCorpseFactions = factions => factions == null ||
  (Array.isArray(factions) && factions.every(faction => typeof faction === 'string' && faction.trim()));

function eligibleDrop(item, category, context) {
  const {source_type: source, source_key: species, faction, loot_parameters: rules} = context;
  if (source === 'mutant') return Boolean(item.mutant) && (species === 'all' || !species || item.mutant === species);
  if (source === 'stash') return (rules?.stashToolkits ?? defaultLootParameters.stashToolkits) || !isToolkit(item);
  if (source !== 'corpse') return true;
  if (category === 'weapons' && !(rules?.corpseWeapons ?? defaultLootParameters.corpseWeapons)) return false;
  if (isToolkit(item) && !(rules?.corpseToolkits ?? defaultLootParameters.corpseToolkits)) return false;
  if (item.id.startsWith('patch_')) return false; // Added once per corpse below.
  const isScientific = item.tag === 'Scientific Equipment' || scientificEquipment.has(item.id);
  const ecologistOnly = item.corpse_factions?.length === 1 && item.corpse_factions[0] === 'ecologists';
  if ((isScientific || ecologistOnly) && !(rules?.corpseScience ?? true)) return false;
  if (item.corpse_factions) return item.corpse_factions.includes(faction);
  if (item.id.endsWith('_patch')) return false;
  if (isScientific) return faction === 'ecologists';
  return true;
}

export function validCategoryLoot(data) {
  if (!data?.sources || !data?.items || Array.isArray(data.items)) return false;
  const sourceKeys = ['stash', 'corpse', 'mutant'];
  return sourceKeys.every(key => {
    const source = data.sources[key];
    return source && typeof source.label === 'string' && rangeOK(source.roll_count) && source.roll_count.max <= 100 &&
      (source.ammo_bonus_chance == null || (key !== 'mutant' && validChance(source.ammo_bonus_chance))) &&
      source.category_weights && Object.keys(source.category_weights).length > 0 &&
      Object.entries(source.category_weights).every(([category, weight]) => positive(weight) &&
        (isArtifactCategory(category) || [data.items[category], data.viewer_items?.[category]]
          .some(entries => Array.isArray(entries) && entries.length > 0)));
  }) && Object.entries(data.items).every(([category, items]) => {
    const optionalStats = category === 'device';
    return Array.isArray(items) && (items.length > 0 || isArtifactCategory(category)) && items.every(item =>
      item && typeof item.id === 'string' && typeof item.name === 'string' &&
      (positive(item.weight) || (optionalStats && item.weight == null)) &&
      ((Number.isFinite(item.weight_kg) && item.weight_kg >= 0) || (optionalStats && item.weight_kg == null)) &&
      (typeof item.rarity === 'string' || (optionalStats && item.rarity == null)) &&
      (item.amount == null || rangeOK(item.amount)) &&
      (item.low_qty == null || typeof item.low_qty === 'boolean') &&
      validCorpseFactions(item.corpse_factions) &&
      (!['mutant_parts','mutant_meat'].includes(category) || typeof item.mutant === 'string'));
  });
}
export function mutantSpecies(data) {
  return [...new Set(['mutant_parts','mutant_meat'].flatMap(category =>
    (data.items[category] || []).map(item => item.mutant).filter(Boolean)))].sort((a, b) => a.localeCompare(b));
}
export function lootItemNotes(item) {
  const meatDetails = item.category === 'mutant_meat' && item.stats
    ? [item.stats.tier, item.stats.preparation, item.stats.radiation] : [];
  return [item.note, item.tag, ...meatDetails].filter(value => typeof value === 'string' && value.trim());
}
function weighted(entries, random) {
  let ticket = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  return (entries.find(([, weight]) => (ticket -= weight) < 0) || entries.at(-1))[0];
}
const factor = value => positive(value) ? value : 1;
export function lootSpawnProfile(context) {
  if (context.source_type !== 'stash') return context.source_type;
  if (context.source_key === 'container') return 'container';
  return ['1', '2', '3'].includes(String(context.stash_tier)) ? 'stash-' + context.stash_tier : 'stash-1';
}

const magazineChanceKey = 'bonus_magazine';
const hideWeightKey = 'mutant_hides';
const isHide = item => /\b(?:hide|pelt|skin|fur)\b/i.test(item.name);
const validSpawnWeight = value => Number.isFinite(value) && value >= 0 && value <= 100;

export function lootSpawnDefaults(data, profile) {
  const type = profile === 'corpse' || profile === 'mutant' ? profile : 'stash';
  const {category_weights: base, ammo_bonus_chance: chance} = data.sources[type];
  if (type === 'mutant') {
    return {[hideWeightKey]:base.mutant_parts ?? 0, mutant_parts:base.mutant_parts ?? 0, mutant_meat:base.mutant_meat ?? 0};
  }
  const profiles = {
    'stash-1': {junk:90, parts:65, ammo:18, food_and_drink:14, medical:14, money:12, tool:15},
    'stash-2': {junk:8, parts:25, ammo:35, food_and_drink:28, medical:35, money:35, tool:35, device:35, weapons:20, armor:2, explosives:12, artifacts:2},
    'stash-3': {junk:1, parts:25, ammo:35, food_and_drink:20, medical:35, money:30, tool:40, device:30, weapons:65, armor:12, artifacts:50},
    container: {junk:100, parts:15, ammo:12, food_and_drink:12, medical:8, money:10, tool:15, device:5},
    corpse: {junk:3, ammo:45, medical:35, food_and_drink:25, money:35, parts:20, tool:18, weapons:22, armor:3, device:8, outfit_attachments:5}
  };
  const defaults = profiles[profile] ? Object.fromEntries(Object.keys(base).map(key => [key, 0])) : {...base};
  for (const [key, value] of Object.entries(profiles[profile] || {})) {
    if ([...(data.items[key] || []), ...(data.viewer_items?.[key] || [])].some(item => !item.magazine_bonus)) defaults[key] = value;
  }
  for (const [category, entries] of Object.entries(data.items)) {
    if (entries.length && !category.startsWith('mutant_')) defaults[category] ??= 0;
  }
  defaults[magazineChanceKey] = (chance ?? 0) * 100;
  return defaults;
}
export function lootWeights(data, context) {
  const config = data.modifiers || {};
  const modifiers = context.source_type === 'stash' && context.source_key !== 'container' ? [config.stash_tiers?.[context.stash_tier]] :
    context.source_type === 'corpse' ? [config.corpse_tiers?.[context.tier], config.ranks?.[context.rank], config.factions?.[context.faction]] : [];
  const active = modifiers.filter(m => m && typeof m === 'object');
  let bonus = active.reduce((sum,m) => sum + (Number.isSafeInteger(m.roll_bonus) && m.roll_bonus >= 0 && m.roll_bonus <= 20 ? m.roll_bonus : 0),0);
  if (config.ranks?.[context.rank] && context.source_type === 'corpse' && context.rank === 'experienced') bonus += 1;
  if (config.ranks?.[context.rank] && context.source_type === 'corpse' && ['veteran', 'master'].includes(context.rank)) bonus += 1;
  const profile = lootSpawnProfile(context);
  const defaults = (context.source_type === 'stash' && !context.stash_tier && context.source_key !== 'container') || (context.source_type === 'corpse' && !context.rank)
    ? {...data.sources[context.source_type].category_weights, [magazineChanceKey]:(data.sources[context.source_type].ammo_bonus_chance ?? 0) * 100}
    : lootSpawnDefaults(data, profile);
  const overrides = context.spawn_weights?.[profile];
  const configured = key => validSpawnWeight(overrides?.[key]) ? overrides[key] : defaults[key];
  const categories = Object.keys(defaults).filter(key => key !== magazineChanceKey && key !== hideWeightKey)
    .map(key => [key, active.reduce((weight, modifier) => weight * factor(modifier.category_multipliers?.[key]), configured(key))]);
  const itemWeight = item => {
    let weight = active.reduce((w,m)=>w*factor(m.rarity_multipliers?.[item.rarity])*factor(m.item_multipliers?.[item.id]),factor(item.weight));
    const level = context.source_type === 'corpse' ? ({novice:1, experienced:2, veteran:3, master:4}[context.rank] || 1) :
      context.source_type === 'stash' && context.source_key !== 'container' ? Number(context.stash_tier) || 0 : 0;
    if (level) {
      if (/ammo_/i.test(item.id) && !item.magazine_bonus) weight *= /verybad|very worn/i.test(item.id + item.name) ? (level === 1 ? 8 : 0.5) : /_bad|\bworn\b/i.test(item.id + item.name) ? (level === 1 ? 5 : 1) : (level === 1 ? 0.3 : level * 2);
      if (/^(?:rubles_|money_)/.test(item.id)) {
        const denomination = Number((item.id.match(/\d+/) || [0])[0]);
        weight *= denomination >= 500 ? (level === 1 ? 0.1 : level * 2) : denomination >= 100 ? level * 2 : 1 / level;
      }
      if (isToolkit(item) && level === 1) weight *= 0.01;
      if (item.armor_tier) weight *= Math.pow(level / 2, item.armor_tier - 1);
    }
    return weight;
  };
  return {bonus,categories,itemWeight,hideWeight:configured(hideWeightKey),magazineChance:configured(magazineChanceKey) / 100};
}
// Magazine IDs are imported from the Magazines Redux weapon definitions.
export const compatibleMagazineIds = weapon => Array.isArray(weapon.magazine_ids) ? weapon.magazine_ids : [];
export function generateCategoryLoot(data, context, searches, random = Math.random) {
  const source = data.sources[context.source_type];
  if (!source || !Number.isInteger(searches) || searches < 1 || searches > 20) throw new Error('Choose a valid source and 1–20 searches.');
  const species = context.source_key;
  if (context.source_type === 'mutant' && species !== 'all' && !mutantSpecies(data).includes(species)) throw new Error('Choose a mutant species.');
  const roll = (min, max) => Math.floor(random() * (max - min + 1)) + min;
  const weights = lootWeights(data, context);
  const candidatesByCategory = new Map();
  const availableCategories = [];
  for (const [category, weight] of weights.categories) {
    const tier = context.source_type === 'stash' && context.source_key !== 'container' ? String(context.stash_tier || '') : '';
    const candidates = (data.items[category] || []).filter(item =>
      item.magazine_bonus == null && eligibleDrop(item, category, context) &&
      !(tier === '3' && (isArtifactCategory(category) || /^itm_repairkit_tier_[123]$/.test(item.id))) &&
      !(tier === '2' && isArtifactCategory(category) && item.tier && !/Tier [12]$/i.test(item.tier)));
    if (tier === '3' && isArtifactCategory(category)) continue;
    if (!candidates.length) continue;
    let weightedItems = candidates.map(item => [item, weights.itemWeight(item)]);
    let categoryWeight = weight;
    if (context.source_type === 'mutant' && category === 'mutant_parts' && weights.hideWeight !== weight) {
      // Split the original parts pool by each species' item weights, preserving its default odds.
      const baselineTotal = weightedItems.reduce((sum, [, value]) => sum + value, 0);
      weightedItems = weightedItems.map(([item, value]) => [item, value * (isHide(item) ? weights.hideWeight : weight)])
        .filter(([, value]) => value > 0);
      categoryWeight = weightedItems.reduce((sum, [, value]) => sum + value, 0) / baselineTotal;
    }
    if (categoryWeight <= 0) continue;
    availableCategories.push([category, categoryWeight]);
    candidatesByCategory.set(category, weightedItems);
  }
  const ammoBonuses = weights.magazineChance > 0 && weights.categories.some(([, weight]) => weight > 0)
    ? (data.items.ammo || []).filter(item => item.magazine_bonus && eligibleDrop(item, 'ammo', context))
      .map(item => [item, weights.itemWeight(item)])
    : [];
  const items = new Map();
  const weaponsBySearch = Array.from({length:searches}, () => []);
  const stashCounts = Array.from({length:searches}, () => ({toolkits:0, weapons:0}));
  const stashLimit = (definition, category, search) => {
    if (context.source_type !== 'stash') return false;
    const counts = stashCounts[search], rules = context.loot_parameters;
    return (category === 'weapons' && !(rules?.multipleStashWeapons ?? defaultLootParameters.multipleStashWeapons) && counts.weapons >= 1) ||
      (isToolkit(definition) && !(rules?.multipleStashToolkits ?? defaultLootParameters.multipleStashToolkits) && counts.toolkits >= 1);
  };
  function addDrop(definition, category, quantity, search) {
    if (search != null && context.source_type === 'stash') {
      if (stashLimit(definition, category, search)) return;
      const rules = context.loot_parameters;
      if ((category === 'weapons' && !(rules?.multipleStashWeapons ?? defaultLootParameters.multipleStashWeapons)) ||
          (isToolkit(definition) && !(rules?.multipleStashToolkits ?? defaultLootParameters.multipleStashToolkits))) quantity = 1;
      if (category === 'weapons') stashCounts[search].weapons += quantity;
      if (isToolkit(definition)) stashCounts[search].toolkits += quantity;
    }
    const item = items.get(definition.id) || {...definition, category, quantity: 0};
    item.quantity += quantity;
    items.set(definition.id, item);
  }
  if (availableCategories.length) {
    for (let search = 0; search < searches; search++) {
      const count = roll(source.roll_count.min, source.roll_count.max) + weights.bonus;
      let weaponDropped = false;
      for (let draw = 0; draw < count; draw++) {
        const category = weighted(availableCategories, random);
        const candidates = candidatesByCategory.get(category);
        const definition = weighted(candidates, random);
        if (context.source_type === 'corpse' && category === 'weapons' && (context.loot_parameters?.singleCorpseWeapon ?? false)) {
          if (weaponDropped) continue;
          weaponDropped = true;
        }
        if (context.source_type === 'corpse' && category === 'weapons') weaponsBySearch[search].push(definition);
        const tier = context.source_type === 'stash' && context.source_key !== 'container' ? Number(context.stash_tier) : 0;
        // Cartridges are individual rounds; magazines share the Ammo category but remain single items.
        const rounds = category === 'ammo' && /^ammo_/i.test(definition.id) && ['stash', 'corpse'].includes(context.source_type);
        const quantity = rounds ? (definition.low_qty ? roll(1, 2) : roll(6, 20)) : definition.amount ? roll(definition.amount.min, definition.amount.max) :
          tier >= 2 && definition.rarity !== 'unique' && random() < (tier === 3 ? 0.25 : 0.12) ? roll(2, 4) : 1;
        addDrop(definition, category, quantity, search);
      }
    }
  }
  if (context.source_type === 'corpse') {
    const patchId = Object.keys(patchFactions).find(id => patchFactions[id] === context.faction);
    const patch = (data.items.junk || []).find(item => item.id === patchId);
    if (patch) addDrop(patch, 'junk', searches);
  }
  // Tier-three special rolls are independent, but respect disabled categories and toolkit settings.
  if (context.source_type === 'stash' && context.source_key !== 'container' && String(context.stash_tier) === '3') {
    const enabled = category => weights.categories.some(([key, value]) => key === category && value > 0);
    for (let search = 0; search < searches; search++) {
      const gear = ['weapons', 'armor', 'outfit'].filter(enabled).flatMap(category =>
        (data.items[category] || []).filter(item => eligibleDrop(item, category, context) && !stashLimit(item, category, search)).map(item => [item, weights.itemWeight(item), category]));
      if (gear.length) { const item = weighted(gear, random); addDrop(item, gear.find(entry => entry[0] === item)[2], 1, search); }
      const artifactCategory = Object.keys(data.items).find(isArtifactCategory);
      const artifacts = artifactCategory && enabled(artifactCategory) ? data.items[artifactCategory].filter(item => /Tier [23]$/i.test(item.tier || '')) : [];
      if (artifacts.length && random() < 0.5) addDrop(weighted(artifacts.map(item => [item, weights.itemWeight(item)]), random), artifactCategory, 1);
      if (enabled('tool') && (context.loot_parameters?.stashToolkits ?? defaultLootParameters.stashToolkits)) {
        for (const [id, chance] of [['itm_repairkit_tier_3', .25], ['itm_repairkit_tier_2', .4], ['itm_repairkit_tier_1', .6]]) {
          const item = (data.items.tool || []).find(entry => entry.id === id);
          if (item && !stashLimit(item, 'tool', search) && random() < chance) addDrop(item, 'tool', 1, search);
        }
      }
    }
  }
  // Resolve bonus magazines after the regular rolls so the base searches consume the same random draws.
  if (ammoBonuses.length) {
    for (let search = 0; search < searches; search++) {
      let eligible = ammoBonuses;
      if (context.source_type === 'corpse' && (context.loot_parameters?.corpseWeapons ?? defaultLootParameters.corpseWeapons)) {
        const ids = new Set(weaponsBySearch[search].flatMap(weapon => compatibleMagazineIds(weapon)));
        eligible = ammoBonuses.filter(([magazine]) => ids.has(magazine.id));
      }
      if (eligible.length && random() < weights.magazineChance) addDrop(weighted(eligible, random), 'ammo', 1);
    }
  }
  const drops = [...items.values()].map(item => ({
    ...item, totalWeight: Number.isFinite(item.weight_kg) ? item.quantity * item.weight_kg : null
  }));
  return {
    items: drops, totalWeight: drops.reduce((sum, item) => sum + (item.totalWeight ?? 0), 0),
    weightIncomplete: drops.some(item => item.totalWeight === null), checks: [], pools: [source.label]
  };
}
export const haulWeightLabel = report => report.weightIncomplete ? 'Known haul weight' : 'Total haul weight';
export function formatLootReport(heading, report) {
  const lines = report.items.map(item => {
    const details = [item.rarity && rarityLabel(item.rarity), Number.isFinite(item.weight_kg) && `${kg(item.weight_kg)} each; ${kg(item.totalWeight)} total`, ...lootItemNotes(item)].filter(Boolean);
    return `• [${categoryLabel(item.category)}] ${item.quantity} × ${item.name}${details.length ? ` — ${details.join(' · ')}` : ''}`;
  });
  return [`PDA RECOVERY / ${heading}`, ...(Number.isFinite(report.totalWeight) ? [`${haulWeightLabel(report)}: ${kg(report.totalWeight)}`] : []), ...report.checks, ...(lines.length ? lines : ['No usable items recovered.'])].join('\n');
}

