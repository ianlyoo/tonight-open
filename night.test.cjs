const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createNight,timing,lifetime} = require('./night.cjs');
const act = (night,action,id='guest') => night(id,{...night(id),action});
test('23:03 vs 23:00 and next midnight 00:00, including exact order cutoffs',()=>{
  assert.deepEqual(timing(1380),{arrival:'23:03',cutoff:'23:00',late:3,inTime:false});
  assert.deepEqual(timing(1440),{arrival:'23:03',cutoff:'00:00',late:-57,inTime:true});
  for (const t of [1380,1440]) {
    assert.equal(timing(t,t).inTime,true);
    assert.equal(timing(t,t+1).inTime,false);
  }
});
test('one request per screen, even after 50 taps, no extension at any count',()=>{
  const night=createNight();
  for(let n=0;n<50;n++) assert.equal(act(night,'request').count,1);
  for(let n=0;n<25;n++) act(night,'request','other'+n);
  assert.equal(night('merchant').count,26);
  assert.equal(night('guest').listed,false);
});
test('expiry at 180s per screen, repeated presses do not renew',()=>{
  let time=0;
  const night=createNight(()=>time);
  act(night,'request'); time+=lifetime-1;
  act(night,'request'); act(night,'request','other');
  assert.equal(night('guest').count,2); time++;
  assert.equal(night('guest').mine,false); assert.equal(night('other').count,1);
  time+=lifetime; assert.equal(night('owner').count,0);
});
test('decline never lists the restaurant, stale acceptance cannot reopen it',()=>{
  const night=createNight();
  const request=act(night,'request');
  act(night,'decline','owner');
  assert.equal(night('guest').phase,'declined');
  assert.equal(night('owner',{...request,action:'extend'}).listed,false);
});
test('manual extension to midnight survives request expiry',()=>{
  let t=0;
  const night=createNight(()=>t);
  act(night,'request'); act(night,'extend','owner');
  t+=lifetime;
  assert.equal(night('guest').count,0);
  assert.equal(night('guest').listed,true);
  assert.equal(night('guest').cutoff,'00:00');
});
for (const action of ['withdraw','soldout']) test(action+' removes listing for every screen',()=>{
  const night=createNight();
  act(night,'request'); act(night,'extend','owner');
  assert.equal(night('observer').listed,true);
  act(night,action,'owner');
  for (const id of ['guest','observer']) {
    assert.equal(night(id).listed,false);
    assert.equal(night(id).cutoff,'23:00');
  }
  assert.equal(act(night,'reset').phase,'regular');
});

const rooms = require('./rooms.cjs');
test('only the paired guest shares state and never sees the shop key',()=>{
  const {visit} = rooms();
  const a = visit('a',false), b = visit('b',false);
  const guest = visit(a.invite,true);
  assert.equal(guest.invite,undefined);
  assert.equal(visit('a',true),null);
  visit(a.invite,true,{...guest,action:'request'});
  assert.equal(visit('a',false).count,1);
  assert.deepEqual(visit('b',false),b);
  visit('b',false,{...b,action:'reset'});
  assert.equal(visit(a.invite,true).mine,true);
});
test('idle expiry and capacity both invalidate old invites, active pairs survive',()=>{
  let time = 0;
  const {visit,expire} = rooms(()=>time,2,100);
  const a = visit('a',false), b = visit('b',false);
  time = 50;
  visit(a.invite,true);
  visit('c',false);
  assert.equal(visit(b.invite,true),null);
  time = 110;
  assert.deepEqual(visit('a',false),a);
  time = 210;
  expire();
  assert.equal(visit(a.invite,true),null);
  assert.equal(visit('a',false,{...a,action:'extend'}),null);
  assert.notEqual(visit('a',false).invite,a.invite);
});
