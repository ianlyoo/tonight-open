'use strict';
const catalog = require('./data/shops.json');
const base = 22*60, start = base+55, midnight = 24*60;
const clock = t => String(Math.floor(t/60)%24).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const minutes = at => {
  const [h,m] = at.split(':').map(Number);
  return (h<12 ? h+24 : h)*60+m;
};
const slots = [90,120,150,180];
const names = {guest:'손님', owner:'달틈면옥 사장님'};
const refundPolicy = [
  {label:'사장님 수락 전',text:'전액 환불',pct:100},
  {label:'주문 마감 30분 전까지',text:'70% 환불',pct:70},
  {label:'주문 마감까지 30분 미만',text:'30% 환불',pct:30},
  {label:'마감 뒤 도착 · 노쇼',text:'환불 없음',pct:0}
];
const refundFooter = '가게 사정으로 취소되면 언제나 전액 환불 · 예시 정책';
const reasons = ['재료 소진','오늘 마감','대기 과다'];
const shopById = new Map(catalog.map(shop=>[shop.id,shop]));
const dishIds = new Set(catalog.flatMap(shop=>shop.menu.map(d=>d.id)));
const departureAt = (offset,shop,late=0) => base+offset-shop.walkMin+late;
const departures = new Set([clock(start)]);
for (const shop of catalog) for (const offset of slots) for (const late of [0,1]) {
  departures.add(clock(departureAt(offset,shop,late)));
}
function timing(lastOrder, arrival = start + 8) {
  return {arrival:clock(arrival), cutoff:clock(lastOrder), late:arrival-lastOrder, inTime:arrival<=lastOrder};
}
function shopHours(shop,departure,available=true) {
  const times = timing(minutes(shop.lastOrder),departure+shop.walkMin);
  return {store:shop.name,walk:shop.walkMin,closing:shop.closes,...times,listed:available && times.inTime};
}

const guestCan = action => ['preorder','depart','cancel','arrive'].includes(action);
const dishId = item => item.menuId ?? item.id;
const orderId = id => typeof id==='string' && /^ON-\d+$/.test(id);
const validUntil = value => slots.some(t=>value===t || value===clock(base+t));
function validInput(input) {
  if (!input || !Number.isSafeInteger(input.round) || typeof input.phase !== 'string') return false;
  const {action,items,mode='dinein',partySize=2,requests=[],memo='',pay='card'} = input;
  if (input.shopId!==undefined && !shopById.has(input.shopId)) return false;
  if (input.orderId!==undefined && !orderId(input.orderId)) return false;
  switch (action) {
    case 'signup': return typeof input.role==='string' && Object.hasOwn(names,input.role);
    case 'stock': return dishIds.has(input.id) && typeof input.soldOut==='boolean';
    case 'sale': return dishIds.has(input.id) && Number.isInteger(input.salePct) && input.salePct>=0 && input.salePct<=50;
    case 'inventory': return dishIds.has(input.id) && Number.isInteger(input.stock) && input.stock>=0 && input.stock<=99;
    case 'preorder':
      return [1,2,4,6].includes(partySize) && ['dinein','takeout'].includes(mode) && ['npay','toss','kakao','card'].includes(pay) &&
        typeof memo==='string' && memo.length<=100 && Array.isArray(requests) && requests.length<=5 &&
        requests.every(r=>typeof r==='string' && r.length<=24) &&
        Array.isArray(items) && items.length>0 && items.length<=3 &&
        items.every(i=>i && dishIds.has(dishId(i)) && Number.isInteger(i.qty) && i.qty>=1 && i.qty<=99 &&
          (i.unit===undefined || Number.isSafeInteger(i.unit))) &&
        new Set(items.map(dishId)).size===items.length;
    case 'arrive':
    case 'cancel': return orderId(input.orderId);
    case 'depart': return departures.has(input.at);
    case 'hours': return slots.includes(input.until);
    case 'accept': return orderId(input.orderId) && (input.until===undefined || validUntil(input.until));
    case 'extend': return input.until===undefined || validUntil(input.until);
    case 'decline': return input.reason===undefined || reasons.includes(input.reason);
    default: return ['withdraw','soldout','reset'].includes(action);
  }
}
const priceOf = dish => Math.round(dish.price*(100-dish.salePct)/100);
const unavailable = dish => dish.soldOut || dish.stock===0;
const makeShops = () => catalog.map(s=>({...s,menu:s.menu.map(d=>({...d,soldOut:false})),
  closes:clock(minutes(s.lastOrder)+30),phase:s.state==='extended'?'extended':'regular'}));
function publicShop({phase,...shop},departure) {
  const {listed,arrival}=shopHours(shop,departure,['regular','extended'].includes(phase));
  const state=listed ? (phase==='extended'?'extended':'open') : 'closed';
  const menu = shop.menu.map(d=>({...d,soldOut:unavailable(d)}));
  return {...shop,state,listed,arrival,menu,sale:menu.some(d=>d.salePct && !d.soldOut) && ['regular','extended'].includes(phase)};
}

// 이전 화면의 주문과 메뉴도 같은 주문 내역과 단가에서 만든다.
function currentOrder(order) {
  if (!order) return null;
  const items = order.items.map(({menuId:id,name,price,qty})=>({id,name,price,qty}));
  const status = order.status==='requested' ? 'sent' : order.status==='confirmed' ? 'confirmed' : 'cancelled';
  return {items,status,total:order.total};
}
function createNight() {
  let shops=makeShops(), shop=shops[0], orders=[], role=null, departure=start;
  let round=1, revision=0, ticket=0;
  const active = () => ['regular','extended'].includes(shop.phase);
  const pending = () => orders[0]?.status==='requested';
  const offset = () => minutes(shop.lastOrder)-base;
  const canOrder = () => active() && offset()<slots.at(-1) && !pending();
  function refund(order,store,shopCancelled=false) {
    const left=minutes(store.lastOrder)-departure;
    const tier=shopCancelled || order.status==='requested' ? 0 :
      order.etaMin>left ? 3 : left>=30 ? 1 : 2;
    const refundPct=refundPolicy[tier].pct;
    const refundAmount=refundPct===100 ? order.total : Math.round(order.total*refundPct/1000)*10;
    return {refundPct,refundAmount,keptAmount:order.total-refundAmount};
  }
  function finish(order,status,reason=null,store=shop) {
    const confirmed=order.status==='confirmed';
    if (status!=='confirmed') {
      Object.assign(order,refund(order,store,reason!=='손님 취소'));
      if (confirmed) for (const item of order.items) {
        const dish=store.menu.find(d=>d.id===item.menuId);
        dish.stock=Math.min(99,dish.stock+item.qty);
      }
    }
    order.status=status;
    order.decidedAt=new Date().toISOString();
    order.declineReason=reason;
    order.refunded=status!=='confirmed';
    if (!order.refunded) {
      order.until=shop.lastOrder;
      for (const item of order.items) shop.menu.find(d=>d.id===item.menuId).stock-=item.qty;
    }
  }
  function setHours(until) {
    shop.lastOrder=clock(base+until);
    shop.closes=clock(base+until+30);
    shop.state='extended';
    shop.phase='extended';
  }
  function place(input) {
    if (pending() || orders.length>=100) return false;
    const target=input.shopId ? shops.find(s=>s.id===input.shopId) : shop;
    if (!target || target.phase==='soldout' || departure+target.walkMin>base+slots.at(-1)) return false;
    if (!input.shopId && (!canOrder() || (shop.phase==='extended' && input.ticket!==ticket))) return false;
    const items=[];
    let subtotal=0,total=0;
    for (const item of input.items) {
      const dish=target.menu.find(d=>d.id===dishId(item));
      if (!dish || unavailable(dish) || item.qty>dish.stock) return false;
      const price=priceOf(dish);
      if (item.unit!==undefined && item.unit!==price) return false;
      subtotal+=dish.price*item.qty;
      total+=price*item.qty;
      items.push({menuId:dish.id,name:dish.name,price,qty:item.qty});
    }
    shop=target;
    if (shop.phase==='declined' || shop.phase==='withdrawn') shop.phase='regular';
    const {mode='dinein',partySize=2,requests=[],memo='',pay='card'}=input;
    orders.unshift({id:'ON-'+(2304+ticket++),shopId:shop.id,items,subtotal,discount:subtotal-total,total,
      afterCutoff:departure+shop.walkMin>minutes(shopById.get(shop.id).lastOrder),
      mode,partySize,requests:[...requests],memo:memo.trim(),pay,eta:clock(departure+shop.walkMin),etaMin:shop.walkMin,
      status:'requested',declineReason:null,until:null,createdAt:new Date().toISOString(),decidedAt:null,refunded:false});
    return true;
  }
  function change(input) {
    if (input.round!==round || input.phase!==shop.phase || !validInput(input)) return;
    const {action}=input;
    if (input.ticket!==undefined && input.ticket!==ticket) return;
    if (input.shopId && action!=='preorder' && input.shopId!==shop.id) return;
    const latest=orders[0];
    if (input.orderId && !['cancel','arrive'].includes(action) && latest?.id!==input.orderId) return;
    if (action==='signup' && !role) {
      role=input.role;
    } else if (!role) {
      return;
    } else if (action==='reset') {
      shops=makeShops();
      shop=shops[0];
      orders=[];
      departure=start;
      ticket=0;
      round++;
    } else if (action==='preorder') {
      if (!place(input)) return;
    } else if (action==='cancel' || action==='arrive') {
      const order=orders.find(o=>o.id===input.orderId);
      if (!order || order.refunded || order.arrived) return;
      if (action==='arrive') {
        if (order.status!=='confirmed') return;
        order.arrived=true;
      } else finish(order,'cancelled','손님 취소',shops.find(s=>s.id===order.shopId));
    } else if (!active()) {
      return;
    } else if (['stock','sale','inventory'].includes(action)) {
      const dish=shop.menu.find(d=>d.id===input.id);
      if (!dish) return;
      if (action==='stock') dish.soldOut=input.soldOut;
      if (action==='sale') dish.salePct=input.salePct;
      if (action==='inventory') dish.stock=input.stock;
      if (pending() && latest.items.some(i=>i.menuId===dish.id && (unavailable(dish) || i.qty>dish.stock))) {
        finish(latest,'cancelled','재료 소진');
      }
    } else if (action==='depart' && shop.phase==='extended' && !pending()) {
      departure=minutes(input.at);
    } else if (action==='hours' && shop.phase==='extended' && !pending()) {
      if (base+input.until<departure || offset()===input.until) return;
      setHours(input.until);
    } else if (action==='extend' || action==='accept') {
      if ((action==='accept' || input.orderId || shop.phase==='extended') && !pending()) return;
      const until=typeof input.until==='string' ? minutes(input.until)-base :
        input.until ?? (action==='accept' ? offset() : midnight-base);
      if (until<offset() || (until===offset() && action==='extend') || base+until<departure) return;
      if (pending()) {
        if (base+until<minutes(latest.eta)) return;
        latest.extended=until>offset();
      }
      if (until>offset()) setHours(until);
      if (pending()) finish(latest,'confirmed');
    } else if (action==='decline') {
      if (!pending() && (input.orderId || shop.phase==='extended')) return;
      if (pending()) finish(latest,'declined',input.reason || '오늘 마감');
      if (shop.phase==='regular' && shop.state==='closed') shop.phase='declined';
    } else if (shop.phase==='extended' && (action==='withdraw' || action==='soldout')) {
      const sold=action==='soldout';
      shop.phase=sold?'soldout':'withdrawn';
      shop.state='closed';
      if (sold) {
        for (const d of shop.menu) d.soldOut=true;
      } else {
        departure=start;
        shop.lastOrder=shopById.get(shop.id).lastOrder;
        shop.closes=clock(minutes(shop.lastOrder)+30);
      }
      for (const order of orders) if (order.shopId===shop.id && !order.refunded && !order.arrived) {
        finish(order,'cancelled',sold?'재료 소진':'오늘 마감');
      }
    } else return;
    revision++;
  }
  return function view(isGuest,input) {
    if (input && (!isGuest || guestCan(input.action))) change(input);
    const {phase}=shop;
    const extended=phase==='extended' || phase==='soldout';
    const main=shopHours(shop,departure,active());
    const nearby=Object.fromEntries(shops.slice(1,3).map(s=>[s.id,shopHours(s,departure,s.state!=='closed')]));
    const member=isGuest?'guest':role;
    const menu=shop.menu.map(d=>({id:d.id,name:d.name,price:priceOf(d),regularPrice:d.price,
      salePct:d.salePct,soldOut:unavailable(d),stock:d.stock}));
    const until=offset();
    const times=slots.map(t=>({until:t,at:clock(base+t),past:base+t<(pending() ? minutes(orders[0].eta) : departure)}));
    const last=minutes(shop.lastOrder)-shop.walkMin;
    const starts=[...new Set([start,departure,last,last+1])].sort((a,b)=>a-b).map(clock);
    const confirmed=orders.filter(o=>o.shopId===shop.id && o.status==='confirmed');
    const extensions=confirmed.filter(o=>o.extended);
    const receipts=structuredClone(orders);
    let keptTotal=0;
    for (const order of receipts) {
      if (order.arrived) continue;
      if (!order.refunded) Object.assign(order,refund(order,shops.find(s=>s.id===order.shopId)));
      else if (order.shopId===shop.id) keptTotal+=order.keptAmount;
    }
    return {round,phase,revision,role:member,name:names[member] || '',menu,order:currentOrder(orders[0]),
      now:clock(departure),shops:shops.map(s=>publicShop(s,departure)),shopId:shop.id,ownerShopId:shop.id,orders:receipts,
      refundPolicy,refundFooter,keptTotal,extendedCount:extensions.length,
      extensionTotal:extensions.reduce((sum,o)=>sum+o.total,0),
      regularUntil:minutes(shopById.get(shop.id).lastOrder)-base,
      until,times,starts,ticket,confirmed:confirmed.length,confirmedTotal:confirmed.reduce((sum,o)=>sum+o.total,0),
      canOrder:canOrder(),start:clock(departure),extended,nearby,...main};
  };
}
module.exports={createNight,timing,validInput,guestCan};
