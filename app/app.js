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
  declined:'오늘은 23시에 마감해요.',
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
    ? '매출의 25%가 남을 때 1만 원짜리 '+Math.ceil(sales/10000)+'그릇이면 돼요.'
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
function render(s) {
  const end = endText[s.phase], regular = s.phase === 'regular';
  const active = s.phase === 'extended';
  if (!state || state.round !== s.round || state.invite !== s.invite) {
    byId('cost').value = '20,000';
    calculate();
  }
  if (byId('invite').open && state?.invite !== s.invite) drawQR(s.invite);
  state = s;
  document.body.classList.toggle('open',s.listed);
  document.body.classList.toggle('extended',s.extended);
  document.body.classList.toggle('end',!!end);
  for (const name of ['start','arrival','cutoff','closing']) byId(name).textContent = s[name];
  byId('walk').textContent = s.walk+'분';
  byId('count').textContent = regular && s.count ? '요청 '+s.count+'건' : '';
  byId('guestTitle').innerHTML = end ? '<em>'+end+'</em>'
    : !s.listed ? '주문하기엔 <em>'+s.late+'분 늦어요</em>'
    : s.late === 0 ? '주문 마감에 <em>딱 맞아요</em>'
    : '주문 마감까지 <em>'+(-s.late)+'분 여유</em>가 있어요';
  byId('route').hidden = !s.listed;
  byId('description').hidden = s.listed;
  byId('description').textContent = s.phase === 'soldout' ? '자정까지 받기로 한 주문을 일찍 마감했어요.'
    : (active || end) ? '도착할 땐 문은 열려 있어도 주문은 끝나 있어요.'
    : s.mine ? '연장을 요청했어요. 요청은 3분 뒤 사라져요.'
    : guest ? '점주가 주문 마감을 늦추면 길이 보여요.'
    : '점주 화면에서 ‘한 시간 연장’을 눌러 보세요.';
  byId('ownerStatus').textContent = s.phase === 'soldout' ? '한 시간 연장 · 재료 소진'
    : end || (active ? '자정까지 주문을 받아요' : '한 시간 더 열면 얼마를 팔아야 할까요?');
  byId('request').innerHTML = s.mine ? '요청 보냄' : requestLabel;
  byId('departures').hidden = !active;
  for (const button of buttons) {
    const a = button.dataset.action;
    if (a === 'depart') button.setAttribute('aria-pressed',button.dataset.at === s.start);
    button.hidden = a === 'reset' ? !end : ['withdraw','soldout','depart'].includes(a) ? !active : !regular;
  }
  updateButtons();
}
const requestLabel = byId('request').innerHTML;
function updateButtons() {
  for (const button of buttons) button.disabled = sending || failed || (button.id==='request' && state?.mine);
  byId('restart').disabled = sending || failed;
}
async function sync(action,at) {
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
      options.body = JSON.stringify({action,at,phase:state.phase,round:state.round});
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
    byId('invite').close();
    byId('route').hidden = true;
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
buttons.forEach(b => b.onclick = ()=>sync(b.dataset.action,b.dataset.at));
byId('restart').onclick = ()=>sync('reset');
document.addEventListener('visibilitychange',()=>{if (!document.hidden) sync();});
sync();
