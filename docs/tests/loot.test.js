import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validCategoryLoot, mutantSpecies, generateCategoryLoot, formatLootReport, lootWeights, lootSpawnDefaults} from '../loot.js';
import {bundledLoot} from '../loot-fallback.js';
const tables=JSON.parse(readFileSync(new URL('../data/loot_tables.json',import.meta.url)));
const sequence=(...values)=>()=>{assert.ok(values.length,'Unexpected random draw');return values.shift();};

test('tiers and ranks increase draw counts and favor rare loot while faction boosts its patch',()=>{
  const low=lootWeights(tables,{source_type:'corpse',tier:'1',rank:'novice'});
  const high=lootWeights(tables,{source_type:'corpse',tier:'3',rank:'master',faction:'duty'});
  const entry=(weights,key)=>weights.categories.find(([name])=>name===key)[1];
  assert.ok(high.bonus>low.bonus);
  assert.ok(entry(high,'medical')/entry(high,'junk')>entry(low,'medical')/entry(low,'junk'));
  const common=tables.items.money.find(i=>i.id==='rubles_10'),rare=tables.items.money.find(i=>i.id==='rubles_1000');
  assert.ok(high.itemWeight(rare)/high.itemWeight(common)>low.itemWeight(rare)/low.itemWeight(common));
  const patch=tables.items.junk.find(i=>i.id==='patch_dolg');
  const noFaction=lootWeights(tables,{source_type:'corpse',tier:'3',rank:'master'});
  assert.equal(high.itemWeight(patch),noFaction.itemWeight(patch)*8);
  assert.equal(high.itemWeight(tables.items.junk[0]),noFaction.itemWeight(tables.items.junk[0]));
  assert.ok(lootWeights(tables,{source_type:'stash',stash_tier:'3'}).bonus>lootWeights(tables,{source_type:'stash',stash_tier:'1'}).bonus);
  const missing=structuredClone(tables);delete missing.modifiers;
  assert.equal(lootWeights(missing,{source_type:'corpse',rank:'master',tier:'3'}).itemWeight(patch),patch.weight);
  assert.equal(lootWeights(missing,{source_type:'corpse',rank:'master',tier:'3'}).bonus,0);
});

test('published category tables and full offline fallback match and validate',()=>{
  assert.ok(validCategoryLoot(tables));assert.deepEqual(bundledLoot,tables);
  for(const mutate of [d=>d.items.money[0].amount.min=0,d=>d.items.junk[0].weight=-1,d=>d.sources.stash.category_weights.missing=10,d=>d.items.mutant_parts[0].mutant=null,d=>d.items.mutant_meat[0].mutant=null,d=>d.sources.stash.ammo_bonus_chance=1.01,d=>d.sources.mutant.ammo_bonus_chance=.1]){
    const invalid=structuredClone(tables);mutate(invalid);assert.equal(validCategoryLoot(invalid),false);
  }
});

test('weapon and armor parts participate in parts loot and respect its slider',()=>{
  const parts=tables.items.parts.filter(item=>/^prt_[ow]_/.test(item.id));
  assert.equal(parts.length,119);
  assert.ok(parts.every(item=>item.icon?.startsWith('assets/icons/stalker2/parts/') && item.weight > 0 && item.weight_kg > 0));
  for (const source_type of ['stash','corpse']) {
    const data={sources:{[source_type]:{label:'Test',roll_count:{min:1,max:1},category_weights:{parts:1}}},items:{parts}};
    assert.equal(generateCategoryLoot(data,{source_type},1,()=>0).items[0].id,parts[0].id);
  }
  const weights=lootWeights(tables,{source_type:'stash',stash_tier:'1',spawn_weights:{'stash-1':{parts:0}}});
  assert.equal(weights.categories.find(([key])=>key==='parts')[1],0);
  assert.ok(weights.itemWeight(parts[0]) > 0);
});

test('bonus magazines use the Ammo group and add to regular drops and haul weight',()=>{
  const ammo = tables.viewer_items.ammo;
  const magazine = ammo.find(item => item.id === 'mag_ak_5.45x39_default');
  const conversion = ammo.find(item => item.id === 'mag_beretta_9x18_alt');
  const cartridge = ammo.find(item => item.id === 'ammo_5.45x39_fmj');
  assert.equal(magazine.magazine_bonus,true);
  assert.equal(conversion.magazine_bonus,false);
  const money = {id:'money',name:'Rubles',weight:1,weight_kg:.1,amount:{min:2,max:3}};
  const source = {label:'Test',roll_count:{min:1,max:1},category_weights:{money:1},ammo_bonus_chance:.2};
  const regularDraws = [0,0,0,0, 0,0,0,.999];
  const data = {sources:{stash:source},items:{money:[money],ammo:[conversion,cartridge,magazine]}};
  const context = {source_type:'stash'};
  const report = generateCategoryLoot(data,context,2,sequence(...regularDraws,.19,0,.2));
  assert.deepEqual(report.items.map(({id,category,quantity})=>[id,category,quantity]),[
    [money.id,'money',5],[magazine.id,'ammo',1]
  ]);
  assert.equal(report.totalWeight,5*money.weight_kg+magazine.weight_kg);
  assert.match(formatLootReport('Stash',report),/\[Ammo\].*Bonus magazine/);
  const noEligibleMagazines = {...data,items:{money:[money],ammo:[conversion,cartridge]}};
  assert.deepEqual(generateCategoryLoot(noEligibleMagazines,context,2,sequence(...regularDraws)).items,[report.items[0]]);

  data.sources.corpse = {...source,category_weights:{ammo:1}};
  data.items.ammo = [conversion,magazine];
  const corpse = generateCategoryLoot(data,{
    source_type:'corpse',loot_parameters:{corpseWeapons:false}
  },2,sequence(0,0,0,0));
  assert.equal(corpse.items.length,1);
  assert.equal(corpse.items[0].id,magazine.id);
  assert.equal(corpse.items[0].quantity,2);
  assert.equal(corpse.totalWeight,2*magazine.weight_kg);

  data.sources.mutant = {...source,category_weights:{mutant_parts:1}};
  const boar = tables.items.mutant_parts.find(item => item.mutant === 'Boar');
  data.items.mutant_parts = [boar];
  const mutant = generateCategoryLoot(data,{source_type:'mutant',source_key:'Boar'},1,sequence(0,0,0));
  assert.deepEqual(mutant.items.map(item=>item.id),[boar.id]);
});

test('cartridge drops are individual rounds across stash tiers, containers and corpse tiers',()=>{
  const round = {id:'ammo_test', name:'Test cartridge', weight:1, weight_kg:0.012, rarity:'common'};
  const unknown = {id:'unknown', name:'Unknown weight', weight:1, rarity:'common'};
  const source = {label:'Test', roll_count:{min:1,max:1}, category_weights:{ammo:1}};
  const data = {sources:{stash:source,corpse:source},items:{ammo:[round]}};
  const contexts = [
    ...['1','2','3'].map(stash_tier => ({source_type:'stash',stash_tier})),
    {source_type:'stash',source_key:'container'},
    ...['1','2','3'].map(tier => ({source_type:'corpse',tier,rank:'novice'}))
  ];
  for (const context of contexts) for (const [ticket, expected] of [[0,6],[0.999999,20]]) {
    const report = generateCategoryLoot(data,context,1,()=>ticket);
    assert.equal(report.items[0].quantity,expected);
    assert.equal(report.items[0].totalWeight,expected * round.weight_kg);
    assert.equal(report.totalWeight,expected * round.weight_kg);
    report.items.push({...unknown,category:'device',quantity:1,totalWeight:null});
    report.weightIncomplete = true;
    const text = formatLootReport('Test',report);
    assert.match(text,new RegExp(`\\[Ammo\\] ${expected} × Test cartridge`));
    assert.match(text,/Known haul weight:/);
  }
});

test('launcher rounds roll one or two pieces while ordinary cartridges remain bulk rounds',()=>{
  const ids = ['ammo_m209','ammo_m209_bad','ammo_vog-25','ammo_vog-25_bad','ammo_vog-30','ammo_og-7b','ammo_og-7b_bad','ammo_5.45x39_fmj'];
  const contexts = [
    ...['1','2','3'].map(stash_tier => ({source_type:'stash',stash_tier})),
    {source_type:'stash',source_key:'container'},
    ...['1','2','3'].map(tier => ({source_type:'corpse',tier,rank:'novice'}))
  ];
  const source = {label:'Test',roll_count:{min:1,max:1},category_weights:{ammo:1}};
  for (const id of ids) {
    const entry = tables.viewer_items.ammo.find(item => item.id === id);
    assert.ok(entry, id);
    assert.equal(Boolean(entry.low_qty),id !== 'ammo_5.45x39_fmj');
    const item = {...entry,weight:1,weight_kg:0.125,rarity:'common'};
    const data = {sources:{stash:source,corpse:source},items:{ammo:[item]}};
    for (const context of contexts) for (const [ticket, low, bulk] of [[0,1,6],[0.999999,2,20]]) {
      const report = generateCategoryLoot(data,context,1,()=>ticket);
      const quantity = entry.low_qty ? low : bulk;
      assert.equal(report.items[0].quantity,quantity,`${id} ${JSON.stringify(context)}`);
      assert.equal(report.items[0].totalWeight,quantity * item.weight_kg);
      assert.equal(report.totalWeight,quantity * item.weight_kg);
      assert.ok(formatLootReport('Test',report).includes(`${quantity} × ${item.name}`));
    }
  }
});

test('each source category follows category weights and item weight boundaries',()=>{
  const base = structuredClone(tables);
  base.items.junk = base.items.junk.filter(item => !item.id.startsWith('patch_'));
  for(const [type,source] of Object.entries(base.sources)){
    // Test the boundaries of the original weighted pools independently of the additions.
    for(const category of Object.keys(source.category_weights)){
      if(!base.items[category] || category === 'device') delete source.category_weights[category];
    }
    const total=Object.values(source.category_weights).reduce((a,b)=>a+b,0);let start=0;
    for(const [category,weight] of Object.entries(source.category_weights)){
      const categoryTicket=(start+weight/2)/total;
      for(const [itemTicket,expected] of [[0,base.items[category][0]],[.999999,base.items[category].at(-1)]]){
        const draws=source.roll_count.min;
        const values=[0,...Array.from({length:draws},()=>[categoryTicket,itemTicket,...(expected.amount?[0]:[])]).flat()];
        const report=generateCategoryLoot(base,{source_type:type,source_key:'all',faction:'monolith'},1,sequence(...values));
        assert.equal(report.items.length,1);assert.equal(report.items[0].id,expected.id);
        assert.equal(report.items[0].category,category);assert.equal(report.items[0].rarity,expected.rarity);
        assert.equal(report.items[0].quantity,draws*(expected.amount?.min??1));
        assert.equal(report.totalWeight,report.items[0].quantity*(expected.weight_kg ?? 0));
      }
      start+=weight;
    }
  }
});

test('loot parameters apply to Item Viewer additions, including new toolkits and weapons',()=>{
  const toolkit = tables.viewer_items.tool.find(item => item.id === 'toolkit_p');
  const weapon = tables.viewer_items.weapons.find(item => item.id === 'wpn_ak74');
  const device = tables.viewer_items.device.find(item => item.id === 'itm_pda_common');
  const artifact = {id:'viewer-artefact',name:'Viewer artefact'};
  const roll = (source_type, category, item, loot_parameters) => generateCategoryLoot({
    sources:{[source_type]:{label:'Test',roll_count:{min:1,max:1},category_weights:{[category]:1}}},
    items:{[category]:[item]}
  },{source_type,loot_parameters},1,()=>0);
  assert.deepEqual(roll('corpse','tool',toolkit).items,[]);
  assert.equal(roll('corpse','tool',toolkit,{corpseToolkits:true}).items[0].id,toolkit.id);
  assert.equal(roll('stash','tool',toolkit).items[0].id,toolkit.id);
  assert.deepEqual(roll('stash','tool',toolkit,{stashToolkits:false}).items,[]);
  const weaponReport = roll('corpse','weapons',weapon);
  assert.equal(weaponReport.items[0].id,weapon.id);
  assert.equal(weaponReport.items[0].totalWeight,null);
  assert.equal(weaponReport.weightIncomplete,true);
  assert.match(formatLootReport('Corpse',weaponReport),/Known haul weight: 0 kg/);
  assert.deepEqual(roll('corpse','weapons',weapon,{corpseWeapons:false}).items,[]);
  assert.equal(roll('stash','device',device).items[0].id,device.id);
  assert.equal(roll('stash','artifacts',artifact).items[0].id,artifact.id);
});

test('corpse faction rules cover patches, scientific equipment, and explicit allowances',()=>{
  const item = (group,id) => tables.items[group].find(entry => entry.id === id);
  const patch = item('junk','patch_bandit');
  const science = item('medical','medkit_scientic');
  const scanner = tables.viewer_items.junk.find(entry => entry.id === 'nj_anomac_scanner');
  const kit = {...item('tool','itm_repairkit_tier_1'),corpse_factions:['bandit']};
  const source = {label:'Body',roll_count:{min:1,max:1},category_weights:{junk:10,medical:10,tool:10}};
  const data = {sources:{corpse:source},items:{
    junk:[patch,item('junk','patch_army'),scanner],medical:[science],tool:[kit]
  }};
  function roll(faction, ticket, loot_parameters) {
    return generateCategoryLoot(data,{source_type:'corpse',faction,loot_parameters},1,sequence(0,ticket,0));
  }
  assert.equal(roll('bandit',.99).items[0].id,patch.id);
  assert.equal(roll('military',.99).items[0].id,'patch_army');
  assert.deepEqual(roll('',0).items,[]);
  assert.equal(roll('ecologists',0).items[0].id,scanner.id);
  assert.equal(roll('ecologists',.99).items[0].id,science.id);
  assert.deepEqual(roll('ecologists',.99,{corpseScience:false}).items,[]);
  assert.equal(roll('bandit',0,{corpsePatches:false}).items[0].id, patch.id);
  assert.equal(roll('bandit',.99,{corpseToolkits:true}).items[0].id,kit.id);
  data.items.medical = [{...science,corpse_factions:['bandit']}];
  assert.equal(roll('bandit',.99).items[0].id,science.id);
});

test('all 17 species restrict every drop to that mutant; unknown species fail',()=>{
  assert.deepEqual(mutantSpecies(tables),['Blind Dog','Bloodsucker','Boar','Burer','Cat','Chimera','Controller','Flesh','Fracture','Lurker','Pseudodog','Pseudogiant','Psy-dog','Psysucker','Snork','Tushkano','Zombie']);
  for(const species of mutantSpecies(tables)){
    const report=generateCategoryLoot(tables,{source_type:'mutant',source_key:species},20,()=>.99999);
    assert.ok(report.items.every(item=>item.mutant===species));
    assert.equal(report.items.reduce((sum,item)=>sum+item.quantity,0),40);
  }
  assert.throws(()=>generateCategoryLoot(tables,{source_type:'mutant',source_key:'unknown'},1));
});

test('mutant meat rolls match species and include details in the copied report',()=>{
  for(const meat of tables.items.mutant_meat){
    const report=generateCategoryLoot(tables,{source_type:'mutant',source_key:meat.mutant},1,sequence(0,.99,0));
    assert.equal(report.items[0].id,meat.id);
    const text=formatLootReport(meat.mutant,report);
    for(const detail of ['[Mutant Meat]',meat.stats.tier,meat.stats.preparation,meat.stats.radiation])assert.ok(text.includes(detail));
  }
  const all=generateCategoryLoot(tables,{source_type:'mutant',source_key:'all'},1,sequence(0,.99,.99999));
  assert.equal(all.items[0].id,tables.items.mutant_meat.at(-1).id);
  const noMeat=generateCategoryLoot(tables,{source_type:'mutant',source_key:'Cat'},1,sequence(0,.99,0));
  assert.equal(noMeat.items[0].category,'mutant_parts');
});

test('inclusive money ranges aggregate stacks and multiply unit weight',()=>{
  const data=structuredClone(tables);
  data.sources.stash={label:'Money',roll_count:{min:1,max:1},category_weights:{money:100}};
  for(const ticket of [0,.999999]){
    const report=generateCategoryLoot(data,{source_type:'stash'},2,()=>ticket);
    const expected=ticket===0?data.items.money[0]:data.items.money.at(-1);
    assert.equal(report.items[0].quantity,2*(ticket===0?expected.amount.min:expected.amount.max));
    assert.equal(report.totalWeight,report.items[0].quantity*expected.weight_kg);
  }
});

test('Discord report includes quantity, weights, rarity, notes and tags',()=>{
  const text=formatLootReport('Blind Dog · 1 search',{items:[{name:'Test drop',quantity:3,weight_kg:.02,totalWeight:.06,rarity:'very_rare',note:'Grants x1 stash location on use',tag:'Scientific Equipment'}],totalWeight:.06,checks:[]});
  for(const part of ['Total haul weight: 0.06 kg','3 × Test drop','0.02 kg each; 0.06 kg total','Very Rare','Grants x1 stash location on use','Scientific Equipment'])assert.ok(text.includes(part));
  assert.ok(!text.includes('undefined'));
});

test('spawn profiles isolate stash tiers and containers and suppress bonus loot when all weights are zero', () => {
  const item = (name, extra = {}) => ({id:name,name,weight:1,...extra});
  const data = {
    sources:{stash:{label:'Stash',roll_count:{min:1,max:1},category_weights:{junk:40,tool:10},ammo_bonus_chance:1}},
    items:{junk:[item('Junk')],tool:[item('Toolkit')],ammo:[item('Magazine',{magazine_bonus:true})]}
  };
  const spawn_weights = {
    'stash-1':{junk:0,tool:0},
    'stash-2':{junk:0,tool:50,bonus_magazine:0},
    'stash-3':{junk:50,tool:0,bonus_magazine:0},
    container:{junk:0,tool:10,bonus_magazine:100}
  };
  const drops = context => generateCategoryLoot(data,{source_type:'stash',spawn_weights,...context},1,()=>0)
    .items.map(drop=>drop.name);
  assert.deepEqual(drops({stash_tier:'1'}),[]);
  assert.deepEqual(drops({stash_tier:'2'}),['Toolkit']);
  assert.deepEqual(drops({stash_tier:'2',loot_parameters:{stashToolkits:false}}),[]);
  assert.deepEqual(drops({stash_tier:'3'}),['Junk']);
  assert.deepEqual(drops({source_key:'container',stash_tier:'1'}),['Toolkit','Magazine']);
});

test('mutant sliders independently filter hides, other parts and meat for the chosen species', () => {
  const data = {
    sources:{mutant:tables.sources.mutant},
    items:{mutant_parts:tables.items.mutant_parts,mutant_meat:tables.items.mutant_meat}
  };
  const drops = mutant => generateCategoryLoot(data,{
    source_type:'mutant',source_key:'Boar',spawn_weights:{mutant}
  },1,()=>0).items.map(drop=>drop.name);
  assert.deepEqual(drops({mutant_hides:100,mutant_parts:0,mutant_meat:0}),['Boar pelt']);
  assert.deepEqual(drops({mutant_hides:0,mutant_parts:100,mutant_meat:0}),['Boar leg']);
  assert.deepEqual(drops({mutant_hides:0,mutant_parts:0,mutant_meat:100}),['Boar chop']);
  assert.deepEqual(drops({mutant_hides:0,mutant_parts:0,mutant_meat:0}),[]);
});


test('progression profiles and rank quality respond to settings', () => {
  const data = structuredClone(tables);
  for (const [key, entries] of Object.entries(data.viewer_items)) data.items[key] = [...(data.items[key] || []), ...entries];
  const low = lootSpawnDefaults(data, 'stash-1'), high = lootSpawnDefaults(data, 'stash-3');
  const container = lootSpawnDefaults(data, 'container'), corpse = lootSpawnDefaults(data, 'corpse');
  assert.ok(low.junk > high.junk && low.parts > low.medical);
  assert.ok(container.junk > container.parts * 3 && corpse.ammo > corpse.junk);
  const novice = lootWeights(data, {source_type:'corpse',rank:'novice',tier:'1'});
  const master = lootWeights(data, {source_type:'corpse',rank:'master',tier:'1'});
  const fresh = data.items.ammo.find(item => item.id === 'ammo_5.45x39_fmj');
  const worn = data.items.ammo.find(item => item.id === 'ammo_5.45x39_fmj_bad');
  assert.ok(master.bonus > novice.bonus);
  assert.ok(master.itemWeight(fresh) / master.itemWeight(worn) > novice.itemWeight(fresh) / novice.itemWeight(worn));
});


test('armor defaults, rank, faction and scientific settings govern armor drops', () => {
  const armor = tables.viewer_items.armor;
  assert.ok(armor.length > 100 && armor.every(item => ['common', 'uncommon', 'rare', 'very_rare', 'legendary'].includes(item.rarity) && (!item.icon || /^(?:assets\/icons\/(?:armor|stalker2)\/|assets\/items\/generated\/(?:anomaly|crepis)-)/.test(item.icon))));
  const data = {sources:{corpse:{label:'Body',roll_count:{min:1,max:1},category_weights:{armor:1}}, stash:{label:'Stash',roll_count:{min:1,max:1},category_weights:{armor:1}}}, items:{armor}};
  assert.equal(lootSpawnDefaults(data,'stash-1').armor,0);
  assert.ok(lootSpawnDefaults(data,'stash-2').armor < lootSpawnDefaults(data,'stash-3').armor);
  assert.ok(lootSpawnDefaults(data,'corpse').armor > 0);
  const heavy = armor.find(item=>item.armor_tier === 3);
  assert.ok(lootWeights(data,{source_type:'corpse',rank:'master'}).itemWeight(heavy) > lootWeights(data,{source_type:'corpse',rank:'novice'}).itemWeight(heavy));
  const factionSuit = armor.find(item=>item.corpse_factions?.[0] === 'duty' && item.tag !== 'Scientific Equipment');
  const science = armor.find(item=>item.corpse_factions?.[0] === 'ecologists' && item.tag === 'Scientific Equipment');
  data.items.armor = [factionSuit,science];
  const roll = (faction, overrides={}) => generateCategoryLoot(data,{source_type:'corpse',rank:'novice',faction,...overrides},1,()=>0).items;
  assert.equal(roll('duty')[0].id,factionSuit.id);
  assert.equal(roll('ecologists')[0].id,science.id);
  assert.equal(roll('ecologists',{loot_parameters:{corpseScience:false}}).length,0);
  assert.equal(roll('duty',{spawn_weights:{corpse:{armor:0}}}).length,0);
});


test('sheet armor retains stat columns, unknown values and source factions', () => {
  const items = tables.viewer_items.armor;
  const jacket = items.find(item => item.name === 'Armored Leather Jacket');
  assert.equal(items.filter(item => item.sheet_armor).length,127);
  assert.equal(jacket.weight_class,'Light Armor');
  assert.equal(jacket.stats['Burn Protection'],'11%');
  assert.equal(jacket.cost,'Unknown');
  assert.deepEqual(jacket.corpse_factions,['bandit']);
  assert.equal(items.find(item => item.id === 'exo_outfit').tier,'5');
});



test('restored armor is available with icons and retired factions remain absent', () => {
  const all = Object.values(tables.viewer_items).flat().concat(Object.values(tables.items).flat());
  const restored = readFileSync(new URL('../../removed-armor-items.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith('#'));
  const icons = JSON.parse(readFileSync(new URL('../data/item_icons.json', import.meta.url), 'utf8'));
  assert.equal(new Set(restored).size, 103);
  for (const id of restored) {
    const matches = tables.viewer_items.armor.filter(item => item.id === id);
    assert.equal(matches.length, 1, id);
    assert.ok(matches[0].icon || icons[id], `Missing icon: ${id}`);
  }
  const purged = readFileSync(new URL('../../purged-items.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean).map(line => line.split(': ')[1]);
  for (const id of purged) { assert.ok(!all.some(item => item.id === id), id); assert.equal(icons[id], undefined, id); }
  assert.ok(all.every(item => !/unisg|greh|(?:^|_)isg(?:_|$)/i.test(`${item.id} ${item.name}`)));
  assert.equal(tables.modifiers.factions.sin, undefined);
  assert.equal(tables.modifiers.factions.unisg, undefined);
  assert.equal(tables.modifiers.factions.renegade, undefined);
  assert.ok(all.every(item => !/renegad/i.test(`${item.id} ${item.name}`)));
  assert.ok(all.some(item => item.id === 'patch_monolith'));
});

test('stash limits apply per search and include special rolls', () => {
  const data=structuredClone(tables);
  data.sources.stash.roll_count={min:2,max:2};
  data.modifiers={};
  const weapon={id:'test_weapon',name:'Weapon',weight:1,weight_kg:1,rarity:'common'};
  const toolkit={id:'test_toolkit',name:'Toolkit',weight:1,weight_kg:1,rarity:'common'};
  for (const [category,item,parameter] of [['weapons',weapon,'multipleStashWeapons'],['tool',toolkit,'multipleStashToolkits']]) {
    data.items[category]=category === 'tool' ? [item, {...item,id:'itm_repairkit_tier_1'}] : [item];
    const defaults=lootSpawnDefaults(data,'stash-3');
    const weights=Object.fromEntries(Object.keys(defaults).map(key=>[key,key===category?100:0]));
    const context={source_type:'stash',source_key:'stash',stash_tier:'3',spawn_weights:{'stash-3':weights},loot_parameters:{[parameter]:false}};
    const limited=generateCategoryLoot(data,context,2,()=>0);
    assert.equal(limited.items.reduce((sum,i)=>sum+i.quantity,0),2);
    const allowed=generateCategoryLoot(data,{...context,loot_parameters:{[parameter]:true}},1,()=>0);
    assert.ok(allowed.items.find(i=>i.id===item.id).quantity>=4);
  }
});

test('higher stash tiers can stack regular items and favor rare loot', () => {
  const data=structuredClone(tables); data.modifiers={}; data.sources.stash.roll_count={min:1,max:1};
  data.items.junk=[{id:'test_junk',name:'Test',weight:1,weight_kg:1,rarity:'common'}];
  const weights=Object.fromEntries(Object.keys(lootSpawnDefaults(data,'stash-2')).map(key=>[key,key==='junk'?100:0]));
  const report=generateCategoryLoot(data,{source_type:'stash',source_key:'stash',stash_tier:'2',spawn_weights:{'stash-2':weights}},1,()=>0);
  assert.equal(report.items[0].quantity,2);
  const high=lootWeights(tables,{source_type:'stash',stash_tier:'3'});
  const low=lootWeights(tables,{source_type:'stash',stash_tier:'2'});
  const common={id:'test',name:'Test',weight:1,rarity:'common'}, rare={...common,rarity:'rare'};
  assert.ok(high.itemWeight(rare)/high.itemWeight(common)>low.itemWeight(rare)/low.itemWeight(common));
});

test('money retains ruble denominations without redundant bracket entries', () => {
  assert.deepEqual(tables.items.money.map(item => item.id),
    ['rubles_coins', 'rubles_10', 'rubles_50', 'rubles_100', 'rubles_500', 'rubles_1000', 'rubles_5000']);
  assert.ok(!(tables.viewer_items.money || []).some(item => /^money_\d+_(?:\d+|end)$/.test(item.id)));
});

test('each body yields its faction patch even with all loot categories disabled', () => {
  for (const faction of ['loner','bandit','duty','freedom','military','merc','clear_sky','ecologists','monolith']) {
    const report = generateCategoryLoot(tables, {source_type:'corpse', faction, rank:'novice', spawn_weights:{corpse:Object.fromEntries(Object.keys(lootSpawnDefaults(tables,'corpse')).map(key=>[key,0]))}}, 3, () => 0);
    assert.equal(report.items.length, 1);
    assert.equal(report.items[0].quantity, 3);
    assert.ok(report.items[0].id.startsWith('patch_'));
  }
});

test('corpse bonus magazines match the dropped weapon and random fallback requires disabled weapons', () => {
  const weapon = {...tables.viewer_items.weapons.find(item => item.id === 'wpn_ak74m'), weight:1, weight_kg:1, rarity:'common'};
  const ak = tables.viewer_items.ammo.find(item => item.id === 'mag_ak_5.45x39_modern');
  const nato = tables.viewer_items.ammo.find(item => item.id === 'mag_nato_5.56x45_default');
  const source = {label:'Body',roll_count:{min:1,max:1},category_weights:{weapons:1},ammo_bonus_chance:1};
  const data = {sources:{corpse:source},items:{weapons:[weapon],ammo:[ak,nato]}};
  const result = generateCategoryLoot(data,{source_type:'corpse'},1,()=>0);
  assert.deepEqual(result.items.map(item=>item.id), [weapon.id,ak.id]);
  const empty = generateCategoryLoot({...data, items:{weapons:[{...weapon,id:'wpn_unknown',magazine_ids:undefined}],ammo:[ak,nato]}},{source_type:'corpse'},1,()=>0);
  assert.deepEqual(empty.items.map(item=>item.id), ['wpn_unknown']);
  const fallback = generateCategoryLoot(data,{source_type:'corpse',loot_parameters:{corpseWeapons:false}},1,()=>0);
  assert.equal(fallback.items[0].id,ak.id);
});

 test('unique weapons are absent from viewer and loot inputs', () => {
  const removed = readFileSync(new URL('../../purged-items.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(line => line.startsWith('weapons: ')).map(line => line.slice(9));
  const weaponPools = [...(tables.items.weapons || []), ...(tables.viewer_items.weapons || [])];
  const icons = JSON.parse(readFileSync(new URL('../data/item_icons.json', import.meta.url), 'utf8'));
  assert.equal(new Set(removed).size, 130);
  assert.ok(removed.includes('wpn_vintorez_nimble') && removed.includes('wpn_ak74u_snag'));
  for (const id of removed) { assert.ok(!weaponPools.some(item => item.id === id), id); assert.equal(icons[id], undefined, id); }
  assert.ok(weaponPools.every(item => item.rarity !== 'unique'));
  assert.ok(weaponPools.some(item => item.id === 'wpn_ak74'));
});

test('only base weapon variants and deduplicated letter documents remain', () => {
  const weapons = tables.viewer_items.weapons || [];
  const allowedParens = new Set(['wpn_desert_eagle', 'wpn_toz34_obrez']);
  for (const w of weapons) {
    if (w.name.includes('(')) assert.ok(allowedParens.has(w.id), `Unexpected weapon variant: ${w.id} (${w.name})`);
  }
  assert.ok(weapons.some(w => w.id === 'wpn_desert_eagle'));
  const docs = tables.viewer_items.documents || [];
  for (const d of docs) {
    assert.ok(!/_\d+_of_\d+$/.test(d.id), `Unexpected multi-part letter id: ${d.id}`);
    assert.ok(!/\b\d+\s+of\s+\d+\b/i.test(d.name), `Unexpected multi-part letter name: ${d.name}`);
  }
  for (const id of ['letter_ecologist_report', 'letter_freedom_manual', 'letter_memoirs', 'letter_monolith_prayer', 'letter_stalker_letter']) {
    assert.ok(docs.some(d => d.id === id), `Missing deduplicated letter: ${id}`);
  }
  const armors = tables.viewer_items.armor || [];
  const rarities = new Set(armors.map(a => a.rarity));
  assert.ok(rarities.has('common') && rarities.has('uncommon') && rarities.has('rare') && rarities.has('very_rare') && rarities.has('legendary'));
  assert.ok(armors.filter(a => a.armor_tier === 1).every(a => a.rarity === 'common'));
});

test('detector catalog names retain their IDs in source and offline data', () => {
  const expected = {detector_simple: "'Echo' Detector", detector_advanced: "'Bear' Detector", detector_elite: "'Veles' Detector", detector_scientific: "'Svarog' Detector"};
  for (const data of [tables, bundledLoot]) {
    const items = [...Object.values(data.items).flat(), ...Object.values(data.viewer_items).flat()];
    for (const [id, name] of Object.entries(expected)) {
      const matches = items.filter(item => item.id === id);
      assert.equal(matches.length, 1, id);
      assert.equal(matches[0].name, name, id);
    }
  }
});

test('item display names preserve IDs and distinguish food and medical variants', () => {
  const items = tables.viewer_items;
  const find = (category, id) => items[category].find(item => item.id === id)?.name;
  for (const item of items.food_and_drink.filter(item => /^meat_.*_[ab]$/.test(item.id))) {
    assert.match(item.name, item.id.endsWith('_a') ? / \(Zone-produced\)$/ : / \(Stewed\)$/);
  }
  assert.equal(find('documents', 'letter_ecologist_report'), 'Ecologist Report');
  assert.equal(find('documents', 'letter_letter_to_outside'), 'Letter To Outside');
  assert.equal(find('medical', 'medkit_ai1'), 'Medical Pack (Basic)');
  assert.equal(find('medical', 'medkit_ai2'), 'Medical Pack (Scientific)');
  assert.equal(find('medical', 'medkit_ai3'), 'Medical Pack (Army)');
  for (let n = 1; n <= 9; n++) assert.equal(find('tool', `itm_mapkit_${n}`), `Anomaly Map (${n})`);
});

test('sourced descriptions and armor icons are usable in the catalog', () => {
  const find = (category, id) => tables.viewer_items[category].find(item => item.id === id);
  assert.match(find('weapons', 'wpn_ak74').description, /AK-74/);
  assert.match(find('armor', 'exo_outfit').description, /exoskeleton/i);
  assert.equal(find('ammo', 'ammo_magnum_300').description, 'A .300 Magnum rifle cartridge.');
  assert.match(find('artifacts', 'af_black').description, /effects have not been verified/);
  const icon = find('armor', 'exo_outfit').icon;
  assert.equal(icon, 'assets/icons/stalker2/exo_outfit.png');
  assert.ok(readFileSync(new URL(`../${icon}`, import.meta.url)).length > 0);
});

test('unmatched CS-3c and Skat-9M keep their independent sheet entries and icons', () => {
  for (const data of [tables, bundledLoot]) {
    const armor = new Map(data.viewer_items.armor.map(item => [item.id, item]));
    for (const [id, icon] of [['sheet_armor_35','assets/items/generated/crepis-cs_medium_outfit.png'], ['sheet_armor_107','assets/items/generated/crepis-military_outfit.png']]) {
      assert.equal(armor.get(id).icon, icon);
      assert.ok(readFileSync(new URL(`../${icon}`, import.meta.url)).length > 0);
    }
    assert.ok(armor.has('cs_medium_outfit') && armor.has('military_outfit'));
  }
});

test('Crepis source index preserves sheet coordinates after reconciliation', () => {
  const index = JSON.parse(readFileSync(new URL('../data/crepis_armor_index.json', import.meta.url), 'utf8'));
  for (const [id, entry] of Object.entries(index)) {
    const item = tables.viewer_items.armor.find(item => item.id === id || item.sheet_armor_id === id);
    assert.ok(item, id);
    assert.ok(readFileSync(new URL(`../assets/items/generated/crepis-${entry.section}.png`, import.meta.url)).length > 0);
    assert.ok(entry.inv_grid_x >= 0 && entry.inv_grid_y >= 0 && entry.inv_grid_width > 0 && entry.inv_grid_height > 0);
  }
  assert.equal(index.sheet_armor_124.section, 'helm_resp');
  assert.equal(index.sheet_armor_125.section, 'helm_respirator');
});

test('reviewed armor pairs preserve outfit identities and complete sheet data', () => {
  const matches = JSON.parse(readFileSync(new URL('../data/armor_sheet_matches.json', import.meta.url), 'utf8')).matches;
  for (const data of [tables, bundledLoot]) {
    const armor = data.viewer_items.armor;
    const ids = new Set(armor.map(item => item.id));
    for (const [row, match] of Object.entries(matches)) {
      const id = `sheet_armor_${row}`;
      const item = armor.find(entry => entry.id === match.outfit_id);
      assert.ok(item, match.outfit_id);
      assert.equal(item.sheet_armor_id, id);
      assert.equal(item.sheet_name, match.sheet_name);
      assert.ok(item.stats && Object.keys(item.stats).length === 9 && item.weight_class && item.tier);
      assert.ok(!ids.has(id), id);
    }
    const removed = new Set(Object.keys(matches).map(row => `sheet_armor_${row}`));
    const checkReferences = value => {
      if (Array.isArray(value)) value.forEach(checkReferences);
      else if (value && typeof value === 'object') for (const [key, entry] of Object.entries(value)) {
        assert.ok(!removed.has(key), `Unredirected key ${key}`);
        if (key !== 'sheet_armor_id') checkReferences(entry);
      } else if (typeof value === 'string') assert.ok(!removed.has(value), `Unredirected value ${value}`);
    };
    checkReferences(data);
    const wood = armor.find(item => item.id === 'exo_dolg_wood_outfit');
    assert.equal(wood.sheet_armor_id, 'sheet_armor_105');
    assert.equal(wood.economy_price, 654223); assert.equal(wood.stats.AC, '2');
    assert.equal(wood.weight_kg, 7.25); assert.equal(wood.faction, 'DLG');
    assert.ok(wood.icon && wood.description && wood.tier === '5');
    assert.ok(!ids.has('sheet_armor_6') && ids.has('sheet_armor_12'));
    assert.equal(armor.find(item => item.id === 'merc_scout_outfit').sheet_armor_id, 'sheet_armor_18');
    assert.equal(armor.find(item => item.id === 'novice_outfit_camo').sheet_armor_id, 'sheet_armor_7');
  }
});

test('weapon part names and compatibility follow the conditional parts list', () => {
  const parts = new Map(tables.items.parts.map(item => [item.id, item]));
  const weapons = new Map(tables.viewer_items.weapons.map(item => [item.id, item]));
  assert.equal(parts.get('prt_w_p_barrel_1').name, '9x18mm barrel');
  assert.equal(parts.get('prt_w_p_spring_1').name, '9mm recoil spring assembly [Soviet]');
  assert.equal(parts.get('prt_w_p_barrel_1').description, undefined);
  assert.deepEqual(weapons.get('wpn_ak74').compatible_parts, ['prt_w_barrel_8','prt_w_trigger_components_2','prt_w_bolt_carrier_1','prt_w_bolt_6','prt_w_gas_tube_5']);
  assert.deepEqual(weapons.get('wpn_pm').compatible_parts, ['prt_w_p_barrel_1','prt_w_p_trigger_3','prt_w_p_spring_1']);
  assert.deepEqual(weapons.get('wpn_protecta').compatible_parts, ['prt_w_barrel_3','prt_w_trigger_components_2','prt_w_bolt_carrier_10','prt_w_bolt_3','prt_w_gas_tube_1']);
  assert.equal(weapons.get('wpn_knife').compatible_parts, undefined);
  for (const weapon of weapons.values()) for (const id of weapon.compatible_parts || []) {
    const part = parts.get(id); assert.ok(part && part.name && part.icon, `${weapon.id}: ${id}`);
    assert.ok(readFileSync(new URL(`../${part.icon}`, import.meta.url)).length > 0);
  }
});

test('weapon blocs and armor and attachment categories cover identified catalog entries', () => {
  const weapons = new Map(tables.viewer_items.weapons.map(item => [item.id, item]));
  const warsaw = 'ash12 cz52 fort gsh18 kiparis mp443 mp412 mp133 mp153 oc33 pb pkp pmm bizon pp2000 ppsh41 rg-6 rpd rpg7 rpk rpk74 saiga12s vihr sv98 svt40 type63 vepr vityaz vsk94 vz61 fort500'.split(' ');
  const nato = 'cz75 desert_eagle fn2000 fn57 fnp45 fnx45 scar fnc g3 g3sg1 g36 g36k galil ace21 usp hk416 hk417 l96a1 l96a1m m24 m60 m82 m98b mk14 mp5 mp5sd mp7 p90 sig220 sig550 sig552 spas12 sr25 aug trg walther wa2000 xm8'.split(' ');
  for (const id of warsaw) assert.equal(weapons.get(`wpn_${id}`).bloc, 'Warsaw Pact', id);
  for (const id of nato) assert.equal(weapons.get(`wpn_${id}`).bloc, 'NATO', id);
  const armor = new Map(tables.viewer_items.armor.map(item => [item.id, item]));
  assert.equal(armor.get('cs_light_novice_outfit').armor_category, 'Light');
  assert.equal(armor.get('exo_outfit').armor_category, 'Exo');
  assert.equal(armor.get('sheet_armor_121').armor_category, 'Headgear');
  assert.equal(armor.get('bandit_novice_outfit_alt').armor_category, 'Light');
  const attachments = new Map(tables.viewer_items.weapon_attachments.map(item => [item.id, item]));
  assert.equal(attachments.get('wpn_sil_45').attachment_category, 'Muzzle Attachments');
  assert.equal(attachments.get('1p29').attachment_category, 'Optics');
  assert.equal(attachments.get('wpn_addon_grenade_launcher').attachment_category, 'Underbarrel Launchers');
  assert.equal(attachments.has('wpn_binoc_inv'), false);
  assert.ok(tables.viewer_items.tool.some(item => item.id === 'wpn_binoc_inv'));
});

test('new tool icons and indexed backpack images are active', () => {
  const index = JSON.parse(readFileSync(new URL('../data/icon_pack_index.json', import.meta.url), 'utf8'));
  const tools = new Map(tables.items.tool.map(item => [item.id, item]));
  for (const id of ['itm_gunsmith_tools', 'itm_firestarter', 'itm_quick_release']) {
    assert.equal(tools.get(id).icon, index.crepis[id].icon);
    assert.ok(readFileSync(new URL(`../${tools.get(id).icon}`, import.meta.url)).length > 0);
  }
  const backpacks = new Map(tables.viewer_items.outfit_attachments.map(item => [item.id, item]));
  assert.equal(Object.keys(index.deadenvoy_backpacks).length, 6);
  for (const [id, entry] of Object.entries(index.deadenvoy_backpacks)) {
    assert.equal(backpacks.get(id).icon, entry.active_icon);
    assert.equal(entry.active_icon, entry.alternate_icon);
    assert.match(entry.active_icon, /^assets\/items\/generated\/deadenvoy-/);
    assert.ok(readFileSync(new URL(`../${entry.alternate_icon}`, import.meta.url)).length > 0);
  }
});

test('additional weapon blocs and binocular category match the catalog', () => {
  const weapons = new Map(tables.viewer_items.weapons.map(item => [item.id, item]));
  for (const id of ['wpn_remington700','wpn_remington870','wpn_mossberg590','wpn_protecta','wpn_usas12','wpn_hpsa']) assert.equal(weapons.get(id).bloc, 'NATO');
  assert.equal(weapons.get('wpn_wincheaster1300').bloc, 'Warsaw Pact');
  for (const [category, entries] of Object.entries(tables.viewer_items)) for (const item of entries) {
    if (/binoc/i.test(`${item.id} ${item.name}`)) assert.equal(category, 'tool');
  }
});

test('catalog icon references resolve to image files for affected viewer groups', () => {
  const icons = JSON.parse(readFileSync(new URL('../data/item_icons.json', import.meta.url), 'utf8'));
  for (const pool of ['items', 'viewer_items']) for (const category of ['weapons','parts','tool','ammo','device','outfit_attachments']) {
    for (const item of tables[pool][category] || []) {
      const path = item.icon || icons[item.id];
      assert.ok(path, `${item.id} has no icon`);
      const bytes = readFileSync(new URL(`../${path}`, import.meta.url));
      const png = bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      const webp = bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP';
      assert.ok(png || webp, `${item.id}: invalid image ${path}`);
    }
  }
});


test('item prices retain overhaul precedence and include base and junk fallbacks', () => {
  const get = id => Object.values(tables.items).flat().concat(Object.values(tables.viewer_items).flat()).find(item => item.id === id);
  // AK-74: overhaul 87,199 versus base Anomaly 26,950.
  assert.equal(get('wpn_ak74').economy_price, 87199);
  assert.equal(get('device_pda_1').economy_price, 4000);
  assert.equal(get('itm_nokia_3310').economy_price, 1000);
  assert.equal(get('nj_book2').economy_price, 685);
});


test('Ecologist SSP names match Anomaly localization in online and offline catalogs', () => {
  const names = {blue: "SSP-99M 'Sapphire'", green: 'SSP-99M', orange: "SSP-99 'Ecologist'", red: "SSP-99M 'Ruby'", white: "SSP-99 'Diamond'", yello: "SSP-99 'Topaz'"};
  for (const data of [tables, bundledLoot]) {
    const armor = new Map(data.viewer_items.armor.map(item => [item.id, item]));
    for (const [suffix, name] of Object.entries(names)) assert.equal(armor.get(`ecolog_outfit_${suffix}`).name, name);
  }
});


test('Redux magazine prices are imported only where source costs agree', () => {
  const magazines = tables.viewer_items.ammo.filter(item => item.id.startsWith('mag_'));
  assert.equal(magazines.length, 111);
  assert.equal(magazines.find(item => item.id === 'mag_ak_5.45x39_default').economy_price, 1015);
  assert.equal(magazines.filter(item => item.economy_price > 0).length, 109);
  for (const id of ['mag_ak_5.56x45_modern', 'mag_ak_7.62x39_modern'])
    assert.equal(magazines.find(item => item.id === id).economy_price, undefined);
});
