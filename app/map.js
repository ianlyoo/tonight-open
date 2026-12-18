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
    neujeun:{path:'M100,459 130,437 154,383 277,430 389,471 490,509 541,543'}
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
  const saved = new Set(history.state?.saved || []), arrived = new Set();
  const shared = new URLSearchParams(location.hash.slice(1)).get('shop');
  const categories = ['전체','연장 오픈','타임세일','찜','한식','카페·디저트','분식·만두','주점·야식'];
  const states = {closed:'주문 마감',extended:'연장 오픈',open:'영업 중'};
  const payments = {npay:'N pay',toss:'토스페이',kakao:'카카오페이',card:'신용·체크카드'};
  const pins = new Map(), cart = new Map();
  const latestOrder = () => model.orders[0];
  const shop = () => model.shops.find(s=>s.id === selected);
  const receipt = () => model.orders.find(o=>o.id === orderId && o.shopId === selected);
  const price = item => Math.round(item.price*(100-item.salePct)/100);
  const available = item => item.soldOut ? 0 : Math.min(item.stock ?? 99,99);
  let model, selected, orderId, pane, matches, area, toastTimer, paying = false;
  let filter = '전체', step = -1;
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
  function toast(text,action) {
    const node = byId('mapToast');
    clearTimeout(toastTimer);
    node.textContent = text;
    node.hidden = false;
    node.onclick = () => {node.hidden = true; action?.();};
    toastTimer = setTimeout(()=>node.hidden = true,3500);
  }
  const simplify = value => value.toLowerCase().replace(/[\s·]/g,'');
  function results() {
    const query = simplify(search.value);
    return model.shops.filter(s=>{
      if (area && !area.has(s.id)) return false;
      if (filter === '타임세일' && !s.sale) return false;
      if (filter === '연장 오픈' && s.state !== 'extended') return false;
      if (filter==='찜' && !saved.has(s.id)) return false;
      if (categories.indexOf(filter)>=4 && s.category!==filter) return false;
      return [s.name,s.category,...s.menu.map(m=>m.name)].some(name=>simplify(name).includes(query));
    }).sort(sorting[sort.value]);
  }
  function resetFilter() {
    search.value = '';
    filter = '전체';
    area = null;
    byId('filters').scrollLeft = 0;
  }
  function applyFilter(list=false) {
    step = -1;
    pane = list ? 'list' : 'map';
    redraw();
  }
  categories.forEach(category=>{
    const chip = button('filter',category,()=>{
      filter = category;
      if (filter==='전체') area=null;
      if (!area) center();
      chip.scrollIntoView({block:'nearest',inline:'nearest'});
      applyFilter(pane === 'list');
    });
    if (category === '연장 오픈') chip.prepend(icon('sign','sign',128));
    if (category==='찜') chip.prepend(icon('heart','heartIcon'));
    chip.dataset.category = category;
    byId('filters').append(chip);
  });
  sort.onchange = () => {
    sort.dataset.size = sort.value === 'late' ? 'long' : 'short';
    applyFilter(true);
    tray.scrollTop=0;
  };
  search.oninput = () => applyFilter(true);
  search.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {search.blur(); applyFilter(true);}
  };
  byId('find').onclick = () => applyFilter(true);
  byId('clearQuery').onclick = () => { search.value = ''; applyFilter(); search.focus(); };
  byId('clearFilters').onclick = () => {resetFilter(); center(); applyFilter();};
  byId('showList').onclick = () => applyFilter(true);
  byId('viewMap').onclick = byId('hideShop').onclick = () => applyFilter();
  function openShop(id,order) {
    search.blur();
    selected = id;
    orderId = order?.id;
    byId('orderDetails').hidden = true;
    byId('receiptSummary').setAttribute('aria-expanded','false');
    step = -1;
    pane = 'card';
    center();
    redraw();
  }
  function latest() {
    resetFilter();
    openShop(model.ownerShopId,latestOrder());
  }
  byId('myOrder').onclick = latest;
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
    history.replaceState({...history.state,saved:[...saved]},'');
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
    const name = element('span','rowTitle');
    name.append(element('b','',s.name),element('span','',s.category));
    const status = element('span','rowFacts');
    status.append(element('b','',states[s.state]),' · '+s.lastOrder+(s.state==='closed'?'':' 마감')+' · 도보 '+s.walkMin+'분');
    if (s.sale) status.append(element('span','sale','타임세일'));
    const meta = element('span','cardStats');
    meta.append(stars(s),element('span','',s.meters+'m'),tags(s));
    const thumbnails = element('span','thumbnails');
    thumbnails.append(...s.menu.map(food));
    row.append(name,status,meta,thumbnails,element('span','intro',s.menu.map(m=>m.name).join(' · ')));
    const wrapper = element('article','placeRow');
    const bookmark = button('heart','',()=>toggleHeart(s));
    bookmark.append(icon('heart','heartIcon'));
    updateHeart(bookmark,s);
    wrapper.append(row,bookmark);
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
    matches = results();
    byId('clearQuery').hidden = !search.value;
    byId('myOrder').hidden = !latestOrder() || !!search.value;
    byId('find').hidden = !!search.value || !byId('myOrder').hidden;
    for (const chip of byId('filters').children) chip.setAttribute('aria-pressed',chip.dataset.category === filter);
    byId('results').textContent = (area ? '현재 지도 내 ' : '성수동 ')+matches.length+'곳';
    byId('showList').hidden = !matches.length || (pane!=='map' && !(pane==='card' && !receipt()));
    byId('noMatches').hidden = !!matches.length;
    byId('emptyTitle').textContent = filter==='찜' && !saved.size ? '아직 찜한 가게가 없어요' :
      search.value ? '검색 결과가 없어요' : '조건에 맞는 가게가 없어요';
    byId('shopRows').replaceChildren(...matches.map(storeRow));
    const ids = new Set(matches.map(s=>s.id));
    for (const s of model.shops) {
      let pin = pins.get(s.id);
      if (!pin) {
        pin = button('shopPin','',e=>{if (!e.detail || !moved) select(s.id);});
        pin.dataset.shop = s.id;
        pin.append(icon('sign','sign',128),element('span','pinLabel',s.name));
        byId('pins').append(pin);
        pins.set(s.id,pin);
      }
      const active = s.id === selected && showingShop();
      pin.classList.toggle('dest',active);
      pin.dataset.state = s.state;
      pin.dataset.lit = s.state === 'extended';
      pin.setAttribute('aria-label',s.name+' · '+states[s.state]+' · '+s.lastOrder+' 마감');
      pin.setAttribute('aria-pressed',active);
      pin.hidden = !ids.has(s.id) && !active;
    }
  }

  // 거리와 방향은 도로 좌표에만 적용한다. 글자와 간판은 확대해도 같은 크기다.
  const labels = [...city.querySelectorAll('[data-xy]')].map(node=>{
    const [x,y,angle] = node.dataset.xy.split(',').map(Number);
    return {node,x,y,angle};
  });
  const visible = new Set();
  let dx=0, dy=0, zoom=1, moved=false;
  const showingShop = () => ['card','menu','pay'].includes(pane);
  const clamp = (value,min,max) => Math.max(min,Math.min(value,max));
  function placeMap() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!model || !matches || !w || !h) return;
    const rect = canvas.getBoundingClientRect();
    const trayTop = tray.offsetTop;
    const top = desktop.matches ? 0 : byId('mapHead').getBoundingClientRect().bottom-rect.top;
    const bottom = desktop.matches ? h : trayTop;
    canvas.style.setProperty('--covered',Math.max(0,h-bottom)+'px');
    const height = bottom-top;
    const overview = desktop.matches || pane==='map' || pane==='list';
    const short = height<225 && !overview;
    const bearing = short ? 17 : w>680 || overview ? -14 : -24;
    const angle = bearing*Math.PI/180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const fit = desktop.matches ? Math.min((w-140)/580,(height-140)/540) :
      overview ? Math.min(w/430,(height-72)/560) : Math.min(w/520,(height-32)/560);
    const filtered = overview && !area && !desktop.matches && matches.length &&
      (filter!=='전체' || simplify(search.value));
    let mid = desktop.matches ? [324,336] : overview ? [321,330] : [329,321];
    let fitScale = Math.min(Math.max(fit,short ? .36 : .46),1.6);
    if (filtered) {
      const coords = matches.map(s=>[s.x*cos-s.y*sin,s.x*sin+s.y*cos]);
      if (matches.length>1) coords.push([100*cos-459*sin,100*sin+459*cos]);
      const ranges = [0,1].map(i=>{
        const values = coords.map(point=>point[i]);
        return [Math.min(...values),Math.max(...values)];
      });
      const [[l,r],[t,b]] = ranges;
      fitScale = Math.max(.4,Math.min(fitScale,(w-100)/(r-l || 1),(height-150)/(b-t || 1)));
      mid = [((l+r)*cos+(t+b)*sin)/2,((t+b)*cos-(l+r)*sin)/2];
    }
    const scale = fitScale*zoom;
    const project = (x,y) => [(x*cos-y*sin)*scale,(x*sin+y*cos)*scale];
    const origin = project(100,459), target = project(shop().x,shop().y);
    const framing = pane === 'card' || (desktop.matches && showingShop());
    const [mx,my] = project(...mid);
    let cx = w/2-mx, cy = top+height/2-my;
    if (framing) {
      cx = clamp(cx,52-target[0],w-56-target[0]);
      cy = clamp(cy,top+83-target[1],bottom-(short?32:64)-target[1]);
      if (short && zoom===1) {
        cx = clamp(w/2-(target[0]+origin[0])/2,50-target[0],w-50-target[0]);
        cy = clamp((top+bottom+50-origin[1]-target[1])/2,top+78-target[1],bottom-30-target[1]);
      }
    }
    cx += dx;
    cy += dy;
    city.setAttribute('viewBox','0 0 '+w+' '+h);
    terrain.setAttribute('transform','translate('+cx+' '+cy+') rotate('+bearing+') scale('+scale+')');
    terrain.style.setProperty('--pixel',1/scale+'px');
    for (const {node,x,y,angle} of labels) {
      const [u,v] = project(x,y);
      let tilt = node.tagName === 'text' ? angle+bearing : 0;
      if (tilt < -90) tilt += 180;
      node.setAttribute('transform','translate('+(cx+u)+' '+(cy+v)+') rotate('+tilt+')');
    }
    const occupied = [];
    const busy = box => occupied.some(r=>box.left<r.right+4 && box.right>r.left-4 && box.top<r.bottom+4 && box.bottom>r.top-4);
    for (const control of canvas.querySelectorAll('.mapTools,.attr,.floating,.wideLegend')) {
      if (control.offsetWidth) occupied.push(control.getBoundingClientRect());
    }
    const station = city.querySelector('.station');
    const stop = station.getBoundingClientRect();
    const stationVisible = overview && !busy(stop) && stop.top>top+rect.top && stop.bottom<rect.top+bottom;
    station.style.visibility = stationVisible ? 'visible' : 'hidden';
    if (stationVisible) occupied.push(stop);
    const from = byId('origin');
    for (const text of from.querySelectorAll('text')) text.style.visibility = 'visible';
    const startBox = from.getBoundingClientRect();
    if (short || busy(startBox) || cx+origin[0] < 0 || cy+origin[1] > bottom-24) {
      for (const text of from.querySelectorAll('text')) text.style.visibility = 'hidden';
    } else occupied.push(startBox);
    visible.clear();
    const priority = s => s.id === selected ? 3 : s.state === 'extended' ? 2 : s.state === 'open' ? 1 : 0;
    for (const s of [...model.shops].sort((a,b)=>priority(b)-priority(a))) {
      const pin = pins.get(s.id);
      if (!pin || pin.hidden) continue;
      const [u,v] = project(s.x,s.y);
      const x=cx+u,y=cy+v;
      pin.style.left = x+'px';
      pin.style.top = y+'px';
      if (x>=17 && x<=w-17 && y>=top+10 && y<=bottom-18) visible.add(s.id);
      pin.classList.remove('minimal');
      let box = pin.getBoundingClientRect();
      const active = s.id === selected && framing;
      if (!active && (busy(box) || box.left<rect.left || box.right>rect.right)) {
        pin.classList.add('minimal');
        box = pin.getBoundingClientRect();
      }
      const clipped = x<17 || x>w-17 || y<top+10 || y>bottom-18;
      pin.style.visibility = !active && (short || busy(box) || clipped) ? 'hidden' : 'visible';
      if (pin.style.visibility === 'visible') occupied.push(box);
    }
    for (const {node} of labels.filter(l=>l.node!==from && (!stationVisible || l.node!==station)).reverse()) {
      const box = node.getBoundingClientRect();
      const skip = box.top < rect.top+top || box.bottom > rect.top+bottom || box.left < rect.left || box.right > rect.right || busy(box);
      node.style.visibility = skip ? 'hidden' : 'visible';
      if (!skip) occupied.push(box);
    }
    if (!desktop.matches && pane === 'map' && matches.length) {
      byId('results').textContent = '현재 지도 내 '+visible.size+'곳';
    }
    byId('minus').disabled = zoom<=.82;
    byId('plus').disabled = zoom>=2.8;
  }
  function center(here=false) {
    zoom = 1;
    dx = dy = 0;
    byId('inArea').hidden = true;
    placeMap();
    if (here && canvas.clientWidth) {
      const point = byId('origin').getCTM();
      const visibleHeight = desktop.matches ? canvas.clientHeight : tray.offsetTop+byId('mapHead').offsetHeight;
      dx = canvas.clientWidth/2-point.e;
      dy = visibleHeight/2-point.f;
      placeMap();
      byId('inArea').hidden = false;
    }
  }
  function magnify(multiplier) {
    zoom = clamp(zoom*multiplier,.82,2.8);
    byId('inArea').hidden = false;
    placeMap();
  }
  new ResizeObserver(placeMap).observe(canvas);
  new ResizeObserver(placeMap).observe(tray);
  document.fonts.ready.then(placeMap);
  byId('locate').onclick = () => {area=null; applyFilter(); center(true);};
  byId('plus').onclick = () => magnify(1.28);
  byId('minus').onclick = () => magnify(1/1.28);
  byId('inArea').onclick = () => {
    area=null;
    drawResults();
    placeMap();
    area=new Set(visible);
    byId('inArea').hidden=true;
    applyFilter(true);
  };
  canvas.onwheel = e => {e.preventDefault(); magnify(e.deltaY<0 ? 1.12 : 1/1.12);};
  const fingers = new Map();
  let drag, frame;
  function gesture() {
    const [a,b] = fingers.values();
    if (!a) return null;
    if (!b) return {x:a.x,y:a.y,distance:0};
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(b.x-a.x,b.y-a.y)};
  }
  function anchor() {
    const point=gesture();
    drag = point && {...point,dx,dy,zoom};
  }
  canvas.onpointerdown = e => {
    if (e.target.closest('.mapTools,.floating') || paying) return;
    (e.target.closest('[data-shop]') || canvas).setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    moved=fingers.size>1;
    anchor();
  };
  canvas.onpointermove = e => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const point=gesture();
    if (!moved && Math.hypot(point.x-drag.x,point.y-drag.y)<5) return;
    moved=true;
    if (drag.distance) zoom=clamp(drag.zoom*point.distance/drag.distance,.82,2.8);
    const w=canvas.clientWidth*zoom/2, h=canvas.clientHeight*zoom/3;
    dx=clamp(drag.dx+point.x-drag.x,-w,w);
    dy=clamp(drag.dy+point.y-drag.y,-h,h);
    byId('inArea').hidden=false;
    if (!frame) frame=requestAnimationFrame(()=>{frame=0; placeMap();});
  };
  canvas.onlostpointercapture = e => {
    fingers.delete(e.pointerId);
    anchor();
  };
  canvas.onclick = e => {if (!moved && !e.target.closest('button') && !paying) applyFilter();};
  const grip = byId('grip');
  let gripStart;
  grip.onpointerdown = e => {gripStart=e.clientY; grip.setPointerCapture(e.pointerId);};
  grip.onpointermove = e => {
    if (!grip.hasPointerCapture(e.pointerId)) return;
    const offset=e.clientY-gripStart;
    tray.style.transform='translateY('+clamp(offset,-32,96)+'px)';
  };
  grip.onlostpointercapture = () => {tray.style.transform='';};
  function slide(offset) {
    if (paying) return;
    if (pane==='menu' || pane==='pay') return back();
    applyFilter(Math.abs(offset)>15 ? offset<0 : pane!=='list');
  }
  grip.onpointerup = e => slide(e.clientY-gripStart);
  grip.onclick = e => { if (!e.detail) slide(0); };

  // 손님이 확인한 가격으로만 접수한다. 품절이나 할인 변경은 결제 수단을 누르기 전에 다시 보여 준다.
  function basket() {
    const items = [];
    let count=0, subtotal=0, total=0;
    for (const meal of shop().menu) {
      const qty = cart.get(meal.id) || 0;
      if (!qty) continue;
      items.push({menuId:meal.id,qty,unit:price(meal)});
      count += qty;
      subtotal += meal.price*qty;
      total += price(meal)*qty;
    }
    return {items,count,total,subtotal};
  }
  function food(meal) {
    const tile = element('span','dishTile');
    const type = meal.id;
    tile.dataset.food = type;
    tile.append(icon(type,'illustration',48));
    return tile;
  }
  function mealRow(item) {
    const row = element('div','meal');
    row.dataset.dish = item.id;
    const info = element('div','mealInfo');
    const heading = element('h3','',item.name);
    info.append(heading);
    if (item.salePct) {
      info.append(element('span','sale','타임세일 −'+item.salePct+'%'));
      info.append(element('s','',won(item.price)));
    }
    info.append(element('b','',won(price(item))));
    if (available(item)>0 && item.stock<=3) info.append(element('small','stockLeft','남은 '+item.stock+'접시'));
    row.append(food(item),info);
    if (!available(item)) {
      row.append(element('span','out','품절'));
      return row;
    }
    const quantity = element('div','stepper');
    const qty = cart.get(item.id) || 0;
    for (const delta of [-1,1]) {
      const adjust = button('',delta<0 ? '−' : '+',()=>{
        cart.set(item.id,qty+delta);
        byId('cartNotice').hidden = true;
        drawBasket();
      });
      adjust.dataset.step = delta;
      adjust.setAttribute('aria-label',item.name+(delta<0 ? ' 빼기' : ' 담기'));
      adjust.disabled = delta<0 ? !qty : qty>=available(item);
      quantity.append(adjust);
      if (delta<0) quantity.append(element('output','',qty));
    }
    row.append(quantity);
    return row;
  }
  function drawBasket() {
    byId('meals').replaceChildren(...shop().menu.map(mealRow));
    const {count,total} = basket();
    byId('cartTotal').textContent = count ? count+'개 담김 · '+won(total) : '메뉴를 골라 주세요';
    byId('cartBar').disabled = !count;
  }
  function billLine(label,value) {
    const row = element('div','billLine');
    row.append(element('span','',label),element('b','',value));
    return row;
  }
  const dining = byId('dining'), requests = byId('requests'), memo = byId('memo');
  const option = () => dining.querySelector('[aria-pressed=true]');
  const requested = () => [...requests.querySelectorAll('[aria-pressed=true]')].map(chip=>chip.textContent);
  for (const button of dining.children) button.onclick = () => {
    for (const item of dining.children) item.setAttribute('aria-pressed',item===button);
  };
  for (const chip of requests.children) chip.onclick = () => {
    chip.setAttribute('aria-pressed',chip.getAttribute('aria-pressed')!=='true');
  };
  function drawBill() {
    const {total,subtotal} = basket();
    byId('paySummary').textContent = [option().textContent,...requested(),memo.value.trim()].filter(Boolean).join(' · ');
    const bill = byId('bill');
    bill.replaceChildren(billLine('주문 금액',won(subtotal)));
    if (subtotal>total) bill.append(billLine('타임세일 할인','−'+won(subtotal-total)));
    bill.append(billLine('결제 합계',won(total)));
  }
  function openMenu() {
    if (latestOrder()?.status==='requested') {
      latest();
      toast('앞선 주문을 확인 중이에요');
      return;
    }
    cart.clear();
    memo.value = '';
    dining.firstElementChild.click();
    for (const chip of requests.children) chip.setAttribute('aria-pressed','false');
    byId('cartNotice').hidden = true;
    pane = 'menu';
    redraw();
  }
  function back() {
    if (paying) return;
    pane = pane === 'pay' ? 'menu' : 'card';
    redraw();
  }
  byId('preorder').onclick = byId('again').onclick = openMenu;
  byId('back').onclick = back;
  byId('exitCart').onclick = () => {if (!paying) openShop(selected,receipt());};
  byId('cartBar').onclick = () => {pane='pay';redraw();};
  async function pay(button) {
    if (paying) return;
    const input = {action:'preorder',shopId:selected,items:basket().items,
      mode:option().dataset.modeChoice,requests:requested(),memo:memo.value.trim(),pay:button.dataset.pay};
    const before = latestOrder()?.id;
    paying = true;
    byId('paySheet').setAttribute('aria-busy','true');
    tray.inert = true;
    button.querySelector('span').textContent = '결제 중…';
    const [result] = await Promise.all([send(button,input),new Promise(done=>setTimeout(done,400))]);
    paying = false;
    tray.inert = false;
    byId('paySheet').removeAttribute('aria-busy');
    button.querySelector('span').textContent = payments[input.pay];
    if (!result) return;
    const order = result.orders[0];
    if (!order || order.id === before || order.shopId !== input.shopId) {
      pane = 'menu';
      byId('cartNotice').hidden = false;
      const pending = result.orders.some(o=>o.status === 'requested');
      byId('cartNotice').textContent = pending ? '앞선 주문을 확인 중이에요' : '가격과 남은 수량을 확인해 주세요';
      redraw();
      return;
    }
    cart.clear();
    openShop(order.shopId,order);
  }
  for (const [key,label] of Object.entries(payments)) {
    const choice = button('method','',e=>pay(e.currentTarget));
    choice.dataset.pay = key;
    choice.setAttribute('aria-label',label);
    choice.append(byId('mark-'+key).content.cloneNode(true),element('span','',label),icon('chevron','icon'));
    byId('methods').append(choice);
  }

  function drawReceipt(order) {
    const confirmed = order.status === 'confirmed', waiting = order.status === 'requested';
    const closed = !confirmed && !waiting;
    byId('cancelOrder').hidden = !waiting;
    if (!waiting) cancelSheet.close();
    byId('orderTitle').textContent = confirmed ? '선주문 확정' : waiting ? '선주문 접수 완료' : '선주문 자동 환불';
    byId('orderNumber').textContent = '#'+order.id;
    const count = order.items.reduce((a,i)=>a+i.qty,0);
    byId('orderNote').textContent = order.items[0].name+(count>1 ? ' 외 '+(count-1)+'개' : '')+' · '+won(order.total);
    byId('orderDetails').replaceChildren(...order.items.map(i=>billLine(i.name+' × '+i.qty,won(i.price*i.qty))),
      billLine(order.mode === 'takeout' ? '포장' : '매장 식사',payments[order.pay]+' · 시연'));
    if (order.requests.length || order.memo) byId('orderDetails').append(element('p','orderComment',[...order.requests,order.memo].filter(Boolean).join(' · ')));
    byId('refund').textContent = closed ? (order.declineReason || '주문 취소')+' · '+won(order.total)+' 환불 완료' :
      waiting ? '미연장 시 자동 환불 · 시연용 모의 결제' : '';
    byId('refund').hidden = confirmed;
    byId('tracker').hidden = closed;
    const currentStep = confirmed ? (arrived.has(order.id) ? 3 : 2) : 1;
    byId('tracker').lastElementChild.textContent = order.mode==='takeout' ? '도착 수령' : '도착 식사';
    [...byId('tracker').children].forEach((node,i)=>{
      node.classList.toggle('done',i<=currentStep);
      node.setAttribute('aria-current',i===currentStep ? 'step' : 'false');
    });
    byId('toOwner').hidden = !waiting || !!guest || model.paired;
  }
  byId('cancelOrder').onclick = () => {
    byId('cancelAmount').textContent = won(receipt().total)+' 전액을 환불해 드려요';
    cancelSheet.showModal();
  };
  byId('keepOrder').onclick = () => cancelSheet.close();
  byId('confirmCancel').onclick = e => {
    cancelSheet.close();
    send(e.currentTarget,{action:'cancel',orderId});
  };
  byId('receiptSummary').onclick = () => {
    const details = byId('orderDetails');
    details.hidden = !details.hidden;
    byId('receiptSummary').setAttribute('aria-expanded',!details.hidden);
    placeMap();
  };
  function drawCard() {
    const s = shop(), order = receipt(), active = model.ownerShopId === s.id;
    const exact = active && model.phase === 'extended';
    const ready = active ? model.listed : s.state !== 'closed';
    const confirmed = order?.status === 'confirmed', waiting = order?.status === 'requested';
    const closed = active && !!endings[model.phase];
    const guided = step>=0 && ready;
    byId('savedActions').hidden = !!order || guided;
    updateHeart(byId('bookmark'),s);
    byId('shopName').textContent = s.name;
    byId('category').textContent = s.category;
    byId('shopCard').dataset.state = s.state;
    byId('badge').textContent = (closed ? endings[model.phase][2] : states[s.state])+' · '+s.lastOrder+(s.state==='closed' ? '' : ' 마감');
    byId('saleChip').hidden = !s.sale;
    byId('walk').textContent = s.walkMin+'분';
    byId('receipt').hidden = !order || guided;
    byId('shopInfo').hidden = !!order || guided;
    byId('rating').replaceChildren(stars(s));
    byId('distance').textContent = s.meters+'m';
    byId('tags').replaceChildren(tags(s));
    byId('samples').replaceChildren(...s.menu.map(m=>{
      const thumb=element('div','sample');
      thumb.append(food(m),element('span','',m.name),element('b','',m.soldOut ? '품절' : won(price(m))));
      return thumb;
    }));
    byId('toOwner').hidden = true;
    if (order) drawReceipt(order);
    if (!order) byId('replay').hidden=true;
    byId('timing').hidden = !active || waiting || guided || (!exact && s.id !== 'daltteum' && !closed);
    byId('hours').hidden = !!order || closed;
    for (const key of ['arrival','cutoff','closing']) byId(key).textContent = model[key];
    byId('verdict').textContent = model.phase==='declined' && active ? '오늘은 주문을 마쳤어요' : closed ? endings[model.phase][0] :
      model.late>0 ? '주문 마감보다 '+model.late+'분 늦어요' : !model.late ? '딱 맞춰 도착해요' : -model.late+'분 여유 있어요';
    byId('departures').hidden = !exact || waiting || guided;
    [...byId('departures').querySelectorAll('[data-at],button')].forEach((button,i)=>{
      button.textContent = button.dataset.at = model.starts[i] || '';
      button.hidden = !model.starts[i];
      button.setAttribute('aria-pressed',button.dataset.at === model.start);
    });
    byId('preorder').hidden = waiting || confirmed || guided || (closed && model.phase==='soldout');
    byId('preorder').disabled = !s.menu.some(available);
    byId('preorder').textContent = s.state === 'closed' ? '주문 넣고 열어 달라고 하기' : '메뉴 보고 선주문';
    byId('routeActions').hidden = !confirmed || guided;
    byId('guide').disabled = !ready || !routes[s.id];
    byId('again').hidden = active && !model.canOrder;
    body.classList.toggle('guiding',guided);
    byId('guidePanel').hidden = !guided;
    if (guided) {
      const segments = routes[s.id].legs || [['가게까지',s.meters]];
      const [street,end] = segments[step];
      const start = step ? segments[step-1][1] : 0;
      byId('directions').textContent = (step+1)+'/'+segments.length+' · '+street+' '+(end-start)+'m';
      byId('next').textContent = step < segments.length-1 ? '다음 구간' : '도착했어요';
      byId('leg').setAttribute('stroke-dasharray','0 '+start+' '+(end-start)+' 2000');
    }
    body.dataset.ready = ready;
  }
  byId('guide').onclick = () => {step=0;center();redraw();};
  byId('stop').onclick = () => {step=-1;redraw();};
  byId('next').onclick = () => {
    step++;
    if (step >= (routes[selected].legs?.length || 1)) {
      arrived.add(orderId);
      step=-1;
    }
    redraw();
  };
  function redraw() {
    if (!model) return;
    const previous = root.dataset.pane;
    root.dataset.pane = pane;
    root.classList.toggle('hasReceipt',pane==='card' && !!receipt());
    const buying = pane === 'menu' || pane === 'pay';
    byId('browse').hidden = showingShop();
    byId('shopCard').hidden = pane !== 'card';
    byId('buy').hidden = !buying;
    byId('basket').hidden = pane !== 'menu';
    byId('paySheet').hidden = pane !== 'pay';

    grip.setAttribute('aria-label',buying ? '뒤로' : pane === 'list' ? '지도 보기' : '목록 펼치기');
    if (previous !== pane) {
      byId('mapToast').hidden=true;
      tray.scrollTop=0;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const enter = desktop.matches ? 'translateX(-14px)' : 'translateY(28px)';
        tray.animate([{transform:enter,opacity:.65},{transform:'none',opacity:1}],{duration:180,easing:'ease-out'});
      }
    }
    if (pane === 'list' && !desktop.matches) byId('inArea').hidden=true;
    byId('start').textContent = model.start;
    drawResults();
    const s = shop();
    const route = routes[s.id]?.path || '';
    root.classList.toggle('hasRoute',(pane==='card' || (desktop.matches && buying)) && !!route);
    line.setAttribute('d',route);
    if (pane === 'card') drawCard();
    else body.classList.remove('guiding');
    if (buying) {
      byId('buyTitle').textContent = pane==='pay' ? '선주문 결제하기' : s.name;
      byId('buyType').textContent = pane==='pay' ? s.name : '예시 메뉴';
      if (pane==='menu') drawBasket();
      else drawBill();
    }
    placeMap();
  }
  function render(next,fresh) {
    const before = model, previous = model && shop();
    model=next;
    if (fresh || !before) {
      byId('mapToast').hidden=true;
      resetFilter();
      arrived.clear();
      const linked = !before && model.role==='guest' && model.shops.some(s=>s.id===shared);
      selected = linked ? shared : model.ownerShopId;
      orderId = latestOrder()?.shopId===selected ? latestOrder().id : null;
      pane = linked || orderId ? 'card' : 'map';
      step=-1;
      cart.clear();
      dx=dy=0;
      zoom=1;
      byId('inArea').hidden=true;
    } else {
      for (const order of model.orders) {
        const old = before.orders.find(o=>o.id===order.id);
        if (!old || order.status === old.status || latestOrder().id!==order.id) continue;
        const name = model.shops.find(s=>s.id===order.shopId).name;
        if (body.dataset.mode==='guest') toast(name+' · '+(order.status==='confirmed' ? '주문이 확정됐어요' : '자동 환불됐어요'),()=>openShop(order.shopId,order));
      }
      if (!paying && ['menu','pay'].includes(pane)) {
        let changed = false;
        for (const item of shop().menu) {
          const qty = cart.get(item.id);
          if (!qty) continue;
          if (available(item)<qty) {
            cart.set(item.id,available(item));
            changed = true;
          }
          if (price(item)!==price(previous.menu.find(m=>m.id===item.id))) changed=true;
        }
        if (changed) {
          pane='menu';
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
