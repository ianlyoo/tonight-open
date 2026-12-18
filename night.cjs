'use strict';

const base = 22*60, start = base+55, walk = 8, regular = 23*60, midnight = 24*60;
const clock = t => String(Math.floor(t / 60) % 24).padStart(2,'0') + ':' + String(t % 60).padStart(2,'0');
// 22시부터 지난 분으로 저장해 자정 전후에도 순서를 유지한다.
const slots = [90,120,150,180];
const departures = new Map([[clock(start),start]]);
for (const offset of slots) for (const extra of [0,1]) {
  const at = base+offset-walk+extra;
  departures.set(clock(at),at);
}
function timing(lastOrder, arrival = start + walk) {
  return {arrival:clock(arrival), cutoff:clock(lastOrder), late:arrival-lastOrder,
          inTime:arrival <= lastOrder};
}
function shopHours(store, minutes, departure, lastOrder, available=true) {
  const times = timing(lastOrder,departure+minutes);
  return {store,walk:minutes,closing:clock(lastOrder+30),...times,listed:available && times.inTime};
}

const dishes = [
  {id:'noodles', name:'시그니처 국수', price:10000},
  {id:'pork', name:'수육 한 접시', price:18000},
  {id:'dumplings', name:'손만두', price:8000}
];
const validDish = id => dishes.some(dish => dish.id === id);
const names = {guest:'손님', owner:'달틈면옥 사장님'};
const guestCan = action => action === 'preorder' || action === 'depart';
const transitions = {
  regular: {extend:'extended', decline:'declined'},
  extended: {withdraw:'withdrawn', soldout:'soldout'}
};

function validInput(input) {
  if (!input || !Number.isSafeInteger(input.round) || typeof input.phase !== 'string') return false;
  const {action, items} = input;
  switch (action) {
    case 'signup': return typeof input.role === 'string' && Object.hasOwn(names,input.role);
    case 'stock': return validDish(input.id) && typeof input.soldOut === 'boolean';
    case 'sale': return validDish(input.id) && typeof input.sale === 'boolean';
    case 'preorder':
      return Array.isArray(items) && items.length > 0 && items.length <= dishes.length &&
        items.every(i => i && validDish(i.id) && Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 99 &&
          (i.unit === undefined || Number.isSafeInteger(i.unit))) &&
        new Set(items.map(i => i.id)).size === items.length;
    case 'depart': return departures.has(input.at);
    case 'hours': return slots.includes(input.until);
    case 'extend': return input.until === undefined || slots.includes(input.until);
    default: return ['decline','withdraw','soldout','reset'].includes(action);
  }
}

// 한 번에 한 건만 수락을 기다린다. 이미 확정한 금액은 다음 주문과 구분한다.
function createNight() {
  const sold = new Set();
  const sales = new Set(['pork']);
  function menuItem({id,name,price:regularPrice}) {
    const sale = sales.has(id);
    const price = sale ? regularPrice * 80 / 100 : regularPrice;
    return {id,name,regularPrice,price,sale,soldOut:sold.has(id)};
  }
  let role = null, order = null, departure = start, phase = 'regular', round = 1, revision = 0;
  let until = regular-base, ticket = 0, confirmed = 0, confirmedTotal = 0;
  const canOrder = () => (phase === 'regular' || phase === 'extended') &&
    until < slots.at(-1) && order?.status !== 'sent';
  function confirm() {
    if (order?.status !== 'sent') return;
    order = {...order,status:'confirmed'};
    confirmed++;
    confirmedTotal += order.total;
  }
  function change(input) {
    if (input.round !== round || input.phase !== phase || !validInput(input)) return;
    const {action} = input;
    if (input.ticket !== undefined && input.ticket !== ticket) return;
    if (action === 'signup' && !role) {
      role = input.role;
    } else if (!role) {
      return;
    } else if (action === 'reset') {
      order = null;
      sold.clear();
      sales.clear();
      sales.add('pork');
      departure = start;
      until = regular-base;
      ticket = confirmed = confirmedTotal = 0;
      phase = 'regular';
      round++;
    } else if ((action === 'stock' || action === 'sale') && Object.hasOwn(transitions,phase)) {
      const {id,soldOut,sale} = input;
      const [flags,on] = action === 'stock' ? [sold,soldOut] : [sales,sale];
      if (flags.has(id) === on) return;
      if (on) flags.add(id);
      else flags.delete(id);
      // 확정 전에는 손님이 고른 한 접시라도 빠지면 주문 전체를 취소한다.
      if (action === 'stock' && soldOut && order?.status === 'sent' && order.items.some(i => i.id === id)) {
        order = {...order,status:'cancelled'};
      }
    } else if (action === 'preorder' && canOrder()) {
      if (phase === 'extended' && input.ticket !== ticket) return;
      const items = [];
      for (const {id,qty,unit} of input.items) {
        const {name,price,soldOut} = menuItem(dishes.find(d => d.id === id));
        // 손님 화면의 단가는 변경 감지에만 쓰고, 접수한 단가는 이후에도 유지한다.
        if (soldOut || (unit !== undefined && unit !== price)) return;
        items.push({id,name,price,qty});
      }
      const total = items.reduce((sum,item) => sum + item.price * item.qty,0);
      order = {items,total,status:'sent'};
      ticket++;
    } else if (action === 'depart' && phase === 'extended') {
      departure = departures.get(input.at);
    } else if (action === 'hours' && phase === 'extended' && order?.status !== 'sent') {
      if (base+input.until < departure || until === input.until) return;
      until = input.until;
    } else if (phase === 'extended' && order?.status === 'sent' && input.ticket === ticket &&
               (action === 'extend' || action === 'decline')) {
      if (action === 'extend') {
        if (!(input.until > until)) return;
        until = input.until;
        confirm();
      } else {
        order = {...order,status:'cancelled'};
      }
    } else if (Object.hasOwn(transitions[phase] || {},action)) {
      phase = transitions[phase][action];
      if (phase === 'withdrawn') {
        departure = start;
        until = regular-base;
      }
      if (phase === 'soldout') for (const dish of dishes) sold.add(dish.id);
      if (phase === 'extended') {
        until = input.until ?? midnight-base;
        confirm();
      } else {
        confirmed = confirmedTotal = 0;
        if (order) order = {...order,status:'cancelled'};
      }
    } else {
      return;
    }
    revision++;
  }

  return function view(isGuest, input) {
    if (input && (!isGuest || guestCan(input.action))) change(input);
    const extended = phase === 'extended' || phase === 'soldout';
    const lastOrder = base+until;
    const main = shopHours('달틈면옥',walk,departure,lastOrder,phase === 'extended');
    const nearby = {
      bamgyeol:shopHours('밤결만두',4,departure,midnight+60),
      hanjam:shopHours('한잠식당',3,departure,21*60+30)
    };
    const member = isGuest ? 'guest' : role;
    const menu = dishes.map(menuItem);
    const times = slots.map(offset=>({until:offset,at:clock(base+offset),past:base+offset<departure}));
    const starts = [...new Set([start,departure,lastOrder-walk,lastOrder-walk+1])].sort((a,b)=>a-b).map(clock);
    return {round,phase,revision,role:member,name:names[member] || '',menu,order,
            until,times,starts,ticket,confirmed,confirmedTotal,canOrder:canOrder(),
            start:clock(departure),extended,nearby,...main};
  };
}
module.exports = {createNight,timing,validInput,guestCan};
