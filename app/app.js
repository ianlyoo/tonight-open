'use strict';

const byId = id => document.getElementById(id);
const body = document.body;
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
if (!guest) history.replaceState({shop:id}, '');

const wide = matchMedia('(min-width: 900px)');
const tabs = [byId('guestTab'), byId('ownerTab')];
let role = 'guest', paired = false, notice = '';
let state, sending, timer, read;

// 손님 링크에는 지도만, 두 대로 연결한 첫 화면에는 사장님 조작만 남긴다.
function workspace() {
  const mode = guest ? 'guest' : paired ? 'owner' : wide.matches ? 'both' : 'tabs';
  const switching = mode === 'tabs';
  const view = switching ? role : mode;
  body.dataset.mode = mode;
  byId('toolbar').hidden = mode === 'guest';
  byId('brandTitle').hidden = mode !== 'both';
  byId('roleTabs').hidden = !switching;
  byId('combined').hidden = mode !== 'owner';
  if (!switching || notice === role) notice = '';
  for (const tab of tabs) {
    const name = tab.getAttribute('aria-controls');
    const panel = byId(name);
    panel.hidden = view !== 'both' && view !== name;
    panel.setAttribute('role', switching ? 'tabpanel' : 'region');
    tab.setAttribute('aria-selected', role === name);
    tab.tabIndex = role === name ? 0 : -1;
    tab.toggleAttribute('data-notice', notice === name);
    if (notice === name) tab.setAttribute('aria-description', name === 'owner' ? '손님이 연장을 부탁했어요' : '주문 마감이 바뀌었어요');
    else tab.removeAttribute('aria-description');
  }

  showActions(body.dataset.phase, switching);
}

function select(tab) {
  role = tab.getAttribute('aria-controls');
  workspace();
  tab.focus({preventScroll:true});
}
for (const tab of tabs) {
  tab.onclick = () => select(tab);
  tab.onkeydown = event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1-tabs.indexOf(tab);
    select(tabs[index]);
  };
}
byId('toOwner').onclick = () => select(byId('ownerTab'));
byId('toGuest').onclick = () => select(byId('guestTab'));
workspace();
wide.addEventListener('change', workspace);

function setDisabled(button, disabled, pending = false) {
  button.disabled = disabled;
  button.setAttribute('aria-disabled', disabled || pending);
}

// 도로 좌표는 미터 단위다. 지도를 돌리거나 확대해도 핀과 글자는 같은 크기로 둔다.
const city = byId('city');
const map = city.parentElement;
const terrain = byId('terrain');
const sheet = document.querySelector('.store');
const labels = [...city.querySelectorAll('[data-xy]')].map(node => {
  const [x, y, angle] = node.dataset.xy.split(',').map(Number);
  return {node, x, y, angle, street:node.tagName === 'text'};
});
const streets = labels.filter(label => label.street);
const exitPin = labels.find(p => p.node.classList.contains('origin'));
const shopPin = labels.find(p => p.node.classList.contains('dest'));
const obstacles = map.querySelectorAll('.pin,.station,.zoom,.attr');
let zoom = 1, dx = 0, dy = 0, drag;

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
  const tag = shopPin.node.querySelector('.place').getBBox();
  const right = 16 + tag.x + tag.width;
  const fit = compact ? Math.min(w/620, h/340) :
    portrait ? Math.min(w/365, (visibleHeight-150)/350) : Math.min(w/568, (h-20)/390);
  const k = Math.min(fit, (w-left-right)/(endX-startX)) * zoom;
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
  const bounds = city.getBoundingClientRect();

  // 핀과 조작부가 우선이고, 남는 자리에만 도로명을 표시한다.
  const bottom = Math.min(bounds.bottom-4, sheet.getBoundingClientRect().top-4);
  const fixed = [...obstacles].map(node => node.getBoundingClientRect());
  const station = city.querySelector('.station');
  const stop = station.getBoundingClientRect();
  const shop = city.querySelector('.dest').getBoundingClientRect();
  station.style.visibility = stop.top < bounds.top+3 || stop.right > bounds.right-3 ||
    (stop.right+6 > shop.left && stop.left < shop.right && stop.bottom+6 > shop.top && stop.top < shop.bottom) ? 'hidden' : 'visible';
  for (const {node} of streets) {
    const r = node.getBoundingClientRect();
    const clipped = r.left < bounds.left+4 || r.right > bounds.right-4 || r.top < bounds.top+4 || r.bottom > bottom;
    const busy = fixed.some(f => f.width && r.left < f.right+5 && r.right > f.left-5 && r.top < f.bottom+5 && r.bottom > f.top-5);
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
  city.setPointerCapture(e.pointerId);
  drag = [e.clientX-dx, e.clientY-dy];
};
city.onpointermove = e => {
  if (!drag || !e.isPrimary) return;
  const x = map.clientWidth*(zoom-.9)/2, y = map.clientHeight*(zoom-.85)/2;
  dx = Math.max(-x, Math.min(x, e.clientX-drag[0]));
  dy = Math.max(-y, Math.min(y, e.clientY-drag[1]));
  placeMap();
};
city.onlostpointercapture = () => drag = null;

// 마지막 숫자는 경로에서 해당 도로가 끝나는 지점의 누적 거리다.
const legs = [
  ['성수일로4길', 95], ['연무장7길', 156], ['연무장7가길', 286],
  ['연무장9길', 406], ['성수일로6길', 467], ['성수이로20길', 528], ['연무장11길', 581]
];
let step = -1;
function guide(index) {
  step = index;
  const on = step >= 0;
  body.classList.toggle('guiding', on);
  byId('hours').hidden = on || !!body.dataset.connection;
  byId('next').hidden = byId('directions').parentElement.hidden = !on;
  byId('guide').hidden = on || body.dataset.phase !== 'extended';
  if (on) {
    const [street, end] = legs[step];
    const start = step ? legs[step-1][1] : 0;
    byId('directions').textContent = (step+1)+'/'+legs.length+' · '+street+' 따라 '+(end-start)+'m';
    byId('next').textContent = step === legs.length-1 ? '첫 구간부터 다시 걷기' : '다음 구간';
    byId('leg').setAttribute('stroke-dasharray', '0 '+start+' '+(end-start)+' 600');
    center();
  }
}
byId('guide').onclick = () => guide(0);
byId('stop').onclick = () => guide(-1);
byId('next').onclick = () => guide((step+1) % legs.length);

// 비용은 이 화면의 계산에만 쓰고 전송하지 않는다.
const cost = byId('cost');
function calculate() {
  const raw = cost.value.trim();
  const valid = /^(?:\d{1,6}|\d{1,3},\d{3})$/.test(raw);
  cost.setAttribute('aria-invalid', !valid);
  const result = byId('result');
  if (!valid) {
    result.textContent = /^\d+$/.test(raw) ? '100만 원 미만으로 적어 주세요' : '금액을 숫자로 적어 주세요';
    return false;
  }
  const sales = Number(raw.replace(',','')) * 4;
  const bowls = Math.ceil(sales/10000);
  const price = sales % 10000 ? sales.toLocaleString('ko-KR')+'원' : sales/10000+'만 원';
  if (!sales) result.textContent = '더 팔지 않아도 돼요';
  else if (sales % 10000) result.textContent = '본전 '+price+' · 최소 '+bowls+'그릇';
  else result.textContent = bowls+'그릇('+price+') 팔면 본전';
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

const sourceSheet = byId('sourceSheet');
byId('source').onclick = () => sourceSheet.showModal();
byId('closeSource').onclick = () => sourceSheet.close();
sourceSheet.onclick = event => {
  if (event.target === sourceSheet) sourceSheet.close();
};

// 손님 링크에는 초대용 키만 넣는다. QR을 열기 전에는 생성 코드를 받지 않는다.
const invite = byId('invite');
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
  paired = true;
  workspace();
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
byId('close').onclick = () => invite.close();
byId('combined').onclick = byId('cancelPair').onclick = () => {
  invite.close();
  paired = false;
  role = 'owner';
  workspace();
  byId('pair').focus();
};

const buttons = [...document.querySelectorAll('button[data-action]')];
const choices = buttons.filter(b => b.dataset.action === 'depart');
const endings = {
  declined:['오늘은 밤 11시에 주문을 마쳐요', '예정대로 닫아요', '주문 마감'],
  withdrawn:['사장님이 연장을 취소했어요', '연장을 취소했어요', '주문 마감'],
  soldout:['재료가 다 떨어졌어요', '오늘 주문은 끝났어요', '재료 소진']
};
function showActions(phase, switching) {
  const regular = phase === 'regular', extended = phase === 'extended';
  const cueOwner = switching && regular && state.mine;
  byId('request').hidden = !regular || cueOwner;
  byId('toOwner').hidden = !cueOwner;
  const showGuest = extended && state.listed;
  byId('toGuest').hidden = !switching || !showGuest;
  byId('notified').hidden = switching || !showGuest;
  byId('walking').hidden = !phase;
  byId('departures').hidden = !extended;
  document.querySelector('.money').hidden = document.querySelector('.controls').hidden = !regular && !extended;
  for (const button of document.querySelectorAll('.controls [data-action]')) {
    const {action} = button.dataset;
    button.hidden = action === 'extend' || action === 'decline' ? !regular : !extended;
  }
}

// 알림은 새 부탁이나 영업 변경 시 한 번만 뜨며 해당 화면을 열면 사라진다.
function changes(s, fresh) {
  if (fresh) {
    if (state) role = 'guest';
    notice = '';
  }
  if (s.phase === 'regular') {
    if (!s.count) notice = '';
    else if (fresh || s.count > state.count) notice = 'owner';
  } else if (!fresh && s.phase !== state.phase) {
    notice = 'guest';
  }
}

function render(s) {
  const fresh = state?.round !== s.round || state?.invite !== s.invite;
  if (fresh) {
    cost.value = cost.defaultValue;
    calculate();
    if (invite.open && window.qrcode) drawQR(s.invite);
  }
  const recenter = fresh || s.phase !== state.phase || s.start !== state.start;
  changes(s, fresh);
  state = s;
  delete body.dataset.connection;
  body.dataset.phase = s.phase;
  body.dataset.ready = s.listed;
  const end = endings[s.phase], regular = s.phase === 'regular';
  byId('start').textContent = s.start;
  byId('walk').textContent = s.walk+'분';
  byId('arrival').textContent = s.arrival;
  byId('cutoff').textContent = s.cutoff;
  byId('closing').textContent = s.closing;
  for (const button of choices) button.setAttribute('aria-pressed', button.dataset.at === s.start);

  byId('verdict').textContent = end ? end[0] : s.late > 0 ? '주문 마감보다 '+s.late+'분 늦어요'
    : s.late === 0 ? '딱 맞춰 도착해요' : (-s.late)+'분 여유 있어요';
  byId('tagText').textContent = end ? end[2] : s.listed ? '주문 가능' : '늦어요';
  byId('request').textContent = s.mine ? '부탁했어요' : '연장 부탁하기';
  byId('ownerStatus').textContent = end ? end[1] : regular ? s.cutoff+' 주문 마감' : '자정까지 주문받아요';
  byId('count').hidden = !regular || !s.count;
  byId('count').textContent = s.count ? '사장님, 손님 '+s.count+'명이 연장을 부탁했어요' : '';
  workspace();
  if (fresh || !s.listed || step < 0) guide(-1);
  if (recenter) center();
}

function unavailable(reason) {
  invite.close();
  body.dataset.connection = reason;
  delete body.dataset.phase;
  delete body.dataset.ready;
  guide(-1);
  byId('verdict').textContent = reason === 'expired' ? '새 QR을 찍어 다시 연결해 주세요' : '연결이 끊겨서 다시 연결하고 있어요';
  byId('count').hidden = true;
  byId('tagText').textContent = '잠시만요';
  byId('ownerStatus').textContent = '다시 연결하고 있어요';
  workspace();
}

function updateButtons() {
  const blocked = !!body.dataset.connection;
  for (const b of buttons) {
    const disabled = blocked || (b.dataset.action === 'depart' && state.phase !== 'extended') ||
      (b.id === 'request' && (state.phase !== 'regular' || state.mine));
    setDisabled(b, disabled, !!sending);
    if (b === sending) b.setAttribute('aria-busy', 'true');
    else b.removeAttribute('aria-busy');
  }
  setDisabled(byId('pair'), blocked || !!sending);
  const guideDisabled = blocked || !state.listed || !!sending;
  setDisabled(byId('guide'), guideDisabled);
  setDisabled(byId('next'), guideDisabled);
}

// 쓰기 직전의 조회는 폐기한다. 연장 여부와 도착 판정은 서버가 확정한 값만 표시한다.
async function sync(button) {
  if (body.dataset.connection === 'expired' || sending || button?.disabled) return;
  clearTimeout(timer);
  if (read) read.abort();
  const ctrl = new AbortController();
  read = button ? null : ctrl;
  sending = button;
  if (sending || !state) updateButtons();
  const timeout = setTimeout(() => ctrl.abort('timeout'), 4000);
  try {
    const options = {headers:{[guest ? 'X-Scene-Guest' : 'X-Scene-View']:id}, signal:ctrl.signal, cache:'no-store'};
    if (button) {
      const {action, at} = button.dataset;
      options.headers['Content-Type'] = 'application/json';
      options.method = 'POST';
      options.body = JSON.stringify({action, at, phase:state.phase, round:state.round});
    }
    const res = await fetch('state', options);
    if (guest && res.status === 410) return unavailable('expired');
    if (!res.ok) throw Error(String(res.status));
    const next = await res.json();
    if (ctrl.signal.aborted) return;
    if (body.dataset.connection || state?.revision !== next.revision || state?.invite !== next.invite) render(next);
  } catch (error) {
    if (ctrl.signal.aborted && ctrl.signal.reason !== 'timeout') return;
    unavailable('lost');
  } finally {
    clearTimeout(timeout);
    if (button || read === ctrl) {
      sending = read = null;
      updateButtons();
      if (body.dataset.connection !== 'expired' && !document.hidden) timer = setTimeout(() => sync(), 400);
    }
  }
}

for (const button of buttons) button.onclick = () => sync(button);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
sync();
