// Cloudflare Worker. Set GITHUB_TOKEN and GM_UPLOAD_KEY as Worker secrets;
// GITHUB_REPO, GITHUB_BRANCH, and ALLOWED_ORIGIN are non-secret variables.
const pathPrefix = 'snapshots/trader-stock/';
const namePattern = /^trader_stock_[a-z0-9_]+_\d{2}-\d{2}-\d{2}_\d{4}\.json$/;
const json = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
async function github(env, path, init = {}) {
  const base = `https://api.github.com/repos/${env.GITHUB_REPO}/contents/${path}`;
  const url = init.method === 'PUT' ? base : `${base}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`;
  return fetch(url, {...init, headers:{Authorization:`Bearer ${env.GITHUB_TOKEN}`, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28', 'User-Agent':'stalkerweb-snapshot-worker', ...init.headers}});
}
async function content(env, path) {
  const response = await github(env, path);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Repository read failed');
  const data = await response.json();
  return {sha:data.sha, text:atob(data.content.replace(/\s/g, ''))};
}
function encodeUtf8(value) {
  const bytes = new TextEncoder().encode(value);
  let text = ''; for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
async function put(env, path, text, sha) {
  const response = await github(env, path, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({message:'Update trader snapshot', branch:env.GITHUB_BRANCH, content:encodeUtf8(text), ...(sha && {sha})})});
  if (!response.ok) { const error = new Error(response.status === 409 || response.status === 422 ? 'Repository conflict; retry the export' : 'Repository write failed'); error.conflict = response.status === 409 || response.status === 422; throw error; }
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!env.ALLOWED_ORIGIN || origin !== env.ALLOWED_ORIGIN) return json({error:'Origin not allowed'},403);
    const cors = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-GM-Key','Vary':'Origin'};
    const respond = response => { for (const [key,value] of Object.entries(cors)) response.headers.set(key,value); return response; };
    if (request.method === 'OPTIONS') return respond(new Response(null,{status:204}));
    if (!env.GITHUB_TOKEN || !env.GM_UPLOAD_KEY || !/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPO || '') || !env.GITHUB_BRANCH) return respond(json({error:'Worker is not configured'},503));
    try {
      const url = new URL(request.url);
      if (url.pathname !== '/snapshot') return respond(json({error:'Not found'},404));
      if (request.method === 'GET') {
        const pointer = await content(env, pathPrefix + 'latest.json');
        if (!pointer) return respond(json({error:'No snapshot exists yet'},404));
        const latest = JSON.parse(pointer.text);
        if (!namePattern.test(latest.filename)) throw new Error('Invalid snapshot pointer');
        const snapshot = await content(env, pathPrefix + latest.filename);
        if (!snapshot) throw new Error('Snapshot file is missing');
        return respond(json({filename:latest.filename, snapshot:JSON.parse(new TextDecoder().decode(Uint8Array.from(snapshot.text, c => c.charCodeAt(0))))}));
      }
      if (request.method !== 'POST') return respond(json({error:'Method not allowed'},405));
      const key = request.headers.get('X-GM-Key') || '';
      const encoder = new TextEncoder();
      const secret = await crypto.subtle.importKey('raw',encoder.encode(env.GM_UPLOAD_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
      const a = new Uint8Array(await crypto.subtle.sign('HMAC',secret,encoder.encode(key)));
      const b = new Uint8Array(await crypto.subtle.sign('HMAC',secret,encoder.encode(env.GM_UPLOAD_KEY)));
      let difference = 0; for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
      if (difference) return respond(json({error:'Unauthorized'},401));
      if (Number(request.headers.get('Content-Length')) > 1048576) return respond(json({error:'Snapshot too large'},413));
      const raw = await request.text(); if (raw.length > 1048576) return respond(json({error:'Snapshot too large'},413));
      const data = JSON.parse(raw), {filename,snapshot} = data;
      if (!namePattern.test(filename || '') || !snapshot?.traders?.barkeep || snapshot.signature?.format !== 'stalkerweb.trader-stock.v1' || !Number.isFinite(Date.parse(snapshot.signature.exported_at))) return respond(json({error:'Invalid snapshot'},400));
      if (await content(env,pathPrefix + filename)) return respond(json({error:'A snapshot with this filename already exists'},409));
      await put(env,pathPrefix + filename,JSON.stringify(snapshot,null,2)+'\n');
      let updated = false;
      for (let attempt = 0; attempt < 3 && !updated; attempt++) {
        const current = await content(env,pathPrefix + 'latest.json');
        if (current && Date.parse(JSON.parse(current.text).exported_at) >= Date.parse(snapshot.signature.exported_at)) { updated = true; break; }
        try { await put(env,pathPrefix + 'latest.json',JSON.stringify({filename,exported_at:snapshot.signature.exported_at},null,2)+'\n',current?.sha); updated = true; }
        catch (error) { if (!error.conflict || attempt === 2) throw error; }
      }
      return respond(json({filename, exported_at:snapshot.signature.exported_at},201));
    } catch (error) { return respond(json({error:error instanceof SyntaxError ? 'Invalid JSON' : error.message},502)); }
  }
};
