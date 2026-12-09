import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/worker.js';
const env = {GM_UPLOAD_KEY:'secret'};
const headers = {Origin:'https://jareyes86.github.io','X-GM-Key':'secret','X-GM-User':'marx','Content-Type':'application/json'};
const request = (path, options={}) => worker.fetch(new Request('https://proxy.test'+path,{headers,...options}),env);
test('validates registered username and upload key',async()=>{
  const success=await request('/auth/verify',{method:'POST'});
  assert.deepEqual(await success.json(),{ok:true,role:'Gamemaster',username:'Marx'});
  assert.equal((await request('/auth/verify',{method:'POST',headers:{...headers,'X-GM-User':'stranger'}})).status,401);
  assert.equal((await request('/auth/verify',{method:'POST',headers:{...headers,'X-GM-Key':'wrong'}})).status,401);
  assert.equal((await request('/snapshot',{method:'POST',headers:{...headers,'X-GM-Key':'wrong'},body:'{}'})).status,401);
});
test('forwards Wispbyte payload and revision conflict without transformation',async()=>{
  const original=globalThis.fetch; let seen;
  globalThis.fetch=async (url, options)=>{seen={url,options};return new Response('{"error":"revision conflict"}',{status:409,headers:{'Content-Type':'application/json'}});};
  try {
    const response=await request('/snapshot',{method:'POST',body:'{"traders":{},"revision":2}'});
    assert.equal(response.status,409); assert.match(seen.url,/\/api\/traders$/);
    assert.equal(seen.options.headers.get('X-GM-Key'),'secret'); assert.equal(seen.options.headers.get('X-GM-User'),'marx');
    assert.equal(await new Response(seen.options.body).text(),'{"traders":{},"revision":2}');
  } finally {globalThis.fetch=original;}
});
test('blocks unsupported browser origins and paths',async()=>{
  assert.equal((await request('/snapshot',{headers:{Origin:'https://bad.example'}})).status,403);
  assert.equal((await request('/unknown')).status,404);
  assert.equal((await request('/snapshot',{method:'OPTIONS',headers:{Origin:'http://localhost:8000'}})).status,204);
});

test('default roster authenticates every active GM and rejects old placeholder',async()=>{
  for (const name of ['Kiri','Marx','Kriz','Nero','Panzer','Zep','Vader','Mich','Roach']) {
    const response = await request('/auth/verify',{method:'POST',headers:{...headers,'X-GM-User':name.toLowerCase()}});
    assert.equal(response.status,200,name);
    assert.equal((await response.json()).username,name);
  }
  assert.equal((await request('/auth/verify',{method:'POST',headers:{...headers,'X-GM-User':'Primary'}})).status,401);
});
