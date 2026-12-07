import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/snapshot-worker.mjs';
const env = {GITHUB_TOKEN:'private', GM_UPLOAD_KEY:'secret', GITHUB_REPO:'owner/repo', GITHUB_BRANCH:'snapshots', ALLOWED_ORIGIN:'https://example.test'};
const request = (method, body, key='secret') => new Request('https://worker.test/snapshot',{method,headers:{Origin:env.ALLOWED_ORIGIN,...(body && {'Content-Type':'application/json','X-GM-Key':key})},...(body && {body:JSON.stringify(body)})});
test('snapshot worker checks origin and requires a separate GM upload key', async () => {
  assert.equal((await worker.fetch(new Request('https://worker.test/snapshot',{headers:{Origin:'https://attacker.test'}}),env)).status,403);
  const response = await worker.fetch(request('POST',{filename:'x'},'wrong'),env);
  assert.equal(response.status,401);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),env.ALLOWED_ORIGIN);
});
test('snapshot worker creates immutable snapshot and latest pointer, then reads it', async () => {
  const previous = globalThis.fetch, files = new Map();
  globalThis.fetch = async (url, options={}) => {
    const path = new URL(url).pathname.split('/contents/')[1];
    if (options.method === 'PUT') {
      const payload=JSON.parse(options.body); files.set(path,{content:payload.content,sha:`sha-${files.size}`});
      return Response.json({ok:true},{status:201});
    }
    return files.has(path) ? Response.json(files.get(path)) : new Response(null,{status:404});
  };
  try {
    const filename='trader_stock_gm_12-07-26_1200.json';
    const snapshot={signature:{format:'stalkerweb.trader-stock.v1',exported_at:'2026-12-07T04:00:00Z',exported_by:'gm'},traders:{barkeep:{name:'Кириленко',defaults:{},stock:{}}}};
    assert.equal((await worker.fetch(request('GET'),env)).status,404);
    assert.equal((await worker.fetch(request('POST',{filename,snapshot}),env)).status,201);
    assert.equal((await worker.fetch(request('POST',{filename,snapshot}),env)).status,409);
    const result=await (await worker.fetch(request('GET'),env)).json();
    assert.deepEqual(result,{filename,snapshot});
    const older={...snapshot,signature:{...snapshot.signature,exported_at:'2026-12-06T04:00:00Z'}};
    const oldName='trader_stock_gm_12-06-26_1200.json';
    assert.equal((await worker.fetch(request('POST',{filename:oldName,snapshot:older}),env)).status,201);
    assert.equal((await (await worker.fetch(request('GET'),env)).json()).filename, filename);
  } finally { globalThis.fetch=previous; }
});
