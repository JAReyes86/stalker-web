import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../../worker/trader-kv-worker.mjs';
const origin = 'https://jareyes86.github.io';
const headers = {'Origin':origin,'X-GM-Key':'secret','X-GM-Username':'marx','Content-Type':'application/json'};
const entries = new Map();
const env = {GM_UPLOAD_KEY:'secret', TRADER_KV:{get:async k => entries.has(k) ? JSON.parse(entries.get(k)) : null, put:async(k,v)=>entries.set(k,v)}};
const request = (path,init={}) => worker.fetch(new Request('https://worker.test'+path,{headers,...init}),env);
test('server verifies username and shared key before reading or writing',async()=>{
  assert.equal((await request('/auth/verify',{method:'POST'})).status,200);
  assert.equal((await request('/auth/verify',{method:'POST',headers:{...headers,'X-GM-Username':'intruder'}})).status,401);
  assert.equal((await request('/snapshot/latest',{headers:{...headers,'X-GM-Key':'wrong'}})).status,401);
  assert.equal((await request('/snapshot/latest')).status,404);
  const body = {traders:{barkeep:{defaults:{bread:3},stock:{bread:2}}}};
  const result = await request('/snapshot',{method:'POST',body:JSON.stringify(body)});
  assert.equal(result.status,200); assert.equal((await result.json()).updated_by,'Marx');
  const read = await request('/snapshot/latest'); assert.deepEqual((await read.json()).traders,body.traders);
  assert.equal((await request('/snapshot',{method:'POST',body:'{}'})).status,400);
});
test('CORS limits browser origins',async()=>{
  assert.equal((await request('/snapshot/latest',{headers:{...headers,Origin:'https://attacker.example'}})).status,403);
  assert.equal((await request('/snapshot/latest',{method:'OPTIONS',headers:{Origin:'http://localhost:8000'}})).status,204);
});
