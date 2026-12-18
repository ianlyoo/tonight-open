'use strict';
const {randomBytes} = require('node:crypto');
const assert = require('node:assert/strict');
const {setTimeout:pause} = require('node:timers/promises');

let endpoint;
const poll = 400;
const concurrent = (n,fn) => Promise.all(Array.from({length:n},(_,i)=>fn(i)));
function client(invite) {
  const key = invite || randomBytes(16).toString('hex');
  let state;
  return async (action,at) => {
    const headers = {[invite ? 'X-Scene-Guest' : 'X-Scene-View']:key};
    const options = {headers, signal:AbortSignal.timeout(8000)};
    if (action) {
      options.method = 'POST';
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({action,at,round:state.round,phase:state.phase});
    }
    const result = await fetch(endpoint,options);
    assert.equal(result.status,200,action || 'read');
    state = await result.json();
    return state;
  };
}

async function isolation() {
  const visitors = Array.from({length:40},()=>client());
  const all = fn => Promise.all(visitors.map(fn));
  const fresh = await all(v=>v());
  let collisions = visitors.length - new Set(fresh.map(s=>s.invite)).size;
  const expected = fresh.map(()=>({round:1,phase:'regular',count:0,listed:false,mine:false}));
  let checks = 0;
  async function check() {
    await all(async(v,i)=>{
      const actual = await v();
      checks++;
      if (Object.keys(expected[i]).some(k=>actual[k] !== expected[i][k])) collisions++;
    });
  }
  await check();
  // Each visitor gets a different six-bit pattern. At least one round
  // separates every possible pair of visitors.
  for (let bit=1; bit<40; bit*=2) {
    await all(async(v,i)=>{
      if (i & bit) {
        await v('request');
        Object.assign(expected[i],{count:1,mine:true});
      }
    });
    await check();
    await all(async(v,i)=>{
      if (i & bit) {
        await v('extend');
        Object.assign(expected[i],{phase:'extended',listed:true});
      } else {
        await v('reset');
        expected[i].round++;
      }
    });
    await check();
    await all(async(v,i)=>{
      await v('reset');
      expected[i] = {round:expected[i].round+1,phase:'regular',count:0,listed:false,mine:false};
    });
  }
  await check();
  console.log('visitors=40 checks='+checks+' collisions='+collisions);
  assert.equal(collisions,0);
}

async function pairing() {
  const pairs = await concurrent(20,async()=>{
    const shop = client(), {invite} = await shop();
    assert.match(invite,/^[a-f0-9]{32}$/);
    const guest = client(invite);
    assert.equal((await guest()).invite,undefined);
    return {shop,guest};
  });
  const timings = {};
  async function measure(action,phase,listed) {
    const values = await Promise.all(pairs.map(async({shop,guest})=>{
      const start = performance.now();
      const sender = action === 'request' ? guest : shop;
      const receiver = action === 'request' ? shop : guest;
      const sent = await sender(action);
      assert.equal(sent.phase,phase);
      // Include a full guest polling interval even if the write takes time.
      await pause(poll);
      const seen = await receiver();
      const elapsed = performance.now()-start;
      assert.equal(seen.phase,phase);
      assert.equal(seen.listed,listed);
      assert.equal(seen.round,sent.round);
      if (action==='request') assert.equal(seen.count,1);
      return elapsed;
    }));
    (timings[action] ??= []).push(...values);
  }
  await measure('request','regular',false);
  await measure('extend','extended',true);
  await measure('withdraw','withdrawn',false);
  await measure('reset','regular',false);
  await measure('extend','extended',true);
  await measure('soldout','soldout',false);
  console.log('pairs=20 poll_ms='+poll);
  for (const [action,ms] of Object.entries(timings)) {
    console.log(action+' n='+ms.length+' max_ms='+Math.ceil(Math.max(...ms)));
  }
  assert.ok(Math.max(...Object.values(timings).flat())<=2000,'pair latency exceeds 2 s');
}

async function cutoff() {
  const shop = client(), initial = await shop();
  const guest = client(initial.invite);
  const values = s => [s.start,s.arrival,s.cutoff,s.closing,s.late,s.listed];
  assert.deepEqual(values(await guest()),['22:55','23:03','23:00','23:30',3,false]);
  await shop('extend');
  assert.deepEqual(values(await guest()),['22:55','23:03','00:00','00:30',-57,true]);
  const routes = [];
  for (const at of ['23:52','23:53','23:52']) {
    await guest('depart',at);
    const s = await shop();
    assert.equal(s.start,at);
    assert.equal(s.cutoff,'00:00');
    assert.equal(s.phase,'extended');
    routes.push(s.listed);
  }
  await shop('soldout');
  const end = await guest();
  assert.equal(end.extended,true);
  assert.equal(end.cutoff,'00:00');
  routes.push(end.listed);
  console.log('late_min=3 spare_min=57 routes='+routes.map(Number).join(',')+' extended='+end.extended);
  assert.deepEqual(routes,[true,false,true,false]);
}

async function main() {
  if (!process.argv[2]) throw Error('Usage: node gate.cjs <base-url>');
  endpoint = new URL('state',process.argv[2].replace(/\/?$/, '/'));
  await isolation();
  await pairing();
  await cutoff();
  console.log('PASS');
}
main().catch(error=>{
  console.error('FAIL',error.message);
  process.exitCode=1;
});
