'use strict';

const start = 22*60+55, walk = 8, regular = 23*60, midnight = 24*60;
const departures = {'22:55':start, '23:52':midnight-walk, '23:53':midnight-walk+1};
const clock = t => String(Math.floor(t / 60) % 24).padStart(2,'0') + ':' + String(t % 60).padStart(2,'0');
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
    case 'preorder':
      return Array.isArray(items) && items.length > 0 && items.length <= dishes.length &&
        items.every(i => i && validDish(i.id) && Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 99) &&
        new Set(items.map(i => i.id)).size === items.length;
    case 'depart': return typeof input.at === 'string' && Object.hasOwn(departures,input.at);
    default: return ['extend','decline','withdraw','soldout','reset'].includes(action);
  }
}

// 한 기기의 시연과 초대받은 손님은 같은 식당, 같은 주문 한 건을 본다.
function createNight() {
  const sold = new Set();
  let role = null, order = null, departure = start, phase = 'regular', round = 1, revision = 0;
  function change(input) {
    if (input.round !== round || input.phase !== phase || !validInput(input)) return;
    const {action} = input;
    if (action === 'signup' && !role) {
      role = input.role;
    } else if (!role) {
      return;
    } else if (action === 'reset') {
      order = null;
      sold.clear();
      departure = start;
      phase = 'regular';
      round++;
    } else if (action === 'stock' && Object.hasOwn(transitions,phase)) {
      const {id,soldOut} = input;
      if (sold.has(id) === soldOut) return;
      if (soldOut) sold.add(id);
      else sold.delete(id);
      // 확정 전에는 손님이 고른 한 접시라도 빠지면 주문 전체를 취소한다.
      if (soldOut && order?.status === 'sent' && order.items.some(i => i.id === id)) {
        order = {...order,status:'cancelled'};
      }
    } else if (action === 'preorder' && phase === 'regular' && (!order || order.status === 'cancelled')) {
      if (input.items.some(i => sold.has(i.id))) return;
      const items = input.items.map(({id,qty}) => ({...dishes.find(dish => dish.id === id),qty}));
      const total = items.reduce((sum,item) => sum + item.price * item.qty,0);
      order = {items,total,status:'sent'};
    } else if (action === 'depart' && phase === 'extended') {
      departure = departures[input.at];
    } else if (Object.hasOwn(transitions[phase] || {},action)) {
      phase = transitions[phase][action];
      if (phase === 'withdrawn') departure = start;
      if (phase === 'soldout') for (const dish of dishes) sold.add(dish.id);
      if (order && order.status !== 'cancelled') {
        order = {...order,status:phase === 'extended' ? 'confirmed' : 'cancelled'};
      }
    } else {
      return;
    }
    revision++;
  }

  return function view(isGuest, input) {
    if (input && (!isGuest || guestCan(input.action))) change(input);
    const extended = phase === 'extended' || phase === 'soldout';
    const lastOrder = extended ? midnight : regular;
    const main = shopHours('달틈면옥',walk,departure,lastOrder,phase === 'extended');
    const nearby = {
      bamgyeol:shopHours('밤결만두',4,departure,midnight+60),
      hanjam:shopHours('한잠식당',3,departure,21*60+30)
    };
    const member = isGuest ? 'guest' : role;
    const menu = dishes.map(dish => ({...dish,soldOut:sold.has(dish.id)}));
    return {round,phase,revision,role:member,name:names[member] || '',menu,order,
            start:clock(departure),extended,nearby,...main};
  };
}
module.exports = {createNight,timing,validInput,guestCan};
