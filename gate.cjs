'use strict';
const {randomBytes} = require('node:crypto');
const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const {setTimeout:pause} = require('node:timers/promises');

let endpoint;
const poll = 400;
const concurrent = (n,fn) => Promise.all(Array.from({length:n},(_,i)=>fn(i)));
function client(invite) {
  const key = invite || randomBytes(16).toString('hex');
  let state;
  return async (action,fields) => {
    const headers = {[invite ? 'X-Scene-Guest' : 'X-Scene-View']:key};
    const options = {headers, signal:AbortSignal.timeout(8000)};
    if (action) {
      options.method = 'POST';
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify({action,...fields,round:state.round,phase:state.phase});
    }
    const result = await fetch(endpoint,options);
    assert.equal(result.status,200,action || 'read');
    state = await result.json();
    return state;
  };
}

const signup = async (visit,role) => {
  assert.equal((await visit()).role,null);
  return visit('signup',{role});
};
const basket = i => [{id:'noodles',qty:1+i%8},{id:'pork',qty:1+Math.floor(i/8)}];
const total = (i,discount=false) => (discount?8000:10000)*(1+i%8)+14400*(1+Math.floor(i/8));
const stock = soldOut => ({id:'dumplings',soldOut});
function snapshot(s) {
  return {role:s.role,round:s.round,phase:s.phase,listed:s.listed,
    nearby:Object.values(s.nearby).map(shop=>[shop.store,shop.arrival,shop.listed]),
    menu:s.menu.map(item=>[item.id,item.soldOut,item.salePct,item.price]),
    order:s.order && {status:s.order.status,total:s.order.total,items:s.order.items.map(({id,qty})=>({id,qty}))}};
}
async function isolation() {
  const visitors = Array.from({length:40},()=>client());
  const all = fn => Promise.all(visitors.map(fn));
  const role = i => i%2 ? 'guest' : 'owner';
  const fresh = await all((v,i)=>signup(v,role(i)));
  let collisions = visitors.length - new Set(fresh.map(s=>s.invite)).size;
  const clean = (i,round) => ({role:role(i),round,phase:'regular',listed:false,order:null,
    nearby:[['밤결만두','22:59',true],['한잠식당','22:58',false]],
    menu:[['noodles',false,0,10000],['pork',false,20,14400],['dumplings',false,0,8000]]});
  const expected = fresh.map((_,i)=>clean(i,1));
  let checks = 0;
  async function check() {
    await all(async(v,i)=>{
      const actual = await v();
      checks++;
      if (actual.invite !== fresh[i].invite || !isDeepStrictEqual(snapshot(actual),expected[i])) collisions++;
    });
  }
  await check();
  // Across six rounds every pair differs in at least one menu and order.
  for (let bit=1; bit<40; bit*=2) {
    await all(async(v,i)=>{
      if (i & bit) {
        await v('stock',stock(true));
        await v('sale',{id:'noodles',salePct:20});
        expected[i].menu[0]=['noodles',false,20,8000];
        await v('preorder',{items:basket(i)});
        expected[i].menu[2][1]=true;
        expected[i].order={status:'sent',total:total(i,true),items:basket(i)};
      }
    });
    await check();
    await all(async(v,i)=>{
      if (i & bit) {
        const accept = i%3 !== 0;
        await v(accept ? 'extend' : 'decline');
        expected[i].phase=accept ? 'extended' : 'declined';
        expected[i].listed=accept;
        expected[i].order.status=accept ? 'confirmed' : 'cancelled';
      } else {
        await v('reset');
        expected[i].round++;
      }
    });
    await check();
    await all(async(v,i)=>{
      await v('reset');
      expected[i]=clean(i,expected[i].round+1);
    });
  }
  await check();
  console.log('visitors=40 checks='+checks+' collisions='+collisions+' fields=role,invite,round,phase,listed,nearby,menu,sale,price,items,total,status');
  assert.equal(collisions,0);
}

async function pairing() {
  const pairs = await concurrent(20,async()=>{
    const shop = client(), {invite} = await signup(shop,'owner');
    assert.match(invite,/^[a-f0-9]{32}$/);
    const guest = client(invite);
    const s = await guest();
    assert.equal(s.invite,undefined);
    assert.equal(s.role,'guest');
    return {shop,guest};
  });
  const timings = {};
  let discounted=false;
  async function measure(action,phase,status,stockOut=false) {
    const values = await Promise.all(pairs.map(async({shop,guest},i)=>{
      const start = performance.now();
      const [sender,receiver] = action==='preorder' ? [guest,shop] : [shop,guest];
      const fields = action==='preorder' ? {items:basket(i)} : action==='stock' ? stock(stockOut) :
        action==='sale' ? {id:'noodles',salePct:discounted?20:0} : action==='hours' ? {until:150} : {};
      const sent = await sender(action,fields);
      assert.equal(sent.phase,phase);
      // Include one full polling interval after the write.
      await pause(poll);
      const seen = await receiver();
      const elapsed = performance.now()-start;
      assert.equal(seen.phase,phase);
      assert.equal(seen.listed,phase==='extended');
      assert.equal(seen.round,sent.round);
      if (action==='hours') assert.deepEqual([seen.cutoff,seen.closing,seen.late],['00:30','01:00',-87]);
      assert.deepEqual(seen.menu,sent.menu);
      assert.deepEqual(seen.nearby,sent.nearby);
      assert.equal(seen.menu[2].soldOut,stockOut);
      assert.equal(seen.menu[0].salePct,discounted?20:0);
      assert.equal(seen.menu[0].price,discounted?8000:10000);
      assert.equal(seen.menu[1].price,14400);
      assert.deepEqual(seen.order,sent.order);
      const order = status ? {items:basket(i),total:total(i,discounted),status} : null;
      assert.deepEqual(snapshot(seen).order,order);
      return elapsed;
    }));
    const label = action==='extend' && status==='confirmed' ? 'confirm' : action;
    (timings[label] ??= []).push(...values);
  }
  discounted=true;
  await measure('sale','regular',null);
  await measure('stock','regular',null,true);
  await measure('stock','regular',null);
  await measure('preorder','regular','sent');
  await measure('extend','extended','confirmed');
  await measure('hours','extended','confirmed');
  await measure('withdraw','withdrawn','cancelled');
  discounted=false;
  await measure('reset','regular',null);
  await measure('preorder','regular','sent');
  await measure('decline','declined','cancelled');
  await measure('reset','regular',null);
  discounted=true;
  await measure('sale','regular',null);
  discounted=false;
  await measure('sale','regular',null);
  await measure('extend','extended',null);
  await measure('soldout','soldout',null,true);
  console.log('pairs=20 poll_ms='+poll);
  for (const [action,ms] of Object.entries(timings)) {
    console.log(action+' n='+ms.length+' max_ms='+Math.ceil(Math.max(...ms)));
  }
  assert.ok(Math.max(...timings.stock)<=1000,'menu sync exceeds 1 s');
  assert.ok(Math.max(...timings.hours)<=1000,'cutoff sync exceeds 1 s');
  assert.ok(Math.max(...Object.values(timings).flat())<=2000,'pair latency exceeds 2 s');
}

async function cutoff() {
  const shop = client(), initial = await signup(shop,'owner');
  const guest = client(initial.invite);
  const values = s => [s.start,s.arrival,s.cutoff,s.closing,s.late,s.listed];
  assert.deepEqual(values(await guest()),['22:55','23:03','23:00','23:30',3,false]);
  assert.equal((await guest('preorder',{items:basket(0)})).order.total,24400);
  await shop('extend');
  assert.deepEqual(values(await guest()),['22:55','23:03','00:00','00:30',-57,true]);
  const routes = [];
  for (const at of ['23:52','23:53','23:52']) {
    await guest('depart',{at});
    const s = await shop();
    assert.equal(s.start,at);
    assert.equal(s.cutoff,'00:00');
    assert.equal(s.phase,'extended');
    assert.equal(s.order.status,'confirmed');
    assert.deepEqual(snapshot(s).nearby,at==='23:53' ?
      [['밤결만두','23:57',true],['한잠식당','23:56',false]] :
      [['밤결만두','23:56',true],['한잠식당','23:55',false]]);
    routes.push(s.listed);
  }
  await shop('soldout');
  const end = await guest();
  assert.equal(end.extended,true);
  assert.equal(end.cutoff,'00:00');
  assert.equal(end.order.status,'cancelled');
  assert.ok(end.menu.every(i=>i.soldOut));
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
