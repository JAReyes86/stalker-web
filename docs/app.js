import {defaultGms, findGm, makeGm, removeGm, validRegistry, mergeDefaultGms} from './gm-access.js';
import {validCategoryLoot, mutantSpecies, generateCategoryLoot, formatLootReport, rarityLabel, categoryLabel, kg, lootItemNotes, defaultLootParameters, haulWeightLabel, lootSpawnDefaults} from './loot.js';
import {bundledLoot, bundledItemIcons, bundledArtifacts, bundledJobs, bundledPortraits} from './loot-fallback.js';
import {initItemViewer, itemDetails, itemVisual, validItemIcons, validArtifacts, validViewerItems} from './item-viewer.js';
import {initPdaFeedback} from './pda-feedback.js';
import {initEncyclopedia} from './encyclopedia.js';
import {initBarkeep, normalizeGmUsername} from './barkeep.js';
import {initPdaRadio} from './pda-radio.js';
import {initPdaAbout} from './pda-about.js';
import {initRoster} from './roster.js';
import {factions, sampleNames} from './sample-data.js';
import {pick, rollDice, penetration, artifactHunt, pickHuntedArtifact, encounterCheck, generateLoot, generateTaskboard} from './engine.js';

const pdaFeedback = initPdaFeedback();
const boot = document.getElementById('pda-boot');
const bootQuotes = [
  'The Zone keeps its own secrets.',
  'Every path through the Zone has a price.',
  'Keep your eyes open and your detector close.',
  'In the Zone, even silence is a warning.',
  'The Zone gives, and the Zone takes.'
];
document.getElementById('boot-quote').textContent = bootQuotes[Math.floor(Math.random() * bootQuotes.length)];
let bootTimer;
function finishBoot(event) {
  if (boot.classList.contains('is-fading') || boot.hidden) return;
  if (event) { event.preventDefault(); event.stopImmediatePropagation(); }
  clearTimeout(bootTimer);
  document.removeEventListener('pointerdown', finishBoot, true);
  document.removeEventListener('keydown', finishBoot, true);
  pdaFeedback.boot();
  boot.classList.add('is-fading');
  boot.parentElement.classList.add('boot-ready');
  const hide = () => { boot.hidden = true; };
  boot.addEventListener('transitionend', event => { if (event.target === boot && event.propertyName === 'opacity') hide(); }, {once: true});
  setTimeout(hide, 850);
}
document.addEventListener('pointerdown', finishBoot, true);
document.addEventListener('keydown', finishBoot, true);
bootTimer = setTimeout(finishBoot, 1850);

const $ = id => document.getElementById(id);
const make = (tag, cls, text) => { const e=document.createElement(tag); if(cls)e.className=cls; if(text!==undefined)e.textContent=text; return e; };
const human = value => value.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const state = {lootText:''};
let toastTimer;
function toast(text) { $('toast').textContent=text; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500); }
function read(key) { try { const value=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(value)?value:[]; } catch { return []; } }
function save(key,value) { try { localStorage.setItem(key,JSON.stringify(value)); } catch { toast('Browser storage unavailable. Changes last until refresh.'); } }
const proxyBase = 'https://stalkerbot-trader-proxy.janandreireyes86.workers.dev';
const gmSession = {username:'', key:''};
const gmUsername = $('gm-username');
try { gmUsername.value = localStorage.getItem('stalkerweb.gm-username.v1') || ''; } catch {}
gmUsername.addEventListener('change', () => { gmUsername.value = normalizeGmUsername(gmUsername.value); try { localStorage.setItem('stalkerweb.gm-username.v1', gmUsername.value); } catch { toast('Browser storage unavailable.'); } });
const snapshotEndpoint = $('snapshot-endpoint'), snapshotKey = $('snapshot-key');
try { snapshotEndpoint.value = proxyBase; snapshotKey.value = ''; sessionStorage.removeItem('stalkerweb.snapshot-key.v1'); } catch {}
snapshotEndpoint.addEventListener('change', () => {
  try { const url = new URL(snapshotEndpoint.value); if (url.protocol !== 'https:') throw Error(); snapshotEndpoint.value = url.href; localStorage.setItem('stalkerweb.snapshot-endpoint.v1', url.href); }
  catch { if (!snapshotEndpoint.value) { try { localStorage.removeItem('stalkerweb.snapshot-endpoint.v1'); } catch {} } else toast('Snapshot service must use HTTPS.'); }
});
snapshotKey.addEventListener('input', () => { try { sessionStorage.setItem('stalkerweb.snapshot-key.v1', snapshotKey.value); } catch {} });
const lootParameterKey = 'stalkerweb.loot-parameters.v1';
const lootParameters = {...defaultLootParameters};
try {
  const stored = JSON.parse(localStorage.getItem(lootParameterKey));
  for (const key of Object.keys(lootParameters)) {
    if (typeof stored?.[key] === 'boolean') lootParameters[key] = stored[key];
  }
} catch {}
for (const control of document.querySelectorAll('[data-loot-parameter]')) {
  const key = control.dataset.lootParameter;
  control.checked = lootParameters[key];
  control.addEventListener('change', () => {
    lootParameters[key] = control.checked;
    save(lootParameterKey, lootParameters);
    pdaFeedback('click');
  });
}
const safeString = (value,max=3000) => typeof value==='string' && value.length<=max;
let rolls=read('stalkerweb.rolls.v1').filter(r=>r&&safeString(r.label)&&safeString(r.detail)&&safeString(r.time,100)&&(typeof r.total==='number'||safeString(r.total))).slice(0,100);
async function copy(text) {
  if(!text.trim()) {toast('Nothing to copy yet.');return;}
  try { await navigator.clipboard.writeText(text); toast('Copied. Ready for your next transmission.'); }
  catch { const area=make('textarea');area.value=text;area.style.position='fixed';area.style.top='0';document.body.append(area);area.select();let ok=false;try{ok=document.execCommand('copy');}catch{}area.remove();if(ok)toast('Copied to clipboard.');else{window.prompt('Copy this transmission:',text);} }
}
const configFields = {'dispatch_min_seconds':'dispatch-min','dispatch_max_seconds':'dispatch-max','reply_min_seconds':'reply-min','reply_max_seconds':'reply-max','idle_minutes':'idle-minutes'};
const economyDefaults = () => ({buy:1.25, sell:0.75, categories:{}});
const economyClamp = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? Math.min(3, Math.max(0, value)) : fallback;
let economy = economyDefaults();
try {
  const saved = JSON.parse(localStorage.getItem('stalkerweb.economy.v1'));
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    economy.buy = economyClamp(saved.buy, economy.buy);
    economy.sell = economyClamp(saved.sell, economy.sell);
    if (saved.categories && typeof saved.categories === 'object' && !Array.isArray(saved.categories)) {
      for (const [key, value] of Object.entries(saved.categories)) {
        if (/^[a-z][a-z0-9_]*$/.test(key)) economy.categories[key] = economyClamp(value, 1);
      }
    }
  }
} catch {}
const settingsForm = $('settings-form');
settingsForm.addEventListener('input',()=>{for(const input of settingsForm.querySelectorAll('input'))input.setCustomValidity('');});
function configJSON() {
  for (const input of settingsForm.querySelectorAll('input')) input.setCustomValidity('');
  for (const [low,high] of [['dispatch-min','dispatch-max'],['reply-min','reply-max']]) {
    if (Number($(low).value) > Number($(high).value)) $(high).setCustomValidity('Maximum must be at least the minimum.');
  }
  if (!settingsForm.reportValidity()) return null;
  return JSON.stringify({...Object.fromEntries(Object.entries(configFields).map(([key,id])=>[key,Number($(id).value)])), economy},null,2)+'\n';
}
$('settings-reset').addEventListener('click',()=>{settingsForm.reset();for(const input of settingsForm.querySelectorAll('input'))input.setCustomValidity('');toast('Settings reset to defaults.');});
$('settings-copy').addEventListener('click',()=>{const json=configJSON();if(json!==null)copy(json);});
settingsForm.addEventListener('submit',event=>{event.preventDefault();const json=configJSON();if(json===null)return;const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const link=make('a');link.href=url;link.download='bot_config.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Configuration downloaded.');});
const zoneTime = date => new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Europe/Kyiv'}).format(date);
function clock(){ $('clock').textContent=zoneTime(new Date()); $('clock').title='Zone clock · Europe/Kyiv · live real time'; }
clock();setInterval(clock,1000);
initPdaRadio(pdaFeedback, toast, gmSession);
initPdaAbout();
const titles={loot:'FIELD RECOVERY',dice:'TACTICAL UTILITIES',roster:'STALKER DATABASE',items:'ITEM VIEWER',encyclopedia:'ZONE ENCYCLOPEDIA',settings:'BOT SETTINGS',radio:'PDA RADIO'};
const tabs=[...document.querySelectorAll('nav[aria-label="PDA modules"] [role=tab]')];
let gmActive = false;
const allowedTabs = new Set(['roster','items','encyclopedia','radio','settings']);
function activate(tab, playTabSound = true) {
  if (!gmActive && !allowedTabs.has(tab.getAttribute('aria-controls'))) return;
  if (tab.getAttribute('aria-controls') !== 'dice') pdaFeedback.stopEcho();
  if (playTabSound && tab.getAttribute('aria-selected') !== 'true') pdaFeedback('tab');
  for (const t of tabs) {
    const active = t === tab;
    t.setAttribute('aria-selected', active);
    t.tabIndex = active ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !active;
  }
  $('active-title').textContent = titles[tab.getAttribute('aria-controls')];
}
function revealTab(tab) {
  const nav = tab.parentElement;
  const bounds = tab.getBoundingClientRect();
  const viewport = nav.getBoundingClientRect();
  if (bounds.left < viewport.left) nav.scrollLeft += bounds.left - viewport.left;
  else if (bounds.right > viewport.right) nav.scrollLeft += bounds.right - viewport.right;
}
tabs.forEach((tab,index)=>{tab.addEventListener('click',()=>activate(tab));tab.addEventListener('keydown',event=>{let next;if(event.key==='ArrowRight')next=(index+1)%tabs.length;if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;if(next!==undefined){event.preventDefault();let target=tabs[next]; if (target.hidden) { const visible=tabs.filter(t=>!t.hidden); const position=visible.indexOf(tab); target=event.key==='Home'?visible[0]:event.key==='End'?visible.at(-1):visible[(position+(event.key==='ArrowLeft'?-1:1)+visible.length)%visible.length]; } activate(target);target.focus({preventScroll:true});revealTab(target);}});});
const settingsTabs = [...document.querySelectorAll('.settings-rail [role=tab]')];
function activateSettings(tab) {
  if (!gmActive && tab.id !== 'settings-tab-loot') return;
  if (tab.getAttribute('aria-selected') === 'true') return;
  for (const item of settingsTabs) {
    const active = item === tab;
    item.setAttribute('aria-selected', String(active));
    item.tabIndex = active ? 0 : -1;
    $(item.getAttribute('aria-controls')).hidden = !active;
  }
  document.querySelector('.settings-body').scrollTop = 0;
  pdaFeedback('tab');
}
settingsTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activateSettings(tab));
  tab.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowDown') next = (index + 1) % settingsTabs.length;
    if (event.key === 'ArrowUp') next = (index + settingsTabs.length - 1) % settingsTabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = settingsTabs.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      let target = settingsTabs[next];
      if (target.hidden) { const visible = settingsTabs.filter(item => !item.hidden); const position = visible.indexOf(tab); target = event.key === 'Home' ? visible[0] : event.key === 'End' ? visible.at(-1) : visible[(position + (event.key === 'ArrowUp' ? -1 : 1) + visible.length) % visible.length]; }
      activateSettings(target);
      target.focus({preventScroll: true});
    }
  });
});
// This is a local view gate, not authorization for public files or APIs.
const gmRegistryKey = 'stalkerweb.gm-registry.v1';
let gmRegistry;
try { gmRegistry = JSON.parse(localStorage.getItem(gmRegistryKey)); } catch {}
if (!validRegistry(gmRegistry)) gmRegistry = structuredClone(defaultGms);
// Merge this release's additions once so later local removals remain meaningful.
const gmRosterVersionKey = 'stalkerweb.gm-default-roster.v2';
try {
  if (localStorage.getItem(gmRosterVersionKey) !== '1') {
    gmRegistry = mergeDefaultGms(gmRegistry);
    localStorage.setItem(gmRegistryKey, JSON.stringify(gmRegistry));
    localStorage.setItem(gmRosterVersionKey, '1');
  }
} catch { gmRegistry = mergeDefaultGms(gmRegistry); }

const gmDialog = $('gm-dialog'), gmForm = $('gm-login-form'), gmStatus = $('gm-login-status');
let gmCandidate = '';
function saveGmRegistry(next) {
  try { localStorage.setItem(gmRegistryKey, JSON.stringify(next)); gmRegistry = next; return true; }
  catch { $('gm-management-status').textContent = 'Cannot save registry in this browser.'; return false; }
}
function renderGms() {
  const list = $('gm-list'); list.replaceChildren();
  for (const entry of gmRegistry) {
    const row = make('div','gm-row'); const name = make('strong','',entry.username);
    const passwordInput = make('input'); passwordInput.type = 'password'; passwordInput.placeholder = 'Legacy local password'; passwordInput.maxLength = 256; passwordInput.setAttribute('aria-label', `New password for ${entry.username}`);
    const change = make('button','', 'Change password'); change.type = 'button';
    change.addEventListener('click', async () => {
      if (!gmActive) return;
      const password = passwordInput.value;
      try { const replacement = await makeGm(entry.username,password); if (saveGmRegistry(gmRegistry.map(item => item === entry ? replacement : item))) { renderGms(); $('gm-management-status').textContent = 'Legacy local record updated; the Worker key is unchanged.'; } }
      catch (error) { $('gm-management-status').textContent = error.message; }
    });
    const remove = make('button','', 'Remove'); remove.type = 'button'; remove.disabled = gmRegistry.length === 1;
    remove.addEventListener('click', () => { if (!gmActive) return; try { const next = removeGm(gmRegistry,entry.username); if (saveGmRegistry(next)) { renderGms(); $('gm-management-status').textContent = 'GM removed locally.'; if (entry.username.toLowerCase() === gmCandidate.toLowerCase()) setGmRole(false); } } catch(error) { $('gm-management-status').textContent = error.message; } });
    row.append(name,passwordInput,change,remove); list.append(row);
  }
}
function setGmRole(active) {
  gmActive = active;
  if (!active) { gmSession.username = ''; gmSession.key = ''; }
  window.dispatchEvent(new Event('stalkerweb-gm-change'));
  document.body.classList.toggle('standard-role', !active);
  $('gm-login-open').textContent = active ? 'GAMEMASTER / SWITCH TO STANDARD' : 'STANDARD / GM LOGIN';
  for (const tab of tabs) tab.hidden = !active && !allowedTabs.has(tab.getAttribute('aria-controls'));
  $('settings-tab-gm').hidden = !active;
  $('settings-tab-dispatch').hidden = !active; $('settings-tab-economy').hidden = !active;
  $('gm-loot-settings').hidden = !active;
  $('settings-tab-loot').textContent = active ? 'Loot' : 'Interface Sound';
  if (!active) { activate($('tab-roster'), false); activateSettings($('settings-tab-loot')); }
  renderGms();
}
$('gm-login-open').addEventListener('click', () => {
  if (gmActive) { setGmRole(false); return; }
  gmForm.reset(); gmCandidate = ''; gmStatus.textContent = ''; $('gm-password-step').hidden = true; $('gm-login-next').textContent = 'Continue'; $('gm-login-name').readOnly = false; gmDialog.showModal();
});
$('gm-login-cancel').addEventListener('click', () => gmDialog.close());
gmForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!gmCandidate) {
    const entry = findGm(gmRegistry,$('gm-login-name').value);
    if (!entry) { gmStatus.textContent = 'Username is not registered. Continue as Standard or try again.'; return; }
    gmCandidate = entry.username; $('gm-login-name').readOnly = true; $('gm-password-step').hidden = false; $('gm-login-next').textContent = 'Log in'; gmStatus.textContent = ''; $('gm-login-password').focus(); return;
  }
  try {
    const key = $('gm-login-password').value;
    const response = await fetch(proxyBase + '/auth/verify', {method:'POST', headers:{'X-GM-User':gmCandidate,'X-GM-Key':key}});
    if (!response.ok) { gmStatus.textContent = response.status === 401 || response.status === 403 ? 'Username or upload key not accepted.' : 'GM service unavailable; continue as Standard.'; return; }
    const result = await response.json();
    if (result.ok !== true || result.role !== 'Gamemaster' || result.username?.toLowerCase() !== gmCandidate.toLowerCase()) throw Error('Invalid authentication response');
    gmSession.username = result.username; gmSession.key = key; gmUsername.value = result.username;
    gmDialog.close(); $('gm-login-password').value = ''; setGmRole(true);
  } catch { gmStatus.textContent = 'GM service unavailable; continue as Standard.'; }
});
$('gm-add-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!gmActive) return;
  try { const name = $('gm-new-name').value.trim(); if (gmRegistry.length >= 100) throw Error('Registry is full.'); if (findGm(gmRegistry,name)) throw Error('That username is already registered.');
    const entry = await makeGm(name,$('gm-new-password').value); if (saveGmRegistry([...gmRegistry,entry])) { event.target.reset(); renderGms(); $('gm-management-status').textContent = 'Name added locally. Add it to the Worker allowlist as well.'; }
  } catch (error) { $('gm-management-status').textContent = error.message; }
});
$('gm-export').addEventListener('click', () => { if (gmActive) copy(JSON.stringify(gmRegistry,null,2)); });
// Capture programmatic clicks as well as normal interaction on hidden controls.
function blockStandardAction(event) {
  if (gmActive) return;
  const target = event.target;
  if (target.closest('#gm-loot-settings, #settings-dispatch, #settings-economy, #settings-gm, #loot, #dice') || target.closest('#tab-loot, #tab-dice, #settings-tab-dispatch, #settings-tab-economy, #settings-tab-gm') || target.closest('.pin-actions button:last-child')) { event.preventDefault(); event.stopImmediatePropagation(); }
}
for (const type of ['click','submit','input','change']) document.addEventListener(type, blockStandardAction, true);
setGmRole(false);

for(const select of document.querySelectorAll('.faction-select')) {if(select.dataset.all)select.add(new Option(select.dataset.all,''));for(const [key,name]of Object.entries(factions))select.add(new Option(name,key));}
$('loot-faction').querySelector('option[value=""]').textContent = 'Unspecified faction';
for(const [key,label] of [['merc','Mercenary'],['ecologists','Ecologist']])$('loot-faction').querySelector(`option[value="${key}"]`).textContent=label;

const nonemptyStrings = a => Array.isArray(a)&&a.length>0&&a.every(v=>safeString(v,150)&&v.trim());
function validNames(d){return d?.factions&&Object.keys(factions).every(f=>{const p=d.factions[f];return p&&((nonemptyStrings(p.first)&&nonemptyStrings(p.last))||nonemptyStrings(p.monikers));});}
function validCatalog(d){return d&&typeof d==='object'&&!Array.isArray(d)&&Object.values(d).every(group=>group&&typeof group==='object'&&!Array.isArray(group)&&Object.values(group).every(item=>item&&safeString(item.name,200)));}
async function loadLoot(){
  try {
    const response = await fetch('data/loot_tables.json', {cache:'no-store'});
    if (response.ok) {
      const tables = await response.json();
      if (validCategoryLoot(tables) && validViewerItems(tables.items, tables.viewer_items)) return {data:tables,sample:false};
    }
  } catch {}
  return {data:bundledLoot,sample:true};
}
// A manifest gives hosts without directory listings an explicit, reliable data location.
async function loadData(){
  if(location.protocol==='file:')return {names:{data:sampleNames,sample:true},loot:{data:bundledLoot,sample:true},catalog:{data:{},sample:true},icons:{data:bundledItemIcons},artifacts:{data:bundledArtifacts},jobs:{data:bundledJobs},portraits:{data:bundledPortraits}};
  let manifest=null;try{const r=await fetch('./data-manifest.json',{cache:'no-store'});if(r.ok)manifest=await r.json();}catch{}
  async function get(file,fallback,validate){if(manifest?.files?.includes(file)){try{const r=await fetch(new URL(`data/${file}`,location.href),{cache:'no-store'});const d=await r.json();if(r.ok&&validate(d))return {data:d,sample:false};}catch{}return {data:fallback,sample:true};}return {data:fallback,sample:true};}
  const [names,loot,catalog,icons,artifacts,jobs,portraits]=await Promise.all([
    get('npc_names.json',sampleNames,validNames),loadLoot(),get('items.json',{},validCatalog),
    manifest?.files?.includes('item_icons.json') ? get('item_icons.json',bundledItemIcons,validItemIcons) : {data:bundledItemIcons},
    get('artifacts.json',bundledArtifacts,validArtifacts),
    get('stalker_jobs.json',bundledJobs,groups=>Array.isArray(groups)&&groups.length===bundledJobs.length&&
      groups.every((group,index)=>group?.category===bundledJobs[index].category&&Array.isArray(group.jobs)&&
        group.jobs.length>0&&group.jobs.every(job=>safeString(job?.title,150)&&safeString(job.description)))),
    get('stalker_portraits.json',bundledPortraits,index=>index&&typeof index==='object'&&!Array.isArray(index)&&
      Object.entries(index).every(([faction,kits])=>Object.hasOwn(factions,faction)&&Array.isArray(kits)&&
        kits.every(kit=>safeString(kit?.id,150)&&safeString(kit.label,150)&&
          /^assets\/portraits\/3d\/[a-z0-9_-]+\.png$/.test(kit.image))))
  ]);
  return {names,loot,catalog,icons,artifacts,jobs,portraits};
}
const data=await loadData();
$('item-data-warning').hidden = !data.loot.sample || location.protocol === 'file:';
const itemViewer = initItemViewer(data.loot.data.items, data.icons.data, pdaFeedback,
  data.artifacts.data, data.loot.data.viewer_items, () => economy);
const economySliders = $('economy-sliders');
const economyKeys = Object.keys(itemViewer.items).filter(key => key !== 'magazines');
economy.categories = Object.fromEntries(economyKeys.map(key => [key, economy.categories[key] ?? 1]));
function saveEconomy() {
  try { localStorage.setItem('stalkerweb.economy.v1', JSON.stringify(economy)); } catch {}
  itemViewer.refreshPrices();
}
function renderEconomy() {
  $('economy-buy').value = economy.buy;
  $('economy-sell').value = economy.sell;
  economySliders.replaceChildren();
  for (const key of economyKeys) {
    const row = make('div'); row.className = 'loot-spawn-slider';
    const label = make('label'); label.htmlFor = `economy-category-${key}`; label.textContent = categoryLabel(key);
    const output = make('output'); output.className = 'loot-spawn-value'; output.textContent = `${economy.categories[key].toFixed(2)}x`;
    const slider = make('input'); slider.type = 'range'; slider.id = label.htmlFor; slider.min = '0'; slider.max = '3'; slider.step = '0.01'; slider.value = economy.categories[key];
    slider.addEventListener('input', () => { economy.categories[key] = economyClamp(Number(slider.value), 1); output.textContent = `${economy.categories[key].toFixed(2)}x`; saveEconomy(); });
    row.append(label, output, slider); economySliders.append(row);
  }
}
for (const key of ['buy','sell']) {
  const input = $(`economy-${key}`);
  const commit = () => {
    const value = input.value.trim() === '' ? NaN : Number(input.value);
    economy[key] = economyClamp(value, economyDefaults()[key]);
    input.value = economy[key]; saveEconomy();
  };
  input.addEventListener('change', commit); input.addEventListener('blur', commit);
}
$('economy-reset').addEventListener('click', () => {
  economy = economyDefaults();
  economy.categories = Object.fromEntries(economyKeys.map(key => [key, 1]));
  renderEconomy(); saveEconomy(); toast('Economy reset to defaults.');
});
renderEconomy();
const encyclopedia = initEncyclopedia(pdaFeedback, itemViewer, id => {
  const tab = $('tab-items');
  activate(tab, false);
  revealTab(tab);
  itemViewer.openById(id);
});
initBarkeep(itemViewer, encyclopedia, () => { const tab = $('tab-encyclopedia'); activate(tab, false); revealTab(tab); }, toast, {proxyBase, session:gmSession});
const catalog=Object.fromEntries(Object.entries(data.catalog.data).flatMap(([category,items])=>Object.entries(items).map(([key,value])=>[`${category}:${key}`,value])));
$('loot-source-status').textContent=data.loot.sample?'Bundled loot tables (offline fallback)':'Loaded data/loot_tables.json';
$('data-status').textContent=(data.names.sample||data.loot.sample)?'DATA / SAMPLE POOLS ACTIVE':'DATA / IMPORTED POOLS';
function nameFor(faction){let p=data.names.data.factions[faction];const groups=Object.values(p.groups||{}).filter(g=>nonemptyStrings(g.first)&&nonemptyStrings(g.last));if(groups.length)p=pick(groups);if(nonemptyStrings(p.first)&&nonemptyStrings(p.last))return `${pick(p.first)} ${pick(p.last)}`;return pick(p.monikers);}
const categoryLoot=validCategoryLoot(data.loot.data);
const recoveryTables = {...data.loot.data, items: {...itemViewer.items, ammo: [...(itemViewer.items.ammo || []), ...(itemViewer.items.magazines || [])]}};
const spawnWeightsKey = 'stalkerweb.loot-spawn-weights.v1';
let spawnWeights = {};
try { spawnWeights = JSON.parse(localStorage.getItem(spawnWeightsKey)) ?? {}; } catch {}
if (typeof spawnWeights !== 'object' || Array.isArray(spawnWeights)) spawnWeights = {};

if (categoryLoot) {
  const source = $('loot-spawn-source');
  const sliders = $('loot-spawn-sliders');
  const labels = {mutant_hides:'Hides', mutant_parts:'Parts', mutant_meat:'Meat', bonus_magazine:'Bonus magazine'};
  const groups = [
    ['Stashes', [['stash-1','Tier 1 Stashes'], ['stash-2','Tier 2 Stashes'], ['stash-3','Tier 3 Stashes']]],
    ['Containers & Bodies', [['container','Containers'], ['corpse','Dead Bodies']]],
    ['Mutant Loot', [['mutant','Mutant Loot (Skinning)']]]
  ];
  for (const [label, profiles] of groups) {
    const group = make('optgroup');
    group.label = label;
    for (const [profile, name] of profiles) group.append(new Option(name, profile));
    source.append(group);
  }
  function renderSpawnSliders() {
    const profile = source.value;
    const defaults = lootSpawnDefaults(recoveryTables, profile);
    sliders.replaceChildren();
    for (const [category, baseline] of Object.entries(defaults)) {
      const row = make('div', 'loot-spawn-slider');
      const input = make('input');
      input.type = 'range';
      input.id = 'loot-spawn-' + category;
      input.min = '0';
      input.max = '100';
      const stored = spawnWeights[profile]?.[category];
      input.value = Number.isFinite(stored) && stored >= 0 && stored <= 100 ? stored : baseline;
      const label = make('label', '', labels[category] || categoryLabel(category));
      label.htmlFor = input.id;
      const value = make('span', 'loot-spawn-value');
      value.setAttribute('aria-hidden', 'true');
      const update = () => {
        value.textContent = input.value + (category === 'bonus_magazine' ? '%' : ' wt');
        input.setAttribute('aria-valuetext', input.value + (category === 'bonus_magazine' ? ' percent' : ' weight'));
      };
      update();
      input.addEventListener('input', () => {
        update();
        spawnWeights[profile] = {...spawnWeights[profile], [category]:input.valueAsNumber};
        save(spawnWeightsKey, spawnWeights);
      });
      input.addEventListener('change', () => pdaFeedback('click'));
      row.append(label, value, input);
      sliders.append(row);
    }
  }
  source.addEventListener('change', renderSpawnSliders);
  $('loot-spawn-reset').addEventListener('click', () => {
    spawnWeights = {};
    save(spawnWeightsKey, spawnWeights);
    renderSpawnSliders();
    toast('Spawn weights reset to defaults.');
  });
  renderSpawnSliders();
  $('loot-spawn-settings').hidden = false;
}

const typeLabels={container:'Stashes & containers',stalker:'Dead stalkers & bodies',mutant:'Mutant skinning',stash:'Stashes & containers',corpse:'Dead stalkers & bodies'};
const sourceTypes=categoryLoot?Object.keys(data.loot.data.sources):[...new Set(data.loot.data.pools.map(p=>p.source_type))];
for(const type of sourceTypes)$('loot-type').add(new Option(typeLabels[type]||human(type),type));
const stashRules = {
  stash: 'Stash tier shapes drops. Adjust spawn weights, toolkit drops, and bonus magazines in Settings.',
  container: 'Containers use their own spawn weights. Adjust toolkit drops and bonus magazines in Settings.'
};
function sources(){
  const type=$('loot-type').value,select=$('loot-source');select.replaceChildren();
  if(categoryLoot){
    const options=type==='mutant'?[['all','All Mutants'],...mutantSpecies(recoveryTables).map(s=>[s,s])]:type==='stash'?[['stash','Stashes'],['container','Containers']]:[[type,typeLabels[type]]];
    for(const [value,label] of options)select.add(new Option(label,value));
  }else for(const key of new Set(data.loot.data.pools.filter(p=>p.source_type===type).map(p=>p.source_key)))select.add(new Option(human(key),key));
  $('corpse-fields').hidden=type!==(categoryLoot?'corpse':'stalker');
  $('stash-fields').hidden=!categoryLoot||type!=='stash'||select.value==='container';
  $('loot-skill').closest('div').hidden=categoryLoot;
  $('loot-skill').disabled=categoryLoot||type!=='mutant';
  $('loot-region').hidden=categoryLoot;
  document.querySelector('label[for="loot-region"]').hidden=categoryLoot;
  const rulesBySource = {
    corpse: 'Rank and tier shape drops. A search can also yield a bonus magazine. Select a faction for its patch or Ecologist equipment. Adjust toolkit and weapon drops in Settings.',
    stash: stashRules[select.value],
    mutant: 'Skinning draws from the selected species.'
  };
  $('loot-rules').textContent=categoryLoot?rulesBySource[type]:'Matching base, faction, rank, region and tier pools stack. Skinning: d20 + modifier ≥ harvest DC.';
}
$('loot-type').addEventListener('change',sources);
$('loot-source').addEventListener('change', () => {
  if (!categoryLoot || $('loot-type').value !== 'stash') return;
  const container = $('loot-source').value === 'container';
  $('stash-fields').hidden = container;
  $('loot-rules').textContent = stashRules[$('loot-source').value];
});
sources();
$('loot-form').addEventListener('submit',e=>{
  e.preventDefault();
  try{
    const context={source_type:$('loot-type').value,source_key:$('loot-source').value,region:$('loot-region').value.trim().toLowerCase()};
    if(context.source_type==='stalker')Object.assign(context,{faction:$('loot-faction').value,rank:$('loot-rank').value,tier:Number($('loot-tier').value)||null});
    if(context.source_type==='corpse')Object.assign(context,{faction:$('loot-faction').value,rank:$('loot-rank').value,tier:$('loot-tier').value});
    if(context.source_type==='stash' && context.source_key!=='container')context.stash_tier=$('stash-tier').value;
    const count=Number($('loot-count').value),skill=Number($('loot-skill').value);
    if(!Number.isInteger(count)||count<1||count>20||!Number.isInteger(skill)||Math.abs(skill)>20)throw new Error('Use 1–20 searches and a skinning modifier from −20 to +20.');
    const report=categoryLoot?generateCategoryLoot(recoveryTables,{...context,loot_parameters:lootParameters,spawn_weights:spawnWeights},count):generateLoot(data.loot.data,catalog,context,count,skill);
    const details=context.source_type==='corpse'?[$('loot-faction').selectedOptions[0].textContent,$('loot-rank').selectedOptions[0].textContent,$('loot-tier').selectedOptions[0].textContent]:context.stash_tier?[$('stash-tier').selectedOptions[0].textContent]:[];
    const heading=[ $('loot-source').selectedOptions[0].textContent, ...details, `${count} search${count===1?'':'es'}` ].join(' · ');
    state.lootText=formatLootReport(heading,report);
    const result=$('loot-result');result.replaceChildren(make('h3','report-heading',heading));
    if(Number.isFinite(report.totalWeight))result.append(make('p','haul-weight',`${haulWeightLabel(report)}: ${kg(report.totalWeight)}`));
    for(const check of report.checks)result.append(make('p','hint',check));
    for(const item of report.items){
      const row=make('div','drop-row'),info=make('div','drop-info'),title=make('div','drop-title',item.name);
      const inspect=make('button','drop-inspect','⌕');
      inspect.type='button'; inspect.setAttribute('aria-label', `View details for ${item.name}`);
      inspect.addEventListener('click',()=>itemViewer.openDetails(item.id,item));
      title.append(inspect);
      title.append(make('span','category-badge',categoryLabel(item.category)));
      if(item.rarity){const badge=make('span','rarity-badge',rarityLabel(item.rarity));badge.dataset.rarity=item.rarity;title.append(badge);}
      info.append(title);
      if(Number.isFinite(item.weight_kg))info.append(make('small','drop-weight',`${kg(item.weight_kg)} each · ${kg(item.totalWeight)} total`));
      for(const note of lootItemNotes(item))info.append(make('small',note===item.tag?'drop-tag':'',note));
      row.append(info,make('span','drop-quantity',`× ${item.quantity}`));result.append(row);
    }
    if(!report.items.length)result.append(make('p','','No usable items recovered.'));
    pdaFeedback('generate');
  }catch(error){toast(error.message);}
});
$('copy-loot').addEventListener('click',()=>copy(state.lootText));
function renderRolls(){const log=$('roll-log');log.replaceChildren();for(const r of rolls){const row=make('div','history-row'),info=make('div','',r.label);info.append(make('small','',`${r.time} · ${r.detail}`));row.append(info,make('strong','',String(r.total)));log.append(row);}if(!rolls.length){log.append(make('p','hint','Your session rolls will appear here.'));$('roll-latest').textContent='AWAITING INPUT';}else{const latest=$('roll-latest');latest.replaceChildren(make('span','',rolls[0].label),make('strong','',String(rolls[0].total)),make('small','',rolls[0].detail));}}
function logRoll(label,total,detail,sound='generate'){pdaFeedback(sound);rolls.unshift({label,total,detail,time:zoneTime(new Date())});rolls=rolls.slice(0,100);save('stalkerweb.rolls.v1',rolls);renderRolls();}
function doRoll(expression,modifier){try{const result=rollDice(expression,modifier);logRoll(`${expression}${modifier?` / mod ${modifier>0?'+':''}${modifier}`:''}`,result.total,result.detail);}catch(error){toast(error.message);}}
$('dice-form').addEventListener('submit',e=>{e.preventDefault();doRoll($('dice-expression').value,Number($('dice-modifier').value));});
document.querySelectorAll('[data-dice]').forEach(button=>button.addEventListener('click',()=>{$('dice-expression').value=button.dataset.dice;doRoll(button.dataset.dice,Number($('dice-modifier').value));}));
$('skill-form').addEventListener('submit',e=>{e.preventDefault();const dc=Number($('skill-dc').value),r=rollDice('d20',Number($('skill-mod').value));logRoll(`Skill check vs. DC ${dc}`,r.total,`${r.detail} · ${r.total>=dc?'SUCCESS':'FAILURE'}`);});
const apsWeapon = $('aps-weapon'), apsArmor = $('aps-armor');
for (const item of itemViewer.items.weapons || []) apsWeapon.add(new Option(item.name, item.id));
for (const item of itemViewer.items.armor || []) if (item.stats && Object.keys(item.stats).length) apsArmor.add(new Option(item.name, item.id));
function apsStat(item, keys) {
  for (const key of keys) {
    const raw = item?.stats?.[key] ?? item?.[key];
    if (raw !== undefined && raw !== null && String(raw).trim() !== '' && Number.isFinite(Number(raw))) return Number(raw);
  }
  return null;
}
apsWeapon.addEventListener('change', () => {
  const item = itemViewer.getItem(apsWeapon.value), value = apsStat(item, ['PEN','Penetration','penetration']);
  if (value !== null) { $('armor-pen').value = value; $('aps-source-status').textContent = `${item.name}: PEN loaded.`; }
  else { if (item) $('armor-pen').value = ''; $('aps-source-status').textContent = item ? `${item.name} has no catalog penetration value; enter PEN manually.` : 'Enter PEN manually.'; }
});
apsArmor.addEventListener('change', () => {
  const item = itemViewer.getItem(apsArmor.value), value = apsStat(item, ['Ballistic / Armor Rating','BR','ballistic_rating']);
  if (value !== null) { $('armor-br').value = value; $('aps-source-status').textContent = `${item.name}: ballistic rating loaded.`; }
  else { if (item) $('armor-br').value = ''; $('aps-source-status').textContent = item ? `${item.name} has no numeric ballistic rating; enter BR manually.` : 'Enter BR manually.'; }
});
$('system-armor').addEventListener('submit',e=>{e.preventDefault();const pen=Number($('armor-pen').value),br=Number($('armor-br').value),r=penetration(pen,br);logRoll(r.label,`Δ ${r.delta}`,`PEN ${pen} − BR ${br} · ${r.damage}% damage before plate effects`);});
const rollApps = $('roll-apps');
let activeRollApp;
for (const tile of rollApps.querySelectorAll('[data-roll-app]')) {
  tile.addEventListener('click', () => {
    activeRollApp = tile;
    $(tile.dataset.rollApp).hidden = false;
    $('roll-app-title').textContent = $(tile.getAttribute('aria-labelledby')).textContent;
    rollApps.hidden = true;
    $('roll-workspace').hidden = false;
    $('roll-forms').scrollTop = 0;
    $('roll-app-title').focus({preventScroll: true});
  });
}
$('roll-apps-back').addEventListener('click', () => {
  pdaFeedback.stopEcho();
  if (activeRollApp.dataset.rollApp === 'system-artifact') renderArtifactSignal('idle', 'Standby', 'Ready to sweep');
  $(activeRollApp.dataset.rollApp).hidden = true;
  $('roll-workspace').hidden = true;
  rollApps.hidden = false;
  activeRollApp.focus();
  activeRollApp = null;
});
$('artifact-tier').addEventListener('change',()=>{
  const custom=$('artifact-tier').value==='custom';
  $('artifact-dc').readOnly=!custom;
  if(!custom)$('artifact-dc').value=$('artifact-tier').value;
});
const artifactPool = data.artifacts.data.length ? data.artifacts.data : itemViewer.artifacts;
const fallbackArtifacts = [
  {name: 'Glass Bead'}, {name: 'Cinder Knot'}, {name: 'Copper Bloom'}
];
const artifactForm = $('system-artifact');
const artifactField = $('artifact-field');
const artifactDetector = $('artifact-detector');
const artifactReadout = $('artifact-readout');
const artifactSound = $('artifact-sound');
const artifactIcon = $('artifact-icon');
const artifactIconFallback = $('artifact-icon-fallback');
const artifactFound = $('artifact-found');
// The shared PDA button listener plays the click for OK.
$('artifact-found-ok').addEventListener('click', () => artifactFound.close());

function showFoundArtifact(artifact) {
  const icon = artifact.icon || (Object.hasOwn(data.icons.data, artifact.id) ? data.icons.data[artifact.id] : null);
  $('artifact-found-name').textContent = artifact.name;
  $('artifact-found-icon').replaceChildren(itemVisual('artifacts', icon, true));
  $('artifact-found-details').replaceChildren(itemDetails([
    ['Anomaly type', artifact.anomaly_type || 'Unknown'],
    ['Stats', Array.isArray(artifact.stats) ? artifact.stats.join('\n') : artifact.stats],
    ['Notes', artifact.notes || artifact.note || artifact.description]
  ]));
  artifactFound.showModal();
}

function updateArtifactIcon(itemId) {
  artifactIcon.replaceChildren(artifactIconFallback);
  artifactIconFallback.hidden = false;
  const icons = data.icons.data;
  if (!Object.hasOwn(icons, itemId)) return;
  const image = make('img');
  image.alt = '';
  image.hidden = true;
  image.addEventListener('load', () => {
    if (!artifactIcon.contains(image)) return;
    artifactIconFallback.hidden = true;
    image.hidden = false;
  }, {once: true});
  image.addEventListener('error', () => image.remove(), {once: true});
  artifactIcon.append(image);
  image.src = icons[itemId];
}
function renderArtifactSignal(signal, label, detail, margin = '') {
  artifactReadout.dataset.signal = signal;
  $('artifact-signal').textContent = label;
  const result = $('artifact-result');
  result.textContent = detail;
  result.title = detail;
  $('artifact-margin').textContent = margin;
}
function updateArtifactDetector() {
  pdaFeedback.stopEcho();
  const selected = artifactDetector.selectedOptions[0];
  artifactReadout.dataset.detector = selected.value;
  $('artifact-detector-title').textContent = `${selected.label} Detector`;
  $('artifact-bonus').textContent = `+${selected.dataset.bonus}`;
  updateArtifactIcon(selected.dataset.itemId);
  renderArtifactSignal('idle', 'Standby', 'Ready to sweep');
}
artifactDetector.addEventListener('change', updateArtifactDetector);
updateArtifactDetector();
artifactForm.dataset.field = artifactField.value;
artifactField.addEventListener('change', () => {
  artifactForm.dataset.field = artifactField.value;
  pdaFeedback.stopEcho();
  renderArtifactSignal('idle', 'Standby', 'Ready to sweep');
});
artifactSound.addEventListener('change', () => { if (!artifactSound.checked) pdaFeedback.stopEcho(); });
artifactForm.addEventListener('submit', event => {
  event.preventDefault();
  pdaFeedback.stopEcho();
  const detector = artifactDetector.selectedOptions[0];
  const bonus = Number(detector.dataset.bonus);
  const dc = Number($('artifact-dc').value);
  const result = artifactHunt(Number($('artifact-mod').value) + bonus, dc);
  const {signal} = result;
  const recovered = signal === 'strong'
    ? pickHuntedArtifact(artifactPool.length ? artifactPool : fallbackArtifacts, artifactField.value)
    : null;
  const [label, detail] = {
    none: ['No signal', 'Nothing detected'],
    unstable: ['Unstable signal', 'Extraction unsafe'],
    strong: ['Strong signal', `Recovered ${recovered?.name ?? ''}`]
  }[signal];
  const margin = {
    none: `+${dc - result.total} to detect`,
    unstable: `+${dc + 5 - result.total} to extract`,
    strong: `Roll ${result.total} / DC ${dc + 5}`
  }[signal];
  renderArtifactSignal(signal, label, detail, bonus ? margin : '');
  const recovery = recovered ? ` · Recovered ${recovered.name}` : '';
  const field = artifactField.value ? ` · Field ${artifactField.selectedOptions[0].label}` : '';
  logRoll(`Artefact sweep · ${detector.label}`, result.total,
    `${result.detail} · Detector bonus +${bonus} included${field} · DC ${dc} · ${result.outcome}${recovery}`, 'activity');
  // Detectors use the shared Echo recording and its Web Audio fallback.
  if (artifactSound.checked) pdaFeedback.echo(signal);
  if (recovered) showFoundArtifact(recovered);
});

const taskboardFactions = Object.keys(factions).filter(faction => faction !== 'monolith');
let taskboardOffers = [];
function makeTaskOffer(radius, category = null, previousObjective = null) {
  const task = generateTaskboard(radius, taskboardFactions, Math.random, category, previousObjective);
  const portraits = data.portraits.data[task.faction] || [];
  return {...task, issuer:nameFor(task.faction), portrait:portraits.length ? pick(portraits).image : null, assigned:false};
}
function renderTaskboard() {
  const root = $('taskboard-result'); root.replaceChildren();
  taskboardOffers.forEach((task, index) => {
    const row = make('article', 'taskboard-row');
    const heading = make('h3', 'taskboard-category', task.category);
    const issuer = make('div', 'taskboard-issuer');
    const portrait = make('div', 'taskboard-portrait');
    portrait.append(make('span', 'taskboard-portrait-fallback', '◈'));
    if (task.portrait) {
      const image = make('img'); image.src = task.portrait; image.alt = '';
      image.addEventListener('error', () => image.remove(), {once:true}); portrait.prepend(image);
    }
    issuer.append(portrait, make('strong', '', task.issuer), make('small', '', factions[task.faction]));
    const details = make('div', 'taskboard-details');
    details.append(make('strong', '', 'OBJECTIVE'), make('span', '', task.category), make('strong', '', 'LOCATION'), make('span', 'taskboard-distance', `${task.distance} m away`), make('strong', '', 'REQUIREMENTS'), make('span', '', 'GM discretion'), make('strong', '', 'REWARD'), make('span', '', task.reward));
    const briefing = make('div', 'taskboard-briefing');
    briefing.append(make('strong', '', 'BRIEFING'), make('p', '', task.objective), make('small', '', 'Confirm destination and terms with the issuer.'));
    const actions = make('div', 'taskboard-actions');
    const accept = make('button', 'taskboard-accept', task.assigned ? '✓ ASSIGNED' : '✓ Accept task'); accept.type = 'button'; accept.disabled = task.assigned;
    accept.addEventListener('click', () => {
      task.assigned = true;
      logRoll('Task assigned', `${task.distance} m`, `${task.issuer} (${factions[task.faction]}) · ${task.category}: ${task.objective} · ${task.reward}`);
      renderTaskboard(); toast('Assigned task recorded in roll history.');
    });
    const next = make('button', 'taskboard-next', '› Next task'); next.type = 'button';
    next.addEventListener('click', () => {
      const input = $('taskboard-radius'); if (!input.reportValidity()) return;
      taskboardOffers[index] = makeTaskOffer(Number(input.value), task.category, task.objective); renderTaskboard();
      root.querySelectorAll('.taskboard-next')[index]?.focus({preventScroll:true});
    });
    actions.append(accept, next); row.append(heading, issuer, details, briefing, actions); root.append(row);
  });
}
$('system-taskboard').addEventListener('submit', event => {
  event.preventDefault();
  const radius = Number($('taskboard-radius').value);
  taskboardOffers = Array.from({length:4}, () => makeTaskOffer(radius));
  renderTaskboard();
  const task = taskboardOffers[0];
  logRoll('Taskboard scan', `${task.distance} m`, `${task.issuer} (${factions[task.faction]}) · ${task.category}: ${task.objective} · ${task.reward}`);
});
$('system-encounter').addEventListener('submit',e=>{
  e.preventDefault();
  const dc=Number($('encounter-location').value),r=encounterCheck(Number($('encounter-mod').value),dc);
  const location=$('encounter-location').selectedOptions[0].textContent;
  logRoll('Zone encounter',r.total,`${r.detail} · ${location} · ${r.outcome}`);
});
$('clear-rolls').addEventListener('click',()=>{rolls=[];save('stalkerweb.rolls.v1',rolls);renderRolls();toast('Roll log cleared.');});renderRolls();
initRoster({
  jobs: data.jobs.data, portraits: data.portraits.data, nameFor, read, save, copy, toast,
  feedback: pdaFeedback, make
});
