'use strict';

// from and until are offsets from 22:00, not durations. Uplifts are demo assumptions.
function estimate({ base, keep, ratio, preorders, sale, salePct = sale ? 20 : 0, from = 60, until = from + 60, keepByHour }) {
  if (![from, until].every(t => Number.isSafeInteger(t) && t >= 0 && t % 30 === 0) || until <= from) {
    throw new RangeError('마감 시각은 현재 마감 이후 30분 단위로 선택하세요.');
  }
  const hour = t => String((22 + Math.floor(t / 60)) % 24).padStart(2, '0');
  const rates = new Map();
  let weightedHours = 0;
  for (let t = from; t < until; t += 30) {
    const key = hour(t);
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
      `한식 ${Array.from(rates.values(), rate => Math.round(rate * 100) + '%').join('→')}`,
      `전주 대비 ${Math.round(ratio * 100)}%`,
      `선주문 ${preorders}건`,
      salePct ? `타임세일 ${salePct}%` : '타임세일 끔',
      `${hour(until)}:${until % 60 === 0 ? '00' : '30'}까지`
    ]
  };
}

if (typeof module !== 'undefined') module.exports = estimate;
