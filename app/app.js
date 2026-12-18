'use strict';

const byId = id => document.getElementById(id);
const body = document.body;
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
if (guest) body.classList.add('guest-only');
else history.replaceState({shop:id}, '');

const wide = matchMedia('(min-width: 900px)');
function workspace() {
  body.classList.toggle('wide', wide.matches);
}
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
const scale = map.querySelector('.scale');
const sheet = document.querySelector('.store');
const labels = [...city.querySelectorAll('[data-xy]')].map(node => {
  const [x, y, angle] = node.dataset.xy.split(',').map(Number);
  return {node, x, y, angle, street:node.tagName === 'text'};
});
const streets = labels.filter(label => label.street);
const obstacles = map.querySelectorAll('.pin,.station,.locate,.zoom,.scale,.attr');
let zoom = 1, dx = 0, dy = 0, drag;

function placeMap() {
  const w = map.clientWidth, h = map.clientHeight;
  if (!w || !h) return;
  const portrait = h > w * 1.12;
  const compact = h < 240;
  // 지도가 낮으면 경로를 가로로 눕혀 출발지 아래에 이름을 놓을 자리를 둔다.
  const short = h < 164;
  const bearing = portrait ? -27 : short ? 33 : compact ? 21 : 0;
  map.classList.toggle('compact', compact);
  map.classList.toggle('short', short);
  const cos = Math.cos(bearing * Math.PI/180), sin = Math.sin(bearing * Math.PI/180);
  const fit = compact ? Math.min(w/620, h/340) :
    portrait ? Math.min(w/365, (h-150)/350) : Math.min(w/568, (h-35)/412);
  const k = Math.max(.3, fit) * zoom;
  const midX = portrait ? 289 : 304, midY = portrait ? 342 : 310;
  const cx = w/2 - (short ? 20 : 0) - (midX*cos - midY*sin)*k + dx;
  const centerY = short ? h/2 - 4 : compact ? Math.max(74, h*.39) : h/2;
  const cy = centerY - (midX*sin + midY*cos)*k + dy;

  city.setAttribute('viewBox', '0 0 '+w+' '+h);
  terrain.setAttribute('transform', 'translate('+cx+' '+cy+') rotate('+bearing+') scale('+k+')');
  terrain.style.setProperty('--pixel', 1/k+'px');
  for (const {node, x, y, angle, street} of labels) {
    const tilt = street ? angle+bearing : 0;
    const left = cx + (x*cos-y*sin)*k, top = cy + (x*sin+y*cos)*k;
    node.setAttribute('transform', 'translate('+left+' '+top+') rotate('+(tilt < -90 ? tilt+180 : tilt)+')');
  }
  const range = k > 2 ? 25 : k > 1 ? 50 : 100;
  scale.textContent = range+' m';
  scale.style.setProperty('--meters', k*range+'px');
  const bounds = city.getBoundingClientRect();
  const origin = city.querySelector('.origin').getBoundingClientRect();
  scale.classList.toggle('top', origin.bottom > bounds.bottom-37 && origin.left < bounds.left+k*range+24);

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
byId('locate').onclick = center;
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
  byId('request').hidden = byId('hours').hidden = on;
  byId('next').hidden = byId('directions').hidden = !on;
  byId('guide').querySelector('span').textContent = on ? '안내 종료' : '길 안내';
  if (on) {
    const [street, end] = legs[step];
    const start = step ? legs[step-1][1] : 0;
    byId('directions').textContent = (step+1)+' / '+legs.length+'  ·  '+street+' 따라 '+(end-start)+'m';
    byId('next').textContent = step === legs.length-1 ? '다시 보기' : '다음 구간';
    byId('leg').setAttribute('stroke-dasharray', '0 '+start+' '+(end-start)+' 600');
    center();
  }
}
byId('guide').onclick = () => guide(step < 0 ? 0 : -1);
byId('next').onclick = () => guide((step+1) % legs.length);

// 비용은 이 화면의 계산에만 쓰고 전송하지 않는다.
const cost = byId('cost');
function calculate() {
  const raw = cost.value.trim();
  const valid = /^(?:\d{1,6}|\d{1,3},\d{3})$/.test(raw);
  cost.setAttribute('aria-invalid', !valid);
  cost.closest('.money').classList.toggle('invalid', !valid);
  const sales = Number(raw.replace(',','')) * 4;
  byId('sales').textContent = valid ? sales.toLocaleString('ko-KR')+'원' : '입력 확인';
  byId('units').textContent = valid ? '1만 원 × '+Math.ceil(sales/10000)+'그릇' : '0원부터 999,999원까지';
  return valid;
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
  body.classList.add('owner-only');
  invite.showModal();
  if (window.qrcode) return drawQR(state.invite);
  qr.hidden = true;
  byId('qrStatus').textContent = 'QR 코드를 준비하고 있어요.';
  const script = document.createElement('script');
  script.src = 'qrcode.js';
  script.onload = () => { if (invite.open) drawQR(state.invite); };
  script.onerror = () => byId('qrStatus').textContent = 'QR 코드를 불러오지 못했어요. 손님 QR을 다시 열어 주세요.';
  document.head.append(script);
};
byId('close').onclick = () => invite.close();
byId('combined').onclick = byId('cancelPair').onclick = () => {
  invite.close();
  body.classList.remove('owner-only');
  byId('pair').focus();
};

const buttons = [...document.querySelectorAll('button[data-action]')];
const choices = buttons.filter(b => b.dataset.action === 'depart');
const endings = {declined:'그대로 마감', withdrawn:'연장 취소', soldout:'재료 소진'};
let state, sending, timer, read;

function hours(arrival, cutoff, closing) {
  byId('arrival').textContent = arrival;
  byId('ownerCut').textContent = byId('cutoff').textContent = cutoff;
  byId('ownerClose').textContent = byId('closing').textContent = closing;
}

function render(s) {
  const fresh = state?.round !== s.round || state?.invite !== s.invite;
  if (fresh) {
    cost.value = cost.defaultValue;
    calculate();
    if (invite.open && window.qrcode) drawQR(s.invite);
  }
  if (!s.listed || fresh) guide(-1);
  if (fresh || s.phase !== state.phase || s.start !== state.start) center();
  state = s;
  delete body.dataset.connection;
  body.dataset.phase = s.phase;
  body.dataset.ready = s.listed;
  const end = endings[s.phase], regular = s.phase === 'regular', active = s.phase === 'extended';
  hours(s.arrival, s.cutoff, s.closing);
  byId('walk').textContent = s.walk+'분';
  for (const button of choices) button.setAttribute('aria-pressed', button.dataset.at === s.start);

  const verdict = s.listed ? '주문 가능' : '주문 불가';
  byId('verdict').textContent = verdict;
  byId('tagText').textContent = s.phase === 'soldout' ? end : verdict;
  byId('delta').hidden = false;
  byId('delta').textContent = end || (s.late > 0 ? '마감 '+s.late+'분 후 도착'
    : s.late === 0 ? '주문 마감에 맞춰 도착' : '마감까지 '+(-s.late)+'분 여유');
  byId('request').textContent = regular ? (s.mine ? '요청 보냄' : '연장 요청') : active ? '연장 완료' : '요청 종료';
  if (regular && s.mine) {
    const lifetime = document.createElement('small');
    lifetime.textContent = s.minutes+'분간 유효';
    byId('request').append(lifetime);
  }
  const waiting = regular && s.count > 0;
  byId('ownerStatus').textContent = waiting ? '연장 요청 '+s.count+'건'
    : end || (active ? s.cutoff+'까지 연장 중' : s.cutoff+' 주문 마감');
  byId('ownerStatus').parentElement.classList.toggle('waiting', waiting);
  byId('count').textContent = s.count+'건';
  for (const b of document.querySelectorAll('.controls button')) {
    const action = b.dataset.action;
    b.hidden = action === 'reset' ? !end : (action === 'withdraw' || action === 'soldout') ? !active : !regular;
  }
}

function unavailable(reason) {
  invite.close();
  guide(-1);
  body.dataset.connection = reason;
  delete body.dataset.phase;
  delete body.dataset.ready;
  hours('--:--', '--:--', '--:--');
  byId('verdict').textContent = reason === 'expired' ? '연결이 끝났어요' : '연결이 끊겼어요';
  byId('delta').hidden = false;
  byId('delta').textContent = reason === 'expired' ? '새 손님 QR을 찍어 주세요' : '다시 연결 중';
  byId('tagText').textContent = '확인 불가';
  byId('request').textContent = '연장 요청';
  byId('ownerStatus').textContent = '다시 연결 중';
  byId('ownerStatus').parentElement.classList.remove('waiting');
  byId('count').textContent = '--';
  for (const b of choices) b.removeAttribute('aria-pressed');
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
