export function integer(min, max, random = Math.random) {
  return Math.floor(random() * (max - min + 1)) + min;
}
export const pick = (values, random = Math.random) => values[integer(0, values.length - 1, random)];
export function rollDice(expression, modifier = 0, random = Math.random) {
  const match = expression.replace(/\s/g, '').match(/^(\d*)d(\d+)([+-]\d+)?$/i);
  if (!match) throw new Error('Use a dice expression such as d20, 2d6, or 3d8+2.');
  const count = Number(match[1] || 1), sides = Number(match[2]), bonus = Number(match[3] || 0) + modifier;
  if (!Number.isSafeInteger(count) || count < 1 || count > 100 || !Number.isSafeInteger(sides) || sides < 2 || sides > 100000 || !Number.isSafeInteger(bonus) || Math.abs(bonus) > 10000) throw new Error('Limits: 1–100 dice, 2–100000 sides, total modifier ±10000.');
  const rolls = Array.from({length:count}, () => integer(1, sides, random));
  return {total:rolls.reduce((a,b) => a+b, bonus), detail:`[${rolls.join(', ')}]${bonus ? ` ${bonus > 0 ? '+' : '−'} ${Math.abs(bonus)}` : ''}`};
}
export function penetration(pen, br) {
  const delta = pen - br;
  const [label, damage] = delta >= 0 ? ['Full penetration',100] : delta >= -15 ? ['Partial penetration / spalling',50] : delta >= -30 ? ['Deflection / blunt trauma',15] : ['No effect / ricochet',0];
  return {delta,label,damage};
}
// Explicit field rules for the web utilities; a single sweep gates detection and safe extraction.
export function artifactHunt(modifier, dc, random = Math.random) {
  const result = rollDice('d20', modifier, random);
  if (result.total >= dc + 5) return {...result, signal: 'strong', outcome: 'DETECTED · Safe extraction successful'};
  if (result.total >= dc) return {...result, signal: 'unstable', outcome: 'DETECTED · Extraction unsafe; artifact remains in the anomaly'};
  return {...result, signal: 'none', outcome: 'NO SIGNAL · Nothing detected; no extraction'};
}
export function pickHuntedArtifact(eligibleArtifacts, field, random = Math.random) {
  const selected = field.trim().toLowerCase();
  const matches = selected ? eligibleArtifacts.filter(item =>
    typeof item.anomaly_type === 'string' && item.anomaly_type.trim().toLowerCase() === selected) : [];
  return pick(matches.length ? matches : eligibleArtifacts, random);
}
export function encounterCheck(modifier, dc, random = Math.random) {
  const result = rollDice('d20', modifier, random);
  const outcome = result.total >= dc + 5 ? 'HOSTILE CONTACT · Immediate threat; prepare for combat'
    : result.total >= dc ? 'NEARBY CONTACT · Encounter detected; assess before approaching'
    : 'QUIET PASSAGE · No encounter detected';
  return {...result, outcome};
}
export function validLoot(data) {
  return Array.isArray(data?.items) && Array.isArray(data?.pools) && data.pools.length > 0 && data.pools.every(p =>
    typeof p.id === 'string' && ['container','stalker','mutant'].includes(p.source_type) && typeof p.source_key === 'string' &&
    Number.isInteger(p.draws_min) && Number.isInteger(p.draws_max) && p.draws_min >= 0 && p.draws_max >= p.draws_min && p.draws_max <= 100 &&
    (p.source_type !== 'mutant' || Number.isFinite(p.harvest_dc)) && Array.isArray(p.drops) && p.drops.length > 0 &&
    p.drops.every(d => Number.isFinite(d.weight) && d.weight > 0 && Number.isInteger(d.min ?? 1) && Number.isInteger(d.max ?? 1) && (d.min ?? 1) >= 1 && (d.max ?? 1) >= (d.min ?? 1) && (d.max ?? 1) <= 100000));
}
export function generateLoot(data, catalog, context, searches, skill, random = Math.random) {
  const pools = data.pools.filter(p => p.source_type === context.source_type && p.source_key === context.source_key && ['faction','rank','region','tier'].every(k => p[k] == null || p[k] === context[k]));
  if (!pools.length) throw new Error('No matching pools for these parameters.');
  const items = new Map(), checks = [];
  for (let n=0;n<searches;n++) {
    if (context.source_type === 'mutant') {
      const dc = Math.max(...pools.map(p=>p.harvest_dc)), natural = integer(1,20,random), success = natural + skill >= dc;
      checks.push(`Harvest ${n+1}: ${natural} ${skill >= 0 ? '+' : '−'} ${Math.abs(skill)} vs DC ${dc} — ${success ? 'success' : 'failed'}`);
      if (!success) continue;
    }
    for (const pool of pools) {
      for (let i=integer(pool.draws_min,pool.draws_max,random);i>0;i--) {
        let ticket = random() * pool.drops.reduce((sum,d)=>sum+d.weight,0);
        const drop = pool.drops.find(d => (ticket -= d.weight) < 0) || pool.drops.at(-1);
        if (!drop.item_id) continue;
        const definition = data.items.find(i=>i.id===drop.item_id) || catalog[drop.item_id] || {};
        const note = [drop.condition || definition.condition, drop.notes || definition.notes].filter(Boolean).join(' · ') || 'Condition not specified — GM discretion';
        const key = `${drop.item_id}|${note}`;
        const item = items.get(key) || {name:definition.name || drop.item_id, quantity:0, note};
        item.quantity += integer(drop.min ?? 1,drop.max ?? 1,random); items.set(key,item);
      }
    }
  }
  return {items:[...items.values()], checks, pools:pools.map(p=>p.id)};
}

// Categories follow the iTheon taskboard; objectives and rewards are local GM prompts.
export const taskboardTemplates = Object.freeze([
  {category:'Bounty', objective:'Find and apprehend a dangerous stalker.', reward:'2,000–5,000 RU'},
  {category:'Bounty', objective:'Locate a wanted raider and report their movements.', reward:'2,000–5,000 RU'},
  {category:'Camp Assault', objective:'Clear a hostile camp and report back.', reward:'4,000–8,000 RU'},
  {category:'Camp Assault', objective:'Disrupt a hostile camp and recover its orders.', reward:'4,000–8,000 RU'},
  {category:'Spy Extraction', objective:'Escort an exposed informant to safety.', reward:'3,000–7,000 RU'},
  {category:'Spy Extraction', objective:'Recover an informant and their field notes.', reward:'3,000–7,000 RU'},
  {category:'Delivery', objective:'Deliver a sealed package to a nearby contact.', reward:'1,000–3,000 RU'},
  {category:'Delivery', objective:'Carry urgent medical supplies to a nearby contact.', reward:'1,000–3,000 RU'},
  {category:'Measure', objective:'Record detector readings at an anomalous field.', reward:'2,000–4,000 RU'},
  {category:'Measure', objective:'Survey radiation readings along a marked route.', reward:'2,000–4,000 RU'},
  {category:'Fate', objective:'Find a missing stalker and report their fate.', reward:'1,500–4,000 RU'},
  {category:'Fate', objective:'Recover identifying evidence from a missing patrol.', reward:'1,500–4,000 RU'},
  {category:'Fetch', objective:'Recover a requested supply item for the issuer.', reward:'1,000–3,000 RU'},
  {category:'Fetch', objective:'Find a replacement part for a damaged field device.', reward:'1,000–3,000 RU'},
  {category:'Recover Mutant Data', objective:'Recover field notes from a lost research team.', reward:'2,500–5,000 RU'},
  {category:'Recover Mutant Data', objective:'Retrieve a missing mutant-observation recorder.', reward:'2,500–5,000 RU'}
]);
export function generateTaskboard(radius, factions, random = Math.random, category = null, previousObjective = null) {
  const issuers = factions.filter(faction => typeof faction === 'string' && !/^(?:monolith|renegades?|sin|unisg)$/i.test(faction));
  if (!Number.isInteger(radius) || radius < 1 || radius > 300 || !issuers.length) throw Error('Choose a radius from 1 to 300 metres and an eligible issuer.');
  const eligible = taskboardTemplates.filter(task => (!category || task.category === category) && task.objective !== previousObjective);
  if (!eligible.length) throw Error('No different task is available for this category.');
  const template = pickWithRandom(eligible, random), faction = pickWithRandom(issuers, random);
  return {...template, faction, distance:integer(1, radius, random)};
}
function pickWithRandom(items, random) { return items[integer(0, items.length - 1, random)]; }

export function artifactFamily(item) {
  const match = /^(.*?)(\d+)$/.exec(item?.series || '');
  return match && item.anomaly_type ? `${item.anomaly_type}:${match[1]}` : null;
}
export function resolveArtifactMelting(mode, target, donor, result, targetTier, donorTier, resultTier, durability) {
  if (![targetTier,donorTier,resultTier].every(x => Number.isInteger(x) && x >= 1 && x <= 3) || !Number.isInteger(durability) || durability < 0 || durability > 100) throw Error('Enter tiers 1–3 and durability from 0 to 100.');
  const family = artifactFamily(target);
  if (!family || family !== artifactFamily(donor)) throw Error('Choose artifacts from the same catalog family.');
  if (mode === 'recharge') {
    if (donor.id !== target.id && donorTier >= targetTier) throw Error('Recharge requires a duplicate or a lower-tier artifact of the same family.');
    return {name:target.name, durability:Math.min(100,durability + (donor.id === target.id ? 50 : 25)), description:'Recharged'};
  }
  if (mode !== 'melt' || family !== artifactFamily(result) || result.id === target.id || result.id === donor.id || resultTier <= Math.max(targetTier, donorTier)) throw Error('Choose a same-family result with a higher tier than both inputs.');
  return {name:result.name, durability, description:'Melted'};
}
