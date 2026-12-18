'use strict';

// 지도 위치, 검색어, 장바구니는 이 휴대폰에만 남는다. 주문과 영업시간은 두 화면에서 함께 쓴다.
function createGuestMap(send) {
  const root = byId('guest'), canvas = byId('canvas'), city = byId('city');
  const terrain = byId('terrain'), tray = byId('tray'), search = byId('search');
  const line = byId('line'), heroPath = line.getAttribute('d');
  // 실제 길의 꺾이는 지점을 지나 간판 밑에 닿는다. 길이 누적값은 각 구간 안내에 쓴다.
  const routes = {
    daltteum:{path:heroPath,legs:[['성수일로4길',95],['연무장7길',156],['연무장7가길',286],['연무장9길',406],['성수일로6길',467],['성수이로20길',528],['연무장11길',581]]},
    bamgyeol:{path:'M100,459 130,437 154,383 277,430 331,449 353,457',legs:[['성수일로4길',95],['연무장길',308]]},
    hanjam:{path:'M100,459 130,437 154,383 185,297 212,307'},
    byeolpan:{path:'M100,459 56,367 64,345 92,357 122,273 77,244'},
    yundal:{path:'M100,459 130,437 154,383 215,215 146,189 144,152'},
    nuribam:{path:'M100,459 130,437 154,383 175,326 295,373 331,258 317,254'},
    gureum:{path:'M100,459 130,437 146,470 155,476 250,511 257,491 266,494'},
    ondal:{path:'M100,459 130,437 154,383 175,326 295,373 331,258 352,201 406,222 409,208 428,111 407,111'},
    sumteo:{path:'M100,459 130,437 154,383 277,430 389,471 416,387 469,421'},
    hanip:{path:'M100,459 130,437 154,383 175,326 295,373 331,258 337,264 387,281 545,341 558,315'},
    bamsal:{path:'M100,459 130,437 154,383 237,158 242,145 260,95'},
    gyeoul:{path:'M100,459 135,517 97,557'},
    neujeun:{path:'M100,459 130,437 154,383 277,430 389,471 490,509 541,543'},
    gyeotbul:{path:'M100,459 56,367 64,345 29,333 35,311 20,247 28,239 59,156 9,126 -50,105 -209,54',legs:[['성수이로7길',125],['연무장길',251],['연무장5길',351],['성수일로6길',639]]},
    soupjar:{path:'M100,459 56,367 64,345 29,333 35,311 20,247 28,239 78,104 -13,68 -174,14 -187,16 -202,10 -208,1 -507,-119',legs:[['성수이로7길',125],['연무장길',251],['연무장5길',406],['골목길',1036]]},
    saekki:{path:'M100,459 56,367 64,345 29,333 35,311 20,247 28,239 78,104 -13,68 -174,14 -187,16 -202,10 -208,1 -522,-125 -691,-197',legs:[['성수이로7길',125],['연무장길',251],['연무장5길',406],['골목길',1236]]},
    twinoven:{path:'M100,459 56,367 64,345 -236,237',legs:[['성수이로7길',125],['연무장길',444]]},
    cheotdal:{path:'M100,459 -127,462',legs:[['성수일로4길',227]]},
    mulgyul:{path:'M100,459 130,437 154,383 389,471 363,552 583,639',legs:[['성수일로4길',96],['연무장길',347],['성수이로14길',432],['성수이로16길',669]]},
    bandalpan:{path:'M100,459 135,517 -72,720',legs:[['성수이로7길',68],['골목길',358]]},
    sonagi:{path:'M100,459 130,437 154,383 277,430 331,449 230,757',legs:[['성수일로4길',96],['연무장길',285],['성수이로',609]]},
    neulin:{path:'M100,459 130,437 154,383 215,215 331,258 337,264 379,278 382,270 397,275 408,243 413,237 416,236 461,252 464,244 573,285 581,267 598,217 725,264',legs:[['성수일로4길',96],['연무장7길',275],['성수일로6길',452],['골목길',569],['연무장11길',577],['아차산로',694],['연무장13길',706],['아차산로11길',766],['성수이로22길',901]]},
    deulpan:{path:'M100,459 130,437 154,383 233,165 237,158 138,120 161,54 196,-37 228,-129',legs:[['성수일로4길',96],['연무장7길',336],['아차산로',442],['아차산로7길',707]]}
  };
  const desktop = matchMedia('(min-width:1024px)');
  const sort = byId('sort'), cancelSheet = byId('cancelSheet');
  const minutes = time => {
    const [h,m] = time.split(':').map(Number);
    return (h<12 ? h+24 : h)*60+m;
  };
  const byDistance = (a,b) => a.meters-b.meters;
  const sorting = {
    distance:byDistance,
    late:(a,b)=>minutes(b.lastOrder)-minutes(a.lastOrder) || byDistance(a,b),
    rating:(a,b)=>b.rating-a.rating || byDistance(a,b)
  };
  root.querySelector('.wideLegend').replaceChildren(...[...root.querySelector('.phoneLegend').children].map(span=>span.cloneNode(true)));
  const saved = new Set(history.state?.saved || []);
  const shared = new URLSearchParams(location.hash.slice(1)).get('shop');
  const categories = ['전체','연장 오픈','타임세일','찜','한식','카페·디저트','분식·만두','주점·야식'];
  const states = {closed:'주문 마감',extended:'연장 오픈',open:'영업 중'};
  const payments = {toss:'토스페이',npay:'네이버페이',kakao:'카카오페이',card:'신용·체크카드'};
  const pins = new Map(), cart = new Map();
  const latestOrder = () => model.orders[0];
  const shop = () => model.shops.find(s=>s.id === selected);
  const receipt = () => model.orders.find(o=>o.id === orderId && o.shopId === selected);
  const canCancel = order => !order?.arrived && ['requested','confirmed'].includes(order?.status);
  const tooLate = s => minutes(s.arrival)>minutes(model.times.at(-1).at);
  const price = item => Math.round(item.price*(100-item.salePct)/100);
  const available = item => item.soldOut ? 0 : Math.min(item.stock ?? 99,99);
  let model, selected, orderId, pane, matches, toastTimer, paying = false;
  let filter = '전체', step = -1, direct;
  function element(tag,cls,text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(cls,text,fn) {
    const node = element('button',cls,text);
    node.type = 'button';
    node.onclick = fn;
    return node;
  }
  function icon(name,cls,box=24) {
    const svg = document.createElementNS(city.namespaceURI,'svg');
    svg.setAttribute('viewBox','0 0 '+box+' '+box);
    svg.setAttribute('class',cls);
    svg.setAttribute('aria-hidden','true');
    const use = document.createElementNS(city.namespaceURI,'use');
    use.setAttribute('href','#'+name);
    svg.append(use);
    return svg;
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const easing='cubic-bezier(.16,1,.3,1)';
  function move(node,frames,duration=560) {
    if (!node.getClientRects().length) return;
    if (reduced.matches) {
      node.animate([{opacity:.75},{opacity:1}],{duration:100});
    } else node.animate(frames,{duration,easing});
  }
  // 이전 글자를 겹쳐 두되 읽기 순서와 버튼 이름에는 지금 값만 남긴다.
  function changeText(node,value,roll=false) {
    const old=node.textContent;
    if (old===value) return;
    if (!old || !node.offsetWidth || reduced.matches) {
      reading(node,value);
      return;
    }
    const prior=element('span','prior');
    prior.setAttribute('aria-hidden','true');
    prior.dataset.text=old;
    const next=element('span','current',value);
    node.classList.add('changing');
    node.replaceChildren(prior,next);
    const timing={duration:520,easing};
    prior.animate([{opacity:1,translate:'none'},{opacity:0,translate:roll?'0 -65%':'none'}],timing);
    next.animate([{opacity:0,translate:roll?'0 65%':'none'},{opacity:1,translate:'none'}],timing).onfinish=()=>{
      if (node.contains(next)) {node.textContent=value;node.classList.remove('changing');}
    };
  }
  function slideChoice(group,choice) {
    const previous=group.querySelector('button[aria-pressed=true]');
    if (!choice || previous===choice) return;
    const marker=previous?.querySelector('.selection') || element('span','selection');
    marker.setAttribute('aria-hidden','true');
    previous?.setAttribute('aria-pressed','false');
    choice.setAttribute('aria-pressed','true');
    choice.append(marker);
    if (!previous || !choice.offsetWidth) return;
    const dx=previous.offsetLeft-choice.offsetLeft+(previous.offsetWidth-choice.offsetWidth)/2;
    const dy=previous.offsetTop-choice.offsetTop;
    move(marker,[
      {transform:'translate('+dx+'px,'+dy+'px) scaleX('+previous.offsetWidth/choice.offsetWidth+')'},
      {transform:'none'}
    ]);
  }
  let previousTop, lift, wasList, dragSheet, area;
  let listSize='half';
  const floating=[byId('guestHome'),canvas.querySelector('.attr')].map(node=>({node}));
  function sizeTray() {
    if (dragSheet?.active) return;
    placeMap();
    const duration=wasList || pane==='list' ? 520 : 620;
    wasList=pane==='list';
    const top=tray.offsetTop;
    const previous=previousTop;
    previousTop=tray.offsetHeight && body.dataset.mode==='guest' ? top : undefined;
    // 목록을 펼치면 홈은 하단에 남고 출처만 시트와 같이 올라간다.
    for (const item of floating) {
      const y=item.node.offsetTop;
      if (item.y!==undefined && item.y!==y && !canvas.offsetLeft && previous!==undefined && !reduced.matches) {
        move(item.node,[{transform:'translateY('+(item.y-y)+'px)'},{transform:'none'}],duration);
      }
      item.y=y;
    }
    if (canvas.offsetLeft || previous===undefined || previous===top || !model?.role || !tray.offsetHeight) return;
    const delta=previous-top+(lift?.playState==='running' ? new DOMMatrix(getComputedStyle(tray).transform).m42 : 0);
    lift?.cancel();
    if (reduced.matches) return move(tray);
    const slide=[{transform:'translateY('+delta+'px)'},{transform:'none'}];
    lift=tray.animate(slide,{duration,easing});
  }
  let lastPanel='';
  function enterPane() {
    const key=showingShop() ? [selected,receipt()?.status || 'menu',step>=0].join('.') : pane;
    if (lastPanel===key) return;
    lastPanel=key;
    const node=byId(showingShop() ? 'shopCard' : 'browse');
    const start=desktop.matches?'translateX(-10px)':'translateY(8px)';
    move(node,[{opacity:receipt() ? 1 : 0,transform:start},{opacity:1,transform:'none'}],pane==='list'?520:580);
  }
  const filters=byId('filters'), timeFilter=byId('timeFilter');
  const pinTime=element('span','pinTime');
  pinTime.id='pinTime';
  pinTime.setAttribute('aria-live','polite');
  function toast(text,action) {
    const node = byId('mapToast');
    clearTimeout(toastTimer);
    node.textContent = text;
    node.hidden = false;
    node.onclick = () => {node.hidden = true; action?.();};
    toastTimer = setTimeout(()=>node.hidden = true,3500);
  }
  const simplify = value => value.toLowerCase().replace(/[\s·]/g,'');
  function results(query='') {
    return model.shops.filter(s=>{
      if (timeFilter.value && (s.state==='closed' || minutes(s.lastOrder)<minutes(timeFilter.value))) return false;
      if (filter === '타임세일' && !s.sale) return false;
      if (filter === '연장 오픈' && s.state !== 'extended') return false;
      if (filter==='찜' && !saved.has(s.id)) return false;
      if (categories.indexOf(filter)>=4 && s.category!==filter) return false;
      return [s.name,s.category,...s.menu.map(m=>m.name)].some(name=>simplify(name).includes(query));
    }).sort(sorting[sort.value]);
  }
  const suggestions=byId('suggestions');
  let hits=[], cursor=-1, chosen, group=[], dishQuery;
  function dismissSearch() {
    suggestions.hidden=true;
    suggestions.inert=true;
    search.setAttribute('aria-expanded','false');
    search.removeAttribute('aria-activedescendant');
    cursor=-1;
  }
  function searchButtons() {
    byId('clearQuery').hidden=!search.value;
    byId('myOrder').hidden=!latestOrder() || (!!search.value && !showingShop());
    byId('find').hidden=!!search.value || !byId('myOrder').hidden;
  }
  function chooseHit(s) {
    if (!s) return;
    dismissSearch();
    chosen=s.id;
    group=hits.map(place=>place.id);
    dishQuery=simplify(search.value);
    search.value=s.name;
    select(s.id);
  }
  function autocomplete() {
    searchButtons();
    const query=simplify(search.value);
    if (!query) return dismissSearch();
    hits=results(query);
    cursor=-1;
    search.removeAttribute('aria-activedescendant');
    const rows=hits.slice(0,6).map(s=>{
      const row=button('suggestion','',()=>chooseHit(s));
      row.id='match-'+s.id;
      row.dataset.match=s.id;
      row.dataset.state=s.state;
      row.tabIndex=-1;
      row.setAttribute('role','option');
      row.setAttribute('aria-selected','false');
      const dish=s.menu.find(m=>simplify(m.name).includes(query));
      const time=s.lastOrder+(s.state==='extended'?' 연장':s.state==='closed'?' 마감':'까지');
      row.append(element('b','',s.name),element('span','',dish?.name || s.category),element('time','',time));
      return row;
    });
    suggestions.replaceChildren(...(rows.length ? rows : [element('p','','일치하는 가게가 없어요')]));
    suggestions.scrollTop=0;
    suggestions.inert=false;
    suggestions.hidden=false;
    search.setAttribute('aria-expanded','true');
  }
  function resetFilter() {
    dismissSearch();
    chosen=null;
    search.value = '';
    filter = '전체';
    timeFilter.value='';
    filters.scrollTo({left:0,behavior:reduced.matches?'instant':'smooth'});
  }
  function applyFilter(list=false,level='half') {
    if (showingShop()) camera=browseCamera;
    if (list && !desktop.matches && pane==='map') {
      // 목록을 열 때 본 가게들을 작은 지도에 맞추되, 닫으면 원래 배율로 돌아간다.
      const ids=new Set([...shopRows.querySelectorAll('[data-place]')].map(row=>row.dataset.place));
      area={ids,camera};
      camera=null;
    } else if (!list && area) {
      camera=area.camera;
      area=null;
    }
    listSize=level;
    step = -1;
    pane = list ? 'list' : 'map';
    redraw();
  }
  categories.forEach(category=>{
    const chip = button('filter',category,()=>{
      filter = category;
      center();
      filters.scrollTo({left:chip.offsetLeft-(filters.clientWidth-chip.offsetWidth)/2,behavior:reduced.matches?'instant':'smooth'});
      applyFilter();
    });
    if (category === '연장 오픈') chip.prepend(icon('sign','sign',128));
    if (category==='찜') chip.prepend(icon('heart','heartIcon'));
    chip.dataset.category = category;
    chip.setAttribute('aria-pressed','false');
    filters.append(chip);
    if (category==='연장 오픈') filters.append(byId('timeChip'));
  });
  timeFilter.onchange=()=>{
    center();
    applyFilter();
  };
  sort.onchange = () => {
    sort.dataset.size = sort.value === 'late' ? 'long' : 'short';
    applyFilter(true,listSize);
    browse.scrollTop=tray.scrollTop=0;
  };
  // 입력 중에는 후보만 바꾼다. 지도를 옮기는 시점은 가게를 선택한 뒤다.
  search.onfocus=()=>{
    if (!desktop.matches && pane==='list') applyFilter();
    fitSearch();
  };
  search.onblur=fitSearch;
  search.oninput=autocomplete;
  search.onkeydown=e=>{
    if (e.isComposing) return;
    if (e.key==='Escape') {
      e.preventDefault();
      dismissSearch();
      search.blur();
    } else if (e.key==='Enter') {
      e.preventDefault();
      if (suggestions.hidden) autocomplete();
      if (!suggestions.hidden) chooseHit(hits[Math.max(0,cursor)]);
    } else if (e.key==='ArrowDown' || e.key==='ArrowUp') {
      if (suggestions.hidden || !hits.length) return;
      e.preventDefault();
      const rows=[...suggestions.children];
      cursor=(cursor+(e.key==='ArrowDown' ? 1 : cursor<0 ? 0 : -1)+rows.length)%rows.length;
      rows.forEach((row,i)=>row.setAttribute('aria-selected',i===cursor));
      const row=rows[cursor];
      search.setAttribute('aria-activedescendant',row.id);
      suggestions.scrollTop=row.offsetTop-(suggestions.clientHeight-row.offsetHeight)/2;
    }
  };
  byId('find').onclick=()=>search.focus({preventScroll:true});
  byId('clearQuery').onclick=()=>{
    search.value='';
    dismissSearch();
    searchButtons();
    search.focus({preventScroll:true});
  };
  let closingSearch=false;
  function outsideSearch(e) {
    if (e.type==='pointerdown') closingSearch=!suggestions.hidden && canvas.contains(e.target);
    if (!suggestions.hidden && !e.target.closest('#finder,#suggestions')) dismissSearch();
  }
  document.addEventListener('pointerdown',outsideSearch,true);
  document.addEventListener('focusin',outsideSearch);
  byId('clearFilters').onclick = () => {resetFilter(); center(); applyFilter();};
  byId('showList').onclick = () => applyFilter(true);
  byId('viewMap').onclick = byId('hideShop').onclick = () => applyFilter();
  function openShop(id,order) {
    dismissSearch();
    search.blur();
    if (chosen!==id) chosen=null;
    if (!showingShop()) browseCamera=area ? area.camera : camera;
    area=null;
    camera=liveCamera();
    byId('inArea').hidden=true;
    if (selected!==id || order) {resetCart();byId('shopCard').scrollTop=0;}
    selected = id;
    orderId = order?.id;
    byId('orderDetails').hidden = true;
    byId('receiptSummary').setAttribute('aria-expanded','false');
    step = -1;
    pane = 'card';
    redraw();
  }
  function latest() {
    resetFilter();
    openShop(model.ownerShopId,latestOrder());
  }
  const historySheet=byId('orderHistory'), sources=byId('guestSources');
  function itemSummary({items}) {
    const [first,...others]=items;
    const name=first.name+(first.qty>1 ? ' × '+first.qty : '');
    return others.length ? name+' 외 '+others.reduce((n,i)=>n+i.qty,0)+'개' : name;
  }
  function drawHistory() {
    const rows=byId('historyRows');
    const focus=document.activeElement?.dataset.receiptId;
    const orders=[...model.orders].sort((a,b)=>Number(canCancel(b))-Number(canCancel(a)));
    rows.replaceChildren(...orders.map(order=>{
      const store=model.shops.find(s=>s.id===order.shopId);
      const row=button('orderRow','',()=>{
        historySheet.close();
        resetFilter();
        openShop(store.id,order);
      });
      row.dataset.receiptId=order.id;
      row.dataset.live=canCancel(order);
      const state=order.arrived ? '도착 완료' : order.status==='requested' ? '접수' :
        order.status==='confirmed' ? '확정' : order.declineReason==='손님 취소' ? '취소' : '자동 환불';
      row.append(element('b','',store.name),element('em','',state),
        element('small','',itemSummary(order)+' · '+won(order.total)+' · #'+order.id),icon('chevron','icon'));
      return row;
    }));
    if (focus) rows.querySelector('[data-receipt-id="'+focus+'"]')?.focus({preventScroll:true});
  }
  function showHistory() {
    if (model.orders.length===1) return latest();
    drawHistory();
    historySheet.showModal();
  }
  byId('myOrder').onclick=showHistory;
  byId('closeOrderHistory').onclick=()=>historySheet.close();
  byId('closeGuestSources').onclick=()=>sources.close();
  function select(id) {
    const order = model.orders.find(o=>o.shopId === id && ['requested','confirmed'].includes(o.status));
    openShop(id,order);
  }
  function updateHeart(node,s) {
    node.setAttribute('aria-pressed',saved.has(s.id));
    node.setAttribute('aria-label',s.name+(saved.has(s.id) ? ' 찜 해제' : ' 찜하기'));
  }
  function toggleHeart(s) {
    if (saved.has(s.id)) saved.delete(s.id);
    else saved.add(s.id);
    redraw();
    toast(s.name+(saved.has(s.id) ? ' 찜했어요' : ' 찜을 해제했어요'));
  }
  byId('bookmark').onclick = () => toggleHeart(shop());
  byId('shareShop').onclick = async () => {
    // 초대 키와 주문 번호를 공유 주소에 포함하지 않는다.
    const url = new URL('.',location.href);
    url.hash = 'shop='+encodeURIComponent(selected);
    try {
      await navigator.clipboard.writeText(url.href);
      toast('가게 링크를 복사했어요');
    } catch {
      byId('shopLink').value=url.href;
      byId('shareSheet').showModal();
      byId('shopLink').select();
    }
  };
  byId('closeShare').onclick = () => byId('shareSheet').close();
  function storeRow(s) {
    const row = button('shopRow','',()=>select(s.id));
    row.dataset.place = s.id;
    row.dataset.state = s.state;
    if (s.id===chosen) row.setAttribute('aria-current','true');
    const name = element('span','rowTitle');
    name.append(element('b','',s.name),element('span','',s.category));
    const status = element('span','rowFacts');
    status.append(element('b','',states[s.state]),' · '+s.lastOrder+(s.state==='closed'?'':' 마감')+' · 도보 '+s.walkMin+'분');
    if (s.sale) status.append(element('span','sale','타임세일'));
    const meta = element('span','cardStats');
    meta.append(stars(s),element('span','',s.meters+'m'),tags(s));
    const thumbnails = element('span','thumbnails');
    thumbnails.append(...s.menu.map(m=>food(m,s.id)));
    row.append(name,status,meta,thumbnails,element('span','intro',s.menu.map(m=>m.name).join(' · ')));
    const wrapper = element('article','placeRow');
    const bookmark = button('heart','',()=>{
      toggleHeart(s);
      updateHeart(bookmark,s);
    });
    bookmark.append(icon('heart','heartIcon'));
    updateHeart(bookmark,s);
    wrapper.append(row,bookmark);
    wrapper.onpointerenter=e=>{if (e.pointerType==='mouse') previewShop(s.id);};
    wrapper.onpointerleave=()=>previewShop(null);
    wrapper.addEventListener('focusin',()=>{if (matchMedia('(hover:hover)').matches) previewShop(s.id);});
    wrapper.addEventListener('focusout',e=>{if (!wrapper.contains(e.relatedTarget)) previewShop(null);});
    return wrapper;
  }
  function stars(s) {
    const rating = element('span','stars');
    rating.append(element('b','','★ '+s.rating.toFixed(1)),' ('+s.reviews+')');
    return rating;
  }
  function tags(s) {
    const list=element('span','tags');
    list.append(...s.tags.slice(-2).map(t=>element('span','',t)));
    return list;
  }
  function drawResults() {
    matches = results().filter(s=>!area || area.ids.has(s.id));
    searchButtons();
    slideChoice(filters,filters.querySelector('[data-category="'+filter+'"]'));
    byId('timeLabel').textContent=timeFilter.value ? timeFilter.value+' 이후' : '몇 시까지';
    byId('timeChip').classList.toggle('selected',!!timeFilter.value);
    rowKey=null;
    byId('showList').hidden = pane!=='map' && !(pane==='card' && !receipt());
    previewId=null;
    drawPins();
  }
  let previewId;
  function previewShop(id) {
    if (!desktop.matches || showingShop() || previewId===id) return;
    previewId=id;
    drawPins();
    placeMap();
  }
  function drawPins() {
    const ids = new Set(matches.map(s=>s.id));
    if (showingShop() && !ids.has(selected)) matches=[shop(),...matches];
    const previousLabel=pinTime.hidden ? '' : pinTime.textContent;
    pinTime.hidden=!showingShop() && !previewId;
    for (const s of model.shops) {
      let pin = pins.get(s.id);
      if (!pin) {
        pin = button('shopPin','',e=>{if (!e.detail || !moved) select(s.id);});
        pin.dataset.shop = s.id;
        pin.append(icon('sign','sign',128),element('span','pinLabel',s.name));
        byId('pins').append(pin);
        pins.set(s.id,pin);
      }
      const active = s.id === (showingShop() ? selected : previewId);
      pin.classList.toggle('dest',active);
      if (active) pin.classList.remove('minimal');
      const relit=pin.dataset.state && pin.dataset.state!==s.state;
      pin.dataset.state = s.state;
      pin.dataset.lit = s.state === 'extended';
      if (relit) {
        move(pin.querySelector('.sign'),[{opacity:.35,transform:'scale(.88) rotate(-5deg)'},{opacity:1,transform:'none'}],640);
        move(pin.querySelector('.pinLabel'),[{opacity:.4},{opacity:1}]);
      }
      pin.setAttribute('aria-label',s.name+' · '+states[s.state]+' · '+s.lastOrder+' 마감');
      pin.setAttribute('aria-pressed',active);
      const wasHidden=pin.hidden;
      pin.hidden = !ids.has(s.id) && !active;
      if (wasHidden && !pin.hidden) move(pin,[{opacity:0},{opacity:1}]);
      if (active && !pinTime.hidden) {
        const finished=model.ownerShopId===s.id && endings[model.phase];
        const label=finished ? finished[2] : tooLate(s) ? '오늘 마감' : s.state==='closed' ?
          s.lastOrder+' 주문 마감 · 연장 요청' : s.lastOrder+'까지 '+states[s.state];
        if (pinTime.parentNode!==pin || previousLabel!==label) {
          pinTime.textContent=label;
          pin.append(pinTime);
          move(pinTime,[{transform:'translateY(4px)',opacity:0},{transform:'none',opacity:1}]);
        }
      }
    }
  }

  // 지도의 중심은 회전된 미터 좌표, 배율은 1m당 화면 픽셀이다.
  const labels = [...city.querySelectorAll('[data-xy]')].map(node=>{
    const [x,y,angle] = node.dataset.xy.split(',').map(Number);
    return {node,x,y,angle,station:node.classList.contains('station')};
  });
  const from = byId('origin');
  const showingShop = () => ['card','pay'].includes(pane);
  const clamp = (value,min,max) => Math.max(min,Math.min(value,max));
  const origin = {x:100,y:459}, hero = {x:461,y:252};
  const maxScale=3.6;
  let moved=false, camera, browseCamera, projection, rowKey, openHeight=120;
  function updateList(visible) {
    if (showingShop()) return;
    const shops = matches.filter(s=>visible.has(s.id));
    const key = shops.map(s=>s.id).join('.');
    if (rowKey===key) return;
    rowKey=key;
    if (previewId && !visible.has(previewId)) {previewId=null;drawPins();}
    byId('results').textContent = '현재 지도 내 '+shops.length+'곳';
    byId('listCount').textContent='('+shops.length+'곳)';
    byId('noMatches').hidden=!!shops.length;
    byId('emptyTitle').textContent = filter==='찜' && !saved.size ? '아직 찜한 가게가 없어요' : '이 근처에는 가게가 없어요';
    byId('showList').hidden = !shops.length || pane!=='map';
    const list=byId('shopRows');
    const old=new Map([...list.children].map(row=>[row.firstElementChild.dataset.place,row.offsetTop]));
    const rows=shops.map(storeRow);
    list.replaceChildren(...rows);
    if (!moved && list.offsetWidth) rows.forEach((row,i)=>{
      const before=old.get(shops[i].id);
      if (before===undefined || row.offsetTop!==before)
        reveal(row,'translateY('+(before===undefined ? 10 : clamp(before-row.offsetTop,-28,28))+'px)');
    });
  }
  const bearing=-14, radians=bearing*Math.PI/180, cos=Math.cos(radians), sin=Math.sin(radians);
  const project = p=>[p.x*cos-p.y*sin,p.x*sin+p.y*cos];
  for (const route of Object.values(routes)) {
    route.points=route.path.slice(1).split(' ').map(pair=>{
      const [x,y]=pair.split(',').map(Number);
      return project({x,y});
    });
  }

  // 이동 중에 다음 가게를 누르면 현재 보이는 도로 위치에서 출발한다.
  let glide=[];
  function liveCamera() {
    if (!glide.length) return projection;
    const m=city.getCTM().inverse().multiply(terrain.getCTM());
    const scale=Math.hypot(m.a,m.b);
    const r=canvas.getBoundingClientRect();
    return {...projection,cx:m.e,cy:m.f,scale,
      u:(projection.midX-r.left-m.e)/scale,v:(projection.midY-r.top-m.f)/scale};
  }
  function stopGlide() {
    for (const a of glide) a.cancel();
    glide=[];
  }
  function fly(start,end,points) {
    stopGlide();
    if (!start || reduced.matches || !model.role || root.hidden) return;
    const ratio=start.scale/end.scale;
    const dx=start.cx-end.cx*ratio, dy=start.cy-end.cy*ratio;
    if (Math.abs(ratio-1)<.0001 && Math.hypot(dx,dy)<.1) return;
    const timing={duration:740,easing:'cubic-bezier(.45,0,.15,1)'};
    const pose=p=>'translate('+p.cx+'px,'+p.cy+'px) rotate('+bearing+'deg) scale('+p.scale+')';
    glide.push(terrain.animate([{transform:pose(start)},{transform:pose(end)}],timing));
    // 도로와 같은 속도로 옮기되 글자와 간판의 크기는 유지한다.
    for (const [node,x,y] of points) {
      const offset=(dx+x*(ratio-1))+'px '+(dy+y*(ratio-1))+'px';
      glide.push(node.animate([{translate:offset},{translate:'0px 0px'}],timing));
    }
    const flight=glide;
    flight[0].onfinish=()=>{if (glide===flight) glide=[];};
  }

  // 꺾이는 곳까지 감싼 사각형을 시트와 검색창 사이의 정중앙에 둔다.
  function routeView(points,target,headspace,top,bottom,width,home,half) {
    const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
    const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
    const u=(left+right)/2, v=(high+low)/2, [tx,ty]=target;
    const x=width/2, y=(top+bottom)/2, height=bottom-top;
    // 양옆 여백과 간판 자리를 대칭으로 확보해 배율을 바꿔도 중심은 고정한다.
    const span=(space,units)=>units>.001 ? space/units : Infinity;
    const edge=Math.min(32,height/2-20);
    let scale=Math.min(home,span(x-edge,right-u),span(height/2-edge,low-v),
      span(height/2-headspace,v-ty),span(x-half-8,Math.abs(tx-u)));
    const controlX=width-(desktop.matches ? 88 : 76), controlY=bottom-(desktop.matches ? 224 : 68);
    if (points.some(([a,b])=>x+(a-u)*scale>controlX && y+(b-v)*scale>controlY))
      scale=Math.min(scale,span(controlX-x,right-u));
    scale=Math.max(.06,scale);
    return {cx:x-u*scale,cy:y-v*scale,scale};
  }
  function placeMap(direct=false) {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!model || !matches || !w || !h) return;
    const wide=desktop.matches, browsing=!showingShop();
    const rect=canvas.getBoundingClientRect();
    const preview=!model.role;
    const top=wide || preview ? 0 : byId('mapHead').offsetHeight;
    if (pane==='map' && !wide && tray.offsetHeight && byId('noMatches').hidden) openHeight=tray.offsetHeight;
    const bottom=canvas.offsetLeft || preview || !tray.offsetHeight ? h :
      root.dataset.detent==='full' ? Math.round(h*.52) : tray.offsetTop;
    const height=bottom-top;
    root.style.setProperty('--covered',h-bottom+'px');
    const short=height<248 && !browsing && !wide;
    const smallMap=height<310 && !wide;
    const side=!browsing && ((!wide && !top) || height<368 || project(shop())[1]>=project(origin)[1]);
    root.classList.toggle('sidePin',side);
    root.classList.toggle('smallMap',smallMap || side);
    const headspace=pinTime.hidden ? 84 : side ? 32 : 128;
    const start=project(origin);
    const target=project(browsing ? hero : shop());
    const filtered=browsing && (area || filter!=='전체' || timeFilter.value) && matches.length;
    const points=filtered ? matches.map(project) : [start,target];
    const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
    const left=Math.min(...xs), right=Math.max(...xs), high=Math.min(...ys), low=Math.max(...ys);
    const midX=w/2, midY=(top+bottom)/2-(browsing ? 6 : 0);
    const inset=wide ? 170 : area ? 76 : 104;
    const fit=Math.min((w-inset)/(right-left || 1),(height-(area?76:132))/(low-high || 1));
    const home=wide || preview ? Math.min(w/865,height/705) : Math.min(w/480,height/625);
    const initialScale=filtered ? Math.min(fit,Math.max(home,1.08)) : home;
    // 확대해도 외곽의 빈 여백만 화면에 남지 않도록 도로가 있는 구간 안에서 움직인다.
    const minScale=Math.min(Math.max(w/2220,height/2000),Math.max(initialScale,.16));
    let k=camera?.scale ?? clamp(initialScale,minScale,maxScale);
    const desiredU=camera?.u ?? (left+right)/2, desiredV=camera?.v ?? (high+low)/2;
    const dx=Math.min(1070,(w*cos+height*Math.abs(sin))/2/k);
    const dy=Math.min(975,(height*cos+w*Math.abs(sin))/2/k);
    const x=clamp(desiredU*cos+desiredV*sin,-1190+dx,1100-dx);
    const y=clamp(desiredV*cos-desiredU*sin,-750+dy,1350-dy);
    const [u,v]=camera ? project({x,y}) : [desiredU,desiredV];
    const before=projection, tracked=[];
    let cx=camera?.cx ?? midX-u*k, cy=camera?.cy ?? midY-v*k;
    const box=(x1,y1,x2,y2)=>({x1,y1,x2,y2});
    const occupied=preview ? [box(0,0,w,byId('demoNotice').getBoundingClientRect().bottom-rect.top)] : [];
    for (const control of root.querySelectorAll('.mapTools,.attr,.floating,.wideLegend,#guestHome,#sceneClock')) {
      if (!control.offsetWidth) continue;
      const r=control.getBoundingClientRect();
      // 올라오는 시트에 붙은 홈과 출처는 이동을 마친 위치로 계산한다.
      const y=control.offsetTop;
      occupied.push(box(r.left-rect.left,y,r.right-rect.left,y+control.offsetHeight));
    }
    const busy=(r,areas=occupied)=>areas.some(f=>r.x1<f.x2+4 && r.x2>f.x1-4 && r.y1<f.y2+3 && r.y2>f.y1-3);
    let bubbleWidth=pinTime.offsetWidth;
    const bubbleCenter=x=>clamp(x,bubbleWidth/2+8,w-bubbleWidth/2-8);
    const highlighted=browsing ? previewId : selected;
    let labelX=0, labelY=0;
    if (!browsing && (!camera || camera.cx!==undefined)) {
      const initial=wide ? home : Math.min(w/480,(h-openHeight-132)/625);
      camera=routeView(routes[selected].points,target,headspace,top,bottom,w,initial,pins.get(selected).offsetWidth/2);
      ({cx,cy,scale:k}=camera);
    }
    if (highlighted && browsing) {
      const pin=pins.get(highlighted);
      const half=Math.max(24,pin.offsetWidth/2), pinHeight=pin.offsetHeight;
      const [tx0,ty0]=browsing ? project(model.shops.find(s=>s.id===previewId)) : target;
      const sx=cx+tx0*k, sy=cy+ty0*k;
      const px=clamp(sx,half+8,w-half-8), py=clamp(sy,top+headspace,bottom-12);
      const free=(x,y)=>{
        const c=bubbleCenter(x);
        return !busy(box(x-half,y-pinHeight,x+half,y)) &&
          !busy(box(c-bubbleWidth/2,y-headspace+4,c+bubbleWidth/2,y-pinHeight-6));
      };
      const candidates=[[px,py]];
      if (!free(px,py)) {
        for (const r of occupied) {
          candidates.push([r.x1-half-8,py],[r.x2+half+8,py],[px,r.y1-8],[px,r.y2+headspace+4]);
        }
      }
      const dist=([x,y])=>Math.hypot(x-sx,y-sy);
      const [tx,ty]=candidates.filter(([x,y])=>x>=half+8 && x<=w-half-8 &&
        y>=top+headspace && y<=bottom-12 && free(x,y)).sort((a,b)=>dist(a)-dist(b))[0] || [px,py];
      labelX=tx-sx;
      labelY=ty-sy;
    }
    const retarget=before && (Math.hypot(before.cx-cx,before.cy-cy)>.1 || Math.abs(before.scale-k)>.0001);
    const source=retarget && liveCamera();
    projection={cx,cy,u:(midX-cx)/k,v:(midY-cy)/k,scale:k,minScale:Math.min(k,minScale),midX:midX+rect.left,midY:midY+rect.top};
    const point = p=>{
      const [x,y]=project(p);
      return [cx+x*k,cy+y*k];
    };
    city.setAttribute('viewBox','0 0 '+w+' '+h);
    terrain.setAttribute('transform','translate('+cx+' '+cy+') rotate('+bearing+') scale('+k+')');
    terrain.style.setProperty('--pixel',1/k+'px');
    const inside=r=>r.x1>=3 && r.y1>=top+2 && r.x2<=w-3 && r.y2<=bottom-3;
    const [ox,oy]=point(origin);
    tracked.push([from,ox,oy]);
    from.setAttribute('transform','translate('+ox+' '+oy+')');
    // 시간과 출발지 이름이 서로 가리면 빈 쪽으로 글자만 옮긴다.
    let sideOffset=0;
    if (!browsing) {
      const [x,y]=point(shop());
      const pin=pins.get(selected);
      const half=pin.offsetWidth/2;
      const base=y+(side ? 25 : 0);
      occupied.push(box(x-half,base-pin.offsetHeight,x+half,base));
      if (side) {
        pinTime.style.setProperty('--room',Math.max(w-x,x)-half-10+'px');
        bubbleWidth=pinTime.offsetWidth;
        sideOffset=(x<w/2 ? 1 : -1)*(half+6+bubbleWidth/2);
        const radius=pinTime.offsetHeight/2;
        const clock=byId('sceneClock');
        const middle=Math.max(y,clock.offsetTop+clock.offsetHeight+4+radius);
        pinTime.style.setProperty('--drop',middle-y+'px');
        occupied.push(box(x+sideOffset-bubbleWidth/2,middle-radius,x+sideOffset+bubbleWidth/2,middle+radius));
      } else {
        const c=bubbleCenter(x);
        occupied.push(box(c-bubbleWidth/2,y-headspace,c+bubbleWidth/2,base-pin.offsetHeight));
      }
    }
    function placeOriginLabel() {
      const placements=[];
      for (const dy of [0,-21,21,-40,40,-58,58]) {
        for (const direction of [1,-1]) {
          const x=ox+direction*(dy ? 4 : 18);
          const r=box(direction===1?x:x-80,oy+dy-9,direction===1?x+80:x,oy+dy+9);
          if (inside(r) && !busy(r)) placements.push({r,direction,dy,x:x-ox});
        }
      }
      const label=placements[0];
      const texts=from.querySelectorAll('text');
      for (const [index,text] of texts.entries()) {
        let show=!!label;
        if (index && show) {
          const extra={...label.r,y1:label.r.y2,y2:label.r.y2+19};
          show=!short && !label.dy && inside(extra) && !busy(extra);
          if (show) occupied.push(extra);
        }
        text.style.visibility=show ? 'visible' : 'hidden';
        text.style.textAnchor=label?.direction===1 ? 'start' : 'end';
        text.setAttribute('x',label?.x || -18);
        text.setAttribute('y',(label?.dy || 0)+(index?24:5));
      }
      if (label) occupied.push(label.r);
    }
    if (!filtered) placeOriginLabel();
    occupied.push(box(ox-12,oy-12,ox+12,oy+12));
    // 다른 간판이 도보 경로의 꺾이는 곳에 올라오지 않게 한다.
    if (root.classList.contains('hasRoute')) {
      let last;
      for (const [u,v] of routes[selected].points) {
        const x=cx+u*k, y=cy+v*k;
        if (last) occupied.push(box(Math.min(last.x,x)-4,Math.min(last.y,y)-4,Math.max(last.x,x)+4,Math.max(last.y,y)+4));
        last={x,y};
      }
    }
    const streets=[];
    for (const l of labels) {
      if (l.node===from) continue;
      const [x,y]=point(l);
      let tilt=l.station || l.node.classList.contains('park-name') ? 0 : l.angle+bearing;
      if (tilt < -90) tilt+=180;
      if (tilt > 90) tilt-=180;
      l.node.setAttribute('transform','translate('+x+' '+y+') rotate('+tilt+')');
      const angle=tilt*Math.PI/180, length=l.node.textContent.trim().length*6;
      const rx=Math.abs(Math.cos(angle))*length+6, ry=Math.abs(Math.sin(angle))*length+7;
      const bounds=l.station ? box(x-12,y-12,x+15+length*1.8,y+12) : box(x-rx,y-ry,x+rx,y+ry);
      if (!inside(bounds) || short || (k<.68 && l.node.classList.contains('minor'))) l.node.style.visibility='hidden';
      else streets.push({l,bounds,x,y});
    }
    const written=[];
    function showLabel({l,bounds,x,y}) {
      const name=l.node.textContent;
      const show=!busy(bounds) && !written.some(p=>p.name===name && Math.hypot(p.x-x,p.y-y)<245);
      l.node.style.visibility=show ? 'visible' : 'hidden';
      if (show) {
        tracked.push([l.node,x,y]);
        occupied.push(bounds);
        written.push({name,x,y});
      }
    }
    const stationsFirst=browsing && !filtered && !previewId && k>.54;
    if (stationsFirst) streets.filter(s=>s.l.station).forEach(showLabel);
    const visible=new Set();
    // 필터로 고른 가게를 먼저 놓고, 빈자리에 출발지 이름과 도로명을 넣는다.
    const compactBox=(x,y)=>filtered ? box(x-16,y-25,x+16,y+7) : box(x-22,y-31,x+22,y+14);
    const reserved=new Map();
    if (filtered) for (const s of matches) reserved.set(s.id,compactBox(...point(s)));
    function nearestSpace(x,y) {
      const fits=r=>inside(r) && !busy(r);
      if (fits(compactBox(x,y))) return [x,y];
      // 가까운 가게가 겹칠 때에는 이름을 줄이고 가장 가까운 빈칸으로 간판만 옮긴다.
      for (let radius=4;radius<=120;radius+=4) {
        for (let i=0;i<16;i++) {
          const angle=i*Math.PI/8;
          const a=x+radius*Math.cos(angle), b=y+radius*Math.sin(angle);
          if (fits(compactBox(a,b))) return [a,b];
        }
      }
      return [x,y];
    }
    const priority=s=>s.id===highlighted ? 4 : s.id==='daltteum' ? 3 : s.state==='extended' ? 2 : 1;
    for (const s of [...matches].sort((a,b)=>priority(b)-priority(a))) {
      const pin=pins.get(s.id);
      let [x,y]=point(s);
      const active=s.id===highlighted;
      const clipped=x<8 || x>w-8 || y<top+12 || y>bottom-10;
      if (!clipped) visible.add(s.id);
      const half=Math.max(23,s.name.length*(wide?7:6.1)+(active ? 13 : 6));
      if (active) {
        x+=labelX;
        y+=labelY;
      }
      reserved.delete(s.id);
      const big=active ? box(x-half,y-78,x+half,y) : box(x-half,y-(wide?46:41),x+half,y+17);
      const compact=!active && (!inside(big) || busy(big) || (filtered ? busy(big,[...reserved.values()]) : k<.5 && priority(s)===1));
      if (compact && filtered && !clipped) [x,y]=nearestSpace(x,y);
      const bounds=compact ? compactBox(x,y) : big;
      const skip=clipped || (!active && !filtered && (short || busy(bounds)));
      pin.style.visibility=skip ? 'hidden' : 'visible';
      if (skip) continue;
      pin.classList.toggle('minimal',compact);
      tracked.push([pin,x,y]);
      pin.style.left=x+'px';
      pin.style.top=y+'px';
      occupied.push(bounds);
      if (active && bubbleWidth) {
        const center=side ? x+sideOffset : bubbleCenter(x);
        pinTime.style.setProperty('--pointer',x-center+'px');
        if (browsing) occupied.push(box(center-bubbleWidth/2,y-headspace,center+bubbleWidth/2,y-76));
      }
    }
    if (filtered) placeOriginLabel();
    streets.filter(s=>!stationsFirst || !s.l.station).forEach(showLabel);
    if (retarget) {
      if (direct===true) stopGlide();
      else fly(source,projection,tracked);
    }
    byId('minus').disabled=k<=minScale;
    byId('plus').disabled=k>=maxScale;
    updateList(visible);
  }
  function center() {
    area=null;
    camera=browseCamera=null;
    byId('inArea').hidden=true;
  }
  let frame;
  function panTo(anchor,x,y,scale,direct=false) {
    if (area) {area=null;drawResults();}
    browseCamera=null;
    const k=clamp(scale,anchor.minScale,maxScale);
    const {midX,midY}=anchor;
    camera={
      u:anchor.u+(anchor.x-midX)/anchor.scale-(x-midX)/k,
      v:anchor.v+(anchor.y-midY)/anchor.scale-(y-midY)/k,
      scale:k
    };
    byId('inArea').hidden=desktop.matches || pane!=='map';
    // 손가락을 따라가는 동안에만 보간하지 않는다.
    if (frame) cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{frame=0;placeMap(direct);});
  }
  function magnify(multiplier,x=projection.midX,y=projection.midY) {
    panTo({...projection,x,y},x,y,projection.scale*multiplier);
  }
  new ResizeObserver(placeMap).observe(canvas);
  new ResizeObserver(sizeTray).observe(tray);
  document.fonts.ready.then(placeMap);
  byId('locate').onclick=()=>{resetFilter();center();applyFilter();};
  byId('plus').onclick=()=>magnify(1.28);
  byId('minus').onclick=()=>magnify(1/1.28);
  byId('inArea').onclick=()=>applyFilter(true);
  canvas.onwheel=e=>{
    e.preventDefault();
    magnify(Math.exp(-clamp(e.deltaY,-170,170)*.002),e.clientX,e.clientY);
  };
  const fingers=new Map();
  let drag;
  function gesture() {
    const [a,b]=fingers.values();
    if (!a) return null;
    if (!b) return {x:a.x,y:a.y,distance:0};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(b.x-a.x,b.y-a.y)};
  }
  function anchor() {
    const point=gesture();
    drag=point && {...liveCamera(),...point};
  }
  canvas.onpointerdown=e=>{
    if (e.target.closest('.mapTools,.floating') || paying) return;
    (e.target.closest('[data-shop]') || canvas).setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    moved=fingers.size>1;
    anchor();
  };
  canvas.onpointermove=e=>{
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const point=gesture();
    if (!moved && Math.hypot(point.x-drag.x,point.y-drag.y)<5) return;
    moved=true;
    panTo(drag,point.x,point.y,drag.distance ? drag.scale*point.distance/drag.distance : drag.scale,true);
  };
  canvas.onlostpointercapture=e=>{
    fingers.delete(e.pointerId);
    anchor();
  };
  canvas.onclick = e => {if (!closingSearch && !moved && !e.target.closest('button') && !paying) pane==='pay' ? back() : applyFilter();};
  const grip=byId('grip'), expand=byId('expandList');
  function layoutList() {
    const listing=!desktop.matches && pane==='list';
    root.dataset.detent=listing ? listSize : 'peek';
    const full=root.dataset.detent==='full';
    canvas.inert=full;
    for (const button of [expand,grip]) {
      button.setAttribute('aria-label',pane==='pay' ? '뒤로' : full ? '목록 접기' : '목록 펼치기');
      button.setAttribute('aria-expanded',full);
    }
  }
  function slide(offset=0) {
    if (paying) return;
    if (pane==='pay') return back();
    if (showingShop()) return applyFilter(offset<=0);
    const index=pane==='map' ? 0 : listSize==='half' ? 1 : 2;
    const next=Math.abs(offset)<16 ? (index===2 ? 1 : index+1) :
      clamp(index-Math.sign(offset)*(Math.abs(offset)>root.clientHeight*.58 ? 2 : 1),0,2);
    if (!next) applyFilter();
    else if (!index) applyFilter(true,next===1 ? 'half' : 'full');
    else {
      listSize=next===1 ? 'half' : 'full';
      layoutList();
      sizeTray();
    }
  }
  let dragged=false;
  expand.onclick=()=>slide();
  grip.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    const start=tray.getBoundingClientRect().top-root.getBoundingClientRect().top;
    dragged=false;
    dragSheet={start,y:e.clientY};
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove=e=>{
    if (!dragSheet || !grip.hasPointerCapture(e.pointerId)) return;
    const offset=e.clientY-dragSheet.y;
    if (!dragSheet.active && Math.abs(offset)<5) return;
    dragged=dragSheet.active=true;
    lift?.cancel();
    if (showingShop()) {
      tray.style.transform='translateY('+clamp(offset,-32,96)+'px)';
      return;
    }
    const h=root.clientHeight;
    const pixels=clamp(h-dragSheet.start-offset,openHeight,Math.min(h*.86,h-84));
    root.style.setProperty('--drag-height',pixels+'px');
    root.classList.add('draggingList');
  };
  function releaseSheet(e) {
    if (!dragSheet || !e.isPrimary) return;
    const {active,y}=dragSheet;
    dragSheet=null;
    if (active) {
      previousTop=tray.getBoundingClientRect().top-root.getBoundingClientRect().top;
      tray.style.transform='';
      root.classList.remove('draggingList');
      root.style.removeProperty('--drag-height');
    }
    if (active && e.type==='pointerup') slide(e.clientY-y);
    else if (active) sizeTray();
  }
  grip.onpointerup=grip.onlostpointercapture=grip.onpointercancel=releaseSheet;
  grip.onclick=e=>{if (!dragged || !e.detail) slide();};

  // 손님이 확인한 가격으로만 접수한다. 품절이나 할인 변경은 결제 수단을 누르기 전에 다시 보여 준다.
  function basket(only) {
    const items = [];
    let count=0, subtotal=0, total=0;
    for (const meal of shop().menu) {
      const qty = only ? Number(meal.id===only) : cart.get(meal.id) || 0;
      if (!qty) continue;
      items.push({menuId:meal.id,qty,unit:price(meal)});
      count += qty;
      subtotal += meal.price*qty;
      total += price(meal)*qty;
    }
    return {items,count,total,subtotal};
  }
  const largePhotos=new Set(root.dataset.large.split(' ').filter(Boolean));
  function food(meal,shopId) {
    const tile=element('span','dishTile');
    tile.dataset.food=meal.id;
    function renderPhoto(source) {
      const image=foodThumbnail(meal.id,source);
      if (!(image instanceof HTMLImageElement)) {
        tile.replaceChildren(icon(meal.id,'illustration',48));
        return;
      }
      const key=image.dataset.photo;
      image.loading='lazy';
      if (largePhotos.has(key)) {
        image.sizes='(min-width: 1024px) 150px, 34vw';
        image.srcset='food/'+key+'.webp 400w, food/800/'+key+'.webp 800w';
      }
      image.onerror=()=>{
        if (key!==meal.id && source) renderPhoto(null);
        else tile.replaceChildren(icon(meal.id,'illustration',48));
      };
      tile.replaceChildren(image);
    }
    renderPhoto(shopId);
    return tile;
  }
  function mealRow(item) {
    const row=element('div','meal'), info=element('div','mealInfo');
    row.dataset.dish=item.id;
    const title=element('h3','',item.name);
    const amount=element('div','mealPrice');
    amount.append(element('b','',won(price(item))));
    if (item.salePct) {
      title.append(element('span','sale','타임세일 −'+item.salePct+'%'));
      amount.append(element('s','',won(item.price)));
    }
    const stock=available(item);
    if (stock) amount.append(element('small','stockLeft','남은 '+stock+'개'));
    info.append(title,amount);
    row.append(info,food(item,selected));
    if (!stock) {
      info.append(element('span','out','품절'));
      return row;
    }
    const actions=element('div','mealActions'), qty=cart.get(item.id) || 0;
    function change(delta) {
      const adjust=button(qty ? '' : 'addDish',qty ? delta<0 ? '−' : '+' : '담기',()=>{
        const keyboard=adjust.matches(':focus-visible');
        cart.set(item.id,qty+delta);
        byId('cartNotice').hidden=true;
        drawBasket();
        sizeTray();
        const next=byId('meals').querySelector('[data-dish="'+item.id+'"] [data-step="'+delta+'"]');
        if (next && !next.disabled && keyboard) next.focus({preventScroll:true});
      });
      adjust.dataset.step=delta;
      adjust.setAttribute('aria-label',item.name+(delta<0 ? ' 빼기' : ' 담기'));
      adjust.disabled=delta>0 && qty>=stock;
      return adjust;
    }
    if (qty) {
      const quantity=element('div','stepper');
      quantity.append(change(-1),element('output','',qty),change(1));
      actions.append(quantity);
    } else actions.append(change(1));
    const buy=button('direct','바로 주문',()=>checkout(item.id));
    buy.dataset.direct=item.id;
    buy.setAttribute('aria-label',item.name+' 바로 주문');
    actions.append(buy);
    info.append(actions);
    return row;
  }
  function drawBasket() {
    const list=byId('meals');
    const menu=[...shop().menu];
    if (selected===chosen) {
      const priority=m=>Number(simplify(m.name).includes(dishQuery));
      menu.sort((a,b)=>priority(b)-priority(a));
    }
    const rows=menu.map(mealRow);
    const old=[...list.children];
    list.replaceChildren(...rows);
    rows.forEach((row,i)=>{
      const before=old[i];
      if (!before || row.dataset.dish!==before.dataset.dish) return;
      for (const part of ['.mealActions','.mealPrice','.sale','.out']) {
        const next=row.querySelector(part), last=before.querySelector(part);
        if (next && next.textContent!==last?.textContent) reveal(next,'translateY(5px)');
      }
    });
    const {count,total}=basket();
    changeText(byId('cartTotal'),count+'개 담김 · '+won(total),true);
    byId('cartBar').hidden=!count;
  }
  function billLine(label,value) {
    const row = element('div','billLine');
    row.append(element('span','',label),element('b','',value));
    return row;
  }
  const dining = byId('dining'), requests = byId('requests'), memo = byId('memo');
  const requestsTitle=byId('requestsTitle'), requestBody=byId('requestBody');
  function expandRequests(open) {
    requestsTitle.setAttribute('aria-expanded',open);
    requestBody.inert=!open;
  }
  requestsTitle.onclick=()=>expandRequests(requestBody.inert);
  // 화면 키보드가 차지한 부분은 결제창에서 제외한다.
  const viewport=window.visualViewport;
  function fitSearch() {
    const app=byId('app');
    if (document.activeElement!==search || desktop.matches || !viewport) {
      app.style.removeProperty('--search-height');
      app.style.removeProperty('--search-top');
      return;
    }
    app.style.setProperty('--search-height',viewport.height+'px');
    app.style.setProperty('--search-top',viewport.offsetTop+'px');
  }
  viewport?.addEventListener('resize',fitSearch);
  viewport?.addEventListener('scroll',fitSearch);
  function fitInput() {
    if (document.activeElement!==memo || !viewport) {
      buy.style.removeProperty('--visible-height');
      buy.style.removeProperty('top');
      buy.style.removeProperty('bottom');
      return;
    }
    buy.style.setProperty('--visible-height',Math.max(120,viewport.height-24)+'px');
    buy.style.top=viewport.offsetTop+'px';
    buy.style.bottom=(innerHeight-viewport.height-viewport.offsetTop)+'px';
    const field=memo.getBoundingClientRect(), modal=buy.getBoundingClientRect();
    if (field.bottom>modal.bottom-12 || field.top<modal.top+12)
      buy.scrollTop+=field.top-modal.top-(buy.clientHeight-field.height)/2;
  }
  memo.onfocus=memo.onblur=fitInput;
  viewport?.addEventListener('resize',fitInput);
  viewport?.addEventListener('scroll',fitInput);
  const partyOptions = byId('partySize');
  let partyChosen;
  const option = group => group.querySelector('[aria-pressed=true]');
  const requested = () => [...requests.querySelectorAll('[aria-pressed=true]')].map(chip=>chip.textContent);
  for (const group of [dining,partyOptions]) {
    const choices=group.querySelectorAll('button');
    for (const choice of choices) choice.onclick=()=>{
      if (group===partyOptions) partyChosen=true;
      if (group===dining) partyOptions.hidden=choice.dataset.modeChoice==='takeout';
      slideChoice(group,choice);
    };
  }
  for (const chip of requests.children) chip.onclick = () => {
    chip.setAttribute('aria-pressed',chip.getAttribute('aria-pressed')!=='true');
  };
  const buy=byId('buy'), payNow=byId('payNow'), methods=byId('methods');
  function drawBill() {
    const {items,total,subtotal}=basket(direct);
    byId('paySummary').textContent=items.map(i=>shop().menu.find(m=>m.id===i.menuId).name+' × '+i.qty).join(' · ');
    const bill = byId('bill');
    bill.replaceChildren(billLine('주문 금액',won(subtotal)));
    if (subtotal>total) bill.append(billLine('타임세일 할인','−'+won(subtotal-total)));
    if (!paying) payNow.textContent='동의하고 '+won(total)+' 결제하기';
  }
  function resetCart() {
    cart.clear();
    direct=null;
    memo.value='';
    dining.firstElementChild.click();
    partyChosen=false;
    expandRequests(false);
    for (const chip of requests.children) chip.setAttribute('aria-pressed','false');
    byId('cartNotice').hidden=true;
  }
  function checkout(only) {
    if (latestOrder()?.status==='requested') {
      latest();
      toast('앞선 주문을 확인 중이에요');
      return;
    }
    if (!partyChosen) {
      const size=basket(only).count===1 ? 1 : 2;
      slideChoice(partyOptions,partyOptions.querySelector('[data-party="'+size+'"]'));
    }
    const cafe=shop().category==='카페·디저트';
    const noodles=shop().menu.some(item=>/국수|소면|온면/.test(item.name));
    const requestsForShop=cafe ? ['얼음 적게','시럽 따로','포크 필요'] :
      ['덜 맵게',noodles ? '면 따로' : '소스 따로','일회용품 X'];
    [...requests.children].forEach((chip,i)=>chip.textContent=requestsForShop[i]);
    choosePayment(methods.firstElementChild);
    direct=only;
    pane='pay';
    redraw();
  }
  function back() {
    if (paying) return;
    direct=null;
    pane='card';
    redraw();
  }
  byId('again').onclick=()=>openShop(selected);
  byId('back').onclick=back;
  buy.oncancel=e=>{if (paying) e.preventDefault();};
  buy.onclose=()=>{if (pane==='pay') back();};
  buy.onclick=e=>{
    if (e.target!==buy) return;
    const rect=buy.getBoundingClientRect();
    if (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) back();
  };
  byId('cartBar').onclick=()=>checkout();
  payNow.onclick=()=>pay(payNow);
  async function pay(button) {
    if (paying) return;
    const input = {action:'preorder',shopId:selected,items:basket(direct).items,
      partySize:Number(option(partyOptions).dataset.party),mode:option(dining).dataset.modeChoice,
      requests:requested(),memo:memo.value.trim(),pay:option(methods).dataset.pay};
    const before = latestOrder()?.id;
    paying = true;
    byId('paySheet').setAttribute('aria-busy','true');
    buy.inert=true;
    button.textContent='결제 중…';
    const [result] = await Promise.all([send(button,input),new Promise(done=>setTimeout(done,500))]);
    paying = false;
    buy.inert=false;
    byId('paySheet').removeAttribute('aria-busy');
    drawBill();
    if (!result) return;
    const order = result.orders[0];
    if (!order || order.id === before || order.shopId !== input.shopId) {
      pane = 'card';
      byId('cartNotice').hidden = false;
      const pending = result.orders.some(o=>o.status === 'requested');
      byId('cartNotice').textContent = pending ? '앞선 주문을 확인 중이에요' : '가격과 남은 수량을 확인해 주세요';
      redraw();
      return;
    }
    cart.clear();
    openShop(order.shopId,order);
  }
  function choosePayment(chosen) {
    const key=chosen.dataset.pay;
    if (buy.dataset.method===key) return;
    buy.dataset.method=key;
    for (const node of methods.children) node.setAttribute('aria-pressed',node===chosen);
    const title=byId('buyTitle');
    const last=title.lastElementChild;
    const text=key==='toss' ? 'toss payments' : key==='card' ? '카드 결제' : '';
    const heading=element('span','payHeading',text);
    heading.dataset.mark=key;
    heading.prepend(chosen.querySelector('.payMark').cloneNode(true));
    title.setAttribute('aria-label',text || payments[key]);
    title.replaceChildren(heading);
    if (last && buy.open) {
      last.setAttribute('aria-hidden','true');
      title.prepend(last);
      const timing={duration:reduced.matches ? 100 : 500,easing:'cubic-bezier(.16,1,.3,1)'};
      heading.animate([{opacity:0},{opacity:1}],timing);
      last.animate([{opacity:1},{opacity:0}],timing).onfinish=()=>last.remove();
    }
  }
  for (const [key,label] of Object.entries(payments)) {
    const choice = button('method','',e=>choosePayment(e.currentTarget));
    choice.dataset.pay = key;
    choice.setAttribute('aria-label',label);
    choice.append(byId('mark-'+key).content.cloneNode(true),element('span','',label));
    byId('methods').append(choice);
  }

  function drawReceipt(order) {
    const confirmed = order.status === 'confirmed', waiting = order.status === 'requested';
    const closed = !confirmed && !waiting;
    byId('cancelOrder').hidden = !canCancel(order);
    if (cancelSheet.open) {
      if (!canCancel(order) || cancelSheet.dataset.order!==order.id) cancelSheet.close();
      else refundTerms(order);
    }
    changeText(byId('orderTitle'),confirmed ? '선주문 확정' : waiting ? '선주문 접수 완료' :
      order.declineReason==='손님 취소' ? '주문 취소 완료' : '선주문 자동 환불');
    byId('orderNumber').textContent = '#'+order.id;
    byId('orderNote').textContent = itemSummary(order)+' · '+won(order.total)+' · '+payments[order.pay];
    const mode = order.mode==='takeout' ? '포장' : '매장 식사';
    byId('orderDetails').replaceChildren(...order.items.map(i=>billLine(i.name+' × '+i.qty,won(i.price*i.qty))),
      billLine(order.mode==='takeout' ? mode : mode+' · '+party(order.partySize),payments[order.pay]));
    byId('orderDetails').append(element('p','example','시연용 모의 결제 · 실제 과금 없음'));
    if (order.requests.length || order.memo) byId('orderDetails').append(element('p','orderComment',[...order.requests,order.memo].filter(Boolean).join(' · ')));
    const refund=byId('refund');
    refund.hidden=confirmed;
    refund.textContent=waiting ? (shop().listed ? '미수락 시 자동 환불' : '미연장 시 자동 환불') : '';
    if (closed) {
      const reason=order.declineReason;
      if (reason && reason!=='손님 취소') refund.append(element('p','cancelReason',reason));
      refund.append(billLine(order.refundAmount ? '환불 완료' : '환불 없음',won(order.refundAmount)),
        billLine('가게 정산',won(order.keptAmount)));
    }
    byId('tracker').hidden = closed;
    const currentStep = confirmed ? (order.arrived ? 3 : 2) : 1;
    byId('tracker').children[2].textContent=(waiting ? !shop().listed : order.extended) ? '연장 확정·조리' : '주문 확정·조리';
    byId('tracker').lastElementChild.textContent = order.mode==='takeout' ? '도착 수령' : '도착 식사';
    [...byId('tracker').children].forEach((node,i)=>{
      node.classList.toggle('done',i<=currentStep);
      node.setAttribute('aria-current',i===currentStep ? 'step' : 'false');
    });
    byId('toOwner').hidden = !waiting || !!guest || model.paired;
  }
  function refundTerms(order) {
    const preview=!!order;
    cancelSheet.dataset.order=order?.id || '';
    byId('cancelTitle').textContent=preview ? '선주문을 취소할까요?' : '취소 시 환불 기준';
    const amount=byId('cancelAmount');
    amount.hidden=!preview;
    if (preview) changeText(amount,'지금 취소하면 '+won(order.refundAmount)+' 환불 · '+won(order.keptAmount)+'은 가게 정산',true);
    byId('refundRows').replaceChildren(...model.refundPolicy.map(item=>{
      const row=billLine(item.label,item.text);
      row.dataset.pct=item.pct;
      if (item.pct===order?.refundPct) row.setAttribute('aria-current','true');
      return row;
    }));
    byId('refundFooter').textContent=model.refundFooter;
    byId('policyClose').hidden=preview;
    byId('keepOrder').hidden=byId('confirmCancel').hidden=!preview;
    byId('confirmCancel').textContent=order?.refundPct===0 ? '환불 없이 취소' : '주문 취소하기';
  }
  function showRefund(order) {
    refundTerms(order);
    cancelSheet.showModal();
  }
  byId('showRefund').onclick=()=>showRefund();
  byId('cancelOrder').onclick=()=>showRefund(receipt());
  byId('policyClose').onclick=byId('keepOrder').onclick=()=>cancelSheet.close();
  byId('confirmCancel').onclick=async e=>{
    const id=cancelSheet.dataset.order;
    const result=await send(e.currentTarget,{action:'cancel',orderId:id});
    if (result?.orders.find(order=>order.id===id)?.refunded) cancelSheet.close();
  };
  byId('receiptSummary').onclick = () => {
    const details = byId('orderDetails');
    details.hidden = !details.hidden;
    byId('receiptSummary').setAttribute('aria-expanded',!details.hidden);
    if (!details.hidden) reveal(details);
    placeMap();
  };
  function drawCard() {
    const s = shop(), order = receipt(), active = model.ownerShopId === s.id;
    const exact = active && model.phase === 'extended';
    const ready = s.listed;
    const confirmed = order?.status === 'confirmed', waiting = order?.status === 'requested';
    const closed = active && !!endings[model.phase];
    if (order?.arrived || !ready) step=-1;
    const guided = step>=0;
    byId('savedActions').hidden = !!order || guided;
    updateHeart(byId('bookmark'),s);
    byId('shopName').textContent = s.name;
    byId('category').textContent = s.category;
    byId('shopCard').dataset.state = s.state;
    changeText(byId('badge'),!closed && tooLate(s) ? '오늘 마감' : !order && !closed && s.state==='closed' ? '마감 · 선주문으로 연장 요청' :
      (closed ? endings[model.phase][2] : states[s.state])+' · '+s.lastOrder+(s.state==='closed' ? '' : ' 마감'));
    byId('walk').textContent = s.walkMin+'분';
    byId('receipt').hidden = !order || guided;
    byId('toOwner').hidden = true;
    if (order) drawReceipt(order);
    if (!order) byId('replay').hidden=true;
    byId('timing').hidden = order?.arrived || order?.refunded || !active || waiting || guided || (!exact && s.id !== 'daltteum' && !closed);
    byId('hours').hidden = !!order || closed;
    for (const key of ['arrival','cutoff','closing']) byId(key).textContent = model[key];
    changeText(byId('verdict'),model.phase==='declined' && active ? '오늘은 주문을 마쳤어요' : closed ? endings[model.phase][0] :
      model.late>0 ? '주문 마감보다 '+model.late+'분 늦어요' : !model.late ? '딱 맞춰 도착해요' : -model.late+'분 여유 있어요',true);
    byId('departures').hidden = order?.arrived || order?.refunded || !exact || waiting || guided;
    [...byId('departures').querySelectorAll('[data-at],button')].forEach((button,i)=>{
      const at=model.starts[i];
      button.hidden=!at;
      if (!at) {delete button.dataset.at;return;}
      const late=minutes(at)+s.walkMin-minutes(s.lastOrder);
      const label=!late ? '딱 맞춰' : late===1 ? '1분 늦게' : i===0 ? '지금 출발' : '선택 시각';
      button.dataset.at=at;
      button.replaceChildren(element('span','',at),element('small','',label));
      button.setAttribute('aria-pressed',at===model.start);
    });
    const showMenu=!order && !guided && !tooLate(s) && !(closed && model.phase==='soldout');
    byId('basket').hidden=!showMenu;
    if (showMenu) drawBasket();
    root.classList.toggle('hasMenu',showMenu);
    byId('routeActions').hidden = !confirmed || order?.arrived || guided;
    byId('guide').disabled = !ready || !routes[s.id];
    byId('again').hidden = active && !model.canOrder;
    body.classList.toggle('guiding',guided);
    byId('guidePanel').hidden = !guided;
    if (guided) {
      const segments = routes[s.id].legs || [['가게까지',s.meters]];
      const [street,end] = segments[step];
      const start = step ? segments[step-1][1] : 0;
      changeText(byId('directions'),(step+1)+'/'+segments.length+' · '+street+' '+(end-start)+'m');
      byId('next').textContent = step < segments.length-1 ? '다음 구간' : '도착했어요';
      byId('leg').setAttribute('stroke-dasharray','0 '+start+' '+(end-start)+' 2000');
    }
    body.dataset.ready = ready;
  }
  byId('guide').onclick = () => {step=0;camera=liveCamera();redraw();};
  byId('stop').onclick = () => {step=-1;redraw();};
  byId('next').onclick = e => {
    if (step+1 >= (routes[selected].legs?.length || 1))
      return send(e.currentTarget,{action:'arrive',orderId});
    step++;
    redraw();
  };
  const traced=byId('traced'), walkLine=byId('walkLine');
  let routeKey, drawing;
  function drawRoute() {
    const key=root.classList.contains('hasRoute') ? selected+':'+body.dataset.ready : null;
    if (key===routeKey) return;
    routeKey=key;
    drawing?.cancel();
    walkLine.removeAttribute('mask');
    if (!key) return;
    if (reduced.matches) return move(walkLine);
    const distance=line.getTotalLength();
    traced.setAttribute('stroke-dasharray',distance+' '+distance);
    walkLine.setAttribute('mask','url(#routeMask)');
    drawing=traced.animate([{strokeDashoffset:distance+'px'},{strokeDashoffset:'0px'}],
      {duration:800,easing:'cubic-bezier(.45,0,.15,1)'});
    drawing.onfinish=()=>walkLine.removeAttribute('mask');
  }
  // 검색으로 고른 가게는 같은 목록 안에서 그 행만 펼친다.
  const browse=byId('browse'), card=byId('shopCard'), shopRows=byId('shopRows');
  function arrangeCard() {
    const expanded=showingShop() && chosen===selected && !receipt();
    const row=card.closest('.placeRow');
    root.classList.toggle('fromSearch',expanded);
    browse.hidden=showingShop() && !expanded;
    card.hidden=!showingShop();
    if (!expanded) {
      if (row) byId('cartBar').before(card);
      return;
    }
    if (row?.firstElementChild.dataset.place===chosen) return;
    const entries=group.map(id=>storeRow(model.shops.find(s=>s.id===id)));
    const current=entries[group.indexOf(chosen)];
    current.classList.add('expanded');
    current.setAttribute('aria-current','true');
    current.append(card);
    shopRows.replaceChildren(...entries);
    const panel=desktop.matches ? tray : browse;
    panel.scrollTop=current.offsetTop;
    move(current,[{opacity:.35},{opacity:1}]);
  }
  // 지도 위에서 연 화면만 방문 기록에 쌓는다. URL과 장바구니는 그대로 둔다.
  const shareSheet=byId('shareSheet');
  let unwinding=false, restoring=false;
  function syncHistory() {
    if (unwinding || restoring || !model) return;
    const pages=[];
    if (body.dataset.mode==='guest' && model.role && !root.hidden) {
      if (pane==='list') pages.push('list');
      if (showingShop()) pages.push('card');
      if (pane==='pay') pages.push('pay');
      if (cancelSheet.open) pages.push('refund');
      if (shareSheet.open) pages.push('share');
      if (historySheet.open) pages.push('orders');
      if (sources.open) pages.push('sources');
    }
    const previous=history.state?.mapView;
    const depth=previous?.depth || 0;
    if (depth>pages.length) {
      // 화면의 닫기 버튼도 브라우저의 뒤로 가기와 같은 단계를 소비한다.
      unwinding=true;
      history.go(pages.length-depth);
      return;
    }
    const state={...history.state,saved:[...saved]};
    const entry=i=>({...state,mapView:{depth:i,page:pages[i-1],place:selected,only:direct,orderId}});
    if (depth===pages.length) {
      const sameView=!depth || (previous.page===pages[depth-1] && previous.place===selected &&
        previous.only===direct && previous.orderId===orderId);
      if (sameView && (history.state?.saved || []).join()===state.saved.join()) return;
      history.replaceState(depth ? entry(depth) : state,'');
    } else {
      for (let i=depth+1;i<=pages.length;i++) history.pushState(entry(i),'');
    }
  }
  window.addEventListener('popstate',event=>{
    const manual=!unwinding;
    unwinding=false;
    if (manual && !paying && body.dataset.mode==='guest' && model?.role) {
      const view=event.state?.mapView;
      restoring=true;
      try {
        dismissSearch();
        for (const sheet of [shareSheet,cancelSheet,historySheet,sources]) if (sheet.open) sheet.close();
        if (view?.page==='orders') showHistory();
        else if (view?.page==='sources') sources.showModal();
        else if (!view || view.page==='list') applyFilter(view?.page==='list');
        else if (model.shops.some(s=>s.id===view.place)) {
          const order=model.orders.find(o=>o.id===view.orderId && o.shopId===view.place);
          if (order && (!showingShop() || orderId!==order.id)) openShop(view.place,order);
          else if (!showingShop() || selected!==view.place) select(view.place);
          if (view.page==='card' && pane==='pay') back();
          if (view.page==='pay' && pane!=='pay' && !receipt() && basket(view.only).count) checkout(view.only);
          if (view.page==='refund' && (pane==='pay' || canCancel(receipt()))) showRefund(receipt());
          if (view.page==='share') shareSheet.showModal();
        }
      } finally { restoring=false; }
    }
    syncHistory();
  });
  const layerChanges=new MutationObserver(syncHistory);
  layerChanges.observe(root,{attributeFilter:['hidden']});
  for (const sheet of [cancelSheet,shareSheet,historySheet,sources]) layerChanges.observe(sheet,{attributeFilter:['open']});

  function redraw() {
    if (!model) return;
    const previous = root.dataset.pane;
    root.dataset.pane = pane;
    root.classList.toggle('hasReceipt',pane==='card' && !!receipt());
    const buying = pane === 'pay';
    layoutList();
    if (!buying && !receipt() && cancelSheet.open) cancelSheet.close();

    if (previous!==pane) {
      byId('mapToast').hidden=true;
      if (previous!=='pay' && !buying) {
        card.scrollTop=0;
        browse.scrollTop=0;
        tray.scrollTop=0;
      }
    }
    if (pane === 'list' && !desktop.matches) byId('inArea').hidden=true;
    byId('start').textContent = model.start;
    byId('sceneTime').dateTime = model.now;
    changeText(byId('sceneTime'),model.now,true);
    drawResults();
    const s = shop();
    const route = routes[s.id]?.path || '';
    root.classList.toggle('hasRoute',showingShop() && !receipt()?.refunded && !!route);
    if (line.getAttribute('d')!==route) line.setAttribute('d',route);
    if (showingShop()) drawCard();
    else {
      body.classList.remove('guiding');
      root.classList.remove('hasMenu');
    }
    arrangeCard();
    if (historySheet.open) drawHistory();
    if (!buying && buy.open) buy.close();
    if (buying) {
      byId('buyType').textContent = s.name;
      drawBill();
      if (!buy.open && !paying) buy.showModal();
    }
    sizeTray();
    drawRoute();
    enterPane();
    syncHistory();
  }
  function render(next,fresh) {
    const before = model, previous = model && shop();
    model=next;
    if (fresh || !before?.role) {
      // 첫 화면의 간판 연출과 영업 상태를 표시하는 지도는 핀을 공유하지 않는다.
      pins.clear();
      byId('pins').replaceChildren();
      byId('mapToast').hidden=true;
      resetFilter();
      const linked = !before?.role && model.role==='guest' && model.shops.some(s=>s.id===shared);
      selected = linked ? shared : model.ownerShopId;
      orderId = latestOrder()?.shopId===selected ? latestOrder().id : null;
      pane = linked || guest || orderId ? 'card' : 'map';
      step=-1;
      resetCart();
      center();
    } else {
      for (const order of model.orders) {
        const old = before.orders.find(o=>o.id===order.id);
        if (!old || order.status === old.status || latestOrder().id!==order.id) continue;
        const name = model.shops.find(s=>s.id===order.shopId).name;
        if (body.dataset.mode==='guest' && (pane!=='card' || order.id!==orderId)) toast(name+' · '+(order.status==='confirmed' ? '주문이 확정됐어요' : order.declineReason==='손님 취소' ? '주문을 취소했어요' : '자동 환불됐어요'),()=>openShop(order.shopId,order));
      }
      if (!paying && showingShop() && !receipt()) {
        let changed = false;
        for (const item of shop().menu) {
          const qty = cart.get(item.id);
          const single = pane==='pay' && direct===item.id;
          if (!qty && !single) continue;
          if (single && !available(item)) changed=true;
          if (available(item)<qty) {
            cart.set(item.id,available(item));
            changed = true;
          }
          if (price(item)!==price(previous.menu.find(m=>m.id===item.id))) changed=true;
        }
        if (changed) {
          pane='card';
          byId('cartNotice').hidden = false;
          byId('cartNotice').textContent = '가격과 남은 수량이 바뀌었어요';
        }
      }
    }
    redraw();
  }
  desktop.addEventListener('change',()=>{ if (model) {center();redraw();} });
  return {render,latest};
}
