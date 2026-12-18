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
    {id:'pork',name:'수육 한 접시',price:14400,qty:1}],total:24400,status:'sent'});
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
test('sale prices belong to the shop, including its invite, and reset with the round',()=>{
  const {visit}=rooms();
  const start = key => visit(key,false,action(visit(key,false),'signup',{role:'owner'}));
  const a=start('a'), b=start('b');
  assert.deepEqual(a.menu.map(i=>[i.price,i.regularPrice,i.salePct]),
    [[10000,10000,0],[14400,18000,20],[8000,8000,0]]);
  const off=action(a,'sale',{id:'pork',salePct:0});
  assert.equal(visit(a.invite,true,off).menu[1].price,14400);
  const changed=visit('a',false,off);
  assert.equal(changed.menu[1].price,18000);
  assert.deepEqual(visit(a.invite,true).menu,changed.menu);
  assert.deepEqual(visit('b',false),b);
  const reset=visit('a',false,action(changed,'reset'));
  assert.deepEqual(reset.menu,a.menu);
  assert.deepEqual(visit('a',false,off).menu,a.menu);
  assert.equal(validInput(action(a,'sale',{id:'pork',sale:'yes'})),false);
  assert.equal(validInput(action(a,'sale',{id:'fake',salePct:20})),false);
});
test('custom sale percentage reaches both menus and the receipt, including the 0 and 50 limits',()=>{
  const {send,view}=setup();
  for (const salePct of [-1,2.5,51,'10',true,null,undefined]) {
    assert.equal(validInput(action(view(false),'sale',{id:'noodles',salePct})),false);
  }
  for (const salePct of [50,0,10,27,30]) {
    const owner=send('sale',{id:'pork',salePct});
    const visitor=view(true);
    assert.equal(owner.menu[1].salePct,salePct);
    assert.equal(visitor.shops[0].menu[1].salePct,salePct);
    assert.equal(visitor.menu[1].price,180*(100-salePct));
    assert.equal(visitor.shops[0].sale,salePct>0);
  }
  const items=[{menuId:'pork',qty:2,unit:12600}];
  const order=send('preorder',{items},true).orders[0];
  assert.equal(order.total,25200);
  assert.equal(order.discount,10800);
  send('sale',{id:'pork',salePct:0});
  assert.equal(send('extend').confirmedTotal,25200);
});
test('a stale quote cannot submit a higher price, and submitted prices stay fixed',()=>{
  const {view,send}=setup();
  const quoted=[dinner[0],{...dinner[1],unit:14400}];
  send('sale',{id:'pork',salePct:0});
  assert.equal(send('preorder',{items:quoted},true).order,null);
  assert.equal(send('preorder',{items:dinner},true).order.total,28000);
  send('sale',{id:'pork',salePct:20});
  assert.equal(view(true).order.total,28000);
  send('extend');
  assert.equal(view(true).order.items[1].price,18000);
  send('reset');
  send('sale',{id:'noodles',salePct:20});
  send('sale',{id:'dumplings',salePct:20});
  for (const {id} of view(true).menu) send('inventory',{id,stock:99});
  const items=view(true).menu.map(d=>({id:d.id,qty:99,unit:d.price}));
  const order=send('preorder',{items},true).order;
  assert.equal(order.total,(8000+14400+6400)*99);
  send('stock',{id:'noodles',soldOut:true});
  assert.equal(view(true).order.status,'cancelled');
  send('decline');
  const end=view(false);
  assert.deepEqual(send('sale',{id:'dumplings',salePct:0}),end);
});
test('empty, unknown, repeated, out-of-range and fractional quantities never reach the shop',()=>{
  const {view,send} = setup();
  for (const items of [null,[],[null],{},[dinner[0],dinner[0]],[{id:'missing',qty:1}],
    ...[0,-1,'1',1.5,100,NaN].map(qty=>[{id:'noodles',qty}])]) {
    assert.equal(validInput(action(view(false),'preorder',{items})),false);
    assert.equal(send('preorder',{items},true).order,null);
  }
  assert.equal(send('preorder',{items:[{id:'pork',qty:2},{id:'dumplings',qty:3}]}).order.total,52800);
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
  assert.equal(send('preorder',{items:dinner},true).order.total,24400);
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
test('only the owner sets half-hour cutoffs, with closing 30 minutes later',()=>{
  const {view,send}=setup();
  for (const bad of [0,60,119,121,210,'120',null]) {
    assert.equal(validInput(action(view(false),'extend',{until:bad})),false);
  }
  send('extend',{until:90});
  for (const [until,cutoff,closing,at,late] of [
    [90,'23:30','00:00','23:22','23:23'],[120,'00:00','00:30','23:52','23:53'],
    [150,'00:30','01:00','00:22','00:23'],[180,'01:00','01:30','00:52','00:53']
  ]) {
    const s=send('hours',{until});
    assert.deepEqual([s.cutoff,s.closing,s.starts],[cutoff,closing,['22:55',at,late]]);
    assert.equal(send('depart',{at},true).late,0);
    assert.equal(send('depart',{at:late},true).late,1);
    assert.equal(send('hours',{until:90}).until,until);
    assert.equal(send('hours',{until:120},true).until,until);
    send('depart',{at:'22:55'},true);
  }
  assert.equal(view(true).canOrder,false);
  assert.equal(send('hours',{until:90}).cutoff,'23:30');
  assert.equal(send('reset').cutoff,'23:00');
});
test('the guest keeps the chosen departure when a later order moves the cutoff',()=>{
  const {send}=setup();
  send('extend');
  const late=send('depart',{at:'23:53'},true);
  const request=send('preorder',{items:dinner,ticket:late.ticket},true);
  const accepted=send('extend',{until:150,ticket:request.ticket});
  assert.deepEqual(accepted.starts,['22:55','23:53','00:22','00:23']);
  assert.equal(accepted.start,'23:53');
  assert.equal(accepted.late,-29);
  const exact=send('depart',{at:'00:22'},true);
  assert.deepEqual(exact.starts,['22:55','00:22','00:23']);
  assert.equal(exact.late,0);
});
test('repeat requests preserve earlier accepted amounts and cannot be accepted twice',()=>{
  const {view,send}=setup();
  send('preorder',{items:dinner},true);
  const first=send('extend');
  assert.equal(first.confirmedTotal,24400);
  const request=action(first,'preorder',{items:[dinner[0]],ticket:first.ticket});
  const second=view(true,request);
  assert.equal(second.order.status,'sent');
  assert.equal(view(true,request).ticket,second.ticket);
  assert.equal(send('extend',{until:120,ticket:second.ticket}).order.status,'sent');
  const decision=action(second,'decline',{ticket:second.ticket});
  const declined=view(false,decision);
  assert.deepEqual([declined.cutoff,declined.confirmed,declined.confirmedTotal],['00:00',1,24400]);
  const retry=send('preorder',{items:dinner,ticket:declined.ticket},true);
  assert.equal(view(false,decision).order.status,'sent');
  const ok=send('extend',{until:150,ticket:retry.ticket});
  assert.deepEqual([ok.cutoff,ok.confirmed,ok.confirmedTotal],['00:30',2,48800]);
  assert.equal(send('extend',{until:180,ticket:retry.ticket}).cutoff,'00:30');
  assert.equal(send('reset').confirmed,0);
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
  assert.equal(visit('a',false).order.total,24400);
  assert.deepEqual(visit('b',false),b);
  visit('b',false,action(b,'reset'));
  assert.equal(visit(a.invite,true).order.total,24400);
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
      const pair=data.score[b.id].like_for_like;
      assert.equal(pair.block_slots.length,pair.expected_slots);
      assert.deepEqual(pair.block_slots.filter(time=>pair.compared.includes(time)),pair.compared);
      assert.equal(pair.compared.length,pair.slots);
      assert(pair.slots>0 && pair.slots<=data.score[b.id].observed_slots);
      assert(pair.actual>0 && pair.actual<=b.actual);
      const ratio=require('./data/insights.json').tonight_signals.blocks.find(entry=>entry.block===b.id).expected_ratio;
      assert.equal(pair.forecast,Number((pair.last_week*ratio).toFixed(3)));
      assert.equal(pair.error_pct,Number((100*Math.abs(pair.forecast-pair.actual)/pair.actual).toFixed(1)));
    }
  }
  const readme=require('node:fs').readFileSync(require('node:path').join(__dirname,'README.md'),'utf8');
  assert(readme.includes(data.source));
  const history=await fetch(new URL('cliff.json',response.url));
  assert.match(history.headers.get('content-type'),/^application\/json/);
  const cliff=await history.json();
  assert.deepEqual(cliff,require('./data/cliff.json'));
  assert(!cliff.sample && readme.includes(cliff.source));
  assert.equal(cliff.keep_22_to_23.length,6);
  assert.equal(cliff.window.days,21);
  const hourly=await fetch(new URL('hourly.json',response.url));
  assert.match(hourly.headers.get('content-type'),/^application\/json/);
  const facts=await hourly.json();
  assert.deepEqual(facts,require('./data/hourly.json'));
  assert(!facts.sample && facts.checks.passed);
  const pay=facts.payments_by_hour;
  assert.equal(pay.groups.fri_sat.length,8);
  assert.equal(pay.groups.sun_thu.at(-1).rate,null);
  const gap=facts.gap.hours.find(g=>g.usable);
  assert.equal(gap.hour,23);
  const index=series=>series.all_nights.find(h=>h.hour===gap.hour).index;
  assert.equal(gap.all.people_index,index(facts.people_by_hour));
  assert.equal(gap.all.payments_index,index(pay));
  assert.equal(facts.by_weekday.hours.find(d=>d.hour===gap.hour).days.length,7);
  const extra=await fetch(new URL('insights.json',response.url));
  assert.match(extra.headers.get('content-type'),/^application\/json/);
  const insights=await extra.json();
  assert.deepEqual(insights,require('./data/insights.json'));
  assert(!insights.sample);
  const visitors=insights.gap_visitors;
  assert(visitors.usable && visitors.nights_held>=17);
  assert.equal(Math.round(cliff.visitors_22h.mean/visitors.all.visitors_21*100),cliff.visitors_22h.index);
  assert.equal(visitors.all.payments_index,index(pay));
  for (const v of insights.visitors.hours) assert(Math.abs(v.resident_pct+v.non_resident_pct-100)<.2);
  const {q1,median,q3}=insights.ticket;
  assert(q1<median && median<q3);
  for (const b of insights.tonight_signals.blocks) {
    assert(data.blocks.some(f=>f.id===b.block));
    assert.equal(b.frozen_at.slice(0,16),data.fixed_at.slice(0,16));
  }
  assert.equal(insights.subway.split_usable,false);
  for (const s of insights.subway.stations) {
    for(const [h,n] of Object.entries(s.monthly_total)) assert.equal(s.per_day[h],Math.round(n/31));
  }
  for (const id of ['OA-21285','OA-22385','OA-15486','OA-12252']) assert(readme.includes(id));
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
  for (const name of ['extend','withdraw','soldout','reset','decline','stock','sale','signup','hours']) {
    assert.equal((await send(qr,action(signed,name,{id:'pork',soldOut:true,salePct:0,role:'owner',until:90}))).status,403);
  }
  assert.equal((await send(qr,action(signed,'preorder',{items:[]}))).status,400);
  assert.equal((await send(shop,action(signed,'stock',{id:'pork',soldOut:'yes'}))).status,400);
  assert.equal((await send(qr,action(signed,'preorder',{items:dinner}))).status,200);
  assert.equal((await (await fetch(url,{headers:shop})).json()).order.total,24400);
});

test('a guest can request any shop, with the same itemized receipt and status on both phones',()=>{
  const {view,send}=setup();
  const shops=view(true).shops;
  const catalog=require('./data/shops.json');
  assert.deepEqual(shops.map(s=>[s.id,s.state]),catalog.map(s=>[s.id,s.state]));
  assert.equal(new Set(shops.map(s=>s.id)).size,catalog.length);
  for (const shop of shops) {
    assert.equal(shop.menu.length,3);
    const items=shop.menu.map(d=>({menuId:d.id,qty:1,unit:d.price*(100-d.salePct)/100}));
    const subtotal=shop.menu.reduce((sum,d)=>sum+d.price,0);
    const total=items.reduce((sum,d)=>sum+d.unit,0);
    const args={shopId:shop.id,items,ticket:view(true).ticket,
      mode:'takeout',requests:['덜 맵게'],memo:'따로 담아 주세요',pay:'toss'};
    const s=send('preorder',args,true);
    const o=s.orders[0];
    assert.deepEqual([s.ownerShopId,s.store,o.shopId,o.status,o.etaMin],[shop.id,shop.name,shop.id,'requested',shop.walkMin]);
    assert.deepEqual([o.mode,o.pay,o.requests,o.memo],['takeout','toss',args.requests,args.memo]);
    assert.deepEqual([o.subtotal,o.total,o.discount],[subtotal,total,subtotal-total]);
    assert.deepEqual(o.items.map(d=>[d.menuId,d.price]),items.map(i=>[i.menuId,i.unit]));
    const orderId=o.id;
    assert.deepEqual(send('accept',{orderId,until:'01:00'},true).orders,s.orders);
    const confirmed=send('accept',{orderId,until:'01:00'});
    assert.equal(confirmed.orders[0].status,'confirmed');
    assert.deepEqual(confirmed.menu.map(d=>d.stock),shop.menu.map(d=>d.stock-1));
    assert.deepEqual(confirmed.shops.filter(s=>s.id!==shop.id),s.shops.filter(o=>o.id!==shop.id));
    assert.deepEqual(view(true).orders,confirmed.orders);
    const cancelled=send('cancel',{orderId},true);
    assert.equal(cancelled.orders[0].status,'cancelled');
    assert.equal(cancelled.orders[0].refundPct,70);
    assert.deepEqual(cancelled.menu.map(d=>d.stock),shop.menu.map(d=>d.stock));
    assert.equal(confirmed.shops.find(s=>s.id===shop.id).closes,'01:30');
  }
  assert.equal(view(false).orders.length,shops.length);
  assert.equal(send('reset').orders.length,0);
});
for (const [at,pct,refund,kept] of [['22:55',70,17080,7320],['23:52',30,7320,17080],['23:53',0,0,24400]]) {
  test('guest cancellation at '+at+' uses the quoted refund once',()=>{
    const {send,view}=setup();
    const orderId=send('preorder',{items:dinner},true).orders[0].id;
    send('extend');
    const quote=send('depart',{at},true);
    assert.deepEqual(quote.refundPolicy.map(r=>r.pct),[100,70,30,0]);
    assert.equal(quote.keptTotal,0);
    const settled=send('cancel',{orderId},true);
    for (const {orders:[o]} of [quote,settled,view(false)]) {
      assert.deepEqual([o.refundPct,o.refundAmount,o.keptAmount],[pct,refund,kept]);
    }
    assert.equal(settled.orders[0].refunded,true);
    assert.equal(settled.keptTotal,kept);
    assert.equal(settled.confirmedTotal,0);
    assert.deepEqual(send('cancel',{orderId},true),settled);
    assert.equal(send('withdraw').keptTotal,kept);
  });
}
test('refund updates with the chosen last order and rounds the discounted amount to tens',()=>{
  const {send}=setup();
  send('sale',{id:'pork',salePct:27});
  send('preorder',{items:dinner},true);
  send('extend');
  const late=send('depart',{at:'23:53'},true);
  assert.equal(late.orders[0].refundPct,0);
  const longer=send('hours',{until:150});
  assert.equal(longer.orders[0].refundAmount,16200);
  assert.equal(longer.orders[0].refundPct,70);
  assert.equal(send('depart',{at:'00:22'},true).orders[0].refundPct,30);
});
test('shop decisions and cancellation before acceptance always refund in full',()=>{
  for (const action of ['decline','withdraw','soldout','stock','inventory','cancel']) {
    const {send}=setup();
    const orderId=send('preorder',{items:dinner},true).orders[0].id;
    if (['withdraw','soldout'].includes(action)) {
      send('extend');
      send('depart',{at:'23:53'},true);
    }
    const {orders:[o],keptTotal}=send(action,{orderId,id:'pork',soldOut:true,stock:0},action==='cancel');
    assert.deepEqual([o.refunded,o.refundPct,o.refundAmount,o.keptAmount,keptTotal],[true,100,24400,0,0]);
  }
});
test('cancellation, decline and unavailable stock refund only the matching request',()=>{
  const {view,send}=setup();
  const place=()=>send('preorder',{shopId:'daltteum',items:[{menuId:'pork',qty:1,unit:14400}],
    pay:'kakao',ticket:view(true).ticket},true).orders[0];
  const first=place();
  assert.equal(first.id,'ON-2304');
  assert.equal(first.eta,'23:03');
  assert.equal(send('cancel',{orderId:first.id},true).orders[0].refunded,true);
  const second=place();
  assert.equal(send('decline',{orderId:first.id,reason:'오늘 마감'}).orders[0].status,'requested');
  const result=send('decline',{orderId:second.id,reason:'대기 과다'}).orders[0];
  assert.deepEqual([result.status,result.declineReason,result.refunded],['declined','대기 과다',true]);
  place();
  assert.equal(send('inventory',{id:'pork',stock:0},true).orders[0].status,'requested');
  const empty=send('inventory',{id:'pork',stock:0});
  assert.equal(empty.orders[0].refunded,true);
  assert.equal(empty.shops[0].menu[1].soldOut,true);
  assert.equal(place().id,empty.orders[0].id);
  const restocked=send('inventory',{id:'pork',stock:2});
  assert.equal(restocked.shops[0].sale,true);
  for (const fields of [{pay:'cash'},{shopId:'missing'},{mode:'invalid'},{requests:[3]},{memo:'가'.repeat(101)}]) {
    assert(!validInput(action(view(false),'preorder',{items:dinner,...fields})));
  }
});

test('the two menu photo sizes are local and limited to dishes with files',async t=>{
  const fs=require('node:fs'), path=require('node:path');
  const app=server();
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const root='http://127.0.0.1:'+app.address().port;
  const page=await fetch(root);
  assert.match(page.headers.get('content-security-policy'),/img-src 'self' data:;/);
  const html=await page.text();
  assert.doesNotMatch(html,/<!-- food-(photos|large) -->/);
  const ids=new Set(require('./data/shops.json').flatMap(s=>s.menu.flatMap(d=>[d.id,s.id+'-'+d.id])));
  for (const [folder,attr] of [['/food/','photos'],['/food/800/','large']]) {
    const available=[];
    for (const id of ids) {
      const route=folder+id+'.webp';
      const file=path.join(__dirname,'app',route);
      const res=await fetch(root+route);
      if (!fs.existsSync(file)) {
        assert.equal(res.status,404);
        continue;
      }
      available.push(id);
      assert.equal(res.status,200);
      assert.equal(res.headers.get('content-type'),'image/webp');
      assert.deepEqual(Buffer.from(await res.arrayBuffer()),fs.readFileSync(file));
    }
    if (available.length) assert(html.includes('data-'+attr+'="'+available.join(' ')+'"'));
    assert.equal((await fetch(root+folder+'unknown.webp')).status,404);
  }
});

test('the receipt keeps the chosen party size on both screens and defaults to two',()=>{
  for (const partySize of [undefined,1,2,4,6]) {
    const {send,view}=setup();
    const {orders:[order]}=send('preorder',{items:dinner,partySize},true);
    assert.equal(order.partySize,partySize ?? 2);
    send('accept',{orderId:order.id,until:'00:00'});
    assert.equal(view(true).orders[0].partySize,order.partySize);
    assert.equal(view(false).orders[0].total,24400);
  }
  for (const partySize of [null,0,3,5,7,'6+',false]) {
    assert(!validInput({round:1,phase:'regular',action:'preorder',partySize,items:dinner}));
  }
});

test('arriving by closing keeps the hours unless the owner explicitly extends',()=>{
  for (const shopId of ['bamsal','gyeoul','bamgyeol','gureum','cheotdal']) {
    const {send,view}=setup();
    const shop=view(false).shops.find(s=>s.id===shopId);
    const s=send('preorder',{shopId,items:[{id:shop.menu[0].id,qty:1}]},true);
    assert.equal(s.listed,true);
    const orderId=s.orders[0].id;
    const kept=send('accept',{orderId});
    assert.equal(kept.cutoff,shop.lastOrder);
    assert.equal(kept.confirmedTotal,s.order.total);
    assert.deepEqual([kept.extendedCount,kept.extensionTotal],[0,0]);
    if (s.until<180) {
      const again=send('preorder',{shopId,items:[{id:shop.menu[0].id,qty:1}]},true);
      const later=send('accept',{orderId:again.orders[0].id,until:180});
      assert.deepEqual([later.confirmed,later.extendedCount,later.extensionTotal],[2,1,s.order.total]);
    }
  }
});
test('collected orders stay paid, have no refund quote and never restock',()=>{
  for (const end of ['withdraw','soldout']) {
    const {send,view}=setup();
    const first=send('preorder',{shopId:'bamsal',items:[{id:'bread',qty:1}]},true);
    const orderId=first.orders[0].id;
    assert.deepEqual(send('arrive',{orderId},true),first);
    const accepted=send('accept',{orderId});
    assert.equal(accepted.orders[0].keptAmount,770);
    const done=send('arrive',{orderId},true);
    assert.equal(done.orders[0].arrived,true);
    for (const key of ['refundPct','refundAmount','keptAmount']) assert(!Object.hasOwn(done.orders[0],key));
    assert.deepEqual(send('cancel',{orderId},true),done);
    assert.deepEqual(send('arrive',{orderId},true),done);
    send(end);
    assert.equal(view(false).confirmedTotal,2560);
    assert.equal(view(false).menu[1].stock,accepted.menu[1].stock);
  }
});
test('another store retains the departure, rejecting a too-early cutoff and honoring exact arrival',()=>{
  const {send}=setup();
  send('extend');
  const running=send('depart',{at:'23:52'},true);
  for (const shop of running.shops) {
    assert.equal(shop.listed,shop.state!=='closed');
    const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3))+(t<'12:00'?1440:0);
    assert.equal(shop.listed,mins(shop.arrival)<=mins(shop.lastOrder));
  }
  const exact=send('preorder',{shopId:'bamsal',items:[{id:'bread',qty:1}]},true);
  assert.deepEqual([exact.start,exact.orders[0].eta],['23:52','00:00']);
  const orderId=exact.orders[0].id;
  assert.equal(send('accept',{orderId}).confirmedTotal,2560);
  const cancelled=send('cancel',{orderId},true);
  assert.deepEqual([cancelled.confirmedTotal,cancelled.keptTotal],[0,1790]);
  send('depart',{at:'23:53'},true);
  const late=send('preorder',{shopId:'bamsal',items:[{id:'bread',qty:1}]},true);
  assert.equal(send('accept',{orderId:late.orders[0].id}).order.status,'sent');
  assert.equal(send('accept',{orderId:late.orders[0].id,until:150}).extensionTotal,2560);
});
