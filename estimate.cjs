'use strict';

// 같은 자료의 22시대를 분모로 사용한다. 한식은 공개 건수, 그 외는 전체 업종의 시간당 평균이다.
function orderBasis(history,hourly,category) {
  const food=category==='한식';
  if (!food && !hourly) return null;
  const payments=food ? history.korean_payments : Object.fromEntries(
    hourly.payments_by_hour.all_nights.map(({hour,rate,slots_published})=>
      [String(hour).padStart(2,'0'),{count:rate,slots:slots_published}])
  );
  const keepByHour=Object.fromEntries(Object.entries(payments).map(([hour,{count}])=>
    [hour,count/payments['22'].count]));
  return {basis:food ? '성수 한식' : '성수 전체 업종',payments,keepByHour};
}

function estimateClock(t) {
  return String((22+Math.floor(t/60))%24).padStart(2,'0')+':'+(t%60===0 ? '00' : '30');
}

// from and until are offsets from 22:00, not durations. Uplifts are demo assumptions.
function estimate({ base, keep, ratio, preorders, sale, salePct = sale ? 20 : 0, from = 60, until = from + 60, keepByHour, basis = '한식' }) {
  if (![from, until].every(t => Number.isSafeInteger(t) && t >= -30 && t % 30 === 0) || until <= from) {
    throw new RangeError('마감 시각은 현재 마감 이후 30분 단위로 선택하세요.');
  }
  const rates = new Map();
  let weightedHours = 0;
  for (let t = from; t < until; t += 30) {
    const key = estimateClock(t).slice(0,2);
    const rate = keepByHour ? keepByHour[key] : keep;
    if (!Number.isFinite(rate) || rate < 0) throw new RangeError(`${key}시대 비율이 필요합니다.`);
    rates.set(key, rate);
    weightedHours += 0.5 * rate;
  }
  const lambda = base * weightedHours * ratio * (1 + 0.15 * Math.min(preorders, 3)) * (1 + salePct / 100);
  const pct = Math.max(5, Math.min(95, Math.round(100 * (1 - Math.exp(-lambda)))));
  return {
    pct,
    low: Math.max(0, Math.floor(lambda)),
    high: Math.max(1, Math.ceil(lambda)),
    lambda,
    factors: [
      `평소 ${base}건 · 예시`,
      `${basis} ${Array.from(rates.values(), rate => Math.round(rate * 100) + '%').join('→')}`,
      `전주 대비 ${Math.round(ratio * 100)}%`,
      `선주문 ${preorders}건`,
      salePct ? `타임세일 ${salePct}%` : '타임세일 끔',
      `${estimateClock(until)}까지`
    ]
  };
}

// 재료와 포장은 정상가에, 수수료는 할인 뒤 선결제액에 비례한다.
function extensionMargin({orders,shopId,regularUntil,until},closing) {
  const minutes=closing-regularUntil;
  if (minutes<=0) return null;
  const paid=orders.filter(o=>o.shopId===shopId && !o.refunded &&
    (o.extended || o.afterCutoff || (o.status==='requested' && closing>until)));
  if (!paid.length) return null;
  const sum=field=>paid.reduce((amount,o)=>amount+o[field],0);
  const prepaid=sum('total');
  const materials=Math.round(sum('subtotal')*.4);
  const fee=Math.round(prepaid*.05);
  const staff=Math.round(15480*minutes/60);
  const utilities=Math.round(2000*minutes/60);
  const cost=staff+utilities+materials+fee;
  const net=prepaid-cost;
  const oneMore=net+Math.round((prepaid-materials-fee)/paid.length);
  return {minutes,count:paid.length,prepaid,staff,utilities,materials,fee,cost,net,oneMore};
}

if (typeof module !== 'undefined') module.exports = Object.assign(estimate,{orderBasis,extensionMargin});
