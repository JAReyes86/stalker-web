// Candidate KV-backed service; this file is not deployed by the site build.
// The shared key grants all listed users equal access; usernames are attribution,
// not independently authenticated identities. KV does not provide atomic writes.
const MAX_BYTES = 1024 * 1024;
const userList = env => (env.GM_USERNAMES || 'Primary,Marx,Kriz').split(',').map(v => v.trim()).filter(Boolean);
const matchUser = (env, name) => userList(env).find(v => v.toLowerCase() === String(name || '').trim().toLowerCase());
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
function allowedOrigin(origin) {
  if (origin === 'https://jareyes86.github.io') return true;
  try { const u = new URL(origin); return u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname); }
  catch { return false; }
}
async function validKey(input, expected) {
  if (!input || !expected) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(expected), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const a = new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(input)));
  const b = new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(expected)));
  let diff = 0; for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff === 0;
}
function validTraders(traders) {
  if (!traders || typeof traders !== 'object' || Array.isArray(traders) || !Object.hasOwn(traders,'barkeep')) return false;
  const entries = Object.entries(traders);
  if (entries.length > 1000) return false;
  const counts = map => map && typeof map === 'object' && !Array.isArray(map) && Object.entries(map).length <= 10000 && Object.entries(map).every(([id,n]) => id.length > 0 && id.length <= 200 && Number.isSafeInteger(n) && n >= 0 && n <= 999999);
  return entries.every(([id,record]) => id.length > 0 && id.length <= 200 && record && counts(record.defaults) && counts(record.stock));
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!origin || !allowedOrigin(origin)) return json({error:'Origin not allowed'},403);
    const cors = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-GM-Key, X-GM-Username','Vary':'Origin'};
    const respond = r => { for (const [k,v] of Object.entries(cors)) r.headers.set(k,v); return r; };
    if (request.method === 'OPTIONS') return respond(new Response(null,{status:204}));
    if (!env.TRADER_KV || !env.GM_UPLOAD_KEY) return respond(json({error:'Service not configured'},503));
    const url = new URL(request.url);
    if (!['/auth/verify','/snapshot/latest','/snapshot'].includes(url.pathname)) return respond(json({error:'Not found'},404));
    if ((url.pathname === '/snapshot/latest' && request.method !== 'GET') || (url.pathname !== '/snapshot/latest' && request.method !== 'POST')) return respond(json({error:'Method not allowed'},405));
    const username = matchUser(env, request.headers.get('X-GM-Username'));
    if (!username || !await validKey(request.headers.get('X-GM-Key'),env.GM_UPLOAD_KEY)) return respond(json({error:'Unauthorized'},401));
    if (url.pathname === '/auth/verify') return respond(json({username,role:'Gamemaster'}));
    if (url.pathname === '/snapshot/latest') {
      const latest = await env.TRADER_KV.get('latest', 'json');
      return respond(latest ? json(latest) : json({error:'No snapshot exists yet'},404));
    }
    if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return respond(json({error:'Snapshot too large'},413));
    let body;
    try { const text = await request.text(); if (new TextEncoder().encode(text).length > MAX_BYTES) return respond(json({error:'Snapshot too large'},413)); body = JSON.parse(text); }
    catch { return respond(json({error:'Invalid JSON'},400)); }
    if (!validTraders(body?.traders)) return respond(json({error:'Invalid trader snapshot'},400));
    const snapshot = {traders:body.traders, revision:crypto.randomUUID(), updated_at:new Date().toISOString(), updated_by:username};
    await env.TRADER_KV.put('latest', JSON.stringify(snapshot));
    return respond(json(snapshot));
  }
};
