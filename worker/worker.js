// Cloudflare Worker: public HTTPS entry point for the Wispbyte trader API.
// GM_UPLOAD_KEY and optional comma-separated GM_USERNAMES are Worker bindings.
const UPSTREAM = 'http://stalkerbot-api.wispbyte.app:15160/api/traders';
const DEFAULT_NAMES = 'Kiri,Marx,Kriz,Zep,Nero,Panzer,Mich,Vader,Roach';
function originAllowed(origin) {
  if (origin === 'https://jareyes86.github.io') return true;
  try { const u = new URL(origin); return u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname); } catch { return false; }
}
function findUser(env, value) {
  return (env.GM_USERNAMES || DEFAULT_NAMES).split(',').map(s => s.trim()).find(s => s && s.toLowerCase() === String(value || '').trim().toLowerCase());
}
async function keyMatches(supplied, expected) {
  if (!supplied || !expected) return false;
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', bytes.encode(expected), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const a = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes.encode(supplied)));
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes.encode(expected)));
  let diff = 0; for (let i=0;i<a.length;i++) diff |= a[i]^b[i]; return diff === 0;
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && !originAllowed(origin)) return Response.json({error:'Origin not allowed'},{status:403});
    const cors = {...(origin ? {'Access-Control-Allow-Origin':origin} : {}),'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-GM-Key, X-GM-User','Cache-Control':'no-store','Vary':'Origin'};
    const result = (body,status=200) => Response.json(body,{status,headers:cors});
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
    const path = new URL(request.url).pathname;
    if (!['/auth/verify','/snapshot','/snapshot/latest','/'].includes(path)) return result({error:'Not found'},404);
    if (path === '/auth/verify') {
      if (request.method !== 'POST') return result({error:'Method not allowed'},405);
      if (!env.GM_UPLOAD_KEY) return result({error:'Service not configured'},503);
      const username = findUser(env,request.headers.get('X-GM-User'));
      if (!username || !await keyMatches(request.headers.get('X-GM-Key'),env.GM_UPLOAD_KEY)) return result({error:'Unauthorized'},401);
      return result({ok:true,role:'Gamemaster',username});
    }
    if (!((path === '/snapshot/latest' && request.method === 'GET') || (['/snapshot','/'].includes(path) && ['GET','POST'].includes(request.method)))) return result({error:'Method not allowed'},405);
    if (request.method === 'POST') {
      if (!env.GM_UPLOAD_KEY) return result({error:'Service not configured'},503);
      const claimedUser = request.headers.get('X-GM-User');
      if ((claimedUser && !findUser(env,claimedUser)) || !await keyMatches(request.headers.get('X-GM-Key'),env.GM_UPLOAD_KEY)) return result({error:'Unauthorized'},401);
    }
    const headers = new Headers();
    for (const name of ['Content-Type','X-GM-Key','X-GM-User']) { const value=request.headers.get(name); if (value) headers.set(name,value); }
    try {
      const response = await fetch(UPSTREAM,{method:request.method,headers,...(request.method === 'POST' ? {body:request.body,duplex:'half'} : {})});
      const type = response.headers.get('Content-Type'); if (type) cors['Content-Type']=type;
      return new Response(response.body,{status:response.status,headers:cors});
    } catch { return result({error:'Trader upstream unavailable'},502); }
  }
};
