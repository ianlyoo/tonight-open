'use strict';

const byId = id => document.getElementById(id);
const body = document.body;
const guest = /^#guest=([a-f0-9]{32})$/.exec(location.hash)?.[1];
const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
const id = guest || (reload && history.state?.shop) ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
if (!guest) history.replaceState({shop:id,saved:reload ? history.state?.saved : []}, '');

const won = value => value.toLocaleString('ko-KR')+'원';
const more = byId('moreSheet');
const menu = byId('menuSheet');
const invite = byId('invite');
const source = byId('sourceSheet');
let state, current, sending, timer, read, viewingResult;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const easeOut = 'cubic-bezier(.16,1,.3,1)';
function reveal(node,from='translateY(.42em)') {
  const start = reducedMotion.matches ? {opacity:.75} : {opacity:.2,transform:from};
  node.animate([start,{opacity:1,transform:'none'}],{duration:reducedMotion.matches ? 100 : 560,easing:easeOut});
}
function reading(node,text) {
  if (node.textContent===text) return;
  const changed = !!node.textContent;
  node.textContent = text;
  if (changed) reveal(node);
}
// 바뀐 영역의 이전 위치만 기억하고, 배치가 끝난 뒤에는 크기와 위치를 다시 계산하지 않는다.
function rearrange(nodes,change) {
  const boxes = nodes.map(n=>n.getBoundingClientRect());
  change();
  const next = nodes.map(n=>n.getBoundingClientRect());
  nodes.forEach((node,i)=>{
    const a=boxes[i], b=next[i];
    if (!b.width || !b.height) return;
    if (!a.height) return reveal(node,'translateY(-8px)');
    const y=a.top-b.top+(a.height-b.height)/2;
    if (Math.abs(y)<1 && a.height===b.height) return;
    if (reducedMotion.matches) return reveal(node);
    node.animate([{transform:'translateY('+y+'px) scaleY('+a.height/b.height+')'},{transform:'none'}],
      {duration:600,easing:easeOut});
  });
}
const chime = byId('chime');
let audio, waitingFor, clockTimer;
function enableAudio() {
  if (!window.AudioContext || chime.getAttribute('aria-pressed')==='false') return;
  audio ??= new AudioContext();
  if (audio.state==='suspended') audio.resume();
}
for (const entry of document.querySelectorAll('[data-role=owner],#pair,#toOwner')) {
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
    time.textContent='접수 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' 전';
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
  byId('source').setAttribute('aria-controls',owner ? source.id : 'guestSources');
  byId(owner ? 'toolbar' : 'mapMore').append(byId('more'));
  byId('chime').hidden = byId('board').hidden = !owner;
  if (owner && !menu.open) showMenu();
  byId('restart').hidden = !!guest;
  const solo = !guest && !state.paired && !body.dataset.connection;
  const status = state.order?.status;
  const result = solo && (status === 'confirmed' || status === 'cancelled');
  byId('toGuest').hidden = !result;
  byId('replay').hidden = !result || !viewingResult;
}
function preview(event) {
  more.close();
  viewingResult = event.currentTarget.id === 'toGuest';
  if (event.currentTarget.id === 'toOwner') demand.reset();
  current = current === 'guest' ? 'owner' : 'guest';
  workspace();
  if (viewingResult) guestMap.latest();
  byId('more').focus({preventScroll:true});
}
byId('toGuest').onclick = byId('toOwner').onclick = preview;
const guestStart = document.querySelector('[data-role=guest]');
document.querySelector('[data-role=owner]').hidden = !!guest;
for (const home of document.querySelectorAll('#ownerHome,#guestHome')) home.onclick = () => {
  current = null;
  viewingResult = false;
  render(state);
  guestStart.focus({preventScroll:true});
};
byId('more').onclick = () => more.showModal();
byId('source').onclick = () => {
  more.close();
  if (body.dataset.mode==='guest') return byId('guestSources').showModal();
  demand.load();
  for (const group of source.querySelectorAll('details[open]')) group.open=false;
  source.showModal();
  source.scrollTop=0;
};
byId('sampleTag').onclick = () => {
  const slots=byId('midnightSlots');
  slots.closest('details').open=true;
  source.showModal();
  slots.focus({preventScroll:true});
  slots.scrollIntoView({block:'center'});
};
byId('closeSource').onclick = () => source.close();
const feeNotes = byId('feeNotes');
const settlementSheet = byId('settleSheet');
function showFees() {
  settlementSheet.querySelector('header').after(feeNotes);
  settlementSheet.showModal();
}
settlementSheet.onclose = () => byId('settleStrip').after(feeNotes);
byId('dataSource').onclick = byId('topicSource').onclick = byId('source').onclick;
byId('close').onclick = () => invite.close();
byId('closeMenu').onclick = () => menu.close();
for (const dialog of document.querySelectorAll('dialog')) {
  const heading = dialog.querySelector('h2');
  if (heading) heading.tabIndex = -1;
  (heading || dialog).autofocus = true;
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

const guestMap = createGuestMap((button,input) =>
  sync(button,{round:state.round,phase:state.phase,ticket:state.ticket,...input}));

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
connections.querySelector('.payMarks').append(byId('mark-kakao').content.cloneNode(true));
const tryLink = byId('tryLink');
function showQR(value,title,hint,demo) {
  invite.dataset.kind = demo ? 'demo' : 'guest';
  byId('qrTitle').textContent = title;
  byId('qrHint').classList.toggle('finePrint',demo);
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
      if (key==='pay') return showFees();
      if (key==='place') {
        reading(tryLink,qr.classList.toggle('compactQR') ? label : result);
        return;
      }
      tryLink.disabled = true;
      reading(tryLink,'동기화 중');
      syncProgress = setTimeout(()=>{
        button.dataset.active = 'true';
        reading(button.querySelector('small'),'시연 완료');
        reading(tryLink,result);
      },400);
    };
    showQR('DEMO ONLY / '+key.toUpperCase(),name,'시연용 QR · 실제 플랫폼 연결 없음',true);
  };
}

const stockSheet = byId('stockSheet');
function stockQuantity(value) {
  reading(byId('stockQuantity'),String(value));
  byId('stockMinus').disabled = value<=0;
  byId('stockPlus').disabled = value>=99;
}
byId('stockMinus').onclick = () => stockQuantity(Number(byId('stockQuantity').value)-1);
byId('stockPlus').onclick = () => stockQuantity(Number(byId('stockQuantity').value)+1);
byId('closeStock').onclick = () => stockSheet.close();
byId('closeSettle').onclick = () => byId('settleSheet').close();
byId('settleStrip').onclick = byId('settle').onclick = showFees;

// 대시보드와 메뉴판에서 같은 판매 상태를 편집한다.
const photos = new Set((byId('guest').dataset.photos || '').split(' ').filter(Boolean));
byId('photoCredit').hidden = !photos.size;
function foodThumbnail(id,shopId) {
  const local = shopId+'-'+id;
  const key = photos.has(local) ? local : id;
  if (photos.has(key)) {
    const image = new Image();
    image.dataset.photo = key;
    image.className = 'food';
    image.alt = '';
    image.src = 'food/'+key+'.webp';
    return image;
  }
  const icon = byId('foodIcon').content.firstElementChild.cloneNode(true);
  icon.querySelector('use').setAttribute('href','#'+id);
  return icon;
}
const saleSheet = byId('saleSheet'), salePct = byId('salePct'), saveSale = byId('saveSale');
const presets = byId('saleOptions').querySelectorAll('button');
function quoteSale() {
  const valid = salePct.validity.valid;
  const pct = salePct.valueAsNumber;
  const item = state.menu.find(d=>d.id===saveSale.dataset.id);
  reading(byId('salePrice'),valid ? won(Math.round(item.regularPrice*(100-pct)/100)) : '0~50%');
  for (const b of presets) b.setAttribute('aria-pressed',Number(b.dataset.pct)===pct);
  saveSale.disabled = !valid || !!sending;
}
salePct.oninput = quoteSale;
salePct.onclick = () => salePct.select();
salePct.onkeydown = e => {if (e.key==='Enter') saveSale.click();};
for (const b of presets) b.onclick = () => {
  if (salePct.value!==b.dataset.pct) reveal(salePct);
  salePct.value = b.dataset.pct;
  quoteSale();
};
byId('closeSale').onclick = () => saleSheet.close();
const scan = byId('scanSheet'), file = byId('menuFile');
const scanNote = '메뉴판 사진에서 메뉴·가격 자동 인식 · 시연';
let recognition;
byId('uploadMenu').onclick = () => {
  const title = document.createElement('b');
  title.textContent = state.store+' · 예시 메뉴';
  const lines = state.menu.map(d=>{
    const line = document.createElement('div'), value = document.createElement('span');
    line.className = 'entry';
    value.textContent = won(d.regularPrice);
    line.append(d.name,value);
    return line;
  });
  byId('menuPreview').replaceChildren(title,...lines);
  byId('scanStatus').textContent = scanNote;
  byId('pickMenu').textContent = '사진 선택';
  byId('tryMenu').hidden = false;
  scan.showModal();
};
function recognizeMenu() {
  scan.setAttribute('aria-busy','true');
  rearrange([scan],()=>{
    reading(byId('scanStatus'),'메뉴와 가격을 읽고 있어요 · 시연');
    byId('pickMenu').disabled = true;
    byId('tryMenu').hidden = true;
  });
  recognition = setTimeout(()=>{
    showMenu();
    scan.removeAttribute('aria-busy');
    reading(byId('scanStatus'),scanNote);
    reveal(byId('menuPreview'),'translateY(4px)');
    byId('pickMenu').disabled = false;
    reading(byId('pickMenu'),'메뉴 '+state.menu.length+'개 확인');
  },600);
}
byId('pickMenu').onclick = () => {
  if (byId('tryMenu').hidden) scan.close();
  else file.click();
};
byId('tryMenu').onclick = recognizeMenu;
file.onchange = () => { if (file.files.length) recognizeMenu(); };
byId('closeScan').onclick = () => scan.close();
scan.onclose = () => {
  clearTimeout(recognition);
  scan.removeAttribute('aria-busy');
  byId('pickMenu').disabled = false;
  file.value = '';
};
const rows = new Map();
function addDish(dish) {
  const row = byId('dish').content.firstElementChild.cloneNode(true);
  row.dataset.dish = dish.id;
  row.prepend(foodThumbnail(dish.id,state.shopId));
  row.querySelector('h3').textContent = dish.name;
  row.querySelector('.stockCount').onclick = () => {
    const currentDish = state.menu.find(d=>d.id===dish.id);
    byId('stockTitle').textContent = currentDish.name+' 재고';
    byId('saveStock').dataset.id = dish.id;
    stockQuantity(currentDish.stock);
    stockSheet.showModal();
  };
  const stock = row.querySelector('.stock'), sale = row.querySelector('.sale');
  stock.dataset.id = sale.dataset.id = dish.id;
  stock.setAttribute('aria-label',dish.name+' 품절');
  stock.onclick = () => sync(stock);
  sale.onclick = () => {
    saveSale.dataset.id = dish.id;
    salePct.value = state.menu.find(d=>d.id===dish.id).salePct;
    byId('saleDish').textContent = dish.name;
    quoteSale();
    saleSheet.showModal();
  };
  byId('dishes').append(row);
  rows.set(dish.id,row);
  return row;
}
function showMenu() {
  const menuRows = byId('menuRows');
  if (!menu.open && menuRows.parentNode !== byId('menuManager')) byId('menuManager').append(menuRows);
  byId('menuName').textContent = state.store;
  const active = ['regular','extended'].includes(state.phase);
  const notice = byId('stockNotice');
  const pending = state.order?.status === 'sent';
  notice.hidden = active && !pending && state.order?.status !== 'confirmed';
  notice.textContent = !active ? '오늘 주문은 끝났어요.' : pending ?
    '주문 메뉴 품절 시 자동 취소' : '확정된 주문은 유지돼요';
  for (const dish of state.menu) {
    const row = rows.get(dish.id) || addDish(dish);
    const remaining = row.querySelector('.stockCount');
    remaining.disabled = !active || !!sending;
    reading(remaining,'남은 '+dish.stock+'개');
    remaining.setAttribute('aria-label',dish.name+' 재고 조절 · '+dish.stock+'개');
    row.dataset.soldOut = dish.soldOut;
    row.dataset.sale = dish.salePct>0;
    const sale = row.querySelector('.sale'), stock = row.querySelector('.stock');
    sale.disabled = stock.disabled = !active || !!sending;
    reading(sale,dish.salePct+'%');
    sale.setAttribute('aria-label',dish.name+' 타임세일 '+sale.textContent);
    stock.setAttribute('aria-checked',dish.soldOut);
    const original = row.querySelector('s');
    original.hidden = !dish.salePct;
    original.textContent = dish.salePct ? won(dish.regularPrice) : '';
    reading(row.querySelector('.dishInfo p span'),won(dish.price));
  }
}
byId('board').onclick = () => {
  menu.firstElementChild.append(byId('menuRows'));
  menu.showModal();
  showMenu();
};
menu.onclose = () => {
  if (state?.role && !byId('owner').hidden) showMenu();
};

const endings = {
  declined:['오늘은 밤 11시에 주문을 마쳐요','예정대로 닫아요','주문 마감'],
  withdrawn:['사장님이 연장을 취소했어요','연장을 취소했어요','주문 마감'],
  soldout:['재료가 다 떨어졌어요','오늘 주문은 끝났어요','재료 소진']
};
const marginSheet=byId('marginSheet');
byId('margin').onclick=()=>marginSheet.showModal();
byId('closeMargin').onclick=()=>marginSheet.close();
function showMargin(s,closing) {
  const result=closing && extensionMargin(s,closing.until);
  const button=byId('margin');
  button.hidden=!result;
  if (!result) return marginSheet.close();
  const {minutes,count,prepaid,cost,net,oneMore,staff,utilities,materials,fee}=result;
  const signed=n=>(n>0 ? '+' : n<0 ? '−' : '')+won(Math.abs(n));
  const balance=signed(net);
  const next=byId('marginNext');
  next.hidden=net>=0;
  next.textContent=net<0 ? '1건 더 '+signed(oneMore) : '';
  next.classList.toggle('gain',oneMore>0);
  reading(byId('marginValue'),balance);
  button.classList.toggle('positive',net>=0);
  byId('marginTrack').firstElementChild.style.width=Math.min(100,prepaid/cost*66)+'%';
  button.setAttribute('aria-label','연장 손익 추정 '+balance+' '+next.textContent+' · 선결제 '+won(prepaid)+' · 비용 '+won(cost));
  byId('marginHours').textContent=closing.at+'까지 · '+minutes+'분 연장';
  byId('marginNet').textContent=balance;
  byId('marginOrders').textContent='선결제 '+count+'건';
  byId('marginPaid').textContent=won(prepaid);
  byId('marginStaff').textContent='−'+won(staff);
  byId('marginUtilities').textContent='−'+won(utilities);
  byId('marginMaterials').textContent='−'+won(materials);
  byId('marginFee').textContent='−'+won(fee);
}

const hours = [...byId('closingTimes').querySelectorAll('button')];
let chosen, decision;
function choose(s,until) {
  const pending = s.order?.status === 'sent';
  const deciding = pending || (s.phase === 'regular' && s.canOrder && !s.order);
  const current = s.times.find(t=>t.until===s.until) || {until:s.until,at:s.cutoff};
  const canKeep = pending && s.inTime;
  const available = t=>!t.past && (!deciding || t.until>s.until || (canKeep && t===current));
  const slots = canKeep && !s.times.includes(current) ? [current,...s.times] : s.times;
  const request = pending ? s.orders[0].id : null;
  if (request!==decision && canKeep) until=s.until;
  decision=request;
  chosen = deciding ? slots.find(t=>t.until===until && available(t)) ||
    slots.find(t=>t.until>=(s.until<=60 ? 120 : s.until+30) && available(t)) : current;
  byId('closingTimes').hidden = !!endings[s.phase] || (!deciding && s.phase!=='extended') ||
    (pending && current===s.times.at(-1));
  for (const b of hours) {
    const time = slots.find(t=>t.until===Number(b.dataset.until));
    b.hidden = !time;
    b.setAttribute('aria-pressed',!!time && time===chosen);
    b.disabled = !time || !available(time);
  }
  if (deciding) {
    reading(document.querySelector('[data-action=extend] span'),
      chosen===current ? '주문 수락' : chosen.at+(pending ? '까지 열고 수락' : '까지 열기'));
  }
  showMargin(s,chosen);
  demand.update(s,deciding && chosen.until>60 ? chosen : null);
  return deciding;
}
const groupFor = order => order?.refunded ? 'closed' : order?.status || 'requested';
const queueTabs = [...byId('queueTabs').querySelectorAll('button')];
let selectedQueue, latestDecision;
const party = size=>size+'명'+(size===6?'+':'');
const protection=byId('protection');
byId('noShow').onclick = () => {
  byId('protectionRows').replaceChildren(...state.refundPolicy.map(({label,text})=>{
    const row = document.createElement('div'), value = document.createElement('strong');
    row.className = 'entry';
    value.textContent = text;
    row.append(label,value);
    return row;
  }));
  byId('refundFoot').textContent = state.refundFooter;
  protection.showModal();
};
byId('closeProtection').onclick = () => protection.close();
function refundDetail(order) {
  if (order.refundPct === 100) return order.declineReason+' · 전액 환불';
  return '손님 취소 · '+won(order.keptAmount)+' 정산 ('+(order.refundPct ? order.refundPct+'% 환불' : '환불 없음')+')';
}
function listOrders(container,group) {
  const orders = state.orders.filter(o=>o.shopId===state.shopId && groupFor(o)===group);
  container.replaceChildren();
  if (!orders.length) container.textContent = '주문이 없어요';
  for (const order of orders) {
    const line = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = '#'+order.id+' · '+won(order.total);
    const detail = document.createElement('span');
    detail.textContent = order.refunded ? refundDetail(order) :
      (order.mode==='takeout' ? '' : party(order.partySize)+' · ')+order.eta+' 도착 · '+(order.mode==='dinein'?'매장 식사':'포장');
    const dishes = document.createElement('p');
    const summary=order.items.map(i=>i.name+' × '+i.qty).join(' · ');
    dishes.textContent = [summary,...order.requests,order.memo].filter(Boolean).join(' · ');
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
  rearrange(orderPanels,paintQueue);
};
byId('previous').onclick = () => {
  listOrders(byId('historyList'),'confirmed');
  byId('historySheet').showModal();
};
byId('closeHistory').onclick = () => byId('historySheet').close();

const orderPanels=[...document.querySelectorAll('#owner .totals,.orderDesk > *')];
function renderOwner(s) {
  const end = endings[s.phase];
  const extended = s.phase === 'extended';
  const order = s.order;
  trackRequest(s);
  if (s.ticket!==Number(soldSheet.dataset.ticket) || !extended) soldSheet.close();
  const deciding = choose(s,chosen?.until);
  const pending = order?.status === 'sent';
  byId('storeName').textContent = s.store;
  reading(byId('shopState'),end ? '영업 종료' : extended ? '연장 영업 중' :
    s.listed ? '영업 중' : '마감 대기');
  byId('shopClock').dateTime = s.now;
  reading(byId('shopClock'),'시연 '+s.now);
  const fee = Math.round(s.confirmedTotal*.05);
  reading(byId('revenue'),won(s.confirmedTotal+s.keptTotal));
  byId('extendedRow').hidden = !s.extendedCount;
  reading(byId('extendedOrders'),'그중 연장 '+s.extendedCount+'건');
  reading(byId('extendedGross'),won(s.extensionTotal));
  reading(byId('gross'),won(s.confirmedTotal));
  byId('keptRow').hidden = !s.keptTotal;
  reading(byId('kept'),'+'+won(s.keptTotal));
  reading(byId('fee'),(fee ? '−' : '')+won(fee));
  reading(byId('settlement'),won(s.confirmedTotal-fee+s.keptTotal));
  reading(byId('net'),byId('settlement').textContent);
  reading(byId('paidCount'),s.keptTotal ? '노쇼 보호 포함' : '연장 '+s.extendedCount+'건');
  reading(byId('orderCount'),(s.confirmed+Number(pending))+'건');
  reading(byId('orderTotal'),won(s.confirmedTotal+(pending ? order.total : 0)));
  reading(byId('statusLabel'),end ? '영업 상태' : '주문 마감');
  reading(byId('ownerStatus'),end ? end[2] : s.cutoff);
  reading(byId('closeTime'),end ? '오늘 주문 종료' : '문 닫음 '+s.closing);
  paintQueue();
  const receipt = s.orders[0];
  feeNotes.hidden = false;
  byId('saleFee').hidden = !s.orders.some(o=>o.shopId===s.shopId && !o.refunded && o.discount>0);
  reading(byId('orderHeading'),receipt?.arrived ? '수령 완료' : order?.status === 'confirmed' ? '주문 확정' :
    order?.status === 'cancelled' ? '주문 취소' : '선결제 완료');
  reading(byId('amount'),order ? won(order.total) : '');
  byId('noShow').hidden = order?.status!=='confirmed' || !!receipt?.arrived;
  byId('amount').hidden = !!receipt?.refunded;
  byId('orderSize').hidden = !!receipt?.refunded || receipt?.mode==='takeout';
  byId('orderLead').hidden = byId('orderInfo').hidden = !receipt;
  const memo = receipt ? [...receipt.requests,receipt.memo].filter(Boolean).join(' · ') : '';
  byId('orderMemo').hidden = !memo;
  byId('orderMemo').querySelector('span').textContent = byId('memoText').textContent = memo;
  if (receipt) {
    byId('orderSize').textContent = party(receipt.partySize);
    reading(byId('ownerOrderNumber'),'#'+receipt.id);
    reading(byId('orderMode'),receipt.mode === 'dinein' ? '매장 식사' : '포장');
    reading(byId('orderEta'),receipt.refunded ? refundDetail(receipt) :
      receipt.eta+' 도착');
  }
  if (!pending || byId('reasonSheet').dataset.order !== receipt.id) byId('reasonSheet').close();
  const items = byId('items');
  const key = receipt?.id || 'empty';
  if (items.dataset.receipt!==key) {
    items.dataset.receipt=key;
    items.replaceChildren();
    if (!order) items.textContent = '아직 들어온 주문이 없어요';
    for (const item of order?.items || []) {
      const row = document.createElement('div');
      row.className = 'lineItem';
      const qty = document.createElement('span');
      qty.textContent = '× '+item.qty;
      const amount = document.createElement('strong');
      amount.textContent = won(item.price*item.qty);
      row.append(foodThumbnail(item.id,s.shopId),item.name,qty,amount);
      items.append(row);
    }
  }
  const previous = byId('previous');
  const accepted = order?.status === 'confirmed';
  previous.hidden = s.confirmed <= Number(accepted);
  previous.setAttribute('aria-label',previous.hidden ? '' :
    (accepted ? '누적' : '기존')+' 확정 '+s.confirmed+'건 · '+won(s.confirmedTotal)+' 내역');
  document.querySelector('[data-action=decline]').textContent = pending ? '주문 거절' : '오늘은 마감';
  document.querySelector('.choices').hidden = !deciding && !extended;
  for (const button of document.querySelectorAll('.controls [data-action]:not([data-action=hours])')) {
    const {action} = button.dataset;
    button.hidden = action === 'extend' || action === 'decline' ? !deciding : !extended || pending;
  }
  byId('notified').hidden = deciding || (!extended && !accepted);
  byId('notified').querySelector('span').textContent = accepted ?
    '선주문을 확정했어요' : s.confirmed ? '기존 주문은 유지돼요' : s.cutoff+'까지 주문받아요';
}
function paired(s) {
  if (!s.paired || !invite.open || invite.dataset.kind!=='guest') return;
  if (state?.paired && !(s.order?.status==='sent' && state?.ticket!==s.ticket)) return;
  invite.close();
  demand.reset();
  const notice=byId('pairedNotice');
  notice.hidden=false;
  const animation=notice.animate([{opacity:1},{opacity:1,offset:.85},{opacity:0}],{duration:2200});
  animation.onfinish=()=>{notice.hidden=true;};
}
function render(s) {
  paired(s);
  if (state?.shopId !== s.shopId) {
    chosen = null;
    stockSheet.close();
    saleSheet.close();
    scan.close();
    rows.clear();
    byId('dishes').replaceChildren();
    menu.close();
  }
  const fresh = s.round !== state?.round || s.invite !== state?.invite;
  if (fresh || !state?.role) current = s.role;
  state = s;
  delete body.dataset.connection;
  byId('connection').hidden = true;
  byId('signup').hidden = !!current;
  byId('app').hidden = false;
  byId('guest').inert = !current;
  if (fresh) {
    chosen = decision = null;
    viewingResult = false;
    for (const button of connections.querySelectorAll('[data-active]')) {
      delete button.dataset.active;
      button.querySelector('small').textContent = '시연';
    }
    for (const toggle of byId('linkOptions').querySelectorAll('button')) toggle.setAttribute('aria-checked','false');
    latestDecision = null;
    delete byId('items').dataset.receipt;
    demand.reset();
    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  }
  if (!current) {
    body.dataset.mode = 'welcome';
    byId('owner').hidden = true;
    byId('guest').hidden = false;
    guestMap.render({...s,role:null,orders:[]},true);
    return;
  }
  body.dataset.phase = s.phase;
  body.dataset.order = s.order?.status || 'none';
  workspace();
  guestMap.render(s,fresh);
  if (!guest) {
    if (current==='owner' && !fresh) rearrange(orderPanels,()=>renderOwner(s));
    else renderOwner(s);
  }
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
  for (const key of ['pair','board','more','toOwner','toGuest']) setDisabled(byId(key),blocked || !!sending);
  if (menu.open || (state?.role && !byId('owner').hidden)) showMenu();
  if (saleSheet.open) quoteSale();
}

function command(button) {
  const {action,at,role,id} = button.dataset;
  const input = {action,round:state.round,phase:state.phase};
  if (['extend','decline','hours'].includes(action)) input.ticket = state.ticket;
  if (action === 'extend') {
    if (chosen.until!==state.until) input.until = chosen.until;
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
    if (action === 'sale') input.salePct = salePct.valueAsNumber;
    else input.soldOut = !state.menu.find(item=>item.id===id).soldOut;
  }
  return input;
}

// 쓰기 직전의 조회는 폐기한다. 연장 여부와 도착 판정은 서버가 확정한 값만 표시한다.
async function sync(button,request) {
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
      options.body = JSON.stringify(request || command(button));
    }
    const res = await fetch('state', options);
    if (guest && res.status === 410) return unavailable('expired');
    if (!res.ok) throw Error(String(res.status));
    const next = await res.json();
    if (ctrl.signal.aborted) return;
    changed = !!body.dataset.connection || state?.revision !== next.revision || state?.invite !== next.invite || state?.paired !== next.paired;
    if (changed) render(next);
    if (button === byId('saveStock')) stockSheet.close();
    if (button === saveSale) saleSheet.close();
    return next;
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

for (const button of buttons) button.onclick = () => {
  if (button.dataset.action !== 'signup' || !state.role) return sync(button);
  current = button.dataset.role;
  if (current === 'owner') demand.reset();
  render(state);
  byId('more').focus({preventScroll:true});
};
const soldSheet=byId('soldSheet');
const soldButton=document.querySelector('[data-action=soldout]');
soldButton.onclick=()=>{
  soldSheet.dataset.ticket=state.ticket;
  byId('soldTitle').textContent=state.orders.some(o=>o.shopId===state.shopId && !o.refunded && !o.arrived)
    ? '품절로 바꾸고 주문을 취소할까요?' : '모든 메뉴를 품절로 바꿀까요?';
  soldSheet.showModal();
};
byId('keepOpen').onclick=()=>soldSheet.close();
byId('confirmSold').onclick=()=>{
  soldSheet.close();
  sync(soldButton);
};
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
