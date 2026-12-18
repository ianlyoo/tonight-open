'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const estimate = require('./estimate.cjs');
const cliff = require('./data/cliff.json');
const forecast = require('./data/forecast.json');
const inputs = { ...cliff.nudge, preorders: 0, sale: false };

test('uses unrounded published-count ratio and the two displayed forecast counts', () => {
  const block = forecast.blocks.find(b => b.id === '22-24');
  assert.ok(!('sample' in cliff) && !forecast.sample);
  assert.equal(inputs.keep, 129 / 391);
  assert.equal(inputs.ratio, block.forecast / block.last_week);
  assert.equal(inputs.ratio, 299 / 302);
  assert.equal(inputs.base, 3);
});

test('Dec 18 table, range and live chips', () => {
  for (const [preorders, sale, lambda, pct, low, high] of [
    [0, false, 0.9799376704324114, 62, 0, 1],
    [0, true,  1.1759252045188937, 69, 1, 2],
    [1, false, 1.1269283209972731, 68, 1, 2],
    [1, true,  1.3523139851967276, 74, 1, 2]
  ]) {
    const args = Object.freeze({ ...inputs, preorders, sale });
    const result = estimate(args);
    assert.ok(Math.abs(result.lambda - lambda) < 1e-12);
    assert.deepEqual([result.pct, result.low, result.high], [pct, low, high]);
    assert.deepEqual(result.factors, ['평소 3건 · 예시', '한식 33%', '전주 대비 99%',
      `선주문 ${preorders}건`, sale ? '타임세일 20%' : '타임세일 끔', '00:00까지']);
  }
});

for (const [key, values] of Object.entries({
  base: [0, 1, 2, 3, 10, 30], keep: [0, 0.1, 0.3, 0.9, 1, 2],
  ratio: [0, 0.1, 0.9, 1, 1.1, 3], preorders: [0, 1, 2, 3, 4, 100], sale: [false, true]
})) {
  test(`nondecreasing in ${key}`, () => {
    const series = values.map(value => estimate({ ...inputs, [key]: value }));
    for (const field of ['lambda', 'pct', 'low', 'high']) {
      for (let i = 1; i < series.length; i++) assert.ok(series[i][field] >= series[i-1][field]);
    }
    assert.ok(series.at(-1).pct > series[0].pct);
  });
}

test('clamps, whole orders and preorder saturation', () => {
  const zero = estimate({ ...inputs, base: 0 });
  assert.deepEqual([zero.pct, zero.low, zero.high], [5, 0, 1]);
  assert.equal(estimate({ ...inputs, base: 100 }).pct, 95);
  const whole = estimate({ ...inputs, keep: 1, ratio: 1 });
  assert.deepEqual([whole.low, whole.high], [3, 3]);
  assert.equal(estimate({ ...inputs, preorders: 3 }).lambda, estimate({ ...inputs, preorders: 4 }).lambda);
});

test('classic browser script without CommonJS gives the same result', () => {
  const page = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('./estimate.cjs'), 'utf8'), page);
  assert.equal(JSON.stringify(page.estimate(inputs)), JSON.stringify(estimate(inputs)));
});

const keepByHour = cliff.nudge.keep_by_hour;
const live = { ...inputs, preorders: 1, keepByHour };

test('hourly ratios use the same 22:00 denominator', () => {
  assert.deepEqual(keepByHour, { '23': 129 / 391, '00': 18 / 391 });
  assert.equal(keepByHour['23'], inputs.keep);
  const counts = cliff.korean_payments;
  for (const hour of ['23','00']) {
    assert.equal(keepByHour[hour],counts[hour].count / counts['22'].count);
  }
});

test('eight last-order choices and default compatibility', () => {
  for (const [until, clock, units, off, on] of [
    [90, '23:30', 64.5, 43, 49],
    [120, '00:00', 129, 68, 74],
    [150, '00:30', 138, 70, 76],
    [180, '01:00', 147, 72, 79]
  ]) {
    for (const sale of [false, true]) {
      const result = estimate({ ...live, from: 60, until, sale });
      const expected = 3 * (299 / 302) * 1.15 * (sale ? 1.2 : 1) * units / 391;
      assert.ok(Math.abs(result.lambda - expected) < 1e-12);
      assert.equal(result.pct, sale ? on : off);
      assert.deepEqual([result.low, result.high], until === 90 ? [0, 1] : [1, 2]);
      assert.equal(result.factors.at(-1), clock + '까지');
      assert.equal(result.factors[1], until > 120 ? '한식 33%→5%' : '한식 33%');
    }
  }
  for (const preorders of [0, 1]) for (const sale of [false, true]) {
    const args = { ...inputs, preorders, sale };
    assert.deepEqual(estimate({ ...args, keepByHour, from: 60, until: 120 }), estimate(args));
  }
});

test('nondecreasing in until for every starting slot, preorders and sale state', () => {
  for (const from of [60, 90, 120, 150]) for (const preorders of [0, 1, 2, 3, 4]) {
    for (const sale of [false, true]) {
      let previous;
      for (let until = from + 30; until <= 180; until += 30) {
        const next = estimate({ ...live, from, until, preorders, sale });
        if (previous) for (const key of ['lambda', 'pct', 'low', 'high']) {
          assert.ok(next[key] >= previous[key]);
        }
        previous = next;
      }
    }
  }
});

test('existing extension only uses the added time, including across midnight', () => {
  const half23 = estimate({ ...live, until: 90 });
  const half00 = estimate({ ...live, from: 120, until: 150 });
  const both = estimate({ ...live, from: 90 });
  assert.ok(Math.abs(both.lambda - half23.lambda - half00.lambda) < 1e-12);
  assert.equal(both.factors.at(-1), '00:30까지');
  assert.equal(half00.factors[1], '한식 5%');
  assert.equal(estimate({ ...live, from: 120 }).lambda, 2 * half00.lambda);
  assert.throws(() => estimate({ ...live, until: 95 }), RangeError);
  assert.throws(() => estimate({ ...live, until: 60 }), RangeError);
});

test('판매 중 최대 할인율을 한 번만 가산한다', () => {
  const base = estimate({...live, salePct:0});
  for (const salePct of [10,20,27,50]) {
    const result = estimate({...live, salePct});
    assert.equal(result.lambda,base.lambda*(1+salePct/100));
    assert.equal(result.factors[4],'타임세일 '+salePct+'%');
  }
});

test('the order chip and probability use the shop basis across midnight',()=>{
  const hourly=require('./data/hourly.json');
  for (const shop of require('./data/shops.json')) {
    const rates=estimate.orderBasis(cliff,hourly,shop.category);
    const food=shop.category==='한식';
    assert.equal(rates.basis,food?'성수 한식':'성수 전체 업종');
    assert.equal(rates.keepByHour['21'],food ? 774/391 : 281/124);
    assert.equal(rates.keepByHour['22'],1);
    assert.equal(rates.keepByHour['23'],food ? 129/391 : 59/124);
    assert.equal(rates.keepByHour['00'],food ? 18/391 : 40/124);
    const result=estimate({...live,...rates,until:180});
    assert.equal(result.factors[1],food?'성수 한식 33%→5%':'성수 전체 업종 48%→32%');
    assert.equal(rates.payments['00'].slots,food?3:29);
  }
});

test('extension cost uses regular prices, the selected minutes and only active extra orders',()=>{
  const order={shopId:'store',subtotal:28000,total:24400,status:'requested',afterCutoff:true};
  const state={shopId:'store',regularUntil:60,until:60,orders:[order]};
  const margin=until=>estimate.extensionMargin(state,until);
  assert.equal(margin(60),null);
  assert.equal(margin(90).net,3240);
  assert.deepEqual(margin(120),{minutes:60,count:1,prepaid:24400,staff:15480,utilities:2000,materials:11200,fee:1220,cost:29900,net:-5500,oneMore:6480});
  assert.equal(margin(150).net,-14240);
  state.until=120;
  state.orders.push({...order,status:'confirmed',extended:true},{...order,refunded:true},
    {...order,shopId:'different'},{...order,status:'confirmed',afterCutoff:false});
  assert.equal(margin(120).net,6480);
  assert.equal(margin(120).count,2);
  state.orders.push({...order,subtotal:10000,total:10000});
  assert.equal(margin(120).oneMore,margin(120).net+9820);
});

test('마감이 21시 30분이면 자정까지 손익과 주문 확률 모두 150분을 쓴다',()=>{
  const rates=estimate.orderBasis(cliff,require('./data/hourly.json'),'한식');
  const state={shopId:'hanjam',regularUntil:-30,until:-30,
    orders:[{shopId:'hanjam',status:'requested',total:11000,subtotal:11000}]};
  const result=estimate({...live,...rates,from:state.regularUntil,until:120});
  assert.equal(estimate.extensionMargin(state,120).minutes,150);
  assert.equal(result.factors[1],'성수 한식 198%→100%→33%');
  assert.ok(Math.abs(result.lambda-3*(774/2+391+129)/391*(299/302)*1.15)<1e-12);
  assert.deepEqual([90,120,150,180].map(until=>
    estimate({...live,...rates,from:60,until,preorders:0,sale:true}).pct),[44,69,72,74]);
});
