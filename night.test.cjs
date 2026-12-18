'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createNight,timing,validInput} = require('./night.cjs');
const rooms = require('./rooms.cjs');
const server = require('./server.cjs');

const dinner = [{id:'noodles',qty:1},{id:'pork',qty:1}];
const action = (s,action,fields={}) => ({phase:s.phase,round:s.round,action,...fields});
function setup() {
  const view = createNight();
  const send = (name,fields,qr=false) => view(qr,action(view(qr),name,fields));
  send('signup',{role:'owner'});
  return {view,send};
}
test('23:03 vs 23:00 and next midnight 00:00, including exact order cutoffs',()=>{
  assert.deepEqual(timing(1380),{arrival:'23:03',cutoff:'23:00',late:3,inTime:false});
  assert.deepEqual(timing(1440),{arrival:'23:03',cutoff:'00:00',late:-57,inTime:true});
  for (const t of [1380,1440]) {
    assert.equal(timing(t,t).inTime,true);
    assert.equal(timing(t,t+1).inTime,false);
  }
});
test('the map has one pre-order shop and two nearby shops with independent hours',()=>{
  const {view,send} = setup();
  const s = view(true);
  const hours = shop => [shop.store,shop.walk,shop.arrival,shop.cutoff,shop.closing,shop.listed];
  assert.deepEqual([s,...Object.values(s.nearby)].map(hours),[
    ['달틈면옥',8,'23:03','23:00','23:30',false],
    ['밤결만두',4,'22:59','01:00','01:30',true],
    ['한잠식당',3,'22:58','21:30','22:00',false]
  ]);
  const extended = send('extend');
  assert.equal(extended.listed,true);
  assert.deepEqual(extended.nearby,s.nearby);
  const late = send('depart',{at:'23:53'},true);
  assert.deepEqual(hours(late.nearby.bamgyeol),['밤결만두',4,'23:57','01:00','01:30',true]);
  assert.deepEqual(hours(late.nearby.hanjam),['한잠식당',3,'23:56','21:30','22:00',false]);
  assert.equal(late.listed,false);
});
test('pin selection stays local to the viewer, including while a paired order is pending',()=>{
  const {visit} = rooms();
  const signup = key => visit(key,false,action(visit(key,false),'signup',{role:'owner'}));
  const a = signup('a'), b = signup('b');
  const guest = visit(a.invite,true,action(a,'preorder',{items:dinner}));
  const owner = visit('a',false);
  assert.equal(owner.order.status,'sent');
  for (const shop of ['bamgyeol','hanjam']) {
    const select = action(guest,'select',{shop});
    assert.equal(validInput(select),false);
    assert.deepEqual(visit(a.invite,true,select),guest);
    assert.deepEqual(visit('a',false,select),owner);
    assert.deepEqual(visit('b',false),b);
  }
  const accepted = visit('a',false,action(owner,'extend'));
  assert.equal(accepted.order.status,'confirmed');
  assert.deepEqual(visit(a.invite,true).nearby,guest.nearby);
  assert.deepEqual(visit('b',false),b);
});
test('a visitor chooses their role once, independently of the guest link',()=>{
  for (const role of ['guest','owner']) {
    const {visit} = rooms();
    const first = visit('a',false);
    assert.equal(first.role,null);
    assert.equal(first.invite,undefined);
    assert.deepEqual(visit('a',false,action(first,'extend')),first);
    const signed = visit('a',false,action(first,'signup',{role}));
    assert.equal(signed.role,role);
    assert.equal(signed.name,role === 'guest' ? '손님' : '달틈면옥 사장님');
    const other = role === 'guest' ? 'owner' : 'guest';
    assert.deepEqual(visit('a',false,action(signed,'signup',{role:other})),signed);
    assert.equal(visit(signed.invite,true).role,'guest');
    assert.equal(visit('a',false,action(signed,'reset')).role,role);
  }
});
test('one basket per pair, priced from the menu and confirmed only by the shop',()=>{
  const {view,send} = setup();
  const s = send('preorder',{items:[{id:'noodles',qty:1,name:'기타',price:1},dinner[1]],total:0},true);
  assert.deepEqual(s.order,{items:[{id:'noodles',name:'시그니처 국수',price:10000,qty:1},
    {id:'pork',name:'수육 한 접시',price:18000,qty:1}],total:28000,status:'sent'});
  for (let i=0; i<50; i++) assert.deepEqual(send('preorder',{items:[{id:'dumplings',qty:3}]}).order,s.order);
  assert.equal(view(false).revision,s.revision);
  assert.equal(s.listed,false);
  assert.deepEqual(send('extend',{},true),s);
  const accepted = send('extend');
  assert.deepEqual(accepted.order,{...s.order,status:'confirmed'});
  assert.equal(view(true).order.status,'confirmed');
  assert.equal(view(true).listed,true);
  assert.equal(view(true).late,-57);
  assert.deepEqual(send('preorder',{items:dinner},true).order,accepted.order);
});
test('empty, unknown, repeated, out-of-range and fractional quantities never reach the shop',()=>{
  const {view,send} = setup();
  for (const items of [null,[],[null],{},[dinner[0],dinner[0]],[{id:'missing',qty:1}],
    ...[0,-1,'1',1.5,100,NaN].map(qty=>[{id:'noodles',qty}])]) {
    assert.equal(validInput(action(view(false),'preorder',{items})),false);
    assert.equal(send('preorder',{items},true).order,null);
  }
  assert.equal(send('preorder',{items:[{id:'pork',qty:2},{id:'dumplings',qty:3}]}).order.total,60000);
});
test('decline cancels the whole order and rejects stale decisions and old orders after replay',()=>{
  const {view,send}=setup();
  const sent = send('preorder',{items:dinner},true);
  send('decline');
  assert.equal(view(true).order.status,'cancelled');
  assert.equal(view(true).listed,false);
  assert.equal(view(false,action(sent,'extend')).phase,'declined');
  send('reset');
  assert.equal(view(true,action(sent,'preorder',{items:dinner})).order,null);
  assert.equal(view(false).phase,'regular');
});
test('sold out dishes cannot enter a basket, even during a stock change',()=>{
  const {view,send} = setup();
  const stale=view(true);
  send('stock',{id:'pork',soldOut:true});
  assert.deepEqual(view(true).menu.map(i=>i.soldOut),[false,true,false]);
  assert.equal(view(true,action(stale,'preorder',{items:dinner})).order,null);
  send('stock',{id:'pork',soldOut:false});
  assert.equal(send('preorder',{items:dinner},true).order.total,28000);
  send('stock',{id:'dumplings',soldOut:true});
  assert.equal(view(true).order.status,'sent');
  send('stock',{id:'pork',soldOut:true});
  assert.equal(view(true).order.status,'cancelled');
  assert.equal(send('preorder',{items:[dinner[0]]},true).order.total,10000);
  send('extend');
  send('stock',{id:'noodles',soldOut:true});
  assert.equal(view(true).order.status,'confirmed');
  assert.equal(view(true).order.total,10000);
});
test('extension never revives a cancelled order',()=>{
  const {send} = setup();
  send('preorder',{items:dinner},true);
  send('stock',{id:'noodles',soldOut:true});
  assert.equal(send('extend').order.status,'cancelled');
});
test('manual extension is possible without any pre-orders',()=>{
  const {send}=setup();
  const s=send('extend');
  assert.equal(s.order,null);
  assert.equal(s.listed,true);
  assert.equal(s.cutoff,'00:00');
});
for (const end of ['withdraw','soldout']) test(end+' removes the listing and closes orders for both screens',()=>{
  const {view,send}=setup();
  send('preorder',{items:dinner},true);
  send('extend');
  send(end);
  for (const guest of [true,false]) {
    const s=view(guest);
    assert.equal(s.listed,false);
    assert.equal(s.order.status,'cancelled');
    assert.equal(s.cutoff,end==='soldout'?'00:00':'23:00');
    if (end==='soldout') assert(s.menu.every(i=>i.soldOut));
  }
  const reset=send('reset');
  assert(reset.menu.every(i=>!i.soldOut));
  assert.equal(reset.order,null);
});
test('only the paired guest shares menu and order, without the shop key',()=>{
  const {visit}=rooms();
  const signup = key => visit(key,false,action(visit(key,false),'signup',{role:'owner'}));
  const a=signup('a'), b=signup('b');
  assert.equal(a.paired,false);
  const guest=visit(a.invite,true);
  assert.equal(visit('a',false).paired,true);
  assert.equal(guest.invite,undefined);
  assert.equal(visit('a',true),null);
  visit('a',false,action(a,'stock',{id:'dumplings',soldOut:true}));
  visit(a.invite,true,action(guest,'preorder',{items:dinner}));
  assert.equal(visit('a',false).order.total,28000);
  assert.deepEqual(visit('b',false),b);
  visit('b',false,action(b,'reset'));
  assert.equal(visit(a.invite,true).order.total,28000);
});
test('idle expiry and capacity both invalidate old invites, active pairs survive',()=>{
  let time=0;
  const {visit,expire}=rooms(()=>time,2,100);
  const signup = key => visit(key,false,action(visit(key,false),'signup',{role:'owner'}));
  const a=signup('a'), b=signup('b');
  time=50;
  visit(a.invite,true);
  visit('c',false);
  assert.equal(visit(b.invite,true),null);
  time=110;
  assert.deepEqual(visit('a',false),{...a,paired:true});
  time=210;
  expire();
  assert.equal(visit(a.invite,true),null);
  assert.equal(visit('a',false,action(a,'extend')),null);
  assert.notEqual(signup('a').invite,a.invite);
});
test('walking across midnight changes eligibility without cancelling the extension',()=>{
  const {view,send}=setup();
  assert.equal(view(true).closing,'23:30');
  send('preorder',{items:dinner},true);
  send('extend');
  for (const [at,arrival,late,listed] of [
    ['23:52','00:00',0,true],['23:53','00:01',1,false],['23:52','00:00',0,true]
  ]) {
    const s=send('depart',{at},true);
    assert.deepEqual([s.arrival,s.late,s.listed],[arrival,late,listed]);
    assert.equal(s.phase,'extended');
    assert.equal(s.order.status,'confirmed');
    assert.equal(s.closing,'00:30');
  }
  const stale=view(true);
  const sold=send('soldout');
  assert.equal(sold.extended,true);
  assert.equal(sold.listed,false);
  assert.equal(view(true,action(stale,'depart',{at:'22:55'})).listed,false);
  assert.equal(send('reset').start,'22:55');
});
test('the owner forecast is a static public record, never a sample or a room snapshot',async t=>{
  const app=server();
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const response=await fetch('http://127.0.0.1:'+app.address().port+'/data/forecast.json');
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/^application\/json/);
  const data=await response.json();
  assert.deepEqual(data,require('./data/forecast.json'));
  assert.equal(data.sample,false);
  assert.deepEqual(data.blocks.map(b=>b.id),['21-22','22-24','00-02']);
  for (const b of data.blocks) {
    assert(Number.isInteger(b.forecast) && Number.isInteger(b.last_week));
    if (data.score?.[b.id]?.status==='scored') {
      assert(Number.isInteger(b.actual));
      assert(Number.isFinite(data.score[b.id].error_pct));
    }
  }
  const readme=require('node:fs').readFileSync(require('node:path').join(__dirname,'README.md'),'utf8');
  assert(readme.includes(data.source));
});
test('QR guests cannot control the shop or sign up, invalid orders are rejected at the HTTP boundary',async t=>{
  const app=server();
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const url='http://127.0.0.1:'+app.address().port+'/state';
  const shop={'X-Scene-View':require('node:crypto').randomBytes(16).toString('hex')};
  const send=(headers,data)=>fetch(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const first=await (await fetch(url,{headers:shop})).json();
  const signed=await (await send(shop,action(first,'signup',{role:'owner'}))).json();
  const qr={'X-Scene-Guest':signed.invite};
  for (const name of ['extend','withdraw','soldout','reset','decline','stock','signup']) {
    assert.equal((await send(qr,action(signed,name,{id:'pork',soldOut:true,role:'owner'}))).status,403);
  }
  assert.equal((await send(qr,action(signed,'preorder',{items:[]}))).status,400);
  assert.equal((await send(shop,action(signed,'stock',{id:'pork',soldOut:'yes'}))).status,400);
  assert.equal((await send(qr,action(signed,'preorder',{items:dinner}))).status,200);
  assert.equal((await (await fetch(url,{headers:shop})).json()).order.total,28000);
});
