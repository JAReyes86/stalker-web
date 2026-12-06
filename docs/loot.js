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
  corpseWeapons: true,
  corpsePatches: true,
  corpseScience: true
});

const isToolkit = item => /\btool ?kits?\b/i.test(item.name) || item.id === 'itm_gunsmith_tools';
const patchFactions = {
  patch_stalker: 'loner', patch_bandit: 'bandit', patch_dolg: 'duty', patch_freedom: 'freedom',
  patch_army: 'military', patch_killer: 'merc', patch_csky: 'clear_sky', patch_ecolog: 'ecologists',
  patch_monolith: 'monolith', patch_renegade: 'renegade', patch_greh: 'sin'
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
  if (item.id.startsWith('patch_')) return (rules?.corpsePatches ?? true) && Boolean(faction) && patchFactions[item.id] === faction;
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
  const defaults = {...base};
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
  const bonus = active.reduce((sum,m) => sum + (Number.isSafeInteger(m.roll_bonus) && m.roll_bonus >= 0 && m.roll_bonus <= 20 ? m.roll_bonus : 0),0);
  const profile = lootSpawnProfile(context);
  const defaults = lootSpawnDefaults(data, profile);
  const overrides = context.spawn_weights?.[profile];
  const configured = key => validSpawnWeight(overrides?.[key]) ? overrides[key] : defaults[key];
  const categories = Object.keys(defaults).filter(key => key !== magazineChanceKey && key !== hideWeightKey)
    .map(key => [key, active.reduce((weight, modifier) => weight * factor(modifier.category_multipliers?.[key]), configured(key))]);
  const itemWeight = item => active.reduce((w,m)=>w*factor(m.rarity_multipliers?.[item.rarity])*factor(m.item_multipliers?.[item.id]),factor(item.weight));
  return {bonus,categories,itemWeight,hideWeight:configured(hideWeightKey),magazineChance:configured(magazineChanceKey) / 100};
}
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
    const candidates = (data.items[category] || []).filter(item =>
      item.magazine_bonus == null && eligibleDrop(item, category, context));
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
  function addDrop(definition, category, quantity) {
    const item = items.get(definition.id) || {...definition, category, quantity: 0};
    item.quantity += quantity;
    items.set(definition.id, item);
  }
  if (availableCategories.length) {
    for (let search = 0; search < searches; search++) {
      const count = roll(source.roll_count.min, source.roll_count.max) + weights.bonus;
      for (let draw = 0; draw < count; draw++) {
        const category = weighted(availableCategories, random);
        const candidates = candidatesByCategory.get(category);
        const definition = weighted(candidates, random);
        addDrop(definition, category, definition.amount ? roll(definition.amount.min, definition.amount.max) : 1);
      }
    }
  }
  // Resolve bonus magazines after the regular rolls so the base searches consume the same random draws.
  if (ammoBonuses.length) {
    for (let search = 0; search < searches; search++) {
      if (random() < weights.magazineChance) addDrop(weighted(ammoBonuses, random), 'ammo', 1);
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
