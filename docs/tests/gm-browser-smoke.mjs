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
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`try {
    if (!localStorage.getItem('stalkerweb.gm-registry.v1')) {
      const legacy = name => ({username:name,salt:'0'.repeat(32),hash:'0'.repeat(64)});
      localStorage.setItem('stalkerweb.gm-registry.v1',JSON.stringify([legacy('Primary'),legacy('mArX'),legacy('Custom GM')]));
    }
  } catch {}`});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  for (const url of [`http://127.0.0.1:${server.address().port}/`,pathToFileURL(join(root,'index.html')).href]) {
    await call('Page.navigate',{url});
    await waitFor("document.getElementById('loot-type')?.options.length === 3");
    await waitFor("document.getElementById('pda-boot').hidden");
    await evaluate(`(() => {
      const original = window.fetch; window.testTrader = {revision:0, traders:{barkeep:{defaults:{bread:3},stock:{bread:3}}}, posts:[]};
      window.fetch = async (url,options={}) => {
        if (!String(url).startsWith('https://stalkerbot-trader-proxy.janandreireyes86.workers.dev/')) return original(url,options);
        if (window.testTrader.offline) throw Error('offline');
        if (String(url).endsWith('/auth/verify')) { const name=['Kiri','Marx','Kriz','Nero','Panzer','Zep','Vader','Mich','Roach'].find(v=>v.toLowerCase()===options.headers['X-GM-User'].toLowerCase()); return options.headers['X-GM-Key'] === 'test-shared-key' && name ? Response.json({ok:true,role:'Gamemaster',username:name}) : Response.json({error:'Unauthorized'},{status:401}); }
        if (String(url).endsWith('/snapshot/latest')) return Response.json({traders:window.testTrader.traders,revision:window.testTrader.revision,updated_at:'2026-12-09T00:00:00Z'});
        if (String(url).endsWith('/snapshot')) { const body=JSON.parse(options.body); window.testTrader.posts.push(body); if (body.revision !== window.testTrader.revision) return Response.json({error:'Conflict'},{status:409}); window.testTrader.traders=body.traders; window.testTrader.revision++; return Response.json({traders:body.traders,revision:window.testTrader.revision}); }
      };
    })()`);
    const migrated = await evaluate("JSON.parse(localStorage.getItem('stalkerweb.gm-registry.v1')).map(entry=>entry.username)");
    assert.ok(migrated.includes('Custom GM') && migrated.includes('Primary') && migrated.includes('mArX'));
    for (const name of ['Kiri','Kriz','Nero','Panzer','Zep','Vader','Mich','Roach']) assert.ok(migrated.includes(name),name);
    assert.equal(migrated.filter(name=>name.toLowerCase()==='marx').length,1);
    let standard = await evaluate(`(() => { const g=id=>document.getElementById(id); g('tab-loot').click(); g('tab-settings').click(); g('settings-tab-economy').click(); return {loot:g('tab-loot').hidden,dice:g('tab-dice').hidden,roster:g('tab-roster').hidden,lootPanel:g('loot').hidden,economy:g('settings-economy').hidden,gm:g('gm-loot-settings').hidden}; })()`);
    assert.deepEqual(standard,{loot:true,dice:true,roster:false,lootPanel:true,economy:true,gm:true});
    await evaluate(`(() => {const g=id=>document.getElementById(id);g('gm-login-open').click();g('gm-login-name').value='nobody';g('gm-login-form').requestSubmit();})()`);
    assert.equal(await evaluate("document.getElementById('gm-password-step').hidden"),true);
    await evaluate(`(() => {const g=id=>document.getElementById(id);g('gm-login-name').value='mArX';g('gm-login-form').requestSubmit();})()`);
    assert.equal(await evaluate("document.getElementById('gm-password-step').hidden"),false);
    await evaluate(`(() => {const g=id=>document.getElementById(id);g('gm-login-password').value='wrong';g('gm-login-form').requestSubmit();})()`);
    await waitFor("document.getElementById('gm-login-status').textContent.includes('not accepted')");
    await evaluate(`(() => {const g=id=>document.getElementById(id);g('gm-login-password').value='test-shared-key';g('gm-login-form').requestSubmit();})()`);
    await waitFor("document.getElementById('gm-login-open').textContent.startsWith('GAMEMASTER')");
    assert.equal(await evaluate("document.getElementById('tab-loot').hidden"),false);
    await waitFor("document.getElementById('trader-sync-status').textContent.includes('loaded')");
    await evaluate(`(() => { document.getElementById('tab-dice').click(); document.getElementById('barkeep-app').click(); })()`);
    await waitFor("document.querySelector('[data-item-id=bread] .barkeep-count')?.textContent.includes('3 in stock')");
    await evaluate("document.querySelector('[data-item-id=bread] [aria-label=\"Increase stock of Bread\"]').click()");
    await waitFor("window.testTrader.posts.length === 1");
    assert.equal(await evaluate("window.testTrader.posts[0].revision"),0);
    assert.equal(await evaluate("window.testTrader.posts[0].traders.barkeep.stock.bread"),4);
    await waitFor("document.getElementById('trader-sync-status').textContent.includes('synced')");
    await evaluate("window.testTrader.revision++");
    await evaluate("document.querySelector('[data-item-id=bread] [aria-label=\"Increase stock of Bread\"]').click()");
    await waitFor("document.getElementById('trader-sync-status').textContent.includes('conflict')");
    assert.equal(await evaluate("document.querySelector('[data-item-id=bread] .barkeep-count').textContent"),'5 in stock');


    await evaluate(`(() => {const g=id=>document.getElementById(id);g('tab-settings').click();g('settings-tab-gm').click();g('gm-new-name').value='Test GM';g('gm-new-password').value='test-password';g('gm-add-form').requestSubmit();})()`);
    await waitFor("document.getElementById('gm-list').textContent.includes('Test GM')");
    await evaluate("[...document.querySelectorAll('#gm-list .gm-row')].find(x=>x.textContent.includes('Test GM')).querySelector('button:last-child').click()");
    assert.equal(await evaluate("document.getElementById('gm-list').textContent.includes('Test GM')"),false);
    await evaluate("document.getElementById('gm-login-open').click()");
    assert.equal(await evaluate("document.getElementById('tab-loot').hidden"),true);
    for (const name of ['Kiri','Nero','Panzer','Zep','Vader','Mich','Roach']) {
      await evaluate(`(() => { const g=id=>document.getElementById(id); g('gm-login-open').click(); g('gm-login-name').value=${JSON.stringify(name)}; g('gm-login-form').requestSubmit(); })()`);
      assert.equal(await evaluate("document.getElementById('gm-password-step').hidden"),false,name);
      await evaluate(`(() => {const g=id=>document.getElementById(id); g('gm-login-password').value='test-shared-key'; g('gm-login-form').requestSubmit();})()`);
      await waitFor("document.getElementById('gm-login-open').textContent.startsWith('GAMEMASTER')");
      await evaluate("document.getElementById('gm-login-open').click()");
    }
    await evaluate(`(() => {window.testTrader.offline = true; const g=id=>document.getElementById(id); g('gm-login-open').click(); g('gm-login-name').value='Marx'; g('gm-login-form').requestSubmit(); g('gm-login-password').value='test-shared-key'; g('gm-login-form').requestSubmit();})()`);
    await waitFor("document.getElementById('gm-login-status').textContent.includes('unavailable')");
    assert.equal(await evaluate("document.getElementById('tab-loot').hidden"),true);
    await evaluate(`(() => { window.testTrader.offline=false; const g=id=>document.getElementById(id); g('gm-login-cancel').click(); g('gm-login-open').click(); g('gm-login-name').value='Marx'; g('gm-login-form').requestSubmit(); g('gm-login-password').value='test-shared-key'; g('gm-login-form').requestSubmit(); })()`);
    await waitFor("document.getElementById('gm-login-open').textContent.startsWith('GAMEMASTER')");
    await evaluate(`(() => {const g=id=>document.getElementById(id); g('tab-settings').click(); g('settings-tab-gm').click(); [...document.querySelectorAll('#gm-list .gm-row')].find(row=>row.querySelector('strong').textContent==='Nero').querySelector('button:last-child').click();})()`);
    await call('Page.reload');
    await waitFor("document.getElementById('loot-type')?.options.length === 3");
    const afterReload = await evaluate("JSON.parse(localStorage.getItem('stalkerweb.gm-registry.v1')).map(entry=>entry.username)");
    assert.ok(!afterReload.includes('Nero') && afterReload.includes('Custom GM'));

  }
  assert.deepEqual(errors,[]);
  console.log('GM login and local role controls passed (served and file).');
} finally {
  clearTimeout(deadline); ws?.close(); chrome.kill(); server.close();
  await new Promise(r=>setTimeout(r,500));
  assert.ok(resolve(profile).startsWith(resolve(tmpdir())+'\\')||resolve(profile).startsWith(resolve(tmpdir())+'/'));
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{});
}
