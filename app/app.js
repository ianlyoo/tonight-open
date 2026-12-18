'use strict';
const byId = id => document.getElementById(id);
const buttons = [...document.querySelectorAll('button[data-action]')];
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
if (guest) document.body.classList.add('guest-only');
else history.replaceState({shop:id},'');
let expired = false, state, sending = false, failed = false, timer, read;
const endText = {
  declined:'점주가 오늘은 연장하지 않기로 했어요.',
  withdrawn:'점주가 연장을 취소했어요.',
  soldout:'재료가 다 떨어졌어요.'
};
function drawQR(key) {
  const url = new URL('.',location.href);
  url.hash = 'guest='+key;
  const code = qrcode(0,'M');
  code.addData(url.href);
  code.make();
  const canvas = byId('qr'), size = code.getModuleCount();
  canvas.width = canvas.height = (size+8)*10;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = 'black';
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      if (code.isDark(y,x)) ctx.fillRect((x+4)*10,(y+4)*10,10,10);
    }
  }
}
byId('pair').onclick = ()=>{
  drawQR(state.invite);
  byId('invite').showModal();
};
byId('close').onclick = ()=>byId('invite').close();

function calculate() {
  const input = byId('cost');
  const raw = input.value.trim();
  const valid = /^(?:\d{1,6}|\d{1,3},\d{3})$/.test(raw);
  input.setAttribute('aria-invalid',!valid);
  const sales = Number(raw.replace(',','')) * 4;
  byId('sales').textContent = valid ? sales.toLocaleString('ko-KR')+'원' : '입력 확인';
  byId('explain').classList.toggle('invalid',!valid);
  byId('explain').textContent = valid
    ? '매출의 25%가 남고 한 건에 1만 원이면 '+ Math.ceil(sales/10000)+'건을 팔아야 해요.'
    : '비용은 0원부터 999,999원까지 숫자로 입력해 주세요.';
  return valid;
}
byId('cost').onfocus = e => {
  e.target.value = e.target.value.replace(',','');
  e.target.select();
};
byId('cost').oninput = calculate;
byId('cost').onblur = e => {
  if (calculate()) e.target.value = Number(e.target.value.replace(',','')).toLocaleString('ko-KR');
};
function guide(show) {
  byId('route').hidden = !show;
  byId('guide').setAttribute('aria-expanded',show);
  byId('guide').querySelector('span').textContent = show ? '길 안내 닫기' : '길 안내';
  document.body.classList.toggle('show-route',show);
}
byId('guide').onclick = () => guide(byId('route').hidden);

function render(s) {
  const open = s.listed, end = endText[s.phase], regular = s.phase === 'regular';
  if (state && state.round !== s.round) {
    byId('cost').value = '20,000';
    calculate();
    guide(false);
  }
  if (byId('invite').open && state?.invite !== s.invite) drawQR(s.invite);
  state = s;
  document.body.classList.toggle('open',open);
  document.body.classList.toggle('requested',s.count>0);
  document.body.classList.toggle('end',!!end);
  if (!open) guide(false);
  byId('start').textContent = s.start;
  byId('walk').textContent = s.walk+'분';
  byId('arrival').textContent = s.arrival;
  byId('cutoff').textContent = s.cutoff;
  byId('count').textContent = s.count+'건';
  byId('guestTitle').innerHTML = open ? '지금 출발하면 <em>갈 수 있어요</em>'
    : end ? '지금은 갈 수 있는 식당이 없어요'
    : '지금 출발하면 <em>'+s.late+'분 늦어요</em>';
  byId('description').textContent = open ? '가상 식당 달틈면옥에서 오늘은 자정까지 주문을 받아요.'
    : end || (s.mine ? '점주에게 요청을 보냈어요. 연장하면 여기에 식당이 떠요.'
    : '공연이 끝났어요. 불은 켜져 있는데 주문은 곧 마감해요.');
  document.querySelector('.times').hidden = !!end;
  byId('guestNote').textContent = open ? '도보 8분은 시연을 위해 정한 시간이에요.'
    : end ? ''
    : s.mine ? '요청은 '+s.minutes+'분 뒤 사라져요. 주문은 들어가지 않아요.'
    : '식당을 찾는다는 요청만 보내요. 주문은 들어가지 않아요.';
  byId('ownerStatus').textContent = end || (open ? '오늘은 자정까지 주문을 받아요. 손님 화면에 식당이 떠요.'
    : s.count ? '걸어서 10분 안에 갈 식당을 찾는 요청이에요. 주문은 들어오지 않았어요.' : '23:00에 주문을 마감해요. 한 시간 더 열면 얼마를 팔아야 할까요?');
  byId('request').hidden = !regular;
  if (s.mine) byId('request').innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-ok"/></svg>요청을 보냈어요';
  else byId('request').innerHTML = requestLabel;
  byId('guide').hidden = !open;
  for (const button of buttons) {
    const a = button.dataset.action;
    button.hidden = a === 'reset' ? !end : ['withdraw','soldout'].includes(a) ? !open : !regular;
  }
  updateButtons();
}
const requestLabel = byId('request').innerHTML;
function updateButtons() {
  for (const button of buttons) button.disabled = sending || failed || (button.id==='request' && state?.mine);
  byId('restart').disabled = sending || failed;
}
async function sync(action) {
  if (expired || sending || (action && (!state || failed))) return;
  clearTimeout(timer);
  if (read) read.abort();
  const ctrl = new AbortController();
  read = action ? null : ctrl;
  sending = !!action;
  if (sending) updateButtons();
  const timeout = setTimeout(()=>ctrl.abort('timeout'),4000);
  try {
    const options = {headers:{[guest ? 'X-Scene-Guest' : 'X-Scene-View']:id},signal:ctrl.signal,cache:'no-store'};
    if (action) {
      options.headers['Content-Type'] = 'application/json';
      options.method = 'POST';
      options.body = JSON.stringify({action,phase:state.phase,round:state.round});
    }
    const res = await fetch('state',options);
    if (guest && res.status === 410) {
      byId('roles').hidden = true;
      byId('notice').hidden = false;
      byId('notice').textContent = '연결이 끝났어요. 점주 화면에서 새 QR 코드를 찍어 주세요.';
      expired = true;
      return;
    }
    if (!res.ok) throw Error(String(res.status));
    const next = await res.json();
    if (ctrl.signal.aborted) return;
    if (failed || state?.revision !== next.revision || state?.invite !== next.invite) render(next);
    failed = false;
    byId('notice').hidden = true;
    byId('roles').hidden = false;
  } catch (error) {
    if (ctrl.signal.aborted && ctrl.signal.reason !== 'timeout') return;
    failed = true;
    guide(false);
    document.body.classList.remove('open');
    byId('roles').hidden = true;
    byId('notice').textContent = '연결이 끊겼어요. 다시 연결되면 요청과 마감 시각을 확인해 주세요.';
    byId('notice').hidden = false;
  } finally {
    clearTimeout(timeout);
    if (action || read === ctrl) {
      sending = false;
      read = null;
      updateButtons();
      if (!expired && !document.hidden) timer = setTimeout(()=>sync(),400);
    }
  }
}
buttons.forEach(b => b.onclick = ()=>sync(b.dataset.action));
byId('restart').onclick = ()=>sync('reset');
document.addEventListener('visibilitychange',()=>{if (!document.hidden) sync();});
sync();
