'use strict';

const byId = id => document.getElementById(id);
const body = document.body;
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
if (!guest) history.replaceState({shop:id}, '');

const won = value => value.toLocaleString('ko-KR')+'원';
const more = byId('moreSheet');
const menu = byId('menuSheet');
const invite = byId('invite');
const source = byId('sourceSheet');
let state, current, sending, timer, read, viewingResult;

const chime = byId('chime');
let audio, waitingFor, clockTimer;
function enableAudio() {
  if (!window.AudioContext || chime.getAttribute('aria-pressed')==='false') return;
  audio ??= new AudioContext();
  if (audio.state==='suspended') audio.resume();
}
for (const entry of document.querySelectorAll('[data-role=owner],#pair,#toOwner,#other')) {
  entry.addEventListener('click',enableAudio);
}
function ring() {
  if (audio?.state!=='running' || chime.getAttribute('aria-pressed')==='false') return;
  [660,880].forEach((hz,i)=>{
    const tone=audio.createOscillator(), volume=audio.createGain();
    const at=audio.currentTime+i*.12;
    tone.frequency.value=hz;
    volume.gain.setValueAtTime(0,at);
    volume.gain.linearRampToValueAtTime(.075,at+.015);
    volume.gain.exponentialRampToValueAtTime(.0001,at+.4);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at+.41);
  });
}
chime.onclick = () => {
  const enabled = chime.getAttribute('aria-pressed')==='false';
  chime.setAttribute('aria-pressed',enabled);
  chime.title = enabled ? '주문 알림음 끄기' : '주문 알림음 켜기';
  if (enabled) enableAudio();
};
function trackRequest(s) {
  const order = s.orders[0];
  const pending = order?.status==='requested';
  const key = pending ? s.round+'-'+order.id : null;
  if (key===waitingFor) return;
  waitingFor=key;
  clearInterval(clockTimer);
  const time=byId('waitTime');
  time.hidden=!pending;
  if (!pending) return;
  const start=Date.parse(order.createdAt);
  const tick=()=>{
    const seconds=Math.max(0,Math.floor((Date.now()-start)/1000));
    time.textContent=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  };
  tick();
  clockTimer=setInterval(tick,1000);
  if (!byId('owner').hidden) ring();
}

// 가입한 유형은 그대로 두고, 한 휴대폰에서만 다른 쪽 화면을 둘러볼 수 있다.
function workspace() {
  if (!state?.role) return;
  const owner = !guest && current === 'owner';
  body.dataset.mode = owner ? 'owner' : 'guest';
  byId('owner').hidden = !owner;
  if (owner) demand.load();
  byId('guest').hidden = owner;
  byId('chime').hidden = byId('board').hidden = !owner;
  if (owner && !menu.open) showMenu();
  byId('other').hidden = !!guest;
  byId('other').querySelector('span').textContent = owner ? '손님 화면 보기' : '사장님 화면 보기';
  byId('other').querySelector('use').setAttribute('href',owner ? '#person' : '#shop');
  byId('restart').hidden = !!guest;
  const solo = !guest && !state.paired && !body.dataset.connection;
  const status = state.order?.status;
  const result = solo && state.phase !== 'regular' && (status === 'confirmed' || status === 'cancelled');
  byId('toOwner').hidden = selected !== primary || !solo || status !== 'sent';
  byId('toGuest').hidden = !result;
  byId('replay').hidden = selected !== primary || !result || !viewingResult;
}
function preview(event) {
  more.close();
  viewingResult = event.currentTarget.id === 'toGuest';
  if (event.currentTarget.id === 'toOwner') demand.reset();
  current = current === 'guest' ? 'owner' : 'guest';
  if (viewingResult) selectShop(primary);
  workspace();
  byId('more').focus({preventScroll:true});
}
byId('toGuest').onclick = byId('toOwner').onclick = byId('other').onclick = preview;
byId('more').onclick = () => more.showModal();
byId('source').onclick = () => {
  more.close();
  demand.load();
  source.showModal();
};
byId('closeSource').onclick = () => source.close();
byId('dataSource').onclick = byId('source').onclick;
byId('close').onclick = () => invite.close();
byId('closeMenu').onclick = () => menu.close();
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientY < b.top || e.clientX > b.right || e.clientY > b.bottom) dialog.close();
  };
}

function setDisabled(button, disabled, pending = false) {
  button.disabled = disabled;
  button.setAttribute('aria-disabled', disabled || pending);
}

// 도로 좌표는 미터 단위다. 지도를 돌리거나 확대해도 핀과 글자는 같은 크기로 둔다.
const city = byId('city');
const map = city.parentElement;
const terrain = byId('terrain');
const sheet = document.querySelector('.store');
const line = byId('line');
const mainPin = city.querySelector('.dest');
const primary = mainPin.dataset.shop;
const badge = byId('badge');
// 선택은 이 지도에만 남는다. 같은 QR을 보는 다른 손님에게도 보내지 않는다.
let selected = primary;
const shopAt = key => key === primary ? state : state.nearby[key];
// 마지막 좌표는 간판의 당김줄, 각 도로의 숫자는 그 구간까지 걸은 거리(m)다.
const routes = {
  [primary]:{
    path:line.getAttribute('d'),
    legs:[['성수일로4길',95],['연무장7길',156],['연무장7가길',286],
          ['연무장9길',406],['성수일로6길',467],['성수이로20길',528],['연무장11길',581]]
  },
  bamgyeol:{
    path:'M100,459 130,437 154,383 277,430 331,449 353,457',
    legs:[['성수일로4길',95],['연무장길',308]]
  },
  hanjam:{path:'M100,459 130,437 154,383 185,297 212,307'}
};
const pins = Object.entries(routes).map(([key,route]) => {
  const pin = key === primary ? mainPin : mainPin.cloneNode(true);
  pin.dataset.shop = key;
  pin.dataset.xy = route.path.split(' ').at(-1)+',0';
  pin.onclick = e => { if (!e.detail || !moved) selectShop(key); };
  pin.onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      selectShop(key);
    }
  };
  byId('labels').append(pin);
  return pin;
});
const saleChip = byId('saleChip');
mainPin.append(saleChip);
const labels = [...city.querySelectorAll('[data-xy]')].map(node => {
  const [x, y, angle] = node.dataset.xy.split(',').map(Number);
  return {node, x, y, angle, street:node.tagName === 'text'};
});
const streets = labels.filter(label => label.street);
const exitPin = labels.find(p => p.node.classList.contains('origin'));
const shopPin = labels.find(p => p.node === mainPin);
const obstacles = map.querySelectorAll('.pin,.zoom');
const station = city.querySelector('.station');
const credit = map.querySelector('.attr');
let zoom = 1, dx = 0, dy = 0, drag, moved;

function placeMap() {
  const w = map.clientWidth, h = map.clientHeight;
  if (!w || !h) return;
  const visibleHeight = Math.min(h, sheet.getBoundingClientRect().top - map.getBoundingClientRect().top);
  const portrait = h > w;
  const compact = h < 240;
  // 지도가 낮으면 경로를 가로로 눕혀 출발지 아래에 이름을 놓을 자리를 둔다.
  const short = h < 164;
  const bearing = portrait ? -27 : short ? 33 : compact ? 21 : 0;
  map.classList.toggle('compact', compact);
  map.classList.toggle('short', short);
  const cos = Math.cos(bearing * Math.PI/180), sin = Math.sin(bearing * Math.PI/180);
  // 당김줄이 도착점이다. 양쪽 핀과 가게 이름까지 포함해 가운데를 맞춘다.
  const xOf = p => p.x*cos - p.y*sin;
  const startX = xOf(exitPin), endX = xOf(shopPin);
  const left = 16 - exitPin.node.getBBox().x;
  const tag = city.querySelector('.dest .place').getBBox();
  const right = 16 + tag.x + tag.width;
  const fit = compact ? Math.min(w/620, h/340) :
    portrait ? Math.min(w/365, (visibleHeight-150)/350) : Math.min(w/568, (h-20)/390);
  const k = Math.min(fit, (w-left-right)/(endX-startX)) * zoom;
  map.classList.toggle('stacked',k < .75);
  const cx = (w+left-right-(startX+endX)*k)/2 + dx;
  const midX = portrait ? 289 : 304, midY = portrait ? 342 : 310;
  const centerY = short ? h/2 - 4 : compact ? Math.max(74, h*.39) : h/2 - 8;
  const cy = centerY - (midX*sin + midY*cos)*k + dy;

  city.setAttribute('viewBox', '0 0 '+w+' '+h);
  terrain.setAttribute('transform', 'translate('+cx+' '+cy+') rotate('+bearing+') scale('+k+')');
  terrain.style.setProperty('--pixel', 1/k+'px');
  for (const {node, x, y, angle, street} of labels) {
    const tilt = street ? angle+bearing : 0;
    const left = cx + (x*cos-y*sin)*k, top = cy + (x*sin+y*cos)*k;
    node.setAttribute('transform', 'translate('+left+' '+top+') rotate('+(tilt < -90 ? tilt+180 : tilt)+')');
  }
  // 지도를 밀면 출처는 간판과 출발지를 피해 위로 옮기고, 도로명은 빈 곳에만 둔다.
  credit.classList.remove('raised');
  const bounds = city.getBoundingClientRect();
  const bottom = Math.min(bounds.bottom-4, sheet.getBoundingClientRect().top-4);
  const fixed = [...obstacles].map(node => node.getBoundingClientRect());
  const crowded = r => fixed.some(f => f.width && r.left < f.right+5 && r.right > f.left-5 && r.top < f.bottom+5 && r.bottom > f.top-5);
  if (crowded(credit.getBoundingClientRect())) credit.classList.add('raised');
  fixed.push(credit.getBoundingClientRect());
  const stop = station.getBoundingClientRect();
  const showStation = stop.top >= bounds.top+3 && stop.right <= bounds.right-3 && !crowded(stop);
  station.style.visibility = showStation ? 'visible' : 'hidden';
  if (showStation) fixed.push(stop);
  for (const {node} of streets) {
    const r = node.getBoundingClientRect();
    const clipped = r.left < bounds.left+4 || r.right > bounds.right-4 || r.top < bounds.top+4 || r.bottom > bottom;
    const alongRoute = routes[selected].legs?.some(([name]) => name === node.textContent);
    const busy = alongRoute || crowded(r);
    node.style.visibility = clipped || busy ? 'hidden' : 'visible';
    if (!clipped && !busy) fixed.push(r);
  }
  setDisabled(byId('minus'), zoom === 1);
  setDisabled(byId('plus'), zoom === 2.4);
}

function center() {
  zoom = 1;
  dx = dy = 0;
  placeMap();
}
new ResizeObserver(placeMap).observe(map);
document.fonts.ready.then(placeMap);
city.ondblclick = center;
byId('plus').onclick = () => {
  zoom = Math.min(zoom*1.3, 2.4);
  placeMap();
};
byId('minus').onclick = () => {
  zoom = Math.max(zoom/1.3, 1);
  if (zoom === 1) center();
  else placeMap();
};
city.onpointerdown = e => {
  if (!e.isPrimary) return;
  (e.target.closest('[data-shop]') || city).setPointerCapture(e.pointerId);
  moved = false;
  drag = [e.clientX-dx, e.clientY-dy];
};
city.onpointermove = e => {
  if (!drag || !e.isPrimary) return;
  if (!moved && Math.hypot(e.clientX-drag[0]-dx,e.clientY-drag[1]-dy) < 5) return;
  moved = true;
  const x = map.clientWidth*(zoom-.9)/2, y = map.clientHeight*(zoom-.85)/2;
  dx = Math.max(-x, Math.min(x, e.clientX-drag[0]));
  dy = Math.max(-y, Math.min(y, e.clientY-drag[1]));
  placeMap();
};
city.onlostpointercapture = () => drag = null;

let step = -1;
function guide(index) {
  step = index;
  const on = step >= 0;
  const shop = shopAt(selected);
  body.classList.toggle('guiding', on);
  byId('hours').hidden = on || !!body.dataset.connection;
  byId('next').hidden = byId('directions').parentElement.hidden = !on;
  const waiting = shop.order?.status === 'sent';
  byId('routeActions').hidden = on || waiting || (!shop.listed && shop.phase !== 'extended');
  byId('guide').hidden = byId('routeActions').hidden;
  byId('again').hidden = shop.phase !== 'extended' || !shop.canOrder;
  byId('again').textContent = shop.confirmed ? '추가 주문' : '미리 주문하기';
  if (on) {
    const {legs} = routes[selected];
    const [street, end] = legs[step];
    const start = step ? legs[step-1][1] : 0;
    byId('directions').textContent = (step+1)+'/'+legs.length+' · '+street+' 따라 '+(end-start)+'m';
    byId('stop').hidden = selected !== primary;
    byId('next').textContent = step < legs.length-1 ? '다음 구간' :
      selected === primary ? '첫 구간부터 다시 걷기' : '안내 끝내기';
    byId('leg').setAttribute('stroke-dasharray', '0 '+start+' '+(end-start)+' 600');
    center();
  }
}
byId('guide').onclick = () => guide(0);
byId('stop').onclick = () => guide(-1);
byId('next').onclick = () => {
  const next = (step+1) % routes[selected].legs.length;
  guide(next === 0 && selected !== primary ? -1 : next);
};

// 손님 링크에는 초대용 키만 넣는다. QR을 열기 전에는 생성 코드를 받지 않는다.
const qr = byId('qr');
function drawQR(value) {
  const code = qrcode(0,'M');
  code.addData(value);
  code.make();
  const size = code.getModuleCount();
  qr.width = qr.height = (size+8)*10;
  const ctx = qr.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0,0,qr.width,qr.height);
  ctx.fillStyle = 'black';
  for (let y=0; y<size; y++) {
    for (let x=0; x<size; x++) {
      if (code.isDark(y,x)) ctx.fillRect((x+4)*10,(y+4)*10,10,10);
    }
  }
  qr.hidden = false;
  byId('qrStatus').textContent = '';
}
const connections = byId('connections');
const tryLink = byId('tryLink');
function showQR(value,title,hint,demo) {
  byId('qrTitle').textContent = title;
  byId('qrHint').textContent = hint;
  qr.setAttribute('aria-label',title+' QR');
  byId('linkOptions').hidden = tryLink.hidden = !demo;
  tryLink.disabled = false;
  qr.classList.toggle('compactQR',demo);
  byId('close').className = demo ? 'quiet' : 'action primary';
  invite.showModal();
  if (window.qrcode) return drawQR(value);
  qr.hidden = true;
  byId('qrStatus').textContent = 'QR을 준비하고 있어요.';
  const script = document.createElement('script');
  script.src = 'qrcode.js';
  script.onload = () => { if (invite.open) drawQR(value); };
  script.onerror = () => byId('qrStatus').textContent = 'QR을 다시 열어 주세요.';
  document.head.append(script);
}
byId('pair').onclick = () => {
  const url = new URL('.', location.href);
  url.hash = 'guest='+state.invite;
  showQR(url.href,'손님 폰 연결','손님 폰으로 QR을 찍어 주세요.',false);
};
const services = {
  pos:['POS 단말기 연동','지금 동기화','방금 동기화됨'],
  place:['네이버 스마트플레이스','매장 QR 크게 보기','매장 QR 줄이기'],
  pay:['간편결제 정산 계좌','정산 미리보기','정산 미리보기']
};
for (const control of byId('linkOptions').querySelectorAll('button')) {
  control.onclick = () => control.setAttribute('aria-checked',control.getAttribute('aria-checked')!=='true');
}
let syncProgress;
invite.onclose = () => clearTimeout(syncProgress);
for (const button of connections.querySelectorAll('[data-service]')) {
  button.onclick = () => {
    const key = button.dataset.service;
    const [name,label,result] = services[key];
    byId('kioskOption').hidden = key!=='pos';
    byId('alertOption').hidden = key!=='place';
    byId('settleAccount').hidden = key!=='pay';
    tryLink.textContent = label;
    tryLink.onclick = () => {
      if (key==='pay') return byId('settleSheet').showModal();
      if (key==='place') {
        tryLink.textContent = qr.classList.toggle('compactQR') ? label : result;
        return;
      }
      tryLink.disabled = true;
      tryLink.textContent = '동기화 중';
      syncProgress = setTimeout(()=>{
        button.dataset.active = 'true';
        button.querySelector('small').textContent = '시연 완료';
        tryLink.textContent = result;
      },400);
    };
    showQR('DEMO ONLY / '+key.toUpperCase(),name+' · 시연','시연용 QR · 실제 플랫폼 연결 없음',true);
  };
}

const stockSheet = byId('stockSheet');
function stockQuantity(value) {
  byId('stockQuantity').value = value;
  byId('stockMinus').disabled = value<=0;
  byId('stockPlus').disabled = value>=99;
}
byId('stockMinus').onclick = () => stockQuantity(Number(byId('stockQuantity').value)-1);
byId('stockPlus').onclick = () => stockQuantity(Number(byId('stockQuantity').value)+1);
byId('closeStock').onclick = () => stockSheet.close();
byId('closeSettle').onclick = () => byId('settleSheet').close();
byId('settleStrip').onclick = byId('settle').onclick = () => byId('settleSheet').showModal();

// 메뉴 가격과 판매 여부는 두 화면이 함께 쓰고, 보내기 전 수량은 이 화면에만 둔다.
const cart = new Map();
const rows = new Map();
function addDish(dish) {
  const row = byId('dish').content.firstElementChild.cloneNode(true);
  row.dataset.dish = dish.id;
  row.querySelector('use').setAttribute('href','#'+dish.id);
  row.querySelector('h3').textContent = dish.name;
  row.querySelector('.stockCount').onclick = () => {
    const currentDish = state.menu.find(d=>d.id===dish.id);
    byId('stockTitle').textContent = currentDish.name+' 재고';
    byId('saveStock').dataset.id = dish.id;
    stockQuantity(currentDish.stock);
    stockSheet.showModal();
  };
  for (const toggle of row.querySelectorAll('.switch')) {
    toggle.dataset.id = dish.id;
    toggle.setAttribute('aria-label',dish.name+' '+(toggle.dataset.action === 'sale' ? '타임세일' : '품절'));
    toggle.onclick = () => sync(toggle);
  }
  for (const control of row.querySelectorAll('[data-step]')) {
    const step = Number(control.dataset.step);
    control.setAttribute('aria-label',dish.name+(step < 0 ? ' 빼기' : ' 담기'));
    control.onclick = () => {
      cart.set(dish.id,(cart.get(dish.id) || 0)+step);
      byId('stockNotice').hidden = true;
      showMenu();
    };
  }
  byId('dishes').append(row);
  rows.set(dish.id,row);
  return row;
}
function showMenu() {
  const editing = !menu.open || menu.dataset.view === 'owner';
  const menuRows = byId('menuRows');
  if (!menu.open && menuRows.parentNode !== byId('menuManager')) byId('menuManager').append(menuRows);
  byId('menuName').textContent = state.store;
  const active = ['regular','extended'].includes(state.phase);
  const notice = byId('stockNotice');
  byId('checkout').hidden = editing;
  byId('menuHint').firstElementChild.textContent = editing ? '타임세일 20% 할인' : '시연용 · 실제 결제 없음';
  if (editing) {
    const pending = state.order?.status === 'sent';
    notice.hidden = active && !pending && state.order?.status !== 'confirmed';
    notice.textContent = !active ? '오늘 주문은 끝났어요.' : pending ?
      '주문 메뉴 품절 시 자동 취소' : '확정된 주문은 유지돼요';
  } else if (state.menu.some(dish => dish.soldOut && cart.get(dish.id))) {
    cart.clear();
    notice.hidden = false;
    notice.textContent = '품절된 메뉴가 있어요. 다시 골라 주세요.';
  }
  let total = 0;
  for (const dish of state.menu) {
    const row = rows.get(dish.id) || addDish(dish);
    const qty = cart.get(dish.id) || 0;
    total += dish.price * qty;
    const remaining = row.querySelector('.stockCount');
    remaining.hidden = !editing;
    remaining.disabled = !active || !!sending;
    remaining.textContent = '남은 '+dish.stock+'접시';
    remaining.setAttribute('aria-label',dish.name+' 재고 조절 · '+dish.stock+'접시');
    row.dataset.soldOut = dish.soldOut;
    row.querySelector('.quantity').hidden = editing || dish.soldOut;
    row.querySelector('.out').hidden = editing || !dish.soldOut;
    row.querySelector('output').textContent = qty;
    row.querySelector('[data-step="-1"]').disabled = !!sending || qty === 0;
    row.querySelector('[data-step="1"]').disabled = !!sending || qty >= dish.stock;
    const discounted = dish.sale && (editing || !dish.soldOut);
    row.dataset.sale = dish.sale;
    row.querySelector('.discount').hidden = !discounted || editing;
    const original = row.querySelector('s');
    original.hidden = !discounted;
    original.textContent = discounted ? won(dish.regularPrice) : '';
    row.querySelector('.dishInfo p span').textContent = won(discounted ? dish.price : dish.regularPrice);
    for (const toggle of row.querySelectorAll('.switch')) {
      toggle.hidden = !editing;
      toggle.disabled = !active || !!sending;
      toggle.setAttribute('aria-checked',toggle.dataset.action === 'sale' ? dish.sale : dish.soldOut);
    }
  }
  byId('sendOrder').textContent = '선주문 보내기 · '+won(total);
  setDisabled(byId('sendOrder'),!total || !!sending || editing);
}
function openMenu(view) {
  menu.dataset.view = view;
  cart.clear();
  byId('stockNotice').hidden = true;
  byId('checkout').before(byId('menuRows'));
  menu.showModal();
  showMenu();
}
menu.onclose = () => {
  if (state?.role && !byId('owner').hidden) showMenu();
};
byId('again').onclick = byId('preorder').onclick = () => openMenu('guest');
byId('board').onclick = () => openMenu('owner');

const endings = {
  declined:['오늘은 밤 11시에 주문을 마쳐요','예정대로 닫아요','주문 마감'],
  withdrawn:['사장님이 연장을 취소했어요','연장을 취소했어요','주문 마감'],
  soldout:['재료가 다 떨어졌어요','오늘 주문은 끝났어요','재료 소진']
};
const describe = order => order.items.map(i => i.name+' '+i.qty+'개').join(' · ');
const choices = [...document.querySelectorAll('[data-action=depart]')];
function selectShop(key) {
  if (selected === key) return;
  selected = key;
  step = -1;
  workspace();
  renderGuest();
  updateButtons();
  center();
}
function renderGuest() {
  const s = shopAt(selected);
  const nearby = selected !== primary;
  for (const pin of pins) {
    const key = pin.dataset.shop;
    const shop = shopAt(key);
    const active = key === selected;
    pin.classList.toggle('dest',active);
    pin.setAttribute('aria-pressed',active);
    pin.setAttribute('aria-label',shop.store);
    pin.dataset.lit = shop.listed;
    pin.querySelector('.place text').textContent = shop.store;
    if (active) pin.querySelector('.place').append(badge);
  }
  line.setAttribute('d',routes[selected].path);
  body.dataset.ready = s.listed;
  city.setAttribute('aria-label','성수 공연장 출구에서 '+s.store+'까지 걷는 길');
  sheet.setAttribute('aria-label',s.store);
  byId('shopName').textContent = s.store;
  const onSale = !endings[state.phase] && state.menu.some(dish => dish.sale && !dish.soldOut);
  saleChip.toggleAttribute('hidden',!onSale);
  mainPin.setAttribute('aria-description',onSale ? '타임세일' : '');
  const end = endings[s.phase], status = s.order?.status;
  const sent = status === 'sent';
  const extended = s.phase === 'extended';
  const cancelled = status === 'cancelled';
  const closed = cancelled && s.phase === 'declined';
  byId('start').textContent = state.start;
  for (const key of ['arrival','cutoff','closing']) byId(key).textContent = s[key];
  byId('walk').textContent = s.walk+'분';
  byId('walking').hidden = false;
  byId('departures').hidden = !extended;
  choices.forEach((button,i) => {
    button.hidden = !state.starts[i];
    button.textContent = button.dataset.at = state.starts[i] || '';
    button.setAttribute('aria-pressed',button.dataset.at === state.start);
  });
  byId('tagText').textContent = end ? end[2] : s.listed ? '주문 가능' : nearby ? '영업 마감' : '늦어요';
  let verdict;
  if (nearby) verdict = s.listed ? '지금 가면 주문할 수 있어요' : '오늘 영업은 끝났어요';
  else if (closed) verdict = '오늘은 마감 · 주문 자동 취소';
  else if (end) verdict = end[0];
  else if (sent) verdict = extended ? '추가 주문을 보냈어요' : '선주문을 보냈어요';
  else if (s.late > 0) verdict = '주문 마감보다 '+s.late+'분 늦어요';
  else if (!s.late) verdict = '딱 맞춰 도착해요';
  else verdict = -s.late+'분 여유 있어요';
  byId('verdict').textContent = verdict;

  const note = byId('orderNote');
  let text = '';
  if (sent) text = describe(s.order)+' · '+won(s.order.total);
  if (cancelled && !closed) text = end ? '선주문은 자동 취소됐어요' : '품절로 선주문이 자동 취소됐어요';
  if (extended && cancelled) text = s.confirmed ? '추가 주문 취소 · 기존 주문 확정' : '선주문이 자동 취소됐어요';
  if (cancelled && state.orders[0]?.refunded) text = (state.orders[0].declineReason || '주문 취소')+' · 전액 자동 환불';
  if (status === 'confirmed') text = s.listed ? '주문 확정 · 도착하면 바로 준비돼요' : '주문 확정 · 출발 시각을 앞당겨 주세요';
  note.hidden = !text;
  note.querySelector('span').textContent = text;
  note.querySelector('svg').toggleAttribute('hidden',status !== 'confirmed' || !s.listed);
  byId('preorder').hidden = s.phase !== 'regular' || sent;
  if (!s.listed || step < 0) guide(-1);
  if (sent || (end && cancelled && !closed)) byId('hours').hidden = true;
}
const hours = [...byId('closingTimes').querySelectorAll('button')];
let chosen;
function choose(s,until) {
  const pending = s.order?.status === 'sent';
  const deciding = s.phase === 'regular' || pending;
  const keep = s.until === s.times.at(-1).until;
  chosen = s.times.find(t=>t.until === until);
  if (deciding && (!chosen || chosen.until <= s.until)) {
    chosen = keep ? s.times.at(-1) : s.times.find(t=>t.until >= (s.until <= 60 ? 120 : s.until+30));
  }
  if (!deciding) chosen = s.times.find(t=>t.until === s.until);
  byId('closingTimes').hidden = !!endings[s.phase];
  hours.forEach((b,i) => {
    const time = s.times[i];
    b.setAttribute('aria-pressed',time === chosen);
    b.disabled = time.past || (deciding && time.until <= s.until);
  });
  if (deciding) {
    document.querySelector('[data-action=extend] span').textContent =
      chosen.at+(pending ? '까지 열고 수락' : '까지 열기');
  }
  demand.update(s,deciding && !keep ? chosen : null);
}
const groupFor = order => order?.refunded ? 'closed' : order?.status || 'requested';
const queueTabs = [...byId('queueTabs').querySelectorAll('button')];
let selectedQueue, latestDecision;
function listOrders(container,group) {
  const orders = state.orders.filter(o=>o.shopId===state.shopId && groupFor(o)===group);
  container.replaceChildren();
  if (!orders.length) container.textContent = '주문이 없어요';
  for (const order of orders) {
    const line = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = '#'+order.id+' · '+won(order.total);
    const detail = document.createElement('span');
    detail.textContent = order.refunded ? (order.declineReason || '취소')+' · 전액 환불' :
      order.eta+' 도착 · '+(order.mode==='dinein'?'매장 식사':'포장');
    const dishes = document.createElement('p');
    dishes.textContent = [describe(order),...order.requests,order.memo].filter(Boolean).join(' · ');
    line.append(title,detail,dishes);
    container.append(line);
  }
}
function paintQueue() {
  const latest = state.orders[0];
  const group = groupFor(latest);
  if (latestDecision!==latest?.id+group) {
    latestDecision=latest?.id+group;
    selectedQueue=group;
  }
  for (const tab of queueTabs) tab.setAttribute('aria-pressed',selectedQueue===tab.dataset.queue);
  const current = selectedQueue===group;
  document.querySelector('.money').hidden = !current || (!!endings[state.phase] && !latest);
  document.querySelector('.controls').hidden = !current;
  byId('pastOrders').hidden = current;
  if (!current) listOrders(byId('pastOrders'),selectedQueue);
}
for (const tab of queueTabs) tab.onclick = () => {
  selectedQueue = tab.dataset.queue;
  paintQueue();
};
byId('previous').onclick = () => {
  listOrders(byId('historyList'),'confirmed');
  byId('historySheet').showModal();
};
byId('closeHistory').onclick = () => byId('historySheet').close();

function renderOwner(s) {
  const end = endings[s.phase];
  const regular = s.phase === 'regular', extended = s.phase === 'extended';
  const order = s.order;
  trackRequest(s);
  choose(s,chosen?.until);
  const pending = order?.status === 'sent';
  byId('storeName').textContent = s.store+' 성수점';
  byId('shopState').textContent = end ? '영업 종료' : extended ? '연장 영업 중' :
    s.listed ? '영업 중' : '마감 대기';
  byId('shopClock').textContent = s.now;
  const fee = Math.round(s.confirmedTotal*.05);
  byId('revenue').textContent = byId('gross').textContent = won(s.confirmedTotal);
  byId('fee').textContent = '−'+won(fee);
  byId('net').textContent = byId('settlement').textContent = won(s.confirmedTotal-fee);
  byId('paidCount').textContent = '확정 '+s.confirmed+'건';
  byId('orderCount').textContent = (s.confirmed+Number(pending))+'건';
  byId('orderTotal').textContent = won(s.confirmedTotal+(pending ? order.total : 0));
  byId('statusLabel').textContent = end ? '영업 상태' : '주문 마감';
  byId('ownerStatus').textContent = end ? end[2] : s.cutoff;
  byId('closeTime').textContent = end ? '오늘 주문 종료' : '문 닫음 '+s.closing;
  paintQueue();
  byId('orderHeading').textContent = order?.status === 'confirmed' ? '확정된 주문' :
    order?.status === 'cancelled' ? '자동 취소된 주문' : '들어온 연장 주문';
  byId('amount').textContent = order ? won(order.total) : '0원';
  const receipt = s.orders[0];
  byId('orderInfo').hidden = !receipt;
  const memo = receipt ? [...receipt.requests,receipt.memo].filter(Boolean).join(' · ') : '';
  byId('orderMemo').hidden = !memo;
  byId('orderMemo').querySelector('span').textContent = byId('memoText').textContent = memo;
  if (receipt) {
    byId('orderNumber').textContent = '#'+receipt.id;
    byId('orderMode').textContent = receipt.mode === 'dinein' ? '매장 식사' : '포장';
    byId('orderEta').textContent = receipt.refunded ? (receipt.declineReason || '취소')+' · 전액 환불' :
      receipt.eta+' 도착 · '+receipt.etaMin+'분 뒤';
  }
  if (!pending || byId('reasonSheet').dataset.order !== receipt.id) byId('reasonSheet').close();
  const items = byId('items');
  items.replaceChildren();
  if (!order) items.textContent = '아직 들어온 주문이 없어요';
  for (const item of order?.items || []) {
    const row = document.createElement('div');
    row.className = 'lineItem';
    const food = document.createElementNS('http://www.w3.org/2000/svg','svg');
    food.setAttribute('viewBox','0 0 48 48');
    food.setAttribute('aria-hidden','true');
    food.setAttribute('class','icon food');
    const icon = document.createElementNS(food.namespaceURI,'use');
    icon.setAttribute('href','#'+item.id);
    food.append(icon);
    const qty = document.createElement('span');
    qty.textContent = item.qty+'개';
    const amount = document.createElement('strong');
    amount.textContent = won(item.price*item.qty);
    row.append(food,item.name,qty,amount);
    items.append(row);
  }
  const previous = byId('previous');
  const accepted = order?.status === 'confirmed';
  previous.hidden = s.confirmed <= Number(accepted);
  previous.textContent = previous.hidden ? '' :
    (accepted ? '누적' : '기존')+' 확정 '+s.confirmed+'건 · '+won(s.confirmedTotal);
  document.querySelector('[data-action=decline]').textContent = extended ?
    '마감 유지 (추가 주문 취소)' : pending ? '오늘은 마감 (자동 취소)' : '오늘은 마감';
  document.querySelector('.choices').hidden = !!end;
  for (const button of document.querySelectorAll('.controls [data-action]:not([data-action=hours])')) {
    const {action} = button.dataset;
    button.hidden = action === 'extend' || action === 'decline' ? !regular && !pending : !extended || pending;
  }
  byId('notified').hidden = !extended || pending;
  byId('notified').querySelector('span').textContent = accepted ?
    '선주문을 확정했어요' : s.confirmed ? '기존 주문은 유지돼요' : s.cutoff+'까지 주문받아요';
}
function render(s) {
  if (state?.shopId !== s.shopId) {
    chosen = null;
    stockSheet.close();
    cart.clear();
    rows.clear();
    byId('dishes').replaceChildren();
    menu.close();
  }
  const fresh = s.round !== state?.round || s.invite !== state?.invite;
  const recenter = fresh || s.phase !== state.phase || s.start !== state.start;
  state = s;
  delete body.dataset.connection;
  byId('connection').hidden = true;
  byId('signup').hidden = !!s.role;
  byId('app').hidden = !s.role;
  if (fresh) {
    chosen = null;
    current = s.role;
    selected = primary;
    step = -1;
    viewingResult = false;
    for (const button of connections.querySelectorAll('[data-active]')) {
      delete button.dataset.active;
      button.querySelector('small').textContent = '시연';
    }
    for (const toggle of byId('linkOptions').querySelectorAll('button')) toggle.setAttribute('aria-checked','false');
    latestDecision = null;
    demand.reset();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  }
  if (!s.role) return;
  body.dataset.phase = s.phase;
  body.dataset.order = s.order?.status || 'none';
  if (menu.open && menu.dataset.view === 'guest' && !s.canOrder) menu.close();
  workspace();
  renderGuest();
  if (!guest) renderOwner(s);
  if (recenter) center();
  else placeMap();
}

function unavailable(reason) {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  body.dataset.connection = reason;
  delete body.dataset.phase;
  delete body.dataset.ready;
  byId('app').hidden = byId('signup').hidden = true;
  byId('connection').hidden = false;
  byId('connection').textContent = reason === 'expired' ? '새 QR을 찍어 다시 연결해 주세요' : '연결이 끊겨서 다시 연결하고 있어요';
}
const buttons = [...document.querySelectorAll('button[data-action]')];
function updateButtons() {
  const blocked = !!body.dataset.connection;
  for (const b of buttons) {
    if (b.dataset.action === 'hours') continue;
    const disabled = blocked || (b.dataset.action === 'depart' && state.phase !== 'extended');
    setDisabled(b,disabled,!!sending);
    if (b === sending) b.setAttribute('aria-busy','true');
    else b.removeAttribute('aria-busy');
  }
  for (const key of ['pair','preorder','again','board','more','toOwner','toGuest']) setDisabled(byId(key),blocked || !!sending);
  const guideDisabled = blocked || !shopAt(selected).listed || !!sending;
  setDisabled(byId('guide'),guideDisabled);
  setDisabled(byId('next'),guideDisabled);
  if (menu.open || (state?.role && !byId('owner').hidden)) showMenu();
}

function command(button) {
  const {action,at,role,id} = button.dataset;
  const input = {action,round:state.round,phase:state.phase};
  if (['preorder','extend','decline','hours'].includes(action)) input.ticket = state.ticket;
  if (action === 'extend') {
    input.until = chosen.until;
    if (state.orders?.[0]?.status === 'requested') {
      input.action = 'accept';
      input.orderId = state.orders[0].id;
    }
  }
  if (button.dataset.reason) {
    input.action = 'decline';
    input.orderId = byId('reasonSheet').dataset.order;
    input.reason = button.dataset.reason;
  }
  if (action === 'hours') input.until = Number(button.dataset.until);
  if (action === 'signup') input.role = role;
  if (action === 'inventory') {
    input.id = id;
    input.stock = Number(byId('stockQuantity').value);
  }
  if (['inventory','stock','sale'].includes(action)) input.shopId = state.shopId;
  if (action === 'depart') input.at = at;
  if (action === 'stock' || action === 'sale') {
    input.id = id;
    const key = action === 'stock' ? 'soldOut' : 'sale';
    input[key] = !state.menu.find(item=>item.id === id)[key];
  }
  if (action === 'preorder') {
    input.items = state.menu.filter(item=>cart.get(item.id)).map(item=>({id:item.id,qty:cart.get(item.id),unit:item.price}));
  }
  return input;
}

// 쓰기 직전의 조회는 폐기한다. 연장 여부와 도착 판정은 서버가 확정한 값만 표시한다.
async function sync(button) {
  if (body.dataset.connection === 'expired' || sending || button?.disabled) return;
  clearTimeout(timer);
  if (read) read.abort();
  let changed = false;
  const ctrl = new AbortController();
  read = button ? null : ctrl;
  sending = button;
  if (sending || !state) updateButtons();
  const timeout = setTimeout(() => ctrl.abort('timeout'), 4000);
  try {
    const options = {headers:{[guest ? 'X-Scene-Guest' : 'X-Scene-View']:id}, signal:ctrl.signal, cache:'no-store'};
    if (button) {
      options.headers['Content-Type'] = 'application/json';
      options.method = 'POST';
      options.body = JSON.stringify(command(button));
    }
    const res = await fetch('state', options);
    if (guest && res.status === 410) return unavailable('expired');
    if (!res.ok) throw Error(String(res.status));
    const next = await res.json();
    if (ctrl.signal.aborted) return;
    changed = !!body.dataset.connection || state?.revision !== next.revision || state?.invite !== next.invite || state?.paired !== next.paired;
    if (changed) render(next);
    if (button === byId('saveStock')) stockSheet.close();
    if (button === byId('sendOrder') && menu.open && cart.size && next.order?.status !== 'sent') {
      byId('stockNotice').hidden = false;
      byId('stockNotice').textContent = '가격이 바뀌었어요. 금액을 확인해 주세요.';
    }
  } catch (error) {
    if (ctrl.signal.aborted && ctrl.signal.reason !== 'timeout') return;
    unavailable('lost');
  } finally {
    clearTimeout(timeout);
    if (button || read === ctrl) {
      sending = read = null;
      if (button || changed || body.dataset.connection) updateButtons();
      if (body.dataset.connection !== 'expired' && !document.hidden && (body.dataset.connection || state?.role)) timer = setTimeout(() => sync(), 400);
    }
  }
}

for (const button of buttons) button.onclick = () => sync(button);
const reasons = byId('reasonSheet');
byId('closeReason').onclick = () => reasons.close();
byId('orderMemo').onclick = () => byId('noteSheet').showModal();
byId('closeNote').onclick = () => byId('noteSheet').close();
document.querySelector('[data-action=decline]').onclick = event => {
  if (state.orders[0]?.status !== 'requested') return sync(event.currentTarget);
  reasons.dataset.order = state.orders[0].id;
  reasons.showModal();
};
for (const button of reasons.querySelectorAll('[data-reason]')) button.onclick = () => sync(button);
for (const button of hours) button.onclick = () => {
  if (sending) return;
  if (state.phase === 'extended' && state.order?.status !== 'sent') sync(button);
  else choose(state,Number(button.dataset.until));
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
sync();
