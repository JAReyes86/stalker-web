import test from 'node:test';
import assert from 'node:assert/strict';
import {generateTaskboard, resolveArtifactMelting, taskboardTemplates} from '../engine.js';
const a={id:'a',name:'First',series:'F1',anomaly_type:'Thermal'}, b={id:'b',name:'Second',series:'F2',anomaly_type:'Thermal'}, c={id:'c',name:'Other',series:'F2',anomaly_type:'Gas'};
test('melting and recharge enforce family and tier rules', () => {
  assert.deepEqual(resolveArtifactMelting('melt',a,a,b,1,1,2,50),{name:'Second',durability:50,description:'Melted'});
  assert.equal(resolveArtifactMelting('recharge',b,a,null,2,1,3,80).durability,100);
  assert.equal(resolveArtifactMelting('recharge',a,a,null,1,1,2,20).durability,70);
  assert.throws(()=>resolveArtifactMelting('recharge',a,b,null,1,2,3,30),/lower-tier/);
  assert.throws(()=>resolveArtifactMelting('melt',a,a,c,1,1,2,50),/same-family/);
  assert.throws(()=>resolveArtifactMelting('melt',a,a,a,1,1,2,50),/higher tier/);
});
test('taskboard respects scan bounds and allowed factions', () => {
  const offer=generateTaskboard(300,['Duty'],()=>.9999);
  assert.equal(offer.distance,300); assert.equal(offer.faction,'Duty');
  assert.throws(()=>generateTaskboard(301,['Duty']),/radius/);
  const next=generateTaskboard(300,['Duty'],()=>0,offer.category,offer.objective);
  assert.equal(next.category,offer.category); assert.notEqual(next.objective,offer.objective);
});


test('every task category can advance to a different objective', () => {
  for (const previous of taskboardTemplates) {
    const next=generateTaskboard(10,['Duty'],()=>0,previous.category,previous.objective);
    assert.equal(next.category,previous.category); assert.notEqual(next.objective,previous.objective);
  }
});
