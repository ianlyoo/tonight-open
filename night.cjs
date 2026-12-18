'use strict';
const start = 22*60+55, walk = 8, regular = 23*60, midnight = 24*60;
const departures = {'22:55':start, '23:52':midnight-walk, '23:53':midnight-walk+1};
const lifetime = 180_000;
const clock = t => String(Math.floor(t / 60) % 24).padStart(2,'0') + ':' + String(t % 60).padStart(2,'0');
function timing(lastOrder, arrival = start + walk) {
  return {arrival:clock(arrival), cutoff:clock(lastOrder), late:arrival-lastOrder,
          inTime:arrival <= lastOrder};
}
function createNight(now = Date.now) {
  const requests = new Map();
  let departure = start, phase = 'regular', round = 1, revision = 0;
  const next = {
    regular: {extend:'extended', decline:'declined'},
    extended: {withdraw:'withdrawn', soldout:'soldout'}
  };
  return function view(id, input) {
    const t = now();
    for (const [screen, expires] of requests) {
      if (expires <= t) { requests.delete(screen); revision++; }
    }
    if (input && input.round === round && input.phase === phase) {
      const action = input.action;
      if (action === 'reset') {
        requests.clear(); departure = start; phase = 'regular'; round++; revision++;
      } else if (action === 'request' && phase === 'regular' && !requests.has(id)) {
        requests.set(id,t+lifetime); revision++;
      } else if (action === 'depart' && phase === 'extended' && Object.hasOwn(departures,input.at)) {
        departure = departures[input.at]; revision++;
      } else if (Object.hasOwn(next[phase] || {},action)) {
        phase = next[phase][action]; revision++;
        if (phase === 'withdrawn') departure = start;
        if (phase !== 'extended') requests.clear();
      }
    }
    const extended = phase === 'extended' || phase === 'soldout';
    const lastOrder = extended ? midnight : regular;
    const times = timing(lastOrder, departure + walk);
    return {round, phase, revision, count:requests.size, mine:requests.has(id),
            minutes:lifetime/60000, start:clock(departure), walk, closing:clock(lastOrder+30), extended, ...times,
            listed:phase === 'extended' && times.inTime};
  };
}
module.exports = {createNight, timing, lifetime, departures};
