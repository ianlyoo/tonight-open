'use strict';

const byId = id => document.getElementById(id);
const body = document.body;
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
if (!guest) history.replaceState({shop:id}, '');

const wide = matchMedia('(min-width: 1280px)');
const won = value => value.toLocaleString('ko-KR')+'원';
const more = byId('moreSheet');
const menu = byId('menuSheet');
const invite = byId('invite');
const source = byId('sourceSheet');
let state, current, sending, timer, read, viewingResult, forecast;

// 가입한 유형은 그대로 두고, 한 휴대폰에서만 다른 쪽 화면을 둘러볼 수 있다.
function workspace() {
  if (!state?.role) return;
  const both = !guest && wide.matches;
  const owner = !guest && (both || current === 'owner');
  const preview = !both && !guest;
  body.dataset.mode = both ? 'both' : owner ? 'owner' : 'guest';
  byId('owner').hidden = !owner;
  if (owner) forecast ??= loadForecast();
  byId('guest').hidden = owner && !both;
  byId('board').hidden = !owner;
  byId('other').hidden = !preview;
  byId('other').querySelector('span').textContent = owner ? '손님 화면 보기' : '사장님 화면 보기';
  byId('other').querySelector('use').setAttribute('href',owner ? '#person' : '#shop');
  byId('restart').hidden = !!guest;
  const solo = preview && !state.paired && !body.dataset.connection;
  const status = state.order?.status;
  const result = solo && state.phase !== 'regular' && (status === 'confirmed' || status === 'cancelled');
  byId('toOwner').hidden = selected !== primary || !solo || status !== 'sent';
  byId('toGuest').hidden = !result;
  byId('replay').hidden = selected !== primary || !result || !viewingResult;
}
function preview(event) {
  more.close();
  viewingResult = event.currentTarget.id === 'toGuest';
  current = current === 'guest' ? 'owner' : 'guest';
  if (viewingResult) selectShop(primary);
  workspace();
  byId('more').focus({preventScroll:true});
}
wide.addEventListener('change',workspace);
byId('toGuest').onclick = byId('toOwner').onclick = byId('other').onclick = preview;
byId('more').onclick = () => more.showModal();
byId('source').onclick = () => {
  more.close();
  source.showModal();
};
byId('closeSource').onclick = () => source.close();
byId('payments').onclick = () => byId('forecastSheet').showModal();
byId('closeForecast').onclick = () => byId('forecastSheet').close();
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
  byId('guide').hidden = on || (!shop.listed && shop.phase !== 'extended');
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

// 예보는 방의 선주문이나 본전 계산에 포함하지 않는다.
async function loadForecast() {
  const card = byId('payments');
  let data;
  try {
    const response = await fetch('data/forecast.json');
    if (response.ok) data = await response.json();
  } catch {
    // 정적 자료를 받지 못해도 가게의 선주문과 영업 결정은 그대로 쓸 수 있다.
  }
  if (data?.sample !== false) {
    card.hidden = true;
    return;
  }
  const time = data.fixed_at.slice(11,16);
  const day = data.date.slice(5).replace('-','/');
  if (data.blocks.every(b => data.score?.[b.id])) {
    byId('forecastName').textContent = day+' 성수 예보';
    byId('forecastTitle').textContent = day+' 밤 성수 예보 결과';
  }
  byId('fixedTime').textContent = time+'에 고정한 예보 · 근거';
  const block = data.blocks.find(b => b.id === '22-24');
  forecastCard(block,data.score?.[block.id]);
  byId('forecastScope').textContent = data.area+' '+data.category;
  for (const b of data.blocks) forecastRow(b,data.score?.[b.id]);
  byId('coverage').hidden = data.blocks.find(b => b.id === '00-02').last_week == null;
  byId('proof').textContent = day+' '+time+'에 예보 배율과 근거를 기록해 시각 인증을 받았어요. 지난 금요일 결제 건수에 행사, 예상 혼잡도와 날씨를 반영한 배율을 곱했어요.';
  const record = data.track_record;
  byId('record').textContent = '세 상권에서 '+record.cases+'번 비교했어요. '+record.closer_than_last_week+'번은 예보가 지난주 값보다 실제에 더 가까웠어요.';
  byId('forecastSource').textContent = data.source;
  byId('timestamp').textContent = data.proof.method;
  card.removeAttribute('aria-busy');
}

const paymentCount = n => n == null ? '–' : n.toLocaleString('ko-KR')+'건';

function forecastCard(block,result) {
  byId('forecastPeriod').textContent = block.label+' 표본 결제';
  if (result?.status === 'scored') {
    byId('prediction').textContent = '실제 '+paymentCount(block.actual);
    byId('cardComparison').textContent = '· 오차 '+result.error_pct+'%';
  } else {
    byId('prediction').textContent = paymentCount(block.forecast)+' 예상';
    byId('cardComparison').textContent = '· 지난주 '+paymentCount(block.last_week);
  }
  const peak = Math.max(1,block.forecast,block.last_week);
  for (const [bar,value] of [['pastBar',block.last_week],['forecastBar',block.forecast]]) {
    const h = 16 * value / peak;
    byId(bar).setAttribute('height',h);
    byId(bar).setAttribute('y',18-h);
  }
}

function forecastRow(b,score) {
  const rows = byId('forecastRows');
  const row = rows.insertRow();
  const heading = document.createElement('th');
  heading.scope = 'row';
  heading.textContent = b.label;
  row.append(heading);
  row.insertCell().textContent = paymentCount(b.forecast);
  row.insertCell().textContent = paymentCount(b.last_week);
  row.insertCell().textContent = b.actual != null ? paymentCount(b.actual) : score ? '자료 부족' : '집계 중';
  if (!score) return;
  const notes = [];
  if (score.status === 'scored') {
    const comparison = {forecast:'예보가 더 가까웠어요',last_week:'지난주 값이 더 가까웠어요',tie:'차이가 같았어요'};
    notes.push('오차 '+score.error_pct+'%',comparison[score.closer]);
  }
  if (score.observed_slots < score.expected_slots) {
    notes.push('10분 단위 '+score.expected_slots+'칸 중 '+score.observed_slots+'칸 집계');
  }
  if (notes.length) {
    const detail = rows.insertRow().insertCell();
    detail.colSpan = 4;
    detail.textContent = notes.join(' · ');
  }
}

// 비용은 사장님 화면에서만 계산한다.
const cost = byId('cost');
const comparison = document.querySelector('.comparison');
function calculate() {
  const raw = cost.value.trim();
  const valid = /^(?:\d{1,6}|\d{1,3},\d{3})$/.test(raw);
  cost.setAttribute('aria-invalid', !valid);
  const result = byId('result');
  const amount = state.order && state.order.status !== 'cancelled' ? state.order.total : 0;
  const sales = Number(raw.replace(',','')) * 4;
  comparison.hidden = !valid || !sales || !amount;
  if (!valid) {
    result.textContent = /^\d+$/.test(raw) ? '100만 원 미만으로 적어 주세요' : '금액을 숫자로 적어 주세요';
    return false;
  }
  const bowls = Math.ceil(sales/10000);
  const price = sales % 10000 ? won(sales) : sales/10000+'만 원';
  if (!sales) result.textContent = '더 팔지 않아도 돼요';
  else if (sales % 10000) result.textContent = '본전 '+price+' · 최소 '+bowls+'그릇';
  else result.textContent = bowls+'그릇('+price+') 팔면 본전';
  if (!comparison.hidden) {
    byId('progress').max = sales;
    byId('progress').value = Math.min(amount,sales);
    const percent = Math.floor(amount * 100 / sales);
    byId('ratio').textContent = amount >= sales ? '본전을 채웠어요' :
      '본전의 '+(percent ? percent+'%' : '1% 미만');
  }
  return true;
}
cost.closest('.field').onclick = () => cost.focus();
cost.onfocus = () => {
  cost.value = cost.value.replace(',','');
  cost.select();
};
cost.oninput = calculate;
cost.onkeydown = e => { if (e.key === 'Enter') cost.blur(); };
cost.onblur = () => {
  if (calculate()) cost.value = Number(cost.value.replace(',','')).toLocaleString('ko-KR');
};

// 손님 링크에는 초대용 키만 넣는다. QR을 열기 전에는 생성 코드를 받지 않는다.
const qr = byId('qr');
function drawQR(key) {
  const url = new URL('.', location.href);
  url.hash = 'guest='+key;
  const code = qrcode(0,'M');
  code.addData(url.href);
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
byId('pair').onclick = () => {
  invite.showModal();
  if (window.qrcode) return drawQR(state.invite);
  qr.hidden = true;
  byId('qrStatus').textContent = 'QR을 준비하고 있어요.';
  const script = document.createElement('script');
  script.src = 'qrcode.js';
  script.onload = () => { if (invite.open) drawQR(state.invite); };
  script.onerror = () => byId('qrStatus').textContent = 'QR이 안 떴어요. ‘다른 폰으로 손님 화면 열기’를 다시 눌러 주세요.';
  document.head.append(script);
};

// 메뉴 가격과 판매 여부는 두 화면이 함께 쓰고, 보내기 전 수량은 이 화면에만 둔다.
const cart = new Map();
const rows = new Map();
function addDish(dish) {
  const row = byId('dish').content.firstElementChild.cloneNode(true);
  row.dataset.dish = dish.id;
  row.querySelector('use').setAttribute('href','#'+dish.id);
  row.querySelector('h3').textContent = dish.name;
  row.querySelector('.dishInfo p').textContent = won(dish.price);
  const toggle = row.querySelector('.stock');
  toggle.dataset.id = dish.id;
  toggle.setAttribute('role','switch');
  toggle.setAttribute('aria-label',dish.name+' 판매');
  toggle.onclick = () => sync(toggle);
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
  const editing = menu.dataset.view === 'owner';
  const active = ['regular','extended'].includes(state.phase);
  const notice = byId('stockNotice');
  byId('checkout').hidden = editing;
  byId('menuHint').textContent = editing ? '품절로 바꾸면 손님 메뉴에 바로 표시돼요.' : '시연용 · 실제 결제 없음';
  if (editing) {
    const pending = state.order?.status === 'sent';
    notice.hidden = active && !pending && state.order?.status !== 'confirmed';
    notice.textContent = !active ? '오늘 주문은 끝났어요.' : pending ?
      '주문한 메뉴가 품절되면 선주문이 자동 취소돼요.' : '품절로 바꿔도 확정된 주문은 그대로예요.';
  } else if (state.menu.some(dish => dish.soldOut && cart.get(dish.id))) {
    cart.clear();
    notice.hidden = false;
    notice.textContent = '고른 메뉴가 품절됐어요. 다시 골라 주세요.';
  }
  let total = 0;
  for (const dish of state.menu) {
    const row = rows.get(dish.id) || addDish(dish);
    const qty = cart.get(dish.id) || 0;
    total += dish.price * qty;
    row.dataset.soldOut = dish.soldOut;
    row.querySelector('.quantity').hidden = editing || dish.soldOut;
    row.querySelector('.out').hidden = editing || !dish.soldOut;
    row.querySelector('output').textContent = qty;
    row.querySelector('[data-step="-1"]').disabled = !!sending || qty === 0;
    row.querySelector('[data-step="1"]').disabled = !!sending || qty === 99;
    const button = row.querySelector('.stock');
    button.hidden = !editing;
    button.disabled = !!sending || !active;
    button.textContent = dish.soldOut ? '품절' : '판매 중';
    button.setAttribute('aria-checked',!dish.soldOut);
  }
  byId('sendOrder').textContent = '선주문 보내기 · '+won(total);
  setDisabled(byId('sendOrder'),!total || !!sending || editing);
}
function openMenu(view) {
  menu.dataset.view = view;
  cart.clear();
  byId('stockNotice').hidden = true;
  showMenu();
  menu.showModal();
}
byId('preorder').onclick = () => openMenu('guest');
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
  for (const button of choices) button.setAttribute('aria-pressed',button.dataset.at === state.start);
  byId('tagText').textContent = end ? end[2] : s.listed ? '주문 가능' : nearby ? '영업 마감' : '늦어요';
  let verdict;
  if (nearby) verdict = s.listed ? '지금 가면 주문할 수 있어요' : '오늘 영업은 끝났어요';
  else if (closed) verdict = '오늘은 마감 · 선주문은 자동 취소됐어요';
  else if (end) verdict = end[0];
  else if (sent) verdict = '선주문을 보냈어요';
  else if (s.late > 0) verdict = '주문 마감보다 '+s.late+'분 늦어요';
  else if (!s.late) verdict = '딱 맞춰 도착해요';
  else verdict = -s.late+'분 여유 있어요';
  byId('verdict').textContent = verdict;

  const note = byId('orderNote');
  let text = '';
  if (sent) text = describe(s.order)+' · '+won(s.order.total);
  if (cancelled && !closed) text = end ? '선주문은 자동 취소됐어요' : '품절로 선주문이 자동 취소됐어요';
  if (status === 'confirmed') text = s.listed ? '주문 확정 · 도착하면 바로 준비돼요' : '주문 확정 · 출발 시각을 앞당겨 주세요';
  note.hidden = !text;
  note.querySelector('span').textContent = text;
  note.querySelector('svg').toggleAttribute('hidden',status !== 'confirmed' || !s.listed);
  byId('preorder').hidden = s.phase !== 'regular' || sent;
  if (!s.listed || step < 0) guide(-1);
  if (sent || (end && cancelled && !closed)) byId('hours').hidden = true;
}
function renderOwner(s) {
  const end = endings[s.phase];
  const regular = s.phase === 'regular', extended = s.phase === 'extended';
  const order = s.order;
  byId('storeName').textContent = s.role === 'owner' ? s.name : '달틈면옥 사장님';
  byId('ownerStatus').textContent = end ? end[1] : regular ? s.cutoff+' 주문 마감' : '자정까지 주문받아요';
  document.querySelector('.money').hidden = !!end && !order;
  byId('balance').hidden = !!end;
  byId('orderHeading').textContent = order?.status === 'confirmed' ? '확정된 주문' :
    order?.status === 'cancelled' ? '자동 취소된 주문' : '선주문';
  byId('amount').textContent = order ? won(order.total) : '0원';
  byId('items').textContent = order ? describe(order) : '아직 들어온 선주문이 없어요';
  calculate();
  document.querySelector('.choices').hidden = !!end;
  for (const button of document.querySelectorAll('.controls [data-action]')) {
    const {action} = button.dataset;
    button.hidden = action === 'extend' || action === 'decline' ? !regular : !extended;
  }
  byId('notified').hidden = !extended;
  byId('notified').querySelector('span').textContent = order?.status === 'confirmed' ?
    '선주문을 확정했어요' : '주문 마감을 한 시간 늦췄어요';
}
function render(s) {
  const fresh = s.round !== state?.round || s.invite !== state?.invite;
  const recenter = fresh || s.phase !== state.phase || s.start !== state.start;
  state = s;
  delete body.dataset.connection;
  byId('connection').hidden = true;
  byId('signup').hidden = !!s.role;
  byId('app').hidden = !s.role;
  if (fresh) {
    current = s.role;
    selected = primary;
    step = -1;
    viewingResult = false;
    cost.value = cost.defaultValue;
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  }
  if (!s.role) return;
  body.dataset.phase = s.phase;
  body.dataset.order = s.order?.status || 'none';
  if (menu.open && menu.dataset.view === 'guest' && (s.phase !== 'regular' || s.order?.status === 'sent')) menu.close();
  workspace();
  renderGuest();
  if (!guest) renderOwner(s);
  if (recenter) center();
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
    const disabled = blocked || (b.dataset.action === 'depart' && state.phase !== 'extended');
    setDisabled(b,disabled,!!sending);
    if (b === sending) b.setAttribute('aria-busy','true');
    else b.removeAttribute('aria-busy');
  }
  for (const key of ['pair','preorder','board','more','toOwner','toGuest']) setDisabled(byId(key),blocked || !!sending);
  const guideDisabled = blocked || !shopAt(selected).listed || !!sending;
  setDisabled(byId('guide'),guideDisabled);
  setDisabled(byId('next'),guideDisabled);
  if (menu.open) showMenu();
}

function command(button) {
  const {action,at,role,id} = button.dataset;
  const input = {action,round:state.round,phase:state.phase};
  if (action === 'signup') input.role = role;
  if (action === 'depart') input.at = at;
  if (action === 'stock') {
    input.id = id;
    input.soldOut = !state.menu.find(item=>item.id === id).soldOut;
  }
  if (action === 'preorder') {
    input.items = state.menu.filter(item=>cart.get(item.id)).map(item=>({id:item.id,qty:cart.get(item.id)}));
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
sync();
