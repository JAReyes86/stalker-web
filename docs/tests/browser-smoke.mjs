// Optional integration check: CHROME_PATH may point to a Chromium executable.
// Run separately: node docs/tests/browser-smoke.mjs
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve, extname, relative} from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const encyclopedia=JSON.parse(await readFile(join(root,'data/encyclopedia.json'),'utf8'));
const factions=encyclopedia.entries.filter(entry=>entry.category==='Factions');
const rosterJobs=JSON.parse(await readFile(join(root,'data/stalker_jobs.json'),'utf8'));
const rosterPortraits=JSON.parse(await readFile(join(root,'data/stalker_portraits.json'),'utf8'));
const presets=JSON.parse(await readFile(join(root,'data/radio_stations.json'),'utf8'));
const streams=presets.filter(station=>station.url && !station.url.includes('youtube.com'));
const changelog=await readFile(join(root,'../CHANGELOG.md'),'utf8');
const brokenStream='https://radio.invalid/unavailable.wav';
presets.push(
  {id:'test-playlist',name:'Playlist',freq:'101',tag:'TEST',url:'https://www.youtube.com/playlist?list=PLtest'},
  {id:'test-live',name:'Live',freq:'102',tag:'TEST',url:'https://www.youtube.com/live/yPAIcBYqzcE'},
  {id:'test-soundcloud',name:'SoundCloud set',freq:'103',tag:'TEST',url:'https://soundcloud.com/artist/sets/playlist'},
  {id:'test-direct-list',name:'Direct audio list',freq:'105',tag:'TEST',url:brokenStream,tracks:[streams[0].url]}
);
const tables=JSON.parse(await readFile(join(root,'data/loot_tables.json'),'utf8'));
const artifacts=JSON.parse(await readFile(join(root,'data/artifacts.json'),'utf8'));
const iconMap=JSON.parse(await readFile(join(root,'data/item_icons.json'),'utf8'));
const unassigned=Object.entries(tables.items).flatMap(([category,items])=>items.map(({id})=>({category,id})))
  .find(({id})=>!Object.hasOwn(iconMap,id));
const viewerTables=structuredClone(tables);
viewerTables.items.artifacts = [
  {id:'test-artifact', name:'Catalog Artefact', weight:1, weight_kg:0.1, rarity:'common'}
];
Object.assign(viewerTables.items.junk.find(item=>item.id==='itm_nokia_3310'), {
  description:'Test description', cost:0, stats:{condition:'Used'}, buffs:['Portable'], debuffs:['Damaged']
});
let invalidLoot=false;
const server=createServer(async(req,res)=>{
  try{
    const name=decodeURIComponent(req.url.split('?')[0]);
    if(name==='/CHANGELOG.md'){
      res.setHeader('Content-Type','text/markdown');
      res.end(changelog);return;
    }
    if(name==='/data/loot_tables.json'){
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(invalidLoot?{invalid:true}:viewerTables));return;
    }
    if(name==='/data/radio_stations.json'){
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify(presets));return;
    }
    if(invalidLoot && name==='/data/encyclopedia.json'){
      const {image,...entry}=factions[0];
      const entries=encyclopedia.entries.map(candidate=>candidate.id===entry.id?entry:candidate);
      res.setHeader('Content-Type','application/json');
      res.end(JSON.stringify({...encyclopedia,entries}));return;
    }
    const path=resolve(root,'.'+(name==='/'?'/index.html':name));
    if(relative(root,path).startsWith('..'))throw new Error('Outside web root');
    const body=await readFile(path);
    res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.gif':'image/gif','.ogg':'audio/ogg'})[extname(path)]||'application/octet-stream');res.end(body);
  }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=await mkdtemp(join(tmpdir(),'stalkerweb-browser-'));
const chrome=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--disable-gpu','--in-process-gpu','--no-sandbox','--no-first-run',
  '--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'
],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let ws;
const deadline=setTimeout(()=>{chrome.kill();server.close();console.error('Browser check timed out');process.exit(1);},120000);
try{
  const endpoint=await new Promise((resolve,reject)=>{
    let log='';chrome.stderr.on('data',chunk=>{log+=chunk;const m=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m)resolve(m[1]);});chrome.on('error',reject);
  });
  const pages=await (await fetch(`http://127.0.0.1:${new URL(endpoint).port}/json/list`)).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  let id=0;const pending=new Map(),errors=[],missing=[];
  const origin=`http://127.0.0.1:${server.address().port}`;
  ws.addEventListener('message',e=>{
    const m=JSON.parse(e.data);
    if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}
    else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);
    else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')errors.push(m.params.entry.text);
    else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args);
    else if(m.method==='Network.responseReceived'&&m.params.response.status===404&&
      m.params.response.url.startsWith(origin+'/'))missing.push(m.params.response.url);
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;const context=new Error(method);pending.set(n,{resolve,reject:error=>{context.message+=`: ${error.message}`;reject(context);}});ws.send(JSON.stringify({id:n,method,params}));});
  const evaluate=async(expression,userGesture=false)=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture});assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
  const waitFor=async expression=>{
    for(let i=0;i<140;i++){
      if(await evaluate(expression))return;
      await new Promise(r=>setTimeout(r,50));
    }
    const status=await evaluate("document.querySelector('#radio-status')?.textContent");
    assert.fail(`Condition timed out (radio status ${status}): ${expression}`);
  };
  await call('Runtime.enable');await call('Log.enable');await call('Page.enable');await call('Network.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`{ const original = window.fetch; window.fetch = (url, options) => String(url).startsWith('https://stalkerbot-trader-proxy.janandreireyes86.workers.dev/') ? Promise.resolve(Response.json({error:'offline test'},{status:503})) : original(url, options); }`});
  const loginGm = async (username = 'Marx') => { await evaluate(`(() => { const original=window.fetch; window.fetch=(url,options={}) => String(url).startsWith('https://stalkerbot-trader-proxy.janandreireyes86.workers.dev/') ? Promise.resolve(String(url).endsWith('/auth/verify') ? Response.json({ok:true,role:'Gamemaster',username:${JSON.stringify(username)}}) : Response.json({error:'offline'},{status:503})) : original(url,options); const g=id=>document.getElementById(id); g('gm-login-open').click(); g('gm-login-name').value=${JSON.stringify(username)}; g('gm-login-form').requestSubmit(); g('gm-login-password').value='Marx-ChangeMe-2026'; g('gm-login-form').requestSubmit(); })()`); await waitFor("document.getElementById('gm-login-open').textContent.startsWith('GAMEMASTER')"); };
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  for(const url of [`http://127.0.0.1:${server.address().port}/`,pathToFileURL(join(root,'index.html')).href]){
    await call('Page.navigate',{url});
    await call('Page.bringToFront');
    for(let i=0;i<100;i++){if(await evaluate("document.getElementById('loot-type')?.options.length===3"))break;await new Promise(r=>setTimeout(r,50));}
    assert.equal(await evaluate("document.getElementById('loot-type').options.length"),3);
    const startup=await evaluate(`(()=>{const b=document.getElementById('pda-boot'),s=document.querySelector('.screen'),r=b.getBoundingClientRect(),sr=s.getBoundingClientRect();return {visible:!b.hidden,quote:document.getElementById('boot-quote').textContent,inside:r.left>=sr.left&&r.right<=sr.right&&r.top>=sr.top&&r.bottom<=sr.bottom,scroll:document.documentElement.scrollHeight>innerHeight};})()`);
    assert.ok(startup.visible && startup.quote && startup.inside && !startup.scroll, JSON.stringify(startup));
    await waitFor("document.getElementById('pda-boot').hidden");
    await loginGm();
    const preferences = await evaluate(`(async () => {
      const get=id=>document.getElementById(id);
      get('tab-settings').click();
      get('sfx-volume-segments').children[4].click();
      const volume=localStorage.getItem('stalkerweb.sfx-volume.v1');
      const click=document.querySelector('[data-sfx-category=click]'); click.click();
      const categories=JSON.parse(localStorage.getItem('stalkerweb.sfx-categories.v1'));
      click.click(); get('sfx-volume-segments').children[9].click();
      get('tab-items').click();
      const categoryCheck=get('item-category'), searchCheck=get('item-search'), panelCheck=get('weapon-categories');
      const selectCheck=value=>{categoryCheck.value=value;categoryCheck.dispatchEvent(new Event('change'));};
      selectCheck('magazines');
      const magCheck=!!document.querySelector('[data-item-id="mag_ak_5.45x39_default"]') && !document.querySelector('[data-item-id="ammo_5.45x39_fmj"]') && panelCheck.hidden && get('item-list').querySelector('h2')?.textContent==='Magazines' && document.querySelector('[data-item-id="mag_ak_5.45x39_default"] .item-price')?.textContent.includes('1,015');
      searchCheck.value='mag_ak_5.45x39_default';searchCheck.dispatchEvent(new Event('input'));
      const searchCheckResult=!!document.querySelector('[data-item-id="mag_ak_5.45x39_default"]') && !document.querySelector('[data-item-id="mag_pm_9x18_default"]');
      searchCheck.value='';searchCheck.dispatchEvent(new Event('input'));selectCheck('ammo');
      const ammoCheck=!!document.querySelector('[data-item-id="ammo_5.45x39_fmj"]') && !document.querySelector('[data-item-id="mag_ak_5.45x39_default"]') && panelCheck.hidden && get('item-list').querySelector('h2')?.textContent==='Ammo';
      selectCheck('');
      if (!magCheck || !ammoCheck || !searchCheckResult) throw new Error('Magazine separation failed: '+[magCheck, ammoCheck, searchCheckResult].join(', '));
      const category=get('item-category'); category.value='weapons'; category.dispatchEvent(new Event('change'));
      const panel=get('weapon-categories');
      const visible=!panel.hidden;
      panel.querySelector('[data-weapon-category="Pistol"]').click();
      const pistol=!!document.querySelector('[data-item-id="wpn_beretta"]') && !document.querySelector('[data-item-id="wpn_ak74"]');
      panel.querySelector('[data-weapon-category=""]').click();
      const reset=!!document.querySelector('[data-item-id="wpn_ak74"]');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      const armorVisible=!panel.hidden && panel.getAttribute('aria-label')==='Armor categories';
      panel.querySelector('[data-weapon-category="Exo"]').click();
      const armorFilter=!!document.querySelector('[data-item-id="exo_outfit"]') && !document.querySelector('[data-item-id="cs_light_novice_outfit"]');
      panel.querySelector('[data-weapon-category=""]').click();
      const armorReset=!!document.querySelector('[data-item-id="cs_light_novice_outfit"]');
      for (const [id,name] of [['cs_light_novice_outfit','CS-1 Light Novice Outfit'],['cs_light_outfit','CS-2a Light Stalker Suit'],['dolg_exo_outfit','PNB Exoskeleton'],['trenchcoat_freedom_brown_outfit','Freedom Trenchcoat']]) {
        if (!document.querySelector('[data-item-id="' + id + '"]')?.textContent.includes(name)) throw new Error('Incorrect armor name: ' + id);
      }
      category.value='quest_items'; category.dispatchEvent(new Event('change'));
      if (!document.querySelector('[data-item-id="bad_psy_helmet"]') || !document.querySelector('[data-item-id="good_psy_helmet"]')) throw new Error('Psy helmets missing from Quest Items');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      const factionPanel=get('armor-factions'), factionOptions=get('armor-faction-options');
      const factionKeys=[...factionOptions.children].map(button=>button.dataset.armorFaction);
      const factionsVisible=!factionPanel.hidden && ['','LNR','DLG','MRC','MIL','ECO','FRE','CLS','BND','MLT','N/A','unknown'].every(key=>factionKeys.includes(key));
      const factionButton=key=>factionOptions.querySelector('[data-armor-faction="'+key+'"]');
      factionButton('DLG').click(); panel.querySelector('[data-weapon-category="Exo"]').click();
      const combined=!!document.querySelector('[data-item-id="dolg_nosorog_outfit"]') && !document.querySelector('[data-item-id="merc_nosorog_outfit"]') && !document.querySelector('[data-item-id="dolg_novice_outfit"]') && factionButton('DLG').getAttribute('aria-pressed')==='true' && panel.querySelector('[data-weapon-category="Exo"]').getAttribute('aria-pressed')==='true';
      const dutyBadge=document.querySelector('[data-item-id="dolg_nosorog_outfit"] .armor-faction-badge');
      const dutyColor=getComputedStyle(dutyBadge).color, dutyBackground=getComputedStyle(dutyBadge).backgroundColor;
      document.querySelector('[data-item-id="dolg_nosorog_outfit"]').click();
      const modalBadge=get('item-dialog-content').querySelector('.armor-faction-badge');
      const factionModal=modalBadge?.textContent==='Duty' && getComputedStyle(modalBadge).color===dutyColor && getComputedStyle(modalBadge).backgroundColor===dutyBackground && get('item-dialog-content').textContent.includes('RU');
      get('item-dialog-close').click();
      factionButton('FRE').click();
      const freedomBadge=document.querySelector('[data-item-id="svoboda_exolight_outfit"] .armor-faction-badge');
      const factionColors=!!freedomBadge && getComputedStyle(freedomBadge).color!==dutyColor && getComputedStyle(freedomBadge).backgroundColor!==dutyBackground;
      factionButton('').click(); panel.querySelector('[data-weapon-category=""]').click();
      const factionReset=!!document.querySelector('[data-item-id="dolg_novice_outfit"]') && !!document.querySelector('[data-item-id="merc_nosorog_outfit"]') && factionButton('').getAttribute('aria-pressed')==='true';
      factionButton('DLG').click();
      const inferredDuty=document.querySelector('[data-item-id="dolg_outfit"] .armor-faction-badge')?.textContent==='Duty';
      factionButton('ECO').click();
      const inferredEcologist=document.querySelector('[data-item-id="ecolog_outfit_blue"] .armor-faction-badge')?.textContent==='Ecologists' && !document.querySelector('[data-item-id="dolg_outfit"]');
      const sspNames={blue:"SSP-99M 'Sapphire'",green:'SSP-99M',orange:"SSP-99 'Ecologist'",red:"SSP-99M 'Ruby'",white:"SSP-99 'Diamond'",yello:"SSP-99 'Topaz'"};
      const search=get('item-search'); panel.querySelector('[data-weapon-category="Medium"]').click();
      let sspDisplay=true;
      for(const [suffix,name] of Object.entries(sspNames)) {
        search.value=name; search.dispatchEvent(new Event('input'));
        const card=document.querySelector('[data-item-id="ecolog_outfit_'+suffix+'"]');
        sspDisplay &&= !!card && card.querySelector('h3')?.textContent===name && card.querySelector('.armor-faction-badge')?.textContent==='Ecologists';
        if(card) { card.click(); sspDisplay &&= get('item-dialog-title').textContent===name && get('item-dialog-content').textContent.includes('RU'); get('item-dialog-close').click(); }
      }
      search.value=''; search.dispatchEvent(new Event('input')); panel.querySelector('[data-weapon-category=""]').click();
      factionButton('MRC').click();
      const inferredMercenary=document.querySelector('[data-item-id="merc_exolight_outfit"] .armor-faction-badge')?.textContent==='Mercenary' && !document.querySelector('[data-item-id="banditmerc_outfit"]');
      factionButton('').click();
      const factionLocked=document.documentElement.scrollWidth===innerWidth && document.documentElement.scrollHeight===innerHeight && !scrollX && !scrollY;
      category.value='weapon_attachments'; category.dispatchEvent(new Event('change'));
      const attachmentVisible=!panel.hidden && panel.getAttribute('aria-label')==='Weapon attachment categories';
      panel.querySelector('[data-weapon-category="Optics"]').click();
      const optics=!!document.querySelector('[data-item-id="1p29"]') && !document.querySelector('[data-item-id="wpn_sil_45"]');
      panel.querySelector('[data-weapon-category="Muzzle Attachments"]').click();
      const muzzle=!!document.querySelector('[data-item-id="wpn_sil_45"]') && !document.querySelector('[data-item-id="1p29"]');
      panel.querySelector('[data-weapon-category="Underbarrel Launchers"]').click();
      const launchers=!!document.querySelector('[data-item-id="wpn_addon_grenade_launcher"]') && !document.querySelector('[data-item-id="1p29"]');
      panel.querySelector('[data-weapon-category=""]').click();
      const attachmentReset=!!document.querySelector('[data-item-id="1p29"]') && !document.querySelector('[data-item-id="wpn_binoc_inv"]');
      category.value='documents'; category.dispatchEvent(new Event('change')); const hidden=panel.hidden;
      const unpricedCard=document.querySelector('[data-item-id="letter_ecologist_report"]');
      const unpriced=!unpricedCard.querySelector('.item-price');
      unpricedCard.click();
      const unpricedDetails=!document.querySelector('#item-dialog-content').textContent.includes('NaN RU') && !document.querySelector('#item-dialog-content').textContent.includes('undefined RU');
      get('item-dialog-close').click();
      category.value='weapons'; category.dispatchEvent(new Event('change'));
      const cardPrice=document.querySelector('[data-item-id="wpn_ak74"] .item-price')?.textContent;
      document.querySelector('[data-item-id="wpn_ak74"]').click();
      const modalPrice=document.querySelector('#item-dialog-content').textContent.includes('87,199 RU');
      const defaultPrices=document.querySelector('#item-dialog-content').textContent.includes('108,999 RU') && document.querySelector('#item-dialog-content').textContent.includes('65,399 RU');
      const parts=[...document.querySelectorAll('#item-dialog .weapon-part')];
      const partTiles=parts.length===5 && parts.every(tile => tile.getAttribute('aria-label') && tile.querySelector('img') && tile.clientWidth <= 50);
      const ammoTiles=[...document.querySelectorAll('.weapon-compatibility:first-of-type .weapon-icon')];
      const allTiles=[...document.querySelectorAll('.weapon-compatibility .weapon-icon')];
      const noVeryWorn=allTiles.length > 0 && allTiles.every(tile => !/very worn/i.test(tile.getAttribute('aria-label')));
      const wornPresent=allTiles.some(tile => /\(worn\)/i.test(tile.getAttribute('aria-label')));
      const tile=allTiles[0]; tile.scrollIntoView({block:'center'}); tile.focus({preventScroll:true});
      const tooltip=document.querySelector('.weapon-icon-tooltip'), tipRect=tooltip.getBoundingClientRect(), iconRect=tile.getBoundingClientRect(), dialogRect=get('item-dialog').getBoundingClientRect();
      let tooltipWorks=!tooltip.hidden && tooltip.textContent===tile.getAttribute('aria-label') && tipRect.bottom < iconRect.top && tipRect.left >= dialogRect.left && tipRect.right <= dialogRect.right && getComputedStyle(tooltip,'::after').borderTopWidth !== '0px';
      for (const edgeTile of [allTiles[0], allTiles[allTiles.length-1], parts[parts.length-1]]) {
        edgeTile.scrollIntoView({block:'center'}); edgeTile.focus({preventScroll:true});
        const r=tooltip.getBoundingClientRect(), i=edgeTile.getBoundingClientRect(), d=get('item-dialog').getBoundingClientRect();
        tooltipWorks &&= !tooltip.hidden && r.left >= Math.max(0,d.left) && r.right <= Math.min(innerWidth,d.right) && r.bottom < i.top;
      }
      const attachmentSections=[...document.querySelectorAll('#item-dialog .weapon-compatibility')];
      const attachmentRows=['optics','suppressors','launchers'].every(type => attachmentSections.some(section => section.querySelector('h3')?.textContent === 'Compatible '+type && section.querySelector('.weapon-attachment img')));
      const attachmentTile=document.querySelector('.weapon-attachment'); attachmentTile.scrollIntoView({block:'center'}); attachmentTile.focus({preventScroll:true});
      const ar=attachmentTile.getBoundingClientRect(), tr=tooltip.getBoundingClientRect(), dr=get('item-dialog').getBoundingClientRect();
      const attachmentTooltip=!tooltip.hidden && tooltip.textContent===attachmentTile.getAttribute('aria-label') && tr.bottom < ar.top && tr.left >= dr.left && tr.right <= dr.right;
      attachmentTile.click(); const attachmentOpens=get('item-dialog-title').textContent==='GP-25 Grenade Launcher';
      get('item-dialog-close').click();
      document.querySelector('[data-item-id="wpn_m4a1"]').click();
      const natoRows=['optics','suppressors','launchers'].every(type => [...document.querySelectorAll('#item-dialog .weapon-compatibility h3')].some(h => h.textContent==='Compatible '+type));
      get('item-dialog-close').click();
      get('tab-settings').click(); get('settings-tab-economy').click();
      const buy=get('economy-buy'), sell=get('economy-sell'), slider=get('economy-category-weapons');
      buy.value='4'; buy.dispatchEvent(new Event('change')); sell.value='-1'; sell.dispatchEvent(new Event('change'));
      const clamped=buy.value==='3' && sell.value==='0';
      buy.value=''; buy.dispatchEvent(new Event('change')); const invalidReset=buy.value==='1.25';
      slider.value='2'; slider.dispatchEvent(new Event('input'));
      const savedEconomy=JSON.parse(localStorage.getItem('stalkerweb.economy.v1'));
      get('tab-items').click();
      const adjustedCard=document.querySelector('[data-item-id="wpn_ak74"] .item-adjusted-prices').textContent;
      document.querySelector('[data-item-id="wpn_ak74"]').click();
      const adjustedModal=get('item-dialog-content').textContent.includes('217,998 RU') && get('item-dialog-content').textContent.includes('0 RU');
      get('item-dialog-close').click();
      get('tab-settings').click(); get('settings-tab-economy').click(); get('economy-reset').click();
      const resetEconomy=JSON.parse(localStorage.getItem('stalkerweb.economy.v1'));
      get('tab-items').click();
      document.querySelector('[data-item-id="wpn_knife"]').click();
      const noParts=!document.querySelector('#item-dialog .weapon-parts');
      get('item-dialog-close').click();
      const badge=id=>document.querySelector('[data-item-id="'+id+'"] [data-bloc]');
      const colors=['wpn_ak74','wpn_beretta'].map(id=>{const node=badge(id), css=getComputedStyle(node); return [node.dataset.bloc,css.color,css.backgroundColor,css.borderColor];});
      category.value='tool'; category.dispatchEvent(new Event('change'));
      get('item-search').value='Gunsmithing tools'; get('item-search').dispatchEvent(new Event('input'));
      const toolImage=document.querySelector('[data-item-id="itm_gunsmith_tools"] img');
      const gunsmithIcon=!!toolImage && toolImage.getAttribute('src').includes('crepis-tool-itm_ammokit.png') && await toolImage.decode().then(()=>toolImage.naturalWidth>0,()=>false);
      get('item-search').value='Binoculars'; get('item-search').dispatchEvent(new Event('input'));
      const binocularInTools=!!document.querySelector('[data-item-id="wpn_binoc_inv"]');
      get('item-search').value=''; get('item-search').dispatchEvent(new Event('input'));
      category.value='outfit_attachments'; category.dispatchEvent(new Event('change'));
      const backpackImage=document.querySelector('[data-item-id="itm_backpack"] img');
      const backpackIcon=!!backpackImage && backpackImage.getAttribute('src').includes('deadenvoy-itm_backpack.png') && await backpackImage.decode().then(()=>backpackImage.naturalWidth>0,()=>false);
      get('item-search').value=''; get('item-search').dispatchEvent(new Event('input'));
      category.value=''; category.dispatchEvent(new Event('change'));
      const sort=get('item-sort-key'); sort.value='name'; sort.dispatchEvent(new Event('change'));
      const names=[...document.querySelectorAll('#item-list .item-group:first-child .item-card h3')].map(node=>node.textContent);
      const sorted=names.every((name,i)=>i===0 || names[i-1].localeCompare(name,undefined,{sensitivity:'base',numeric:true})<=0);
      sort.value='weight'; sort.dispatchEvent(new Event('change'));
      get('item-sort-direction').click();
      const saved=JSON.parse(localStorage.getItem('stalkerweb.item-sort.v1'));
      sort.value='default'; sort.dispatchEvent(new Event('change')); get('item-sort-direction').click();
      get('tab-loot').click();
      return {volume,categories,saved,sorted,colors,visible,pistol,reset,hidden,partTiles,noVeryWorn,wornPresent,tooltipWorks,attachmentRows,attachmentTooltip,attachmentOpens,natoRows,noParts,armorVisible,armorFilter,armorReset,factionsVisible,combined,factionModal,factionColors,factionReset,inferredDuty,inferredEcologist,sspDisplay,inferredMercenary,factionLocked,attachmentVisible,optics,muzzle,launchers,attachmentReset,gunsmithIcon,binocularInTools,backpackIcon,cardPrice,modalPrice,unpriced,unpricedDetails,defaultPrices,clamped,invalidReset,savedEconomy,adjustedCard,adjustedModal,resetEconomy};
    })()`);
    assert.equal(preferences.cardPrice, '87,199 RU');
    assert.ok(preferences.modalPrice && preferences.unpriced && preferences.unpricedDetails);
    assert.ok(preferences.defaultPrices && preferences.clamped && preferences.invalidReset && preferences.adjustedModal);
    assert.equal(preferences.savedEconomy.categories.weapons, 2);
    assert.match(preferences.adjustedCard, /Buy 217,998 RU/);
    assert.match(preferences.adjustedCard, /Sell 0 RU/);
    assert.equal(preferences.resetEconomy.categories.weapons, 1);
    assert.equal(preferences.resetEconomy.buy, 1.25);
    assert.equal(preferences.volume,'0.5'); assert.equal(preferences.categories.click,false); assert.equal(preferences.categories.tab,true);
    assert.deepEqual(preferences.saved,{key:'weight',descending:true}); assert.equal(preferences.sorted,true);
    assert.deepEqual(preferences.colors.map(value=>value[0]),['warsaw','nato']);
    assert.notEqual(preferences.colors[0][1],preferences.colors[1][1]); assert.notEqual(preferences.colors[0][2],preferences.colors[1][2]); assert.notEqual(preferences.colors[0][3],preferences.colors[1][3]);
    const junkPrices = await evaluate(`(() => {
      const get=id=>document.getElementById(id);
      get('tab-items').click();
      const category=get('item-category');
      const card=id=>document.querySelector('[data-item-id="'+id+'"]');
      category.value='device'; category.dispatchEvent(new Event('change'));
      const baseCard=card('device_pda_1').textContent;
      card('device_pda_1').click(); const baseModal=get('item-dialog-content').textContent; get('item-dialog-close').click();
      category.value='junk'; category.dispatchEvent(new Event('change'));
      const nokia=card('itm_nokia_3310').textContent;
      const variant=card('nj_book2').textContent;
      card('itm_nokia_3310').click(); const modal=get('item-dialog-content').textContent; get('item-dialog-close').click();
      get('tab-settings').click(); get('settings-tab-economy').click();
      const slider=get('economy-category-junk'); slider.value='2'; slider.dispatchEvent(new Event('input'));
      get('tab-items').click(); const adjusted=card('itm_nokia_3310').textContent;
      card('itm_nokia_3310').click(); const adjustedModal=get('item-dialog-content').textContent; get('item-dialog-close').click();
      const locked=document.documentElement.scrollWidth===innerWidth && document.documentElement.scrollHeight===innerHeight && !scrollX && !scrollY;
      get('tab-settings').click(); get('settings-tab-economy').click(); get('economy-reset').click(); get('tab-loot').click();
      return {nokia,variant,modal,adjusted,adjustedModal,locked,baseCard,baseModal};
    })()`);
    for (const text of [junkPrices.baseCard, junkPrices.baseModal]) { assert.match(text, /4,000 RU/); assert.match(text, /5,000 RU/); assert.match(text, /3,000 RU/); }
    assert.match(junkPrices.nokia, /1,000 RU/); assert.match(junkPrices.variant, /685 RU/);
    assert.match(junkPrices.modal, /1,000 RU/); assert.match(junkPrices.modal, /1,250 RU/); assert.match(junkPrices.modal, /750 RU/);
    for (const text of [junkPrices.adjusted, junkPrices.adjustedModal]) {
      assert.match(text, /2,500 RU/); assert.match(text, /1,500 RU/); assert.doesNotMatch(text, /(?:NaN|undefined) RU/);
    }
    assert.ok(junkPrices.locked);
    assert.ok(preferences.visible && preferences.pistol && preferences.reset && preferences.hidden && preferences.partTiles && preferences.noVeryWorn && preferences.wornPresent && preferences.tooltipWorks && preferences.attachmentRows && preferences.attachmentTooltip && preferences.attachmentOpens && preferences.natoRows && preferences.noParts && preferences.armorVisible && preferences.armorFilter && preferences.armorReset && preferences.factionsVisible && preferences.combined && preferences.factionModal && preferences.factionColors && preferences.factionReset && preferences.inferredDuty && preferences.inferredEcologist && preferences.sspDisplay && preferences.inferredMercenary && preferences.factionLocked && preferences.attachmentVisible && preferences.optics && preferences.muzzle && preferences.launchers && preferences.attachmentReset && preferences.gunsmithIcon && preferences.binocularInTools && preferences.backpackIcon, JSON.stringify(preferences));
    const layoutBefore=await evaluate("document.querySelector('.device').getBoundingClientRect().toJSON()");
    for (const [width, height] of [[1240, 820], [360, 640], [320, 568], [640, 360]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const launcher = await evaluate(`(async () => {
        const get = id => document.getElementById(id);
        const apps = get('roll-apps'), workspace = get('roll-workspace'), back = get('roll-apps-back');
        const tiles = [...apps.querySelectorAll('[data-roll-app]')];
        const audio = [];
        const Audio = location.protocol === 'file:' ? null : (await import('/pda-audio.js')).PdaAudio;
        const play = Audio?.prototype.play;
        if (Audio) Audio.prototype.play = function (kind) {
          audio.push(kind);
          return play.call(this, kind);
        };
        const measure = selectors => JSON.stringify(selectors.map(selector =>
          document.querySelector(selector).getBoundingClientRect().toJSON()));
        const shell = () => measure(['.device', '.screen', 'nav', '.workspace', '.statusbar']);
        const outerLocked = () => document.documentElement.scrollWidth === innerWidth &&
          document.documentElement.scrollHeight === innerHeight && scrollX === 0 && scrollY === 0;
        const layout = shell();
        get('tab-items').click();
        const categoryRect=get('item-category').getBoundingClientRect(), sortRect=document.querySelector('.item-sort summary').getBoundingClientRect();
        const alignment={top:Math.abs(categoryRect.top-sortRect.top),height:Math.abs(categoryRect.height-sortRect.height),gap:sortRect.left-categoryRect.right};
        get('tab-dice').click();
        const appTiles=[...apps.querySelectorAll('.roll-app')].map(tile=>tile.getBoundingClientRect());
        const firstRow=appTiles.filter(rect=>Math.abs(rect.top-appTiles[0].top)<1).length;
        const fifthWrapped=appTiles[4].top>appTiles[0].top;
        const startsOnGrid = !apps.hidden && workspace.hidden && getComputedStyle(apps).display === 'grid';
        const labels = tiles.map(tile => tile.querySelector('strong').textContent);
        const modules = tiles.map(tile => get(tile.dataset.rollApp));
        const results = [];
        const submitters = [
          ['#dice-form [data-dice="2d6"]', '#dice-form .primary', '#skill-form button'],
          ['#system-armor button'],
          ['#system-artifact button[type=submit]', '#system-artifact button[type=submit]', '#system-artifact button[type=submit]'],
          ['#system-encounter button'],
          ['#system-taskboard button']
        ];
        try {
          for (const [index, tile] of tiles.entries()) {
            const start = audio.length;
            const count = get('roll-log').querySelectorAll('.history-row').length;
            tile.click();
            const formScroll = get('roll-forms');
            const title = get('roll-app-title');
            const opened = apps.hidden && !workspace.hidden && title.textContent === labels[index] &&
              document.activeElement === title && modules.every((module, i) => module.hidden === (i !== index));
            const moduleLayout = measure(['.roller-panel', '.roll-app-bar', '#roll-forms', '.history-panel']);
            const stable = shell() === layout && outerLocked();
            const scrollReset = formScroll.scrollTop === 0;
            const labelsRolled = [], echo = [];
            const isEcho = modules[index].id === 'system-artifact';
            const echoLayout = isEcho && measure(['#artifact-readout', '#artifact-readout button']);
            for (const [rollIndex, selector] of submitters[index].entries()) {
              const random = Math.random;
              if (isEcho) Math.random = () => [0, 0.7, 0.99][rollIndex];
              try {
                formScroll.querySelector(selector).click();
              } finally { Math.random = random; }
              labelsRolled.push(get('roll-latest').firstElementChild?.textContent);
              if (isEcho) {
                const detector = get('artifact-readout');
                const found = get('artifact-found').open;
                if (found) get('artifact-found-ok').click();
                const lit = [...detector.querySelectorAll('.artifact-meter span')].filter(bar =>
                  getComputedStyle(bar).boxShadow !== 'none').length;
                echo.push({
                  signal: detector.dataset.signal, lit, found, summary: get('artifact-result').textContent,
                  layoutStable: measure(['#artifact-readout', '#artifact-readout button']) === echoLayout &&
                    shell() === layout && outerLocked()
                });
              }
            }
            const history = get('roll-log').querySelectorAll('.history-row').length - count;
            const distance = modules[index].id === 'system-taskboard' ? get('roll-log').querySelector('.history-row > strong') : null;
            const distanceStyle = distance ? {whiteSpace:getComputedStyle(distance).whiteSpace, text:distance.textContent, height:distance.getBoundingClientRect().height, lineHeight:parseFloat(getComputedStyle(distance).lineHeight)} : null;
            formScroll.scrollTop = formScroll.scrollHeight;
            const internalScroll = formScroll.scrollTop > 0;
            const backBounds = back.getBoundingClientRect();
            const backVisible = backBounds.top >= workspace.getBoundingClientRect().top &&
              backBounds.bottom <= workspace.getBoundingClientRect().bottom;
            back.click();
            const returned = !apps.hidden && workspace.hidden && document.activeElement === tile &&
              modules.every(module => module.hidden) && shell() === layout && outerLocked();
            results.push({opened, stable, scrollReset, internalScroll, backVisible, returned, history, labelsRolled,
              moduleLayout, sounds: audio.slice(start), echo, distanceStyle});
          }
        } finally {
          if (Audio) Audio.prototype.play = play;
        }
        get('tab-loot').click();
        return {startsOnGrid, labels, results, alignment, firstRow, fifthWrapped};
      })()`, true);
      assert.ok(launcher.startsOnGrid);
      assert.ok(launcher.alignment.top < 1 && launcher.alignment.height < 1 && launcher.alignment.gap >= 4, JSON.stringify(launcher.alignment));
      assert.ok(launcher.firstRow <= 4);
      if (width === 1240) { assert.equal(launcher.firstRow,4); assert.ok(launcher.fifthWrapped); }
      assert.deepEqual(launcher.labels, [
        'Standard Dice & Skill Check', 'Armor & Penetration System',
        'Artefact Hunting System', 'Randomized Encounter System', 'PDA Taskboard'
      ]);
      assert.deepEqual(launcher.results.map(app => app.labelsRolled), [
        ['2d6', '2d6', 'Skill check vs. DC 15'], ['Partial penetration / spalling'],
        ['Artefact sweep · Echo', 'Artefact sweep · Echo', 'Artefact sweep · Echo'], ['Zone encounter'], ['Taskboard scan']
      ]);
      const echo = launcher.results[2].echo;
      assert.deepEqual(echo.map(({signal, lit, layoutStable}) => [signal, lit, layoutStable]), [
        ['none', 0, true], ['unstable', 2, true], ['strong', 5, true]
      ]);
      assert.equal(echo[0].summary, 'Nothing detected');
      assert.equal(echo[1].summary, 'Extraction unsafe');
      assert.equal(echo[2].summary, `Recovered ${artifacts.at(-1).name}`);
      assert.deepEqual(echo.map(sample => sample.found), [false, false, true]);
      const taskDistance=launcher.results[4].distanceStyle;
      assert.equal(taskDistance.whiteSpace,'nowrap'); assert.match(taskDistance.text,/^\d+ m$/);
      assert.ok(taskDistance.height <= taskDistance.lineHeight + 1);
      if (width > 780) {
        const baseline=JSON.parse(launcher.results[0].moduleLayout), task=JSON.parse(launcher.results[4].moduleLayout);
        assert.ok(task[0].width / baseline[0].width > .79 && task[0].width / baseline[0].width < .85);
        assert.ok(task[3].width > baseline[3].width);
      }
      for (const [index, app] of launcher.results.entries()) {
        assert.ok(app.opened && app.stable && app.returned && app.scrollReset && app.backVisible,
          `Launcher geometry and navigation at ${width}×${height}: ${JSON.stringify(app)}`);
        if (index !== 4 || width <= 780) assert.equal(app.moduleLayout, launcher.results[0].moduleLayout);
        assert.equal(app.history, app.labelsRolled.length);
        if (!url.startsWith('file:')) {
          const rollSounds = app.echo.length ? ['click'] : app.labelsRolled.map(() => 'generate');
          assert.deepEqual(app.sounds, ['click', ...rollSounds, 'click']);
        }
      }
      const board = await evaluate(`(() => {
        const get=id=>document.getElementById(id); get('tab-dice').click();
        document.querySelector('[data-roll-app="system-taskboard"]').click();
        get('taskboard-radius').value='90'; get('system-taskboard').requestSubmit();
        const root=get('taskboard-result'), rows=[...root.querySelectorAll('.taskboard-row')];
        const first=rows[0], issuer=first.querySelector('.taskboard-issuer'), details=first.querySelector('.taskboard-details'), briefing=first.querySelector('.taskboard-briefing'), actions=first.querySelector('.taskboard-actions');
        const labels=[...actions.querySelectorAll('button')], category=first.querySelector('.taskboard-category').textContent, oldBriefing=briefing.querySelector('p').textContent;
        const layout={count:rows.length, issuerLabels:rows.map(row=>row.querySelector('.taskboard-issuer small').textContent), issuer:Boolean(issuer.textContent.trim()), portrait:Boolean(issuer.querySelector('.taskboard-portrait')), objective:details.textContent.includes('OBJECTIVE'), location:details.textContent.includes('LOCATION'), requirement:details.textContent.includes('REQUIREMENTS'), briefing:briefing.textContent.includes('BRIEFING'), distance:getComputedStyle(first.querySelector('.taskboard-distance')).whiteSpace, buttons:labels.map(button=>({whiteSpace:getComputedStyle(button).whiteSpace, fits:button.scrollWidth<=button.clientWidth})), overflow:rows.some(row=>row.scrollWidth>row.clientWidth)};
        labels[0].click(); const assigned=root.querySelector('.taskboard-accept'), stored=JSON.parse(localStorage.getItem('stalkerweb.rolls.v1'));
        layout.assigned=assigned.disabled && assigned.textContent.includes('ASSIGNED') && stored[0].label==='Task assigned';
        root.querySelector('.taskboard-next').click(); const next=root.querySelector('.taskboard-row');
        layout.cycled=next!==first && !next.querySelector('.taskboard-accept').disabled && next.querySelector('.taskboard-category').textContent===category && next.querySelector('.taskboard-briefing p').textContent!==oldBriefing;
        get('roll-apps-back').click(); return layout;
      })()`);
      assert.equal(board.count,4); assert.ok(board.issuerLabels.every(label=>!['Monolith','Renegade','Renegades','Sin','UNISG'].includes(label))); assert.ok(board.issuer && board.portrait && board.objective && board.location && board.requirement && board.briefing && board.assigned && board.cycled, JSON.stringify(board));
      assert.equal(board.distance,'nowrap'); assert.ok(board.buttons.every(button=>button.whiteSpace==='nowrap' && button.fits)); assert.equal(board.overflow,false);
      if (height <= 640) assert.ok(launcher.results[0].internalScroll);
    }
    const factionSelectors = await evaluate(`(() => {
      const loot=[...document.getElementById('loot-faction').options].map(option=>option.value);
      const roster=[...document.getElementById('npc-faction').options].map(option=>option.value);
      return {loot,roster};
    })()`);
    for (const options of [factionSelectors.loot,factionSelectors.roster]) {
      assert.ok(options.includes('monolith')); assert.ok(!options.includes('renegade'));
    }
    const aps = await evaluate(`(() => {
      const armor = document.getElementById('aps-armor'), weapon = document.getElementById('aps-weapon');
      armor.value = 'army_outfit'; armor.dispatchEvent(new Event('change'));
      const br = document.getElementById('armor-br').value;
      weapon.value = 'wpn_ak74'; weapon.dispatchEvent(new Event('change'));
      return {br, pen:document.getElementById('armor-pen').value, status:document.getElementById('aps-source-status').textContent, enrichedIncluded:[...armor.options].some(option => option.value === 'novice_outfit')};
    })()`);
    assert.notEqual(aps.br, ''); assert.equal(aps.pen, ''); assert.match(aps.status, /no catalog penetration/); assert.equal(aps.enrichedIncluded,true);
    const restoredArmor = await evaluate(`(async () => {
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value='armor'; category.dispatchEvent(new Event('change')); search.value='novice_outfit'; search.dispatchEvent(new Event('input'));
      const card=document.querySelector('[data-item-id="novice_outfit"]'), image=card?.querySelector('img');
      if (image && !image.complete) await new Promise(resolve => { image.onload=resolve; image.onerror=resolve; });
      const result={present:Boolean(card), icon:Boolean(image?.naturalWidth)};
      search.value=''; search.dispatchEvent(new Event('input')); category.value=''; category.dispatchEvent(new Event('change'));
      document.getElementById('tab-loot').click(); return result;
    })()`);
    assert.deepEqual(restoredArmor,{present:true,icon:true});
    const fieldOptions = [
      ['gas', 'Gas', 'rgb(48, 75, 49)'], ['thermal', 'Thermal', 'rgb(81, 64, 35)'],
      ['psi', 'Psi', 'rgb(81, 45, 38)'], ['gravitational', 'Gravitational', 'rgb(60, 66, 71)']
    ];
    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const fields = await evaluate(`(async () => {
        const get = id => document.getElementById(id);
        get('tab-dice').click();
        document.querySelector('[data-roll-app="system-artifact"]').click();
        const form = get('system-artifact'), pane = get('roll-forms'), field = get('artifact-field');
        const sweep = form.querySelector('button[type="submit"]');
        const dialog = get('artifact-found'), ok = get('artifact-found-ok'), log = get('roll-log');
        const mod = get('artifact-mod'), tier = get('artifact-tier'), detector = get('artifact-detector');
        const measure = () => JSON.stringify([pane, form, sweep, log.closest('.history-panel')]
          .map(el => el.getBoundingClientRect().toJSON()));
        const locked = () => document.documentElement.scrollWidth === innerWidth &&
          document.documentElement.scrollHeight === innerHeight && scrollX === 0 && scrollY === 0;
        const change = (control, value) => {
          control.value = value;
          control.dispatchEvent(new Event('change', {bubbles: true}));
        };
        const Audio = location.protocol === 'file:' ? null : (await import('/pda-audio.js')).PdaAudio;
        const play = Audio?.prototype.play;
        const audio = [];
        if (Audio) Audio.prototype.play = function (kind) {
          audio.push(kind);
          return play.call(this, kind);
        };
        const random = Math.random;
        const neutral = getComputedStyle(pane).backgroundImage;
        try {
          change(tier, '20');
          change(detector, 'svarog');
          // A natural 20 needs both the modifier and the detector bonus to extract at Tier 3.
          mod.value = 1;
          Math.random = () => 0.99;
          const samples = [];
          for (const [value] of ${JSON.stringify(fieldOptions)}) {
            audio.length = 0;
            change(field, value);
            const tint = getComputedStyle(pane).backgroundImage;
            sweep.scrollIntoView({block: 'nearest'});
            sweep.focus({preventScroll: true});
            const layout = measure(), count = log.querySelectorAll('.history-row').length;
            sweep.click();
            const bounds = dialog.getBoundingClientRect(), button = ok.getBoundingClientRect();
            const open = dialog.matches(':modal') && document.activeElement === ok;
            const fits = bounds.left >= 0 && bounds.right <= innerWidth && bounds.top >= 0 &&
              bounds.bottom <= innerHeight && button.bottom <= bounds.bottom && pane.scrollWidth <= pane.clientWidth;
            const modalStable = measure() === layout && locked();
            const name = get('artifact-found-name').textContent;
            const details = get('artifact-found-details').textContent;
            const icon = get('artifact-found-icon').querySelector('img')?.getAttribute('src');
            const history = log.firstElementChild.textContent;
            ok.click();
            samples.push({tint, open, fits, name, details, icon, modalStable, history, sounds: [...audio],
              dismissed: !dialog.open && document.activeElement === sweep,
              stable: measure() === layout && locked(),
              keptHistory: log.querySelectorAll('.history-row').length === count + 1 &&
                history === log.firstElementChild.textContent});
          }
          change(field, '');
          return {samples, options: Array.from(field.options, option => option.label),
            resetTint: getComputedStyle(pane).backgroundImage === neutral};
        } finally {
          Math.random = random;
          if (Audio) Audio.prototype.play = play;
          change(tier, '15');
          change(detector, 'echo');
          mod.value = 0;
          get('roll-apps-back').click();
          get('tab-loot').click();
        }
      })()`, true);
      assert.deepEqual(fields.options, ['All Fields', ...fieldOptions.map(([, label]) => label)]);
      assert.ok(fields.resetTint);
      for (const [index, [, label, color]] of fieldOptions.entries()) {
        const sample = fields.samples[index];
        const matching = artifacts.filter(item => item.anomaly_type === label);
        const expected = (matching.length ? matching : artifacts).at(-1);
        assert.ok(sample.tint.includes(color), sample.tint);
        assert.equal(sample.name, expected.name);
        assert.equal(sample.icon, expected.icon);
        assert.ok(sample.details.includes(expected.anomaly_type ?? 'Unknown'));
        if (expected.stats?.length) assert.ok(sample.details.includes(expected.stats[0]));
        if (expected.notes) assert.ok(sample.details.includes(expected.notes));
        assert.ok(sample.history.includes(`Field ${label} · DC 20`) &&
          sample.history.includes(`Recovered ${expected.name}`));
        if (url.startsWith('http:')) assert.deepEqual(sample.sounds, ['click', 'click']);
        assert.ok(sample.open && sample.fits && sample.dismissed && sample.stable && sample.modalStable &&
          sample.keptHistory, `${label} at ${width}×${height}: ${JSON.stringify(sample)}`);
      }
    }
    await call('Emulation.clearDeviceMetricsOverride');
    if (url.startsWith('http:')) {
      await evaluate(`(() => {
        const nodes = new WeakSet();
        const prototype = AudioBufferSourceNode.prototype;
        const {start, stop} = prototype;
        const get = id => document.getElementById(id);
        const sweep = () => {
          get('system-artifact').querySelector('button[type=submit]').click();
          get('artifact-found-ok').click();
        };
        window.echoProbe = {ticks: [], stopped: 0, sweep, restore() {
          Object.assign(prototype, {start, stop});
          get('artifact-sound').checked = false;
          get('artifact-mod').value = 0;
          delete window.echoProbe;
        }};
        prototype.start = function (time, offset, duration) {
          if (this.buffer?.duration > 0.13 && this.buffer.duration < 0.14) {
            nodes.add(this);
            echoProbe.ticks.push({time, offset, duration, sampleDuration: this.buffer.duration});
          }
          return start.apply(this, arguments);
        };
        prototype.stop = function () {
          if (nodes.has(this)) echoProbe.stopped++;
          return stop.apply(this, arguments);
        };
        get('tab-dice').click();
        document.querySelector('[data-roll-app="system-artifact"]').click();
        get('artifact-sound').checked = true;
        get('artifact-mod').value = 30;
        sweep();
      })()`, true);
      try {
        await waitFor('echoProbe.ticks.length === 5');
        await evaluate('echoProbe.sweep()', true);
        await waitFor('echoProbe.ticks.length === 10');
        const stoppedOnReroll = await evaluate('echoProbe.stopped');
        const muted = await evaluate(`(() => {
          document.getElementById('artifact-sound').click();
          echoProbe.sweep();
          return echoProbe.stopped;
        })()`, true);
        assert.ok(stoppedOnReroll > 0 && muted > stoppedOnReroll);
        assert.equal(await evaluate('echoProbe.ticks.length'), 10);
        await evaluate(`document.getElementById('artifact-sound').click(); echoProbe.sweep();`, true);
        await waitFor('echoProbe.ticks.length === 15');
        const result = await evaluate(`(() => {
          const {ticks} = echoProbe;
          document.getElementById('roll-apps-back').click();
          const path = new URL('assets/sounds/detectors/da-2-beep.ogg', location.href).href;
          return {
            ticks, stopped: echoProbe.stopped,
            status: performance.getEntriesByName(path, 'resource')[0]?.responseStatus
          };
        })()`);
        assert.equal(result.status, 200);
        assert.ok(result.stopped > muted);
        assert.ok(result.ticks.every(({offset, duration, sampleDuration, time}, index, ticks) =>
          offset === undefined && duration === undefined && sampleDuration < 0.15 &&
          (index % 5 === 0 || Math.abs(ticks[index - 1].time + 0.15 - time) < 0.001)));
      } finally { await evaluate('echoProbe.restore()'); }
    }
    const roster=await evaluate(`(async()=>{
      const get=id=>document.getElementById(id);
      const read=field=>get('dossier-'+field).textContent;
      const measure=()=>['.device','#roster .roster-toolbar','#roster .roster-portrait'].map(selector=>
        document.querySelector(selector).getBoundingClientRect().toJSON());
      if (location.protocol!=='file:') {
        const {PdaAudio}=await import('/pda-audio.js');
        const play=PdaAudio.prototype.play;
        window.rosterAudio=[];
        PdaAudio.prototype.play=function(kind) {
          rosterAudio.push(kind);
          return play.call(this,kind);
        };
      }
      get('tab-roster').click();
      const roll=get('generate-npc'), pool=get('npc-faction');
      pool.value='clear_sky';
      pool.dispatchEvent(new Event('change'));
      roll.click();
      const original=[read('name'),read('faction'),read('kit'),get('npc-portrait').getAttribute('src')];
      const before=measure();
      const job=read('job');
      for(const field of ['name','kit'])document.querySelector('[data-roster-lock='+field+']').click();
      roll.click();
      const locked=pool.disabled&&[read('name'),read('faction'),read('kit'),get('npc-portrait').getAttribute('src')]
        .every((value,index)=>value===original[index]);
      const rerolledJob=read('job')!==job;
      const img=get('npc-portrait');
      await img.decode();
      const imageLoaded=img.naturalWidth===369;
      img.dispatchEvent(new Event('error'));
      const fallback=img.hidden&&!get('portrait-fallback').hidden;
      let copied='';
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value;}}});
      get('copy-dossier').click();
      await Promise.resolve();
      delete navigator.clipboard;
      get('tab-dice').click();
      get('tab-roster').click();
      const after=measure();
      const images=await Promise.all(${JSON.stringify(Object.values(rosterPortraits).flat().map(kit=>kit.image))}.map(async path=>{
        const asset=new Image();
        asset.src=path;
        await asset.decode();
        return asset.naturalWidth===369&&asset.naturalHeight===261;
      }));
      get('tab-loot').click();
      return {original,before,after,locked,rerolledJob,imageLoaded,fallback,copied,images,
        audio:window.rosterAudio,job:read('job'),category:read('category'),description:read('description'),
        hook:read('hook'),outer:document.documentElement.scrollHeight>innerHeight||
          document.documentElement.scrollWidth>innerWidth||scrollX!==0||scrollY!==0};
    })()`,true);
    assert.equal(roster.original[1],'Clear Sky');
    assert.ok(rosterPortraits.clear_sky.some(kit=>kit.image===roster.original[3]&&kit.label===roster.original[2]));
    assert.ok(roster.locked&&roster.rerolledJob&&roster.imageLoaded&&roster.fallback&&roster.images.every(Boolean));
    assert.deepEqual(roster.before,roster.after);
    assert.equal(roster.outer,false);
    const jobGroup=rosterJobs.find(group=>group.category===roster.category);
    assert.ok(jobGroup.jobs.some(job=>job.title===roster.job&&job.description===roster.description));
    for (const value of [roster.original[0],roster.job,roster.description,roster.original[2],roster.hook]) {
      assert.ok(roster.copied.includes(value));
    }
    if (!url.startsWith('file:')) assert.ok(roster.audio.includes('generate')&&roster.audio.includes('click')&&roster.audio.includes('tab'));
    assert.ok(await evaluate(`(() => {
      const device = document.querySelector('.device');
      const led = getComputedStyle(document.querySelector('.bezel .pda-power'));
      const before = led.boxShadow;
      device.dataset.power = 'standby';
      return led.boxShadow === before && before !== 'none' && led.animationName === 'none' && led.opacity === '1';
    })()`));
    const aboutOpen="document.getElementById('about-dialog').open";
    const openAbout=()=>evaluate("document.getElementById('about-button').focus(); document.getElementById('about-button').click()",true);
    if (url.startsWith('file:')) {
      await evaluate(`window.changelogCalls = [];
        const originalFetch = window.fetch;
        window.fetch = (...args) => {
          if (!String(args[0]).endsWith('CHANGELOG.md')) return originalFetch(...args);
          changelogCalls.push(args[0]);
          if (changelogCalls.length === 1) return Promise.reject(new TypeError('Offline'));
          return Promise.resolve(new Response(${JSON.stringify(changelog)}));
        };`);
      await openAbout();
      await waitFor("document.getElementById('changelog-status').textContent.startsWith('Changelog unavailable')");
      await evaluate("document.getElementById('about-close').click()");
    } else {
      await evaluate(`(async () => {
        const {PdaAudio} = await import('/pda-audio.js');
        const play = PdaAudio.prototype.play;
        PdaAudio.prototype.play = function(kind) {
          if (kind === 'click') window.aboutClickSound = true;
          return play.call(this, kind);
        };
      })()`);
    }
    await openAbout();
    await waitFor("document.querySelector('#changelog h3')?.textContent === '[Unreleased]'");
    assert.ok(await evaluate(`(() => {
      const log = document.getElementById('changelog');
      return document.getElementById('about-dialog').textContent.includes('StalkerBot') &&
        log.scrollHeight > log.clientHeight && log.querySelector('ul li') && log.querySelector('code');
    })()`));
    if (url.startsWith('file:')) {
      assert.deepEqual(await evaluate('changelogCalls'),Array(2).fill('https://raw.githubusercontent.com/JAReyes86/stalker-web/main/CHANGELOG.md'));
    } else {
      assert.equal(await evaluate('window.aboutClickSound'),true);
    }
    assert.deepEqual(await evaluate("document.querySelector('.device').getBoundingClientRect().toJSON()"),layoutBefore);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor(`!(${aboutOpen}) && document.activeElement.id === 'about-button'`);
    await openAbout();
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:1,y:1,button:'left',clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:1,y:1,button:'left',clickCount:1});
    await waitFor(`!(${aboutOpen})`);

    // A previous single-trader installation must keep its live Barkeep stock.
    await evaluate(`(() => { localStorage.removeItem('stalkerweb.traders.v1'); localStorage.setItem('stalkerweb.barkeep-stock.v1', JSON.stringify({medkit:2})); })()`);
    const migrationOrigin = await evaluate('performance.timeOrigin');
    const migrationReload = new Promise(resolve => {
      function onMessage(event) { if (JSON.parse(event.data).method === 'Page.loadEventFired') { ws.removeEventListener('message', onMessage); resolve(); } }
      ws.addEventListener('message', onMessage);
    });
    await call('Page.reload'); await migrationReload;
    await waitFor(`performance.timeOrigin !== ${migrationOrigin} && document.querySelector('#barkeep-inventory [data-item-id="medkit"]')`);
    assert.equal(await evaluate(`document.querySelector('#barkeep-inventory [data-item-id="medkit"] output').textContent`), '2 in stock');
    await waitFor("document.getElementById('pda-boot').hidden");
    await loginGm();
    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const trader = await evaluate(`(async () => {
        const get = id => document.getElementById(id);
        const audio = [], Audio = location.protocol === 'file:' ? null : (await import('/pda-audio.js')).PdaAudio;
        const play = Audio?.prototype.play;
        if (Audio) Audio.prototype.play = function(kind) { audio.push(kind); return play.call(this, kind); };
        get('tab-dice').click(); get('barkeep-app').click(); get('barkeep-reset').click();
        const workspace = get('barkeep-workspace'), inventory = get('barkeep-inventory');
        const card = inventory.querySelector('[data-item-id="medkit"]');
        const buttons = card.querySelectorAll('.barkeep-stock button'), count = card.querySelector('output');
        const shell = () => JSON.stringify(['.device', '.screen', 'nav', '.workspace', '.statusbar', '#barkeep-workspace'].map(s => document.querySelector(s).getBoundingClientRect().toJSON()));
        const before = shell(), initial = count.textContent;
        buttons[1].click(); const increased = count.textContent;
        for (let i = 0; i < 10; i++) buttons[0].click();
        const zero = count.textContent, out = card.classList.contains('out-of-stock');
        buttons[0].click(); const clamped = count.textContent === zero;
        buttons[1].click(); const restocked = count.textContent;
        get('barkeep-reset').click(); const reset = inventory.querySelector('[data-item-id=medkit] output').textContent;
        const portrait = get('barkeep-portrait');
        if (!portrait.complete) await new Promise(resolve => { portrait.onload = resolve; portrait.onerror = resolve; });
        const images = [...inventory.querySelectorAll('.item-visual img')];
        for (const img of images) img.loading = 'eager';
        await Promise.all(images.map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })));
        inventory.querySelector('[data-item-id=medkit] .barkeep-item-name').click();
        const details = get('item-dialog').open && get('item-dialog-title').textContent === 'First-aid kit';
        get('item-dialog-close').click();
        const result = {initial, increased, zero, out, clamped, restocked, reset, portrait:portrait.naturalWidth > 0,
          images:images.every(img => img.naturalWidth > 0), details, sounds:audio.filter(kind => kind === 'click').length,
          name:get('barkeep-title').textContent, tile:get('barkeep-app').querySelector('strong').textContent,
          rail:get('trader-list').getBoundingClientRect().toJSON(), content:document.querySelector('.trader-content').getBoundingClientRect().toJSON(),
          cards:inventory.querySelectorAll('.barkeep-card').length, stable:shell() === before,
          locked:document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight && !scrollX && !scrollY,
          overflow:inventory.scrollWidth > inventory.clientWidth};
        get('barkeep-back').click(); if (Audio) Audio.prototype.play = play; result.back = !get('roll-apps').hidden && workspace.hidden && document.activeElement.id === 'barkeep-app';
        return result;
      })()`);
      assert.deepEqual([trader.initial, trader.increased, trader.zero, trader.restocked, trader.reset], ['6 in stock', '7 in stock', '0 · Out of stock', '1 in stock', '6 in stock']);
      assert.equal(trader.name, 'Trader Stock Manager (TSM)'); assert.equal(trader.tile, trader.name);
      assert.ok(trader.rail.right <= trader.content.left && trader.rail.height > 0 && trader.content.height > 0);
      assert.ok(trader.out && trader.clamped && trader.portrait && trader.images && trader.details && (url.startsWith('file:') || trader.sounds >= 5) && trader.cards >= 30 && trader.stable && trader.locked && !trader.overflow && trader.back, JSON.stringify(trader));
    }
    await call('Emulation.setDeviceMetricsOverride', {width:1240, height:820, deviceScaleFactor:1, mobile:false});
    const linked = await evaluate(`(() => {
      const get = id => document.getElementById(id);
      get('barkeep-app').click(); get('trader-add').click();
      const select = get('trader-character');
      const available = [...select.options].map(option => option.textContent);
      select.value = 'character-sidorovich'; get('trader-add-form').requestSubmit();
      const selected = get('trader-name').textContent;
      const selectedRail = document.querySelector('[data-trader-id="character-sidorovich"]').getAttribute('aria-pressed');
      const picker = get('trader-item'); picker.value = 'bread'; get('trader-default').value = '3'; get('trader-item-add').click();
      get('trader-stock-save').click();
      const bread = () => document.querySelector('#barkeep-inventory [data-item-id="bread"]');
      const initial = bread().querySelector('output').textContent;
      bread().querySelector('.barkeep-stock button:last-child').click();
      const changed = bread().querySelector('output').textContent;
      document.querySelector('[data-trader-id="barkeep"]').click();
      const barkeep = document.querySelector('#barkeep-inventory [data-item-id="bread"] output').textContent;
      document.querySelector('[data-trader-id="character-sidorovich"]').click();
      const retained = bread().querySelector('output').textContent;
      get('barkeep-reset').click(); const restored = bread().querySelector('output').textContent;
      get('trader-manage').click();
      const quantity = document.querySelector('#trader-stock-setup input'); quantity.value='5'; quantity.dispatchEvent(new Event('input'));
      get('trader-stock-save').click(); const unchanged = bread().querySelector('output').textContent;
      get('barkeep-reset').click(); const configured = bread().querySelector('output').textContent;
      document.querySelector('[data-trader-id="barkeep"]').click();
      document.querySelector('#barkeep-inventory [data-item-id="medkit"] .barkeep-stock button:last-child').click();
      return {available, selected, selectedRail, initial, changed, barkeep, retained, restored, unchanged, configured};
    })()`);
    assert.ok(linked.available.includes('Sidorovich') && !linked.available.includes('Barkeep'));
    assert.deepEqual([linked.selected, linked.selectedRail, linked.initial, linked.changed, linked.barkeep, linked.retained, linked.restored, linked.unchanged, linked.configured],
      ['Sidorovich', 'true', '3 in stock', '4 in stock', '12 in stock', '4 in stock', '3 in stock', '3 in stock', '5 in stock']);


    const backup = await evaluate(`(async () => {
      // Capture the browser-generated download without writing to the user's Downloads folder.
      const click = HTMLAnchorElement.prototype.click, create = URL.createObjectURL;
      let file, name;
      URL.createObjectURL = blob => { file = blob; return create.call(URL, blob); };
      HTMLAnchorElement.prototype.click = function () { name = this.download; };
      try {
        document.getElementById('trader-export').click();
        return {name, payload:JSON.parse(await file.text())};
      } finally {
        HTMLAnchorElement.prototype.click = click;
        URL.createObjectURL = create;
      }
    })()`);
    assert.match(backup.name, /^trader_stock_marx_\d{2}-\d{2}-\d{2}_\d{4}\.json$/);
    assert.equal(backup.payload.traders.barkeep.stock.medkit, 7);
    assert.equal(backup.payload.traders['character-sidorovich'].stock.bread, 5);

    const importBackup = async (file, confirm) => {
      await evaluate(`(() => {
        window.confirm = () => ${confirm};
        const transfer = new DataTransfer();
        transfer.items.add(new File([${JSON.stringify(file)}], 'trader-stocks.json', {type:'application/json'}));
        const input = document.getElementById('trader-import-file');
        input.files = transfer.files;
        input.dispatchEvent(new Event('change'));
      })()`);
      await waitFor("!document.getElementById('trader-import').disabled");
    };
    const localStock = "JSON.parse(localStorage.getItem('stalkerweb.traders.v1')).barkeep.stock";
    await importBackup('{', true);
    assert.match(await evaluate("document.getElementById('toast').textContent"), /valid JSON/);
    await importBackup(JSON.stringify({traders:{barkeep:{defaults:{medkit:6}, stock:{medkit:-1}}}}), true);
    assert.match(await evaluate("document.getElementById('toast').textContent"), /whole quantities/);
    const apiSnapshot = {revision:4, updated_at:'2026-01-01T00:00:00Z',
      traders:{barkeep:{defaults:{medkit:6}, stock:{medkit:3, custom_item:2}, display_name:'Barkeep'}}};
    await importBackup(JSON.stringify(apiSnapshot), false);
    assert.equal(await evaluate(localStock + '.medkit'), 7);
    await importBackup(JSON.stringify(apiSnapshot), true);
    assert.deepEqual(await evaluate(localStock), {medkit:3, custom_item:2});
    assert.equal(await evaluate("document.querySelector('#barkeep-inventory output').textContent"), '3 in stock');
    assert.equal(await evaluate("document.querySelector('[data-trader-id=character-sidorovich]') === null"), true);
    await importBackup(JSON.stringify(backup.payload), true);
    await evaluate('delete window.confirm');

    await call('Emulation.setDeviceMetricsOverride', {width:360, height:640, deviceScaleFactor:1, mobile:false});
    const mobileTrader = await evaluate(`(() => {
      const get = id => document.getElementById(id);
      document.querySelector('[data-trader-id="character-sidorovich"]').click();
      const rail = get('trader-list').getBoundingClientRect(), content = document.querySelector('.trader-content').getBoundingClientRect();
      const inventory = get('barkeep-inventory'); get('trader-manage').click();
      const dialog = get('trader-stock-dialog'), rect = dialog.getBoundingClientRect();
      const valid = rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && dialog.scrollWidth <= dialog.clientWidth;
      get('trader-stock-cancel').click();
      document.querySelector('[data-trader-id="barkeep"]').click();
      return {panes:rail.right <= content.left && content.width > 0 && content.height > 0,
        dialog:valid, internal:inventory.scrollWidth <= inventory.clientWidth,
        locked:document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight && !scrollX && !scrollY};
    })()`);
    assert.ok(mobileTrader.panes && mobileTrader.dialog && mobileTrader.internal && mobileTrader.locked, JSON.stringify(mobileTrader));
    await call('Emulation.setDeviceMetricsOverride', {width:1240, height:820, deviceScaleFactor:1, mobile:false});
    const priorPage = await evaluate('performance.timeOrigin');
    const traderReload = new Promise(resolve => {
      function onMessage(event) { if (JSON.parse(event.data).method === 'Page.loadEventFired') { ws.removeEventListener('message', onMessage); resolve(); } }
      ws.addEventListener('message', onMessage);
    });
    await call('Page.reload'); await traderReload;
    await waitFor(`performance.timeOrigin !== ${priorPage} && document.querySelector('#barkeep-inventory [data-item-id="medkit"]')`);
    await waitFor("document.getElementById('pda-boot').hidden");
    await loginGm();
    const persisted = await evaluate(`(() => {
      document.getElementById('tab-dice').click(); document.getElementById('barkeep-app').click();
      const count = document.querySelector('#barkeep-inventory [data-item-id="medkit"] output').textContent;
      document.querySelector('[data-trader-id="character-sidorovich"]').click();
      const linkedStock = document.querySelector('#barkeep-inventory [data-item-id="bread"] output').textContent;
      document.querySelector('[data-trader-id="barkeep"]').click();
      document.getElementById('barkeep-reset').click();
      document.getElementById('barkeep-lore').click();
      return {count, linkedStock, tab:document.getElementById('tab-encyclopedia').getAttribute('aria-selected'), title:document.querySelector('.encyclopedia-title')?.textContent};
    })()`);
    assert.deepEqual(persisted, {count:'7 in stock', linkedStock:'5 in stock', tab:'true', title:'Barkeep'});
    // Return the archive to its first entry for the image fallback check below.
    await evaluate(`(() => { const category = document.getElementById('encyclopedia-category'); category.value = ''; category.dispatchEvent(new Event('change')); })()`);

    const archive = await evaluate(`(async()=>{
      document.getElementById('tab-encyclopedia').click();
      for(let i=0;i<100&&!document.querySelector('.encyclopedia-entry');i++) await new Promise(r=>setTimeout(r,20));
      const detail=document.getElementById('encyclopedia-detail'), img=detail.querySelector('img');
      if (!img.complete) await new Promise(r=>{img.onload=r;img.onerror=r;});
      const loaded=img.naturalWidth>0, frame=detail.querySelector('figure'), before=frame.getBoundingClientRect().height;
      img.src='data:image/png;base64,broken';
      await new Promise(r=>setTimeout(r,100));
      const fallback=!detail.querySelector('.encyclopedia-photo-fallback').hidden, after=frame.getBoundingClientRect().height;
      const search=document.getElementById('encyclopedia-search'); search.value='Garik'; search.dispatchEvent(new Event('input'));
      [...document.querySelectorAll('.encyclopedia-entry')].find(button => button.textContent === 'Garik')?.click();
      const textOnly=!detail.querySelector('figure') && detail.textContent.includes('Garik');
      const category=document.getElementById('encyclopedia-category'); category.value='Mutants'; category.dispatchEvent(new Event('change'));
      const empty=detail.textContent.includes('No matching entries'); search.value=''; search.dispatchEvent(new Event('input'));
      return {loaded,fallback,before,after,textOnly,empty,filtered:detail.textContent.includes('Blind dog'),order:[...document.querySelectorAll('nav[aria-label="PDA modules"] [role=tab]')].map(x=>x.id),outer:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth};
    })()`);
    assert.ok(archive.loaded && archive.fallback && archive.before===archive.after && archive.textOnly && archive.empty && archive.filtered && !archive.outer, JSON.stringify(archive));
    assert.deepEqual(archive.order,['tab-loot','tab-dice','tab-roster','tab-items','tab-encyclopedia','tab-radio','tab-settings']);
    const pdaSearch = await evaluate(`(() => { const category = document.getElementById('encyclopedia-category'); category.value = 'Characters'; category.dispatchEvent(new Event('change')); const search = document.getElementById('encyclopedia-search'); search.value = 'encyclopedia_characters_ashot'; search.dispatchEvent(new Event('input')); return document.getElementById('encyclopedia-detail').textContent; })()`);
    assert.ok(pdaSearch.includes('Ashot') && pdaSearch.includes('Anomaly PDA entry'));


    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const panes = await evaluate(`(() => {
        const search = document.getElementById('encyclopedia-search');
        search.value = ''; search.dispatchEvent(new Event('input'));
        const categories = [...document.querySelectorAll('.encyclopedia-category')];
        const failures = [];
        for (const category of categories) {
          category.click();
          const entries = [...document.querySelectorAll('.encyclopedia-entry')];
          if (category.getAttribute('aria-pressed') !== 'true' || !entries.length || entries.some(entry => entry.querySelector('small'))) failures.push(category.textContent);
          const entry = entries.at(-1);
          entry?.click();
          if (entry && (document.querySelector('.encyclopedia-entry[aria-pressed=true] strong')?.textContent !== entry.textContent || document.querySelector('.encyclopedia-title')?.textContent !== entry.textContent)) failures.push(category.textContent + ' selection');
        }
        const regions = ['.encyclopedia-categories', '.encyclopedia-index', '.encyclopedia-dossier'].map(selector => document.querySelector(selector).getBoundingClientRect());
        return {categories:categories.map(button => button.textContent), failures, regions:regions.map(rect => ({width:rect.width, height:rect.height, top:rect.top, left:rect.left})), outer:document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth};
      })()`);
      assert.deepEqual(panes.categories, encyclopedia.categories.filter(name => name !== 'All'));
      assert.deepEqual(panes.failures, []);
      assert.ok(panes.regions.every(rect => rect.width > 0 && rect.height > 0));
      assert.equal(panes.outer, false);
      if (width === 360) assert.ok(panes.regions[0].top < panes.regions[1].top && panes.regions[1].top < panes.regions[2].top);
      else assert.ok(panes.regions[0].left < panes.regions[1].left && panes.regions[1].left < panes.regions[2].left);
    }
    await call('Emulation.setDeviceMetricsOverride', {width:1240, height:820, deviceScaleFactor:1, mobile:false});

    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const characters = await evaluate(`(async () => {
        const category = document.getElementById('encyclopedia-category');
        category.value = 'Characters'; category.dispatchEvent(new Event('change'));
        const detail = document.getElementById('encyclopedia-detail');
        const buttons = [...document.querySelectorAll('.encyclopedia-entry')];
        const failures = [];
        for (const button of buttons) {
          button.click();
          const img = detail.querySelector('img'), frame = detail.querySelector('figure');
          const before = frame?.getBoundingClientRect().height;
          if (img && !img.complete) await new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
          const record = ${JSON.stringify(encyclopedia.entries.filter(entry => entry.category === 'Characters'))}.find(entry => entry.title === button.textContent);
          if ((record?.image && !img?.naturalWidth) ||
              (!record?.image && img) ||
              (frame && before !== frame.getBoundingClientRect().height) ||
              !detail.querySelector('.encyclopedia-paragraph') || button.querySelector('small')) failures.push(button.textContent);
        }
        return {names:buttons.map(button => button.textContent), failures,
          outer:document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth,
          label:document.getElementById('tab-dice').textContent.trim(), heading:document.querySelector('#dice h1').textContent};
      })()`);
      assert.deepEqual(characters.names, encyclopedia.entries.filter(entry => entry.category === 'Characters').map(entry => entry.title));
      assert.ok(characters.names.length > 9); assert.deepEqual(characters.failures, []);
      assert.equal(characters.outer, false); assert.equal(characters.label, '02 Applications'); assert.equal(characters.heading, 'Applications');
    }
    await call('Emulation.setDeviceMetricsOverride', {width:1240, height:820, deviceScaleFactor:1, mobile:false});

    const mutantImages=await evaluate(`(async()=>{
      const category=document.getElementById('encyclopedia-category'),search=document.getElementById('encyclopedia-search');
      search.value=''; category.value='Mutants'; category.dispatchEvent(new Event('change'));
      const names=[...document.querySelectorAll('.encyclopedia-entry strong')].map(e=>e.textContent);
      const failures=[];
      for(const name of names){
        [...document.querySelectorAll('.encyclopedia-entry')].find(b=>b.querySelector('strong').textContent===name).click();
        const img=document.querySelector('#encyclopedia-detail img');
        if(!img){failures.push(name);continue;}
        if(!img.complete)await new Promise(r=>{img.onload=r;img.onerror=r;});
        if(!img.naturalWidth)failures.push(name);
      }
      return {names,failures,outer:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth};
    })()`);
    assert.equal(mutantImages.names.length,20); assert.deepEqual(mutantImages.failures,[]); assert.equal(mutantImages.outer,false);

    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const regions = await evaluate(`(async () => {
        const category = document.getElementById('encyclopedia-category'), search = document.getElementById('encyclopedia-search');
        search.value = ''; category.value = 'Regions'; category.dispatchEvent(new Event('change'));
        const detail = document.getElementById('encyclopedia-detail');
        const names = [...document.querySelectorAll('.encyclopedia-entry strong')].map(e => e.textContent);
        const failures = [];
        for (const button of document.querySelectorAll('.encyclopedia-entry')) {
          button.click();
          const img = detail.querySelector('img'), frame = detail.querySelector('.encyclopedia-region-photo');
          const before = frame.getBoundingClientRect();
          if (img && !img.complete) await new Promise(resolve => { img.onload = resolve; img.onerror = resolve; });
          const after = frame.getBoundingClientRect(), bounds = detail.getBoundingClientRect();
          if (!img?.naturalWidth || before.height !== after.height || after.width > bounds.width || !detail.querySelector('.encyclopedia-paragraph')) failures.push(button.textContent);
        }
        search.value = 'Sakharov'; search.dispatchEvent(new Event('input'));
        const filtered = [...document.querySelectorAll('.encyclopedia-entry strong')].map(e => e.textContent);
        search.value = ''; search.dispatchEvent(new Event('input'));
        [...document.querySelectorAll('.encyclopedia-entry')].find(b => b.querySelector('strong').textContent === 'Bar').click();
        const link = [...detail.querySelectorAll('.encyclopedia-reference')].find(a => a.textContent === 'Wild Territory');
        link?.click();
        return {names, failures, filtered, linked:detail.querySelector('.encyclopedia-title')?.textContent,
          outer:document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth};
      })()`);
      assert.equal(regions.names.length, 19); assert.deepEqual(regions.failures, []);
      assert.ok(regions.filtered.includes('Yantar')); assert.equal(regions.linked, 'Wild Territory'); assert.equal(regions.outer, false);
    }

    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const labels = await evaluate(`(() => {
        const category = document.getElementById('encyclopedia-category');
        category.value = 'Mutants'; category.dispatchEvent(new Event('change'));
        const mutants = [...document.querySelectorAll('.encyclopedia-entry')];
        const named = mutants.some(button => button.querySelector('strong')?.textContent === 'Pseudodog');
        const noLabels = mutants.every(button => !button.querySelector('small'));
        category.value = 'Regions'; category.dispatchEvent(new Event('change'));
        return {named, noLabels, otherLabel:document.querySelector('.encyclopedia-entry small')?.textContent,
          outer:document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth};
      })()`);
      assert.ok(labels.named && labels.noLabels); assert.equal(labels.otherLabel, undefined); assert.equal(labels.outer, false);
    }

    const anomalyImages = await evaluate(`(async () => {
      const category = document.getElementById('encyclopedia-category');
      category.value = 'Anomalies';
      category.dispatchEvent(new Event('change'));
      const entries = document.getElementById('encyclopedia-list');
      const detail = document.getElementById('encyclopedia-detail');
      const names = [...entries.querySelectorAll('strong')].map(title => title.textContent);
      const images = [], fallbacks = [];
      for (const name of names) {
        [...entries.querySelectorAll('button')].find(button => button.querySelector('strong').textContent === name).click();
        const image = detail.querySelector('img');
        if (image && !image.complete) await new Promise(resolve => { image.onload = resolve; image.onerror = resolve; });
        if (image?.naturalWidth) images.push(name);
        if (!detail.querySelector('.encyclopedia-photo-fallback').hidden) fallbacks.push(name);
      }
      return {names, images, fallbacks};
    })()`);
    assert.equal(anomalyImages.names.length, 29);
    assert.equal(anomalyImages.images.length, 25);
    assert.ok(anomalyImages.images.includes('Flycatcher'));
    assert.deepEqual(anomalyImages.fallbacks, ['Radiation', 'Psi', 'Time Machine', 'Mosquito']);

    await call('Emulation.setFocusEmulationEnabled', {enabled:true});
    for (const [width, height] of [[1240, 820], [360, 640]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor:1, mobile:false});
      const references = await evaluate(`(() => {
        const detail = document.getElementById('encyclopedia-detail');
        const category = document.getElementById('encyclopedia-category');
        const search = document.getElementById('encyclopedia-search');
        const device = document.querySelector('.device');
        const shell = () => ['.device', '.screen', '.workspace', '.statusbar'].map(selector => {
          const {x, y, width, height} = document.querySelector(selector).getBoundingClientRect();
          return [x, y, width, height];
        });
        const original = shell();
        document.getElementById('tab-items').click();
        document.getElementById('item-category').value = 'medical';
        document.getElementById('item-search').value = 'bandages';
        document.getElementById('item-search').dispatchEvent(new Event('input'));
        document.getElementById('tab-encyclopedia').click();
        category.value = 'Mutants';
        search.value = 'electric arcs';
        search.dispatchEvent(new Event('input'));
        const link = label => [...detail.querySelectorAll('.encyclopedia-reference')].find(link => link.textContent === label);
        const highlight = getComputedStyle(link('Tesla')).color;
        device.classList.remove('pda-activity');
        link('Tesla').click();
        const archive = {
          selected: document.querySelector('.encyclopedia-entry[aria-pressed=true] strong').textContent,
          title: detail.querySelector('.encyclopedia-title').textContent,
          category: category.value,
          search: search.value,
          focused: document.activeElement === detail,
          feedback: device.classList.contains('pda-activity'),
          geometry: shell()
        };
        link('Comet').click();
        link('Burner').click();
        device.classList.remove('pda-activity');
        link('bolt').click();
        const item = {
          active: document.querySelector('[role=tab][aria-selected=true]').id,
          title: document.getElementById('item-dialog-title').textContent,
          modal: document.getElementById('item-dialog').open,
          focused: document.getElementById('item-dialog').contains(document.activeElement),
          feedback: device.classList.contains('pda-activity'),
          geometry: shell()
        };
        document.getElementById('item-dialog-close').click();
        return {highlight, archive, item, original,
          outer:document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth ||
            scrollY !== 0 || scrollX !== 0};
      })()`);
      assert.ok(['rgb(255, 223, 114)', 'rgb(255, 242, 167)'].includes(references.highlight));
      assert.deepEqual(references.archive, {
        selected:'Tesla', title:'Tesla', category:'Anomalies', search:'', focused:true, feedback:true, geometry:references.original
      });
      assert.deepEqual(references.item, {
        active:'tab-items', title:'Pack of bolts', modal:true, focused:true, feedback:true, geometry:references.original
      });
      assert.equal(references.outer, false);
    }
    await call('Emulation.setFocusEmulationEnabled', {enabled:false});
    await evaluate(`(() => {
      const category = document.getElementById('item-category');
      category.value = '';
      category.dispatchEvent(new Event('change'));
      document.getElementById('tab-encyclopedia').click();
    })()`);

    await call('Emulation.setDeviceMetricsOverride',{width:1240,height:820,deviceScaleFactor:1,mobile:false});
    const factionDossiers=await evaluate(`(async()=>{
      const category=document.getElementById('encyclopedia-category');
      category.value='Factions'; category.dispatchEvent(new Event('change'));
      const detail=document.getElementById('encyclopedia-detail');
      const buttons=[...document.querySelectorAll('.encyclopedia-entry')].map(button=>button.querySelector('strong').textContent);
      const dossiers=[];
      for(let index=0;index<buttons.length;index++){
        document.querySelectorAll('.encyclopedia-entry')[index].click();
        const patch=detail.querySelector('.encyclopedia-patch');
        const img=patch.querySelector('img');
        const before=patch.getBoundingClientRect().toJSON();
        await img.decode();
        const after=patch.getBoundingClientRect().toJSON();
        const summary=detail.querySelector('.encyclopedia-summary');
        const identity=detail.querySelector('.encyclopedia-faction-header > div').getBoundingClientRect();
        const inset=detail.getBoundingClientRect().right-after.right;
        dossiers.push({
          title:detail.querySelector('.encyclopedia-title').textContent,
          subtitle:detail.querySelector('.encyclopedia-subtitle').textContent,
          summary:summary.textContent,
          body:[...detail.querySelectorAll('.encyclopedia-paragraph')].map(p=>p.textContent),
          tags:[...detail.querySelectorAll('.encyclopedia-tags .faction-tag')].map(tag=>tag.textContent),
          image:img.getAttribute('src'),
          loaded:img.naturalWidth>0,
          stable:JSON.stringify(before)===JSON.stringify(after),
          positioned:after.left>=identity.right && after.top===identity.top &&
            after.bottom<=summary.getBoundingClientRect().top && inset>0 && inset<50
        });
      }
      const patch=detail.querySelector('.encyclopedia-patch');
      const before=patch.getBoundingClientRect().toJSON();
      const img=patch.querySelector('img');
      img.src='data:image/webp;base64,broken';
      await img.decode().catch(()=>{});
      const fallback=patch.querySelector('.encyclopedia-photo-fallback');
      if(fallback.hidden)await new Promise(resolve=>img.addEventListener('error',resolve,{once:true}));
      return {buttons,dossiers,fallback:!fallback.hidden && img.hidden &&
        JSON.stringify(before)===JSON.stringify(patch.getBoundingClientRect().toJSON())};
    })()`);
    assert.deepEqual(factionDossiers.buttons,factions.map(entry=>entry.title));
    assert.deepEqual(factionDossiers.dossiers,factions.map(({title,subtitle,image,summary,body,tags})=>({
      title,subtitle,image,summary,body,tags,loaded:true,stable:true,positioned:true
    })));
    assert.equal(factionDossiers.fallback,true);

    await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
    const factionMobile=await evaluate(`(()=>{
      const entries=document.querySelectorAll('.encyclopedia-entry');
      entries[0].click();
      const detail=document.getElementById('encyclopedia-detail');
      const patch=detail.querySelector('.encyclopedia-patch').getBoundingClientRect();
      const header=detail.querySelector('.encyclopedia-faction-header').getBoundingClientRect();
      const title=detail.querySelector('.encyclopedia-title').getBoundingClientRect();
      const positioned=patch.left>=title.right && patch.right<=header.right && patch.width>0;
      detail.scrollTop=detail.scrollHeight;
      const internal=detail.scrollTop>0 && detail.scrollWidth<=detail.clientWidth;
      document.querySelectorAll('.encyclopedia-entry')[1].click();
      return {positioned,internal,reset:detail.scrollTop===0,outer:scrollX!==0 || scrollY!==0 ||
        document.documentElement.scrollHeight>innerHeight || document.documentElement.scrollWidth>innerWidth};
    })()`);
    assert.deepEqual(factionMobile,{positioned:true,internal:true,reset:true,outer:false});
    await call('Emulation.clearDeviceMetricsOverride');

    const settings=await evaluate(`(async()=>{
      document.getElementById('tab-settings').click();
      document.getElementById('settings-tab-dispatch').click();
      document.getElementById('dispatch-min').value='25';
      document.getElementById('settings-tab-loot').click();
      document.getElementById('settings-tab-dispatch').click();
      let copied=''; Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value;}}});
      document.getElementById('settings-copy').click(); await Promise.resolve();
      const tabs=[...document.querySelectorAll('nav[aria-label="PDA modules"] [role=tab]')].map(t=>t.getBoundingClientRect().top);
      const result={config:JSON.parse(copied),aligned:tabs.every(y=>y===tabs[0]),scroll:document.documentElement.scrollHeight>innerHeight};
      document.getElementById('settings-reset').click();
      result.reset=document.getElementById('dispatch-min').value;
      document.getElementById('tab-loot').click(); return result;
    })()`);
    assert.equal(settings.config.dispatch_min_seconds,25); assert.equal(settings.config.dispatch_max_seconds,300);
    assert.equal(settings.config.reply_min_seconds,2); assert.equal(settings.config.idle_minutes,10);
    assert.equal(settings.config.economy.buy, 1.25); assert.equal(settings.config.economy.categories.weapons, 1);
    assert.ok(settings.aligned && !settings.scroll); assert.equal(settings.reset,'10');
    await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
    const settingsMobile=await evaluate(`(()=>{
      document.getElementById('tab-settings').click();
      const loot=document.getElementById('settings-tab-loot'), dispatch=document.getElementById('settings-tab-dispatch');
      loot.click();
      const control=document.querySelector('[data-loot-parameter=corpseToolkits]');
      const original=control.checked; control.click();
      const rail=document.querySelector('.settings-rail').getBoundingClientRect();
      const panel=document.querySelector('.settings-panel');
      const pane=panel.getBoundingClientRect();
      const shell=()=>JSON.stringify([...document.querySelectorAll('.screen, .topbar, .statusbar, .settings-rail, .settings-panel')].map(el=>el.getBoundingClientRect().toJSON()));
      const before=shell();
      loot.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
      const stable=before===shell();
      const keyboard=document.activeElement===dispatch && dispatch.getAttribute('aria-selected')==='true';
      const body=document.querySelector('.settings-body'); body.scrollTop=body.scrollHeight;
      const internal=body.scrollTop>0 && body.scrollWidth<=body.clientWidth;
      dispatch.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));
      const preserved=control.checked!==original && document.activeElement===loot;
      control.click();
      const outer=document.documentElement.scrollHeight>innerHeight || document.documentElement.scrollWidth>innerWidth;
      document.getElementById('tab-loot').click();
      return {keyboard,internal,preserved,outer,stable,columns:rail.right<=pane.left};
    })()`);
    assert.deepEqual(settingsMobile,{keyboard:true,internal:true,preserved:true,outer:false,stable:true,columns:true});
    await call('Emulation.clearDeviceMetricsOverride');
    await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
    const spawn=await evaluate(`(()=>{
      const get=id=>document.getElementById(id);
      get('tab-settings').click();
      get('settings-tab-loot').click();
      const source=get('loot-spawn-source');
      const select=value=>{source.value=value;source.dispatchEvent(new Event('change',{bubbles:true}));};
      const slider=()=>get('loot-spawn-junk');
      const baseline=slider().value;
      select('container');
      const containerBaseline=slider().value;
      select('stash-1');
      const profiles=[...source.options].map(option=>option.value);
      select('container');
      for (const input of document.querySelectorAll('#loot-spawn-sliders input')) {
        if (input.id==='loot-spawn-bonus_magazine') continue;
        input.value=0;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      const readout=slider().getAttribute('aria-valuetext');
      const pane=document.querySelector('.settings-body');
      pane.scrollTop=pane.scrollHeight;
      const internal=pane.scrollTop>0 && pane.scrollWidth<=pane.clientWidth;
      const outer=document.documentElement.scrollWidth>innerWidth || document.documentElement.scrollHeight>innerHeight;
      select('stash-1');
      const independent=slider().value===baseline;
      select('mutant');
      const skinning=[...document.querySelectorAll('#loot-spawn-sliders label')].map(label=>label.textContent);
      select('container');
      const stored=JSON.parse(localStorage.getItem('stalkerweb.loot-spawn-weights.v1')).container.junk===0 && slider().value==='0';
      get('tab-loot').click();
      get('loot-type').value='stash';
      get('loot-type').dispatchEvent(new Event('change'));
      get('loot-source').value='container';
      get('loot-source').dispatchEvent(new Event('change'));
      const hiddenTier=get('stash-fields').hidden;
      get('loot-form').requestSubmit();
      const empty=get('loot-result').textContent.includes('No usable items recovered.') && !document.querySelector('#loot-result .drop-row');
      get('tab-settings').click();
      get('loot-spawn-reset').click();
      const reset=slider().value===containerBaseline;
      select('corpse');
      const armor=get('loot-spawn-armor');
      const armorDefault=armor.value;
      armor.value='0'; armor.dispatchEvent(new Event('input',{bubbles:true}));
      const armorStored=JSON.parse(localStorage.getItem('stalkerweb.loot-spawn-weights.v1')).corpse.armor===0 && armor.getAttribute('aria-valuetext')==='0 weight';
      select('stash-2'); select('corpse');
      const armorPersisted=get('loot-spawn-armor').value==='0';
      get('loot-spawn-reset').click();
      const armorReset=get('loot-spawn-armor').value===armorDefault;
      get('tab-loot').click();
      return {profiles,readout,internal,outer,independent,skinning,stored,hiddenTier,empty,reset,armorStored,armorPersisted,armorReset};
    })()`);
    assert.deepEqual(spawn,{profiles:['stash-1','stash-2','stash-3','container','corpse','mutant'],
      readout:'0 weight',internal:true,outer:false,independent:true,skinning:['Hides','Parts','Meat'],
      stored:true,hiddenTier:true,empty:true,reset:true,armorStored:true,armorPersisted:true,armorReset:true});
    const stashToggles=await evaluate(`(()=>{
      document.getElementById('tab-settings').click(); document.getElementById('settings-tab-loot').click();
      const controls=['multipleStashToolkits','multipleStashWeapons'].map(key=>document.querySelector('[data-loot-parameter='+key+']'));
      controls.forEach(control=>control.click());
      const saved=JSON.parse(localStorage.getItem('stalkerweb.loot-parameters.v1'));
      const ok=controls.every(control=>saved[control.dataset.lootParameter]===control.checked);
      controls.forEach(control=>control.click()); document.getElementById('tab-loot').click(); return ok;
    })()`);
    assert.ok(stashToggles);
    const armorDetails=await evaluate(`(()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      search.value='Armored Leather Jacket'; search.dispatchEvent(new Event('input'));
      document.querySelector('#item-list .item-card').click();
      const dialog=document.getElementById('item-dialog');
      const text=dialog.textContent;
      const outer=document.documentElement.scrollWidth>innerWidth || document.documentElement.scrollHeight>innerHeight;
      document.getElementById('item-dialog-close').click();
      category.value=''; search.value=''; category.dispatchEvent(new Event('change'));
      document.getElementById('tab-loot').click();
      return {text,outer};
    })()`);
    for (const value of ['Light Armor','Bandits','11%','Unknown','Ballistic / Armor Rating']) assert.ok(armorDetails.text.includes(value), value);
    assert.equal(armorDetails.outer,false);
    await call('Emulation.clearDeviceMetricsOverride');
    // A zero roll selects the first regular category and triggers the separate
    // magazine roll for stashes; an unarmed corpse receives no bonus magazine. Weight boundaries are covered by the unit suite.
    for (const [type, regularBadge, bonus] of [
      ['stash', 'Junk', true], ['corpse', 'Junk', false], ['mutant', 'Mutant Parts', false]
    ]) {
      const result=await evaluate(`(async()=>{
        const type=document.getElementById('loot-type');
        type.value=${JSON.stringify(type)};
        type.dispatchEvent(new Event('change'));
        const random=Math.random;
        try {
          Math.random=()=>0;
          document.getElementById('loot-form').dispatchEvent(new Event('submit',{cancelable:true}));
        } finally { Math.random=random; }
        const button=document.querySelector('#loot-result .drop-inspect');
        button.focus(); button.click();
        const dialog=document.getElementById('item-dialog');
        const detail=dialog.open && dialog.textContent.includes('ID') && dialog.textContent.includes('Category');
        document.getElementById('item-dialog-close').click();
        const focusRestored=document.activeElement===button;
        let text='';
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{text=value;}}});
        document.getElementById('copy-loot').click();
        await Promise.resolve();
        const drops=[...document.querySelectorAll('#loot-result .drop-title')].map(title=>({
          name:title.firstChild.textContent,badge:title.querySelector('.category-badge').textContent
        }));
        return {drops,text,detail,focusRestored,weight:document.querySelector('#loot-result .haul-weight')?.textContent};
      })()`);
      assert.ok(result.detail && result.focusRestored,type);
      assert.deepEqual(result.drops.map(drop=>drop.badge),bonus?[regularBadge,'Ammo']:[regularBadge],type);
      for (const {name,badge} of result.drops) {
        assert.ok(result.text.split('\n').some(line=>line.includes('['+badge+']') && line.includes(name)),name);
      }
      assert.match(result.weight,/haul weight:/i);
      if (bonus) {
        const magazines=[...(tables.items.ammo ?? []),...(tables.viewer_items.ammo ?? [])];
        assert.ok(magazines.some(item=>item.magazine_bonus && item.name===result.drops[1].name));
      }
    }
    for(const [type,ids,expected] of [['corpse',['loot-faction','loot-rank','loot-tier'],['Duty','Master','Tier 3 (Elite / Gear)']],['stash',['stash-tier'],['Tier 3 (15,000–20,000 Rub)']]]){
      const value=await evaluate(`(async()=>{document.getElementById('loot-type').value=${JSON.stringify(type)};document.getElementById('loot-type').dispatchEvent(new Event('change'));const ids=${JSON.stringify(ids)},values=${JSON.stringify(type==='corpse'?['duty','master','3']:['3'])};ids.forEach((id,i)=>document.getElementById(id).value=values[i]);document.getElementById('loot-form').dispatchEvent(new Event('submit',{cancelable:true}));let text='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async v=>text=v}});document.getElementById('copy-loot').click();await Promise.resolve();return {heading:document.querySelector('.report-heading').textContent,text,visible:ids.every(id=>document.getElementById(id).getClientRects().length>0),outer:document.documentElement.scrollHeight>innerHeight};})()`);
      assert.ok(value.visible);assert.equal(value.outer,false);for(const label of expected){assert.ok(value.heading.includes(label));assert.ok(value.text.includes(label));}
    }
    await evaluate("document.getElementById('loot-type').value='mutant';document.getElementById('loot-type').dispatchEvent(new Event('change'))");
    const options=await evaluate("Array.from(document.getElementById('loot-source').options,o=>o.textContent)");
    assert.equal(options.length,18,JSON.stringify(options));assert.equal(options[0],'All Mutants');
    for(const species of options.slice(1)){
      const drops=await evaluate(`document.getElementById('loot-source').value=${JSON.stringify(species)};document.getElementById('loot-form').dispatchEvent(new Event('submit',{cancelable:true}));Array.from(document.querySelectorAll('.drop-title'),e=>e.firstChild.textContent)`);
      const allowed=[...tables.items.mutant_parts,...tables.items.mutant_meat,
        ...(tables.viewer_items.mutant_parts ?? []),...(tables.viewer_items.mutant_meat ?? [])].filter(i=>i.mutant===species).map(i=>i.name);assert.ok(drops.length&&drops.every(name=>allowed.includes(name)),species);
    }
    for(const species of ['Boar','Chimera','Bloodsucker','Pseudodog','Blind Dog','Flesh']){
      const meat=tables.items.mutant_meat.find(item=>item.mutant===species);
      const result=await evaluate(`(async()=>{
        document.getElementById('loot-source').value=${JSON.stringify(species)};
        const original=Math.random,values=[0,.99,0];Math.random=()=>values.shift()??0;
        document.getElementById('loot-form').dispatchEvent(new Event('submit',{cancelable:true}));Math.random=original;
        let text='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{text=value;}}});
        document.getElementById('copy-loot').click();await Promise.resolve();
        return {display:document.getElementById('loot-result').textContent,text};
      })()`);
      for(const detail of [meat.name,meat.stats.tier,meat.stats.preparation,meat.stats.radiation]){
        assert.ok(result.display.includes(detail),species);assert.ok(result.text.includes(detail),species);
      }
      assert.ok(result.text.includes('[Mutant Meat]'));
    }
    await evaluate("document.getElementById('loot-source').value='Zombie';document.getElementById('loot-form').dispatchEvent(new Event('submit',{cancelable:true}))");
    const copied=await evaluate(`(async()=>{
      let text='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{text=value;}}});
      document.getElementById('copy-loot').click();await Promise.resolve();return text;
    })()`);
    assert.match(copied,/PDA RECOVERY/);assert.match(copied,/Total haul weight: .* kg/);assert.match(copied,/× Zombie hand/);
    for(const [width,height] of [[1240,820],[360,640]]){
      await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const stability=await evaluate(`(async()=>{
        const tabs=[...document.querySelectorAll('nav[aria-label="PDA modules"] [role=tab]')];
        const frame=document.querySelector('.device'),nav=document.querySelector('nav');
        const measure=()=>[frame,nav].flatMap(element=>{
          const r=element.getBoundingClientRect();return [r.x,r.y,r.width,r.height];
        });
        const baseline=measure(),samples=[];
        tabs.find(tab=>tab.id==='tab-roster').click();
        const roll=document.getElementById('generate-npc'),bounds=roll.getBoundingClientRect().toJSON();
        roll.click();
        const rosterStable=JSON.stringify(bounds)===JSON.stringify(roll.getBoundingClientRect().toJSON()) &&
          document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth;
        for(let i=0;i<24;i++){
          if(i%2===0)tabs[i%tabs.length].click();
          else tabs[(i-1)%tabs.length].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
          samples.push({geometry:measure(),x:scrollX,y:scrollY,
            htmlOverflow:getComputedStyle(document.documentElement).overflow,
            bodyOverflow:getComputedStyle(document.body).overflow,
            navOverflow:getComputedStyle(nav).overflowY,
            clientWidth:document.documentElement.clientWidth,innerWidth});
          await new Promise(requestAnimationFrame);
          samples.push({geometry:measure(),x:scrollX,y:scrollY,
            htmlOverflow:getComputedStyle(document.documentElement).overflow,
            bodyOverflow:getComputedStyle(document.body).overflow,
            navOverflow:getComputedStyle(nav).overflowY,
            clientWidth:document.documentElement.clientWidth,innerWidth});
        }
        return {baseline,samples,rosterStable};
      })()`);
      assert.ok(stability.rosterStable);
      for(const sample of stability.samples){
        assert.deepEqual(sample.geometry,stability.baseline);
        assert.equal(sample.x,0);assert.equal(sample.y,0);
        assert.equal(sample.htmlOverflow,'hidden');assert.equal(sample.bodyOverflow,'hidden');
        assert.equal(sample.navOverflow,'hidden');
        assert.equal(sample.clientWidth,sample.innerWidth);
      }
      const layout=await evaluate(`(()=>{
        const device=document.querySelector('.device'),before=device.getBoundingClientRect().height;
        document.getElementById('tab-roster').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
        const list=document.getElementById('item-list');
        list.scrollTop=100;
        return {outer:document.documentElement.scrollHeight>innerHeight||document.documentElement.scrollWidth>innerWidth,
          height:device.getBoundingClientRect().height, before, scrolling:list.scrollTop>0,
          groups:list.querySelectorAll('.item-group').length, active:document.activeElement.id,
          cards:list.querySelectorAll('.item-card').length, tabRows:[...document.querySelectorAll('nav[aria-label="PDA modules"] [role=tab]')].map(tab=>tab.getBoundingClientRect().top)};
      })()`);
      assert.equal(layout.outer,false);
      assert.equal(new Set(layout.tabRows).size,1);
      assert.equal(layout.height,layout.before);
      assert.ok(layout.scrolling);
      const catalog=url.startsWith('file:') ? tables : viewerTables;
      const categories=new Set([...Object.keys(catalog.items),...Object.keys(catalog.viewer_items)]);
      const groups=new Set(['artifacts', 'magazines']);
      for (const [category, entries] of Object.entries(catalog.items)) {
        for (const item of entries) groups.add(categories.has(item.viewer_category) ? item.viewer_category : category);
      }
      for (const [category, entries] of Object.entries(catalog.viewer_items)) {
        if (entries.length) groups.add(category);
      }
      const ids=new Set([...Object.values(catalog.items).flat(),...Object.values(catalog.viewer_items).flat(),...artifacts].map(item=>item.id));
      assert.equal(layout.groups,groups.size);
      assert.equal(layout.cards,ids.size);
      assert.equal(layout.active,'tab-items');
      await evaluate("document.getElementById('tab-loot').click()");
    }
    await call('Emulation.clearDeviceMetricsOverride');
    const money=await evaluate(`(()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value='money'; category.dispatchEvent(new Event('change'));
      const cards=[...document.querySelectorAll('#item-list .item-card h3')].map(el=>el.textContent);
      search.value='rubles'; search.dispatchEvent(new Event('input'));
      const searched=document.querySelectorAll('#item-list .item-card').length;
      search.value='money 10 50'; search.dispatchEvent(new Event('input'));
      const empty=Boolean(document.querySelector('#item-list .item-empty'));
      search.value=''; search.dispatchEvent(new Event('input'));
      return {cards,searched,empty};
    })()`);
    assert.equal(money.cards.length,7);
    assert.ok(money.searched > 0);
    assert.ok(money.empty);
    const mergedArmor=await evaluate(`(async()=>{
      const get=id=>document.getElementById(id); get('tab-items').click();
      const category=get('item-category'), search=get('item-search'); category.value='armor'; category.dispatchEvent(new Event('change'));
      search.value='sheet_armor_105'; search.dispatchEvent(new Event('input'));
      const cards=[...document.querySelectorAll('#item-list .item-card')], card=cards[0];
      const badge=card?.querySelector('.armor-faction-badge'); const image=card?.querySelector('img');
      if (image) { image.loading='eager'; await image.decode(); }
      const cardOk=cards.length===1 && card.dataset.itemId==='exo_dolg_wood_outfit' && badge?.textContent==='Duty' && card.textContent.includes('654,223 RU') && image?.naturalWidth>0;
      card.click(); const detail=get('item-dialog-content').textContent;
      const modalOk=['PNB Woodland Heavy Armor [Exo]','654,223 RU','Weight class','Heavy Armor','Tier','5','7.25 kg','AC','Ballistic / Armor Rating','5.5','Radiation Protection','64%','Rupture Protection','Impact Protection','Burn Protection','Electrical Protection','Chemical Protection','Psi Protection','Duty','exoskeleton'].every(text=>detail.includes(text));
      get('item-dialog-close').click(); search.value=''; search.dispatchEvent(new Event('input'));
      return {cardOk,modalOk};
    })()`);
    assert.ok(mergedArmor.cardOk && mergedArmor.modalOk, JSON.stringify(mergedArmor));
    const armorUpdates=await evaluate(`(()=>{
      const get=id=>document.getElementById(id), category=get('item-category'), search=get('item-search');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      document.querySelector('[data-weapon-category="Headgear"]').click();
      const headgear=!!document.querySelector('[data-item-id="sheet_armor_121"]') && !document.querySelector('[data-item-id="good_psy_helmet"]') && !document.querySelector('[data-item-id="cs_heavy_outfit"]');
      document.querySelector('[data-weapon-category=""]').click();
      const cs=document.querySelector('[data-item-id="cs_heavy_outfit"]');
      const badge=cs?.querySelector('.armor-faction-badge')?.textContent;
      cs.click(); const detail=get('item-dialog-content').textContent;
      const stats=detail.includes('Clear Sky') && detail.includes('3.17 kg') && detail.includes('2.4');
      get('item-dialog-close').click();
      search.value='Warden of Freedom'; search.dispatchEvent(new Event('input'));
      const warden=[...document.querySelectorAll('#item-list .item-card')].map(card=>card.dataset.itemId);
      search.value=''; search.dispatchEvent(new Event('input'));
      return {headgear,badge,stats,warden};
    })()`);
    assert.deepEqual(armorUpdates,{headgear:true,badge:'Clear Sky',stats:true,warden:['svoboda_exo_outfit']});
    const mergedArtifacts=await evaluate(`(async()=>{
      const get=id=>document.getElementById(id), category=get('item-category'), search=get('item-search');
      category.value='artifacts'; category.dispatchEvent(new Event('change'));
      const result=[];
      for (const [query,id,badge,detailText] of [
        ['Sandstone','XT-C2-CH2','Functional Artifact','Zone Infusion'],
        ['Cocoon','af_cocoon','Functional Artifact','Stone Skin'],
        ['Black Slug','af_black','Junk Artifact','Artifact classification']
      ]) {
        search.value=query; search.dispatchEvent(new Event('input'));
        const cards=[...document.querySelectorAll('#item-list .item-card')].filter(card=>card.querySelector('h3').textContent.toLowerCase()===query.toLowerCase());
        const card=cards[0], img=card?.querySelector('img');
        if (img) { img.loading='eager'; await img.decode(); }
        card?.click(); const detail=get('item-dialog-content').textContent;
        result.push({count:cards.length,id:card?.dataset.itemId,badge:card?.textContent.includes(badge),price:card?.textContent.includes(' RU'),icon:img?.naturalWidth>0,detail:detail.includes(detailText),clean:!detail.includes('%c[')});
        get('item-dialog-close').click();
      }
      search.value='af_sandstone'; search.dispatchEvent(new Event('input'));
      result.push({alias:document.querySelector('#item-list .item-card')?.dataset.itemId});
      search.value=''; search.dispatchEvent(new Event('input')); return result;
    })()`);
    for (const [index,id] of ['XT-C2-CH2','af_cocoon','af_black'].entries()) {
      assert.deepEqual(mergedArtifacts[index], {count:1,id,badge:true,price:true,icon:true,detail:true,clean:true});
    }
    assert.equal(mergedArtifacts[3].alias,'XT-C2-CH2');
    const csIcons=await evaluate(`(async()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      const icons=[];
      for (const id of ['cs_medium_outfit','sheet_armor_35']) {
        search.value=id; search.dispatchEvent(new Event('input'));
        const img=document.querySelector('#item-list .item-card img');
        if (!img) return null;
        img.loading='eager'; await img.decode();
        icons.push({src:img.getAttribute('src'),width:img.naturalWidth});
      }
      search.value=''; search.dispatchEvent(new Event('input'));
      return icons;
    })()`);
    assert.equal(csIcons?.length,2);
    assert.equal(csIcons[0].src,'assets/icons/stalker2/cs_medium_outfit.png');
    assert.equal(csIcons[1].src,'assets/items/generated/crepis-cs_medium_outfit.png');
    assert.ok(csIcons.every(icon=>icon.width>0));
    const skatIcons=await evaluate(`(async()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value='armor'; category.dispatchEvent(new Event('change'));
      const icons=[];
      for (const id of ['military_outfit','sheet_armor_107']) {
        search.value=id; search.dispatchEvent(new Event('input'));
        const img=document.querySelector('#item-list .item-card img');
        if (!img) return null;
        img.loading='eager'; await img.decode();
        icons.push({src:img.getAttribute('src'),width:img.naturalWidth});
      }
      search.value=''; search.dispatchEvent(new Event('input'));
      return icons;
    })()`);
    assert.equal(skatIcons?.length,2);
    assert.equal(skatIcons[0].src,'assets/icons/stalker2/military_outfit.png');
    assert.equal(skatIcons[1].src,'assets/items/generated/crepis-military_outfit.png');
    assert.ok(skatIcons.every(icon=>icon.width>0));
    const detectors=await evaluate(`(()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'), search=document.getElementById('item-search');
      category.value=''; category.dispatchEvent(new Event('change'));
      const names={};
      for(const id of ['detector_simple','detector_advanced','detector_elite','detector_scientific']) {
        search.value=id; search.dispatchEvent(new Event('input'));
        const card=document.querySelector('#item-list .item-card');
        names[id]=card?.querySelector('h3')?.textContent;
      }
      search.value=''; search.dispatchEvent(new Event('input'));
      return names;
    })()`);
    assert.deepEqual(detectors,{detector_simple:"'Echo' Detector",detector_advanced:"'Bear' Detector",detector_elite:"'Veles' Detector",detector_scientific:"'Svarog' Detector"});
    const item=await evaluate(`(async()=>{
      document.getElementById('tab-items').click();
      const category=document.getElementById('item-category'),search=document.getElementById('item-search');
      category.value='medical';category.dispatchEvent(new Event('change'));
      const medical=document.querySelector('#item-list .item-group h2').textContent;
      search.value='nokia';search.dispatchEvent(new Event('input'));
      const empty=document.querySelector('#item-list .item-empty')?.textContent;
      category.value='junk';category.dispatchEvent(new Event('change'));
      const card=document.querySelector('#item-list .item-card'),img=card.querySelector('img');
      img.loading='eager';await img.decode();
      const imageWidth=img.naturalWidth;
      const name=card.querySelector('h3').textContent;
      const placeholder=card.querySelector('.item-placeholder');
      const summary=card.querySelector('.item-summary')?.textContent;
      card.click();
      const dialog=document.getElementById('item-dialog');
      const opened=dialog.open;
      const details=Array.from(dialog.querySelectorAll('dt,dd'),element=>element.textContent);
      document.getElementById('item-dialog-close').click();
      const closed=!dialog.open;
      card.click(); dialog.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      const backdropClosed=!dialog.open;
      card.click(); dialog.dispatchEvent(new Event('cancel',{cancelable:true}));
      if(dialog.open) dialog.close();
      img.dispatchEvent(new Event('error'));
      const brokenFallback=!img.isConnected&&!placeholder.hidden;
      const unassigned=${JSON.stringify(unassigned || null)};
      let missingFallback;
      if(unassigned){
        category.value=unassigned.category;search.value=unassigned.id;search.dispatchEvent(new Event('input'));
        const visual=document.querySelector('#item-list .item-visual');
        missingFallback=Boolean(visual?.querySelector('.item-placeholder:not([hidden])')&&!visual.querySelector('img'));
      }
      return {medical,empty,imageWidth,name,details,brokenFallback,missingFallback,summary,opened,closed,backdropClosed};
    })()`);
    assert.equal(item.medical,'Medical');
    assert.equal(item.empty,'No items match your filters.');
    assert.equal(item.name,'Nokia 3310');
    assert.ok(item.summary && item.opened && item.closed && item.backdropClosed);
    assert.ok(item.imageWidth>0);
    assert.ok(item.brokenFallback);
    if(unassigned)assert.ok(item.missingFallback);
    if(url.startsWith('http:')){
      for(const text of ['Test description','0','Condition: Used','Portable','Damaged'])assert.ok(item.details.some(value=>value.includes(text)));
    }
    const guide = await evaluate(`(async () => {
      const category = document.getElementById('item-category');
      const search = document.getElementById('item-search');
      category.value = 'artifacts';
      search.value = 'thermal';
      search.dispatchEvent(new Event('input'));
      const thermalCount = document.querySelectorAll('#item-list .item-card').length;
      search.value = 'XT-T6-H3';
      search.dispatchEvent(new Event('input'));
      document.querySelector('#item-list .item-card').click();
      const dialog = document.getElementById('item-dialog');
      const images = [...dialog.querySelectorAll('img')];
      await Promise.all(images.map(image => image.decode()));
      const details = dialog.textContent;
      document.getElementById('item-dialog-close').click();
      const paths = ${JSON.stringify([...new Set(artifacts.flatMap(({icon, alternate_icons = []}) => [icon, ...alternate_icons]))])};
      await Promise.all(paths.map(path => { const image = new Image(); image.src = path; return image.decode(); }));
      return {thermalCount, details, images:images.length, checked:paths.length};
    })()`);
    assert.equal(guide.thermalCount, artifacts.filter(item=>item.anomaly_type==='Thermal').length);
    assert.equal(guide.images, 2);
    assert.equal(guide.checked, 63);
    for (const value of ['Mama’s Beads', 'Healing speed', 'Radiation emitted', 'Thermal']) assert.ok(guide.details.includes(value));
    assert.deepEqual(errors,[]);
    assert.deepEqual(missing,[]);
    console.log(`${url}: Applications launcher, AHS field tints and recovery dialog, Echo Detector, loot categories and species, Item Viewer and artifact guide, Encyclopedia (${factions.length} faction patches), desktop and mobile shell, zero console errors or local 404s`);
  }
  invalidLoot=true;
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  for(let i=0;i<100;i++){if(await evaluate("document.getElementById('loot-source-status')?.textContent.includes('offline fallback')"))break;await new Promise(r=>setTimeout(r,50));}
  assert.ok(await evaluate("document.getElementById('loot-source-status').textContent.includes('offline fallback')"));
  assert.equal(await evaluate("document.getElementById('item-data-warning').hidden"), false);
  assert.equal(await evaluate("document.getElementById('loot-type').options.length"),3);
  const unassignedPatch=await evaluate(`(async()=>{
    document.getElementById('tab-encyclopedia').click();
    const category=document.getElementById('encyclopedia-category');
    for(let i=0;i<100&&!category.options.length;i++)await new Promise(r=>setTimeout(r,20));
    category.value='Factions'; category.dispatchEvent(new Event('change'));
    const patch=document.querySelector('.encyclopedia-patch');
    return !patch.querySelector('img') && !patch.querySelector('.encyclopedia-photo-fallback').hidden;
  })()`);
  assert.equal(unassignedPatch,true);
  assert.deepEqual(errors,[]);
  console.log('Invalid JSON schema: full bundled fallback active, zero console errors');

  const customUrl='https://radio.invalid/test';
  const requested=[];
  // Supply playable WAV bytes at the real HTTPS request URLs without depending on station uptime.
  const wav=Buffer.alloc(44+8000*36,128);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
  wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
  ws.addEventListener('message',async event=>{
    const {method,params}=JSON.parse(event.data);
    if(method!=='Fetch.requestPaused')return;
    const {url,headers}=params.request;
    if(url.startsWith('https://w.soundcloud.com/player/')){
      await call('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:200,
        responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from('<!doctype html>').toString('base64')});
      return;
    }
    requested.push(url);
    const resource=[customUrl,brokenStream].includes(url) ? Buffer.from('invalid audio') : wav;
    const range=Object.entries(headers).find(([name])=>name.toLowerCase()==='range')?.[1];
    const [,from,to]=range?.match(/^bytes=(\d+)-(\d*)$/) || [];
    const start=Number(from ?? 0);
    const end=Math.min(Number(to || resource.length-1),resource.length-1);
    const body=resource.subarray(start,end+1);
    const responseHeaders=[
      {name:'Content-Type',value:'audio/wav'},
      {name:'Accept-Ranges',value:'bytes'},
      {name:'Content-Length',value:String(body.length)}
    ];
    if(from!==undefined)responseHeaders.push({name:'Content-Range',value:`bytes ${start}-${end}/${resource.length}`});
    await call('Fetch.fulfillRequest',{
      requestId:params.requestId,responseCode:from===undefined?200:206,responseHeaders,
      body:body.toString('base64')
    });
  });
  await call('Fetch.enable',{patterns:[...streams.map(station=>station.url),customUrl,brokenStream,'https://w.soundcloud.com/player/*'].map(urlPattern=>({urlPattern}))});
  const stationCount=`document.querySelector('#radio-station')?.length`;
  const radioStatus=`document.querySelector('#radio-status').textContent`;
  const meterActive=`document.querySelector('#radio').hasAttribute('data-radio-meter')`;
  const measureReception=`document.querySelector('.radio-reception').getBoundingClientRect().toJSON()`;
  const selectStation=id=>evaluate(`(()=>{
    const selector=document.querySelector('#radio-station');
    selector.value=${JSON.stringify(id)};
    selector.dispatchEvent(new Event('change',{bubbles:true}));
  })()`,true);
  const press=control=>evaluate(`document.getElementById('radio-${control}').click()`,true);
  const disabled=control=>evaluate(`document.getElementById('radio-${control}').disabled`);
  const measureRadio=`(()=>{
    const rects=['.device','nav','.radio-tuner','.radio-feed','#radio-player-slot','.radio-transport','.radio-layout']
      .map(selector=>document.querySelector(selector).getBoundingClientRect().toJSON());
    return {rects,x:scrollX,y:scrollY,outer:document.documentElement.scrollHeight>innerHeight ||
      document.documentElement.clientWidth!==innerWidth};
  })()`;
  await waitFor(`${stationCount}===${presets.length}`);
  await waitFor("document.getElementById('pda-boot').hidden");
  await evaluate(`(()=>{
    const NativeAudio=window.Audio;
    window.Audio=function(){return window.testRadioMedia=new NativeAudio();};
    document.querySelector('#tab-radio').click();
    document.querySelector('#sfx-toggle').click();
  })()`);
  await call('Emulation.setDeviceMetricsOverride',{width:1240,height:820,deviceScaleFactor:1,mobile:false});
  const radioBaseline=await evaluate(measureRadio);
  assert.ok(radioBaseline.rects[3].left>=radioBaseline.rects[2].right);
  assert.ok(radioBaseline.rects[5].top>=radioBaseline.rects[3].bottom);
  assert.equal(radioBaseline.outer,false);
  await selectStation(streams[0].id);
  const receptionBaseline=await evaluate(measureReception);
  assert.equal(await evaluate(meterActive),false);
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR' && testRadioMedia.currentTime>0`);
  assert.equal(await evaluate(meterActive),true);
  assert.deepEqual(await evaluate(measureReception),receptionBaseline);
  await evaluate('testRadioMedia.muted = true');
  await waitFor(`!(${meterActive})`);
  assert.equal(await evaluate(radioStatus),'ON AIR');
  await evaluate('testRadioMedia.muted = false');
  await waitFor(meterActive);
  await waitFor("!document.querySelector('#radio-forward').disabled");
  await press('forward');
  await waitFor('testRadioMedia.currentTime>=10 && !testRadioMedia.seeking');
  await press('back');
  await waitFor('testRadioMedia.currentTime<2 && !testRadioMedia.seeking');
  assert.ok(await disabled('previous') && await disabled('next'));
  await press('stop');
  await waitFor('testRadioMedia.paused && testRadioMedia.currentTime===0');
  assert.equal(await evaluate(meterActive),false);
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR'`);
  await selectStation(streams[1].id);
  await waitFor(`${radioStatus}==='ON AIR' && testRadioMedia.currentTime>0`);
  assert.deepEqual([...new Set(requested)],streams.slice(0,2).map(station=>station.url));
  await evaluate(`(()=>{
    window.youtubeCalls=[];
    window.YT={Player:class {
      constructor(id,options) {
        this.options=options;
        this.time=24;
        this.index=-1;
        window.testYouTube=this;
        const frame=document.createElement('iframe');
        frame.id=id;
        document.getElementById(id).replaceWith(frame);
        setTimeout(()=>options.events.onReady({target:this}),0);
      }
      setVolume(value){youtubeCalls.push(['volume',value]);}
      isMuted(){return this.muted;}
      state(value){this.stateValue=value;this.options.events.onStateChange({data:value});}
      getPlayerState(){return this.stateValue;}
      playVideo(){youtubeCalls.push(['play',this.options.videoId]);this.state(1);}
      cueVideoById(){this.time=0;this.state(5);}
      loadPlaylist({list,index=0}){this.list=list;this.index=index;this.playVideo();}
      cuePlaylist({list,index=0}){this.list=list;this.index=index;this.time=0;this.state(5);}
      getPlaylist(){return this.list ? ['video-one','video-two'] : undefined;}
      getPlaylistIndex(){return this.index;}
      previousVideo(){this.index--;this.playVideo();}
      nextVideo(){this.index++;this.playVideo();}
      playVideoAt(index){this.index=index;this.time=0;this.state(3);}
      fail(code){this.options.events.onError({target:this,data:code});}
      getCurrentTime(){return this.time;}
      getDuration(){return 90;}
      seekTo(time){this.time=time;youtubeCalls.push(['seek',time]);}
      stopVideo(){youtubeCalls.push(['stop']);this.state(0);}
      destroy(){document.querySelector('#radio-player')?.remove();}
    }};
  })()`);
  await press('stop');
  await selectStation('zone-campfire');
  await waitFor('window.testYouTube && document.querySelector("#radio-player")');
  assert.equal(await evaluate(radioStatus),'STANDBY');
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR' && youtubeCalls.some(call=>call[0]==='play')`);
  assert.equal(await evaluate(meterActive),true);
  await evaluate('testYouTube.muted = true');
  await waitFor(`!(${meterActive})`);
  await evaluate('testYouTube.muted = false');
  await waitFor(meterActive);
  const feed=await evaluate(`(()=>{
    const r=document.querySelector('#radio-player').getBoundingClientRect();
    return {width:r.width,height:r.height, audioPaused:testRadioMedia.paused};
  })()`);
  assert.ok(feed.width>=200 && feed.height>=200 && feed.audioPaused);
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  assert.ok(await evaluate(`(() => {
    const bars = [...document.querySelectorAll('.radio-signal i')];
    return bars.length === 5 && bars.every(bar => getComputedStyle(bar).animationPlayState === 'running') &&
      new Set(bars.map(bar => getComputedStyle(bar).animationDelay)).size === 5;
  })()`));
  const crt = await evaluate(`(() => {
    const player = document.querySelector('#radio-player');
    const overlay = document.querySelector('.radio-crt');
    const bounds = player.getBoundingClientRect();
    const roll = overlay.getAnimations({subtree:true}).find(animation => animation.animationName === 'radio-crt-roll');
    const start = getComputedStyle(overlay, '::before').transform;
    roll.currentTime += 300;
    return {
      rolling: start !== 'none' && start !== getComputedStyle(overlay, '::before').transform,
      tearing: getComputedStyle(overlay, '::after').animationName === 'radio-crt-tear',
      passesInput: [null, '::before', '::after'].every(pseudo => getComputedStyle(overlay, pseudo).pointerEvents === 'none') &&
        document.elementFromPoint(bounds.left + bounds.width / 2, bounds.bottom - 12) === player
    };
  })()`);
  assert.deepEqual(crt, {rolling:true, tearing:true, passesInput:true});
  await press('interference');
  assert.ok(await evaluate(`document.querySelector('#radio-interference').getAttribute('aria-checked') === 'false' &&
    getComputedStyle(document.querySelector('.radio-crt')).display === 'none'`));
  assert.equal(await evaluate(radioStatus),'ON AIR');
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await press('interference');
  assert.ok(await evaluate(`document.querySelector('#radio-interference').getAttribute('aria-checked') === 'true' &&
    getComputedStyle(document.querySelector('.radio-crt')).display !== 'none'`));
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.radio-signal i')).animationName"),'none');
  assert.ok(await evaluate(`(() => {
    const overlay = document.querySelector('.radio-crt');
    return getComputedStyle(overlay).display !== 'none' && ['::before', '::after'].every(pseudo =>
      getComputedStyle(overlay, pseudo).display === 'none');
  })()`));
  await call('Emulation.setEmulatedMedia',{features:[]});
  await press('back');
  assert.equal(await evaluate('testYouTube.time'),14);
  await press('forward');
  assert.equal(await evaluate('testYouTube.time'),24);
  await evaluate('testYouTube.state(2)');
  assert.equal(await evaluate(radioStatus),'PAUSED');
  assert.equal(await evaluate(meterActive),false);
  await press('play');
  assert.equal(await evaluate('testYouTube.time'),24);
  await press('stop');
  assert.equal(await evaluate('testYouTube.time'),0);
  assert.equal(await evaluate(radioStatus),'STANDBY');
  assert.ok(await disabled('back') && await disabled('forward'));
  await press('play');
  await selectStation('test-playlist');
  await waitFor("testYouTube.list==='PLtest' && !document.querySelector('#radio-next').disabled");
  assert.ok(await disabled('previous'));
  await press('next');
  assert.equal(await evaluate('testYouTube.index'),1);
  assert.ok(await disabled('next'));
  await press('previous');
  assert.equal(await evaluate('testYouTube.index'),0);
  const skipToast="document.querySelector('#toast.visible')?.textContent.includes('Skipping unavailable track')";
  const noPlayableTracks="document.querySelector('#radio-feed-message').textContent.startsWith('No playable tracks')";
  await evaluate('testYouTube.fail(101)');
  assert.equal(await evaluate('testYouTube.index'),1);
  assert.equal(await evaluate(skipToast),true);
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  assert.ok(await evaluate("JSON.parse(localStorage.getItem('stalkerweb.radio.progress.v1.standard')).stations['test-playlist'].playlistIndex === 1"));
  await evaluate('testYouTube.time=1; testYouTube.state(1)');
  assert.equal(await evaluate(radioStatus),'ON AIR');
  await evaluate('testYouTube.fail(100)');
  assert.equal(await evaluate('testYouTube.index'),0);
  await evaluate('testYouTube.fail(150)');
  await waitFor(`${radioStatus}==='SIGNAL LOST' && ${noPlayableTracks}`);
  await waitFor(`!(${skipToast})`);
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await selectStation('test-live');
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR'`);
  for(const control of ['back','forward','previous','next']) assert.ok(await disabled(control));
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:false});
  const mobileBaseline=await evaluate(measureRadio);
  const playerRect=mobileBaseline.rects[4];
  const transportRect=mobileBaseline.rects[5];
  assert.ok(playerRect.width>=200 && playerRect.height>=200);
  assert.ok(transportRect.top>=playerRect.bottom,
    JSON.stringify({playerRect,transportRect,layout:mobileBaseline.rects[6]}));
  assert.ok(await evaluate(`(()=>{
    const layout=document.querySelector('.radio-layout');
    const transport=document.querySelector('.radio-transport');
    const bounds=layout.getBoundingClientRect();
    layout.scrollTop=Math.max(0,transport.getBoundingClientRect().bottom-bounds.bottom);
    const controls=transport.getBoundingClientRect();
    layout.scrollTop=0;
    return controls.top>=bounds.top && controls.bottom<=bounds.bottom+1;
  })()`),'Mobile radio controls are reachable within the scrollable panel');
  assert.ok(await evaluate(`(() => {
    const layout = document.querySelector('.radio-layout');
    const reception = document.querySelector('.radio-reception');
    const bounds = layout.getBoundingClientRect();
    layout.scrollTop = layout.scrollHeight;
    const meter = reception.getBoundingClientRect();
    const tuner = document.querySelector('.radio-tuner .panel-body').getBoundingClientRect();
    layout.scrollTop = 0;
    return meter.top >= Math.max(bounds.top, tuner.top) && meter.bottom <= Math.min(bounds.bottom, tuner.bottom);
  })()`),'Mobile status and signal bars are reachable within the scrollable panel');
  assert.equal(mobileBaseline.outer,false);
  await evaluate(`window.changelogCalls = [];
    const originalFetch = window.fetch;
    window.fetch = (...args) => {
      if (!String(args[0]).endsWith('CHANGELOG.md')) return originalFetch(...args);
      changelogCalls.push(args[0]);
      return Promise.resolve(args[0].startsWith('../')
        ? new Response(null, {status:404}) : new Response(${JSON.stringify(changelog)}));
    };`);
  await evaluate("document.getElementById('about-button').click()");
  await waitFor("document.querySelector('#changelog ul')");
  assert.deepEqual(await evaluate('changelogCalls'),['../CHANGELOG.md','https://raw.githubusercontent.com/JAReyes86/stalker-web/main/CHANGELOG.md']);
  assert.ok(await evaluate("document.querySelector('#about-dialog').getBoundingClientRect().width < innerWidth"));
  assert.deepEqual(await evaluate(measureRadio),mobileBaseline);
  await evaluate("document.getElementById('about-close').click()");
  await selectStation('zone-campfire');
  await waitFor(`${radioStatus}==='ON AIR'`);
  assert.deepEqual(await evaluate(measureRadio),mobileBaseline);
  await evaluate("document.getElementById('tab-dice').click();document.getElementById('tab-radio').click()");
  assert.deepEqual(await evaluate(measureRadio),mobileBaseline);
  await call('Emulation.setDeviceMetricsOverride',{width:1240,height:820,deviceScaleFactor:1,mobile:false});
  await selectStation(streams[1].id);
  await waitFor(`${radioStatus}==='ON AIR' && testRadioMedia.currentTime>0`);
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  assert.ok(await evaluate("youtubeCalls.some(call=>call[0]==='stop')"));
  await evaluate(`(()=>{
    const volume=document.querySelector('#radio-volume');
    volume.value='20';volume.dispatchEvent(new Event('input'));
    testRadioMedia.pause();
  })()`);
  assert.equal(await evaluate('testRadioMedia.volume'),0.2);
  await evaluate("document.querySelectorAll('#radio-volume-segments .radio-volume-segment')[6].click()");
  assert.equal(await evaluate('testRadioMedia.volume'),0.7);
  await evaluate("document.getElementById('radio-volume-down').click()");
  assert.equal(await evaluate('testRadioMedia.volume'),0.6);
  await waitFor(`${radioStatus}==='PAUSED'`);
  assert.equal(await evaluate(meterActive),false);
  await evaluate(`(()=>{
    Object.defineProperty(testRadioMedia,'paused',{value:false});
    testRadioMedia.dispatchEvent(new Event('stalled'));
  })()`);
  await waitFor(`${radioStatus}==='SIGNAL LOST'`);
  assert.equal(await evaluate(meterActive),false);

  await selectStation('test-direct-list');
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR' && ${skipToast}`);
  assert.equal(await evaluate('testRadioMedia.src'),streams[0].url);
  await evaluate("document.getElementById('radio-loop').click(); document.getElementById('radio-loop').click(); window.previousRadioMedia = testRadioMedia; testRadioMedia.dispatchEvent(new Event('ended'))");
  assert.equal(await evaluate("document.getElementById('radio-loop').getAttribute('aria-label')"),'Loop current track');
  assert.equal(await evaluate('testRadioMedia !== previousRadioMedia'),true);
  assert.equal(await evaluate('testRadioMedia.src'),streams[0].url);
  await evaluate("document.getElementById('radio-loop').click(); document.getElementById('radio-shuffle').click()");
  assert.equal(await evaluate("document.getElementById('radio-shuffle').getAttribute('aria-pressed')"),'true');
  await evaluate("document.getElementById('radio-shuffle').click()");
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await evaluate(`(() => {
    const events = Object.fromEntries(['READY','PLAY','PAUSE','PLAY_PROGRESS','FINISH','ERROR'].map(name => [name, name]));
    const handlers = {};
    const sounds = [{title:'First sound'},{title:'Second sound'}];
    const widget = window.testSoundCloud = {
      index: 0,
      skips: [],
      bind(event, handler) { handlers[event] = handler; },
      emit(event, data) { handlers[event]?.(data); },
      getSounds(callback) { callback(sounds); },
      getCurrentSoundIndex(callback) { callback(this.index); },
      getCurrentSound(callback) { callback(sounds[this.index]); },
      getDuration(callback) { callback(30000); },
      setVolume() {},
      play() { this.emit('PLAY'); },
      pause() { this.emit('PAUSE'); },
      skip(index) { this.index = index; this.skips.push(index); }
    };
    window.SC = {Widget: Object.assign(() => widget, {Events: events})};
  })()`);
  await selectStation('test-soundcloud');
  await waitFor("document.querySelector('#radio-player')?.src.includes('soundcloud.com')");
  await evaluate("testSoundCloud.emit('READY')");
  await waitFor(`${radioStatus}==='ON AIR'`);
  await evaluate("testSoundCloud.emit('ERROR')");
  assert.deepEqual(await evaluate("testSoundCloud.skips"),[1]);
  assert.equal(await evaluate(skipToast),true);
  await evaluate("testSoundCloud.emit('ERROR')");
  await waitFor(`${radioStatus}==='SIGNAL LOST' && ${noPlayableTracks}`);
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await selectStation('dead-frequency');
  await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR'`);
  assert.equal(await evaluate(meterActive),false);
  for(const control of ['back','forward','previous','next']) assert.ok(await disabled(control));
  assert.deepEqual(await evaluate(measureRadio),radioBaseline);
  await press('stop');
  assert.equal(await evaluate(radioStatus),'STANDBY');
  await press('play');
  await waitFor(`${radioStatus}==='ON AIR'`);
  assert.equal(await evaluate("document.querySelector('#sfx-toggle').textContent"),'SFX OFF');
  await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});

  const geometry=await evaluate(`(()=>{
    const measure=()=>[...document.querySelectorAll('.device, nav')].map(el=>el.getBoundingClientRect().toJSON());
    const before=measure();
    document.querySelector('#radio-add').click();
    return {before,after:measure(),x:scrollX,y:scrollY};
  })()`);
  assert.deepEqual(geometry.after,geometry.before);
  assert.equal(geometry.x,0);assert.equal(geometry.y,0);
  const saveStation=url=>evaluate(`(()=>{
    document.querySelector('#radio-custom-name').value='Test Signal';
    const input=document.querySelector('#radio-custom-url');
    input.value=${JSON.stringify(url)};input.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#radio-form').requestSubmit();
    return document.querySelector('#radio-dialog').open;
  })()`,true);
  assert.equal(await saveStation('http://radio.invalid/test'),true);
  assert.equal(await saveStation(customUrl),false);
  await waitFor(`${radioStatus}==='SIGNAL LOST'`);
  assert.ok(requested.includes(customUrl));
  assert.equal(await evaluate("document.querySelectorAll('#radio-custom-grid button').length"), 1);
  const savedId=await evaluate("document.querySelector('#radio-station').value");
  assert.match(await evaluate("document.querySelector('#radio-status').parentElement.textContent"), /SAVED LOCALLY/);
  await loginGm();
  assert.equal(await evaluate("document.querySelectorAll('#radio-custom-grid button').length"), 0);
  await evaluate("document.querySelector('#radio-add').click()");
  assert.equal(await saveStation(customUrl), false);
  assert.equal(await evaluate("document.querySelectorAll('#radio-custom-grid button').length"), 1);
  await evaluate("document.getElementById('gm-login-open').click()");
  assert.equal(await evaluate("document.querySelectorAll('#radio-custom-grid button').length"), 1);
  assert.equal(await evaluate("document.querySelector('#radio-station').value"), savedId);
  await loginGm();
  assert.equal(await evaluate("document.querySelectorAll('#radio-custom-grid button').length"), 1);
  await evaluate("document.getElementById('gm-login-open').click()");
  const reloadWithStationCount = async count => {
    const previousPage = await evaluate('performance.timeOrigin');
    const loaded=new Promise(resolve=>{
      function onMessage(event) {
        if (JSON.parse(event.data).method!=='Page.loadEventFired') return;
        ws.removeEventListener('message',onMessage);
        resolve();
      }
      ws.addEventListener('message',onMessage);
    });
    await call('Page.reload');
    await loaded;
    await waitFor(`performance.timeOrigin !== ${previousPage} && ${stationCount}===${count}`);
  };
  await reloadWithStationCount(presets.length+1);
  await evaluate("document.querySelector('#tab-radio').click()");
  await selectStation(savedId);
  assert.match(await evaluate("document.querySelector('#radio-name').textContent"),/Test Signal/);
  await evaluate("document.querySelector('#radio-remove').click()");
  await reloadWithStationCount(presets.length);
  await evaluate(`(() => {
    localStorage.setItem('stalkerweb.npcs.v1', JSON.stringify([{id:'legacy-renegade',name:'Legacy contact',faction:'renegade',note:'Old note',rank:'Veteran'}]));
    const saved=JSON.parse(localStorage.getItem('stalkerweb.traders.v1')); saved.barkeep.defaults.renegade_scientific_outfit=2; saved.barkeep.stock.renegade_scientific_outfit=1;
    localStorage.setItem('stalkerweb.traders.v1',JSON.stringify(saved));
  })()`);
  await reloadWithStationCount(presets.length);
  await waitFor("document.getElementById('pinned-npcs')?.textContent.includes('Legacy contact')");
  const legacy=await evaluate(`(() => {
    document.getElementById('tab-roster').click();
    const pins=JSON.parse(localStorage.getItem('stalkerweb.npcs.v1'));
    const traders=JSON.parse(localStorage.getItem('stalkerweb.traders.v1'));
    return {pin:pins[0],display:document.getElementById('pinned-npcs').textContent, stock:traders.barkeep.stock.renegade_scientific_outfit};
  })()`);
  assert.equal(legacy.pin.faction,'renegade'); assert.match(legacy.display,/Legacy contact/); assert.equal(legacy.stock,1);
  assert.deepEqual(errors,[]);
  console.log('PDA bezel and radio: constant PWR glow, system info and changelog, bounded skips and toast, stable desktop/mobile layout, zero console errors');
}finally{
  clearTimeout(deadline);ws?.close();chrome.kill();server.close();
  await new Promise(r=>setTimeout(r,500));
  assert.ok(resolve(profile).startsWith(resolve(tmpdir())+'\\')||resolve(profile).startsWith(resolve(tmpdir())+'/'));
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{});
}


