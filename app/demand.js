'use strict';

// 시간대별 결제와 생활인구는 가게 주문과 별개인 정적 자료다.
const demand = (() => {
  const get = id => document.getElementById(id);
  const tabs = [get('ordersTab'),get('demandTab'),get('menuTab')];
  const desktop = matchMedia('(min-width:1024px)');
  const compact = matchMedia('(max-width:1023px) and (max-height:739px)');
  const wide = matchMedia('(min-width:1280px)');
  const panel = get('demandPanel');
  const topics = [...get('topics').querySelectorAll('[data-topic]')];
  function topic(button) {
    if (panel.dataset.topic===button.dataset.topic) return;
    dismiss();
    const direction = topics.indexOf(button)-topics.findIndex(t=>t.dataset.topic===panel.dataset.topic);
    for (const t of topics) t.setAttribute('aria-pressed',t===button);
    panel.dataset.topic = button.dataset.topic;
    get('topicSource').hidden = button===topics[0];
    panel.scrollTop = 0;
    reveal(panel,'translateX('+Math.sign(direction)*12+'px)');
  }
  for (const button of topics) button.onclick = () => topic(button);
  function placeDashboard() {
    const overview = !get('ordersPanel').hidden;
    const charts = desktop.matches && overview;
    const manage = wide.matches && overview;
    const demandHost = charts ? get('insights') : get('demandPanel');
    if (get('forecast').parentNode !== demandHost) {
      if (charts) demandHost.append(get('forecast'),get('scorecard'),get('cliff'));
      else {
        get('gapCard').before(get('forecast'),get('scorecard'));
        get('weekCard').before(get('cliff'));
      }
    }
    const menuHost = manage ? get('ordersPanel') : get('menuPanel');
    if (get('management').parentNode !== menuHost) menuHost.append(get('management'));
    const business=document.querySelector('.business');
    const heading=compact.matches && overview ? get('toolbar') : get('ordersPanel');
    if (business.parentNode!==heading) heading.prepend(business);
    const pairHost = manage || !get('menuPanel').hidden ? get('connections') : document.querySelector('.business');
    if (get('pair').parentNode !== pairHost) pairHost.append(get('pair'));
  }
  for (const media of [desktop,wide,compact]) media.addEventListener('change',placeDashboard);
  function select(tab,focus=true) {
    dismiss();
    for (const button of tabs) {
      const active = button === tab;
      button.setAttribute('aria-selected',active);
      button.tabIndex = active ? 0 : -1;
      get(button.getAttribute('aria-controls')).hidden = !active;
    }
    get('topics').hidden = tab!==tabs[1];
    if (tab===tabs[1]) topic(topics[0]);
    placeDashboard();
    if (focus) tab.focus({preventScroll:true});
  }
  for (const button of tabs) {
    button.onclick = () => select(button);
    button.onkeydown = event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      const next = tabs.indexOf(button)+(event.key === 'ArrowRight' ? 1 : -1);
      select(event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(next+tabs.length)%tabs.length]);
    };
  }
  get('dailyEstimate').onclick = () => select(tabs[1]);

  function svg(parent,tag,attributes,text) {
    const element = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attributes)) element.setAttribute(key,value);
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  }
  function label(parent,x,y,text,style,anchor='middle') {
    return svg(parent,'text',{x,y,class:style,'text-anchor':anchor},text);
  }
  // 실제 표시 너비에 맞춰 막대와 글자의 좌표를 잡는다.
  function chart(id,draw) {
    const node = get(id);
    new ResizeObserver(([entry]) => {
      const {width,height} = entry.contentRect;
      if (!width || !height) return;
      if (node.contains(activePoint)) dismiss();
      node.replaceChildren();
      const descriptions = draw(node,width,height);
      node.setAttribute('aria-label',descriptions.join(', '));
    }).observe(node);
  }
  const number = n => n.toLocaleString('ko-KR');
  // 막대와 근거를 같은 자료에서 만든다. 카드는 스크롤 영역 밖에서 한 번만 띄운다.
  const tip = get('chartTip');
  let activePoint;
  function dismiss() {
    if (!activePoint) return;
    activePoint.removeAttribute('aria-expanded');
    activePoint = null;
    tip.hidden = true;
  }
  function positionTip(point) {
    const box = (point===get('payments') ? get('closingTimes') : point).getBoundingClientRect();
    const x = box.left + box.width/2;
    const left = Math.max(12,Math.min(innerWidth-12-tip.offsetWidth,x-tip.offsetWidth/2));
    const floor = Math.min(innerHeight-10,get('ownerHome').getBoundingClientRect().top-8);
    const ceiling = (panel.contains(point) ? panel : get('ownerTabs')).getBoundingClientRect();
    const top = panel.contains(point) ? ceiling.top : ceiling.bottom+6;
    if (box.bottom<top || box.top>(panel.contains(point) ? ceiling.bottom : innerHeight)) return dismiss();
    const below = point!==get('payments') && box.top-top < floor-box.bottom;
    const preferred = below ? box.bottom+10 : box.top-tip.offsetHeight-10;
    tip.style.left = left+'px';
    tip.style.top = Math.max(top,Math.min(preferred,floor-tip.offsetHeight))+'px';
    tip.style.setProperty('--arrow',Math.max(16,Math.min(tip.offsetWidth-16,x-left))+'px');
    tip.classList.toggle('below',below);
  }
  function attach(point,detail) {
    const {title,value,rows,source,excluded} = detail;
    point.classList.add('point');
    point.setAttribute('aria-label',[title,value,...rows,excluded && '예보 미반영 '+excluded,source].filter(Boolean).join(', '));
    point.setAttribute('aria-controls',tip.id);
    function show() {
      if (activePoint===point) return;
      dismiss();
      activePoint = point;
      point.setAttribute('aria-expanded','true');
      get('tipTitle').textContent = title;
      get('tipValue').textContent = value;
      get('tipRows').replaceChildren(...rows.map(text=>{
        const line = document.createElement('span');
        line.textContent = text;
        return line;
      }));
      get('tipExcluded').hidden = !excluded;
      get('tipExcluded').querySelector('span').textContent = excluded || '';
      get('tipSource').textContent = source;
      tip.hidden = false;
      positionTip(point);
    }
    point.onpointerenter = event => { if (event.pointerType==='mouse') show(); };
    point.onpointerleave = event => { if (event.pointerType==='mouse' && activePoint===point) dismiss(); };
    point.onclick = show;
    point.onfocus = () => { if (point.matches(':focus-visible')) show(); };
    point.onblur = () => { if (activePoint===point) dismiss(); };
    point.onkeydown = event => {
      if (event.key==='Enter' || event.key===' ') {
        event.preventDefault();
        show();
      }
    };
  }
  function point(node,area,detail) {
    const group = svg(node,'g',{tabindex:0,role:'button'});
    svg(group,'rect',{...area,fill:'transparent'});
    attach(group,detail);
    return group;
  }
  document.addEventListener('pointerdown',event=>{
    if (!activePoint?.contains(event.target)) dismiss();
  },true);
  document.addEventListener('keydown',event=>{ if (event.key==='Escape') dismiss(); });
  document.addEventListener('scroll',()=>{
    if (activePoint && activePoint===document.activeElement) positionTip(activePoint);
    else dismiss();
  },true);
  window.addEventListener('resize',dismiss);
  const cardSource = data => data.source.match(/상권현황\(([^,]+), ([^)]+)/).slice(1).join(' · ');
  const proofSource = data => data.fixed_at.slice(11,16)+' 시점 인증 · '+data.proof.method.match(/RFC \d+/)[0];
  const comparison = (data,block) => data.score?.[block.id]?.like_for_like;
  const rule = '두 주 모두 공개된 칸끼리 비교';
  function scorecard(data,signals) {
    const rows = get('scoreRows');
    const [,month,day] = data.date.split('-').map(Number);
    get('scoreTitle').textContent = month+'월 '+day+'일 밤 결제 예보 · 실측';
    get('forecastNight').textContent = month+'/'+day+' 밤';
    const peak = Math.max(...data.blocks.flatMap(block=>{
      const pair = comparison(data,block);
      return pair ? [pair.forecast,pair.actual] : [block.forecast];
    }));
    const add = (parent,tag,cls,text) => {
      const node = document.createElement(tag);
      node.className = cls;
      if (text!==undefined) node.textContent = text;
      parent.append(node);
      return node;
    };
    for (const block of data.blocks) {
      const result = data.score?.[block.id];
      const pair = comparison(data,block);
      const row = add(rows,'div','scorePair');
      const title = add(row,'div','scoreHead');
      add(title,'strong','',block.label);
      const hour = Number(block.id.split('-')[1])%24;
      const at = String(hour).padStart(2,'0')+':33';
      const verdict = pair ? '오차 '+Math.round(pair.error_pct)+'%' :
        !result ? at+' 집계' : result.status==='no_forecast' ? '예보 없음' : '자료 부족';
      add(title,'span',pair ? 'errorPill' : result ? 'quietPill' : 'quietPill pending',verdict);
      const line = (label,name,count,detail) => {
        const button = add(row,'button','scoreLine '+name);
        button.type = 'button';
        add(button,'span','',label+' '+number(count));
        const marks = name==='actual' ? add(button,'span','coverage') : null;
        const track = add(button,'span','scoreTrack');
        add(track,'span','bar').style.width = count/peak*100+'%';
        attach(button,{title:block.label+' '+label,value:number(count)+'건',...detail});
        return marks;
      };
      const ratio = signals?.blocks.find(b=>b.block===block.id)?.expected_ratio;
      const proof = data.fixed_at.slice(11,16)+' 시점 인증'+(ratio ? ' · ×'+ratio : '');
      const past = '지난주 '+number(pair ? pair.last_week : block.last_week)+'건';
      line(pair ? pair.slots+'칸 예보' : '전체 예보','target',pair ? Math.round(pair.forecast) : block.forecast,{
        rows:pair ? [rule,past+' · 오차 '+pair.error_pct+'%'] : [past,data.category.split(' · ')[0]],
        source:proof
      });
      if (!pair) continue;
      const marks = line('실측','actual',pair.actual,{
        rows:[rule,at+' 집계 · '+pair.expected_slots+'칸 중 '+pair.slots+'칸'],
        source:proof
      });
      for (const time of pair.block_slots) {
        add(marks,'i',pair.compared.includes(time) ? 'full' : '').dataset.slot = time;
      }
    }
    get('scorecard').hidden = false;
  }
  function forecast(data) {
    const series = [['last_week','past','지난주'],['forecast','estimate','추정']];
    const {blocks} = data;
    get('fixedTime').querySelector('span').textContent = data.fixed_at.slice(11,16)+' 인증';
    const peak = Math.max(...blocks.flatMap(b => series.map(([key]) => b[key])));
    chart('columns',(node,w,h) => {
      const group = w / blocks.length;
      const step = Math.min(36,(group-6)/series.length);
      const width = Math.round(step*.78);
      const base = h - 26;
      svg(node,'path',{d:'M0 '+base+'H'+w,stroke:'var(--line)'});
      return blocks.map((block,index) => {
        const center = group*(index+.5);
        const values = series.filter(([key]) => block[key] != null);
        const desc = [block.label];
        values.forEach(([key,style,name],i) => {
          const x = center + (i-(values.length-1)/2)*step;
          const value = block[key];
          const height = Math.round((base-22)*value/peak);
          const past = key==='last_week';
          const hitW = Math.min(44,group/values.length);
          const hitH = Math.max(44,height+20);
          const bar = point(node,{x:center+(i-values.length/2)*hitW,y:base-hitH,width:hitW,height:hitH},{
            title:block.label+' '+name,value:number(value)+'건',
            rows:[data.area+' · 전체 업종',past ? '이번 주 추정 '+number(block.forecast)+'건' : '지난주 '+number(block.last_week)+'건'],
            source:past ? cardSource(data) : proofSource(data)
          });
          svg(bar,'rect',{x:Math.round(x-width/2),y:base-height,width,height,rx:4,class:'bar '+style});
          label(bar,x,base-height-6,number(value),'count '+style);
          desc.push(name+' '+value+'건');
        });
        label(node,center,base+20,block.label,'time');
        return desc.join(' ');
      });
    });
    get('forecast').hidden = false;
  }

  // 짧은 주문 화면에서도 여섯 업종을 같은 순서로 비교한다.
  function cliff(data) {
    const names = {'스포츠/문화/레저':'레저 등','일식/중식/양식':'일식 등','제과/커피/패스트푸드':'제과 등'};
    const rows = [...data.keep_22_to_23].sort((a,b)=>b.pct-a.pct);
    chart('retention',(node,w,h) => {
      const compact = h<185;
      const step = (compact ? w : h)/rows.length;
      const start = 126, end = w - 46;
      node.classList.toggle('horizontal',!compact);
      return rows.map(({category,pct,observed_days},i) => {
        const pos = Math.round(step*(i+.5));
        const style = category==='한식' ? 'focus' : 'standard';
        const text = number(pct)+'%';
        const area = compact ? {x:step*i,y:0,width:step,height:h} : {x:0,y:step*i,width:w,height:step};
        const bar = point(node,area,{
          title:category+' 결제',value:text,
          rows:['성수 23시대 ÷ 22시대','관측 '+(observed_days || data.window.days)+'일'],source:cardSource(data)
        });
        if (observed_days) bar.classList.add('thin');
        if (compact) {
          const base=h-20, height=Math.max(2,(base-19)*pct/rows[0].pct);
          svg(bar,'rect',{x:pos-10,y:base-height,width:20,height,rx:4,class:'bar '+style});
          label(bar,pos,base-height-5,text,'value '+style);
          label(bar,pos,h-3,names[category]||category,style);
        } else {
          label(bar,0,pos+5,category,style,'start');
          svg(bar,'rect',{x:start,y:pos-5,width:end-start,height:10,rx:5,class:'trackBg'});
          svg(bar,'rect',{x:start,y:pos-5,width:(end-start)*pct/100,height:10,rx:5,class:'bar '+style});
          label(bar,w,pos+5,text,'value '+style,'end');
        }
        return category+' '+text;
      });
    });
    get('cliff').hidden = false;
  }

  let inputs, shop, target, historyData, hourlyData, rates;
  function showBasis() {
    const {basis,payments}=rates;
    get('rateBasis').firstChild.nodeValue=basis;
    get('sampleTag').textContent='표본 적음 ('+payments['00'].slots+'칸)';
    get('basisName').textContent=basis+(basis==='성수 한식' ? ' · 공개 건수' : ' · 시간당 평균');
    for (const [hour,id] of [['21','earlySlots'],['22','baseSlots'],['23','eveningSlots'],['00','midnightSlots']]) {
      const {count,slots}=payments[hour];
      get(id).textContent=
        count+'÷'+payments['22'].count+'건 · 공개 '+slots+'칸/'+payments['22'].slots+'칸';
    }
  }
  function compareHours(s,chosen,from,preorders,salePct) {
    const plot = get('byClosing');
    const start = estimateClock(from);
    reading(get('horizon'),start+'부터');
    let selected;
    if (plot.contains(activePoint)) dismiss();
    get('pct')?.removeAttribute('id');
    for (const [i,slot] of s.times.entries()) {
      const {at,until} = slot;
      let button = plot.children[i];
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.dataset.end = at;
        button.innerHTML = '<strong></strong><i class="bar"></i><span></span>';
        button.lastElementChild.textContent = at;
        plot.append(button);
      }
      const available = until>from;
      const active = until===chosen.until;
      const thin = until>120;
      const result = available && estimate({...inputs,...rates,
        from,until,preorders,salePct});
      button.disabled = !available;
      button.classList.toggle('chosen',active);
      button.classList.toggle('limited',available && thin);
      button.querySelector('.bar').style.height = available ? result.pct+'%' : '0%';
      reading(button.firstElementChild,available ? result.pct+'%' : '—');
      if (!available) {
        button.setAttribute('aria-label',at+' · 현재 마감 이전');
        continue;
      }
      if (active) {
        selected = result;
        button.firstElementChild.id='pct';
      }
      const {low,high,pct} = result;
      const range = '+'+low+(low === high ? '' : '~'+high)+'건 예상';
      const detail={
        title:at+'까지 추가 주문',value:pct+'% · 추정',
        rows:[start+'부터 '+range,thin ? '00시대 공개 '+rates.payments['00'].slots+'칸 · 추정' :
          '선주문 '+preorders+'건 · 타임세일 '+salePct+'%'],
        source:cardSource(historyData)
      };
      attach(button,detail);
      if (active) attach(get('payments'),{...detail,rows:[
        start+'부터 '+range+' · '+result.factors[1],
        '선주문 '+preorders+'건 · 타임세일 '+salePct+'%',
        '평소 '+inputs.base+'건 가정 · '+result.factors[2]
      ]});
    }
    return selected;
  }
  function update(s,time) {
    if (activePoint===get('payments')) dismiss();
    shop = s;
    target = time;
    const category=s?.shops.find(store=>store.id===s.shopId)?.category;
    rates=inputs && orderBasis(historyData,hourlyData,category);
    if (rates) showBasis();
    get('dailyEstimate').hidden = get('payments').hidden = !rates || !time;
    get('sampleTag').hidden = !rates || !time || time.until<=120;
    const chosen = time || s?.times.find(t=>t.until===(s.until>60 ? s.until : 120));
    get('outlook').hidden = !rates || !chosen;
    if (!rates || !chosen) return;
    const preorders = s.confirmed + Number(s.order?.status === 'sent');
    const salePct = Math.max(0,...s.menu.filter(d=>!d.soldOut).map(d=>d.salePct));
    const from = time && time.until>s.until ? s.until : chosen.until>s.regularUntil ? s.regularUntil : 60;
    const {pct,factors} = compareHours(s,chosen,from,preorders,salePct);
    reading(get('nudge'),chosen.at+'까지 열면 추가 주문 확률 '+pct+'%');
    reading(get('dailyPct'),pct+'%');
    reading(get('dailyUntil'),chosen.at+'까지');
    for (const id of ['nudgeBar','dailyBar']) get(id).setAttribute('stroke-dasharray',pct+' 100');
    factors.slice(0,5).forEach((text,index) => {
      const chip = get('factors').children[index];
      chip.setAttribute('aria-label',text);
      const value=text.split(' · ')[0].split(' ').at(-1);
      const steps=value.split('→');
      reading(chip.querySelector('strong'),steps.length>2 ? steps[0]+'→'+steps.at(-1) : value);
    });
  }

  function people(data) {
    const rows = data.people_23h;
    const peak = Math.max(...rows.map(r=>r.value));
    chart('areaPeople',(node,w,h)=>{
      const step = h/rows.length;
      return rows.map(({area,value},i)=>{
        const text = number(value)+'명';
        const style = area==='성수' ? 'focus' : 'standard';
        const y = Math.round(step*(i+.5));
        const bar = point(node,{x:0,y:step*i,width:w,height:step},{
          title:area+' 밤 11시',value:text+' · 추정',
          rows:[data.window.days+'일 인구 범위 중간값 평균','거주자 포함'],
          source:data.source.match(/도시데이터\(([^)]+)/)[1]+' · 서울시 실시간 인구'
        });
        label(bar,0,y+5,area,style,'start');
        svg(bar,'rect',{x:52,y:y-6,width:(w-142)*value/peak,height:12,rx:6,class:'bar '+style});
        label(bar,w,y+5,text,'value '+style,'end');
        return area+' '+text+' 추정';
      });
    });
    get('peopleCard').hidden = false;
  }

  function lines(id,series) {
    const observer = new IntersectionObserver(([entry])=>{
      entry.target.classList.toggle('inView',entry.isIntersecting);
    });
    observer.observe(get(id));
    chart(id,(node,w,h)=>{
      const step = w/series.length;
      // 두 선의 값은 점 위와 아래에 한 줄씩, 시각은 맨 아래에 둔다.
      const base = h-48;
      const peak = Math.max(...series.flatMap(d=>d.values));
      const x = i=>step*(i+.5);
      const y = v=>base-(base-30)*v/peak;
      const target = series.findIndex(d=>d.focus);
      for (const fraction of [.5,1]) {
        const pos = y(peak*fraction);
        svg(node,'path',{d:'M0 '+pos+'H'+w,stroke:'var(--line)','stroke-dasharray':'3 4'});
      }
      if (id==='gapLines') {
        const [a,b] = series[target].values;
        svg(node,'rect',{x:x(target)-10,y:y(a),height:y(b)-y(a),width:20,rx:6,fill:'var(--lamp)',opacity:'.28'});
      }
      for (const lane of [1,0]) {
        const cls = lane ? 'contrast' : 'highlight';
        for (let i=1;i<series.length;i++) {
          const previous=series[i-1].values[lane], next=series[i].values[lane];
          if (previous==null || next==null) continue;
          const mid = step*i;
          const d = 'M'+x(i-1)+' '+y(previous)+' C'+mid+' '+y(previous)+' '+mid+' '+y(next)+' '+x(i)+' '+y(next);
          svg(node,'path',{d,class:'trend '+cls+(series[i].thin?' thinLine':'')});
        }
      }
      return series.map(({title,values,focus,thin,detail},i)=>{
        const group = point(node,{x:step*i,y:0,width:step,height:h},detail);
        const show = focus || id==='gapLines' || i===0;
        values.forEach((v,lane)=>{
          if (v==null) return;
          const cls = lane ? 'contrast' : 'highlight';
          svg(group,'circle',{cx:x(i),cy:y(v),r:focus?5:4,class:'bar marker '+cls+(thin?' thinLine':'')});
          if (show && (!lane || values[0]!==values[1])) {
            const large = focus && id==='gapLines';
            const offset = lane ? (large ? 31 : 21) : -12;
            label(group,x(i),y(v)+offset,v,'value '+cls+(large?' major':''));
          }
        });
        label(group,x(i),h-6,title,focus?'focus':'time');
        return detail.title+' '+detail.value;
      });
    });
  }

  function hourly(data,prediction,extra,history) {
    const pay = data.payments_by_hour, people = data.people_by_hour;
    const {fri_sat:weekend,sun_thu:weekday} = pay.groups;
    const grain = data.payments_grain.slot_minutes;
    const slots = weekend[0].slots_expected/weekend[0].nights_total;
    const rule = grain+'분 단위 '+slots+'칸 환산';
    const focus = data.gap.hours.find(d=>d.hour===23);
    lines('hourLines',weekend.map((a,i)=>{
      const b = weekday[i], thin = a.thin || b.thin;
      return {
        title:a.label.slice(0,2),values:[a.rate,b.rate],focus:a.hour===focus.hour,thin,
        detail:{
          title:a.label+' 시간당 결제'+(thin?' · 표본 적음':''),value:a.rate+'건 / '+(b.rate==null ? '—' : b.rate+'건'),
          rows:['금·토 '+a.nights+'일 평균 · '+rule,b.rate==null ? '일~목 자료 부족' : '일~목 '+b.nights+'일 평균 · '+rule],source:pay.source
        }
      };
    }));
    get('hourCard').hidden = false;
    const visitors = extra?.gap_visitors;
    if (visitors?.usable && history?.visitors_22h) {
      get('gapCard').querySelector('h2').textContent = '성수 21~23시 외부 방문객 · 결제 지수';
      get('gapKey').textContent = '방문객 추정';
      const rows = pay.all_nights.filter(r=>r.hour>=visitors.base_hour && r.hour<=visitors.hour);
      lines('gapLines',rows.map(row=>{
        const highlight = row.hour===visitors.hour;
        const index = highlight ? visitors.all.visitors_index :
          row.hour===visitors.base_hour ? row.index : history.visitors_22h.index;
        const basis = '밤 '+(visitors.base_hour-12)+'시=100 · 방문객=인구×비거주 비율';
        return {
          title:row.label.slice(0,2)+'시',focus:highlight,values:[index,row.index],
          detail:{title:row.label+' 방문객 추정과 결제',value:index+' / '+row.index,
            rows:[basis+(highlight ? ' · '+visitors.nights_total+'일 중 '+visitors.nights_held+'일 같은 방향' : '')],
            source:'OA-21285 인구 추정 · OA-22385 신한카드 내국인 표본'}
        };
      }));
      get('gapCard').hidden = false;
    } else if (focus.usable) {
      const rows = pay.all_nights.filter(r=>r.hour>=pay.base_hour && r.hour<=focus.hour);
      lines('gapLines',rows.map(row=>{
        const persons = people.all_nights.find(r=>r.hour===row.hour);
        const highlight = row.hour===focus.hour;
        const basis = '밤 '+(pay.base_hour-12)+'시=100';
        return {
          title:row.label.slice(0,2)+'시',focus:highlight,values:[persons.index,row.index],
          detail:{title:row.label+' 사람과 결제',value:persons.index+' / '+row.index,
            rows:[basis+(highlight ? ' · '+focus.nights_total+'일 중 '+focus.nights_held+'일 같은 방향' : ''),
              '인구는 거주자 포함('+people.source.split(' · ')[0]+') · 결제는 신한카드 표본('+pay.source.split(' · ')[0]+')'],
            source:'서울시 실시간 도시데이터'}
        };
      }));
      get('gapCard').hidden = false;
    }
    const today = prediction && '일월화수목금토'[new Date(prediction.date).getUTCDay()];
    const night = data.by_weekday.hours.find(d=>d.hour===focus.hour);
    chart('weekBars',(node,w,h)=>{
      const step = w/night.days.length, base=h-26;
      const peak = Math.max(...night.days.map(d=>d.rate));
      return night.days.map(({weekday,rate,nights,nights_total},i)=>{
        const active = weekday===today;
        const style = active ? 'focus' : 'standard';
        const mid = (i+.5)*step;
        const height = (base-24)*rate/peak;
        const width = Math.min(40,step*.56);
        const bar = point(node,{x:i*step,y:0,width:step,height:h},{
          title:weekday+'요일 '+night.label,value:rate+'건/시',
          rows:[nights<nights_total ? weekday+'요일 '+night.label+'는 '+nights+'일 평균' : '요일별 '+nights+'일 평균 · '+rule],source:data.by_weekday.source
        });
        if (nights<nights_total) bar.classList.add('thin');
        svg(bar,'rect',{x:mid-width/2,y:base-height,width,height,rx:6,class:'bar '+style});
        label(bar,mid,base-height-7,rate,'value '+style);
        label(bar,mid,h-5,weekday,active ? 'focus' : 'time');
        return weekday+'요일 '+rate+'건';
      });
    });
    get('weekCard').hidden = false;
  }

  function sources(prediction,history,facts,extra) {
    const root = get('sources');
    const range = (history || facts || extra)?.window;
    let dates = '';
    if (range) {
      const last = new Date(range.to);
      last.setUTCDate(last.getUTCDate()-1);
      dates = range.from.slice(5).replace('-','/')+'–'+last.toISOString().slice(5,10).replace('-','/');
    }
    let list;
    function group(title,info) {
      const details = document.createElement('details');
      details.name = 'sourceGroup';
      const summary = document.createElement('summary');
      const meta = document.createElement('small');
      meta.textContent = info;
      summary.append(title,meta);
      list = document.createElement('dl');
      details.append(summary,list);
      root.append(details);
    }
    function row(key,value) {
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      list.append(dt,dd);
      return dd;
    }
    if (inputs) {
      group('추가 주문 확률과 연장 손익',dates+' · OA-22385 · 가게 주문');
      row('추정','선택한 시간 중 추가 주문 1건 이상');
      row('평균','평소 '+inputs.base+'건(예시) × 시간 비율 × 예보 × 가산');
      row('기준 업종','').id='basisName';
      row('시간 비율','30분마다 해당 시간의 22시 대비 비율 절반씩 합산');
      row('21시대','').id='earlySlots';
      row('22시대','').id='baseSlots';
      row('23시대','').id='eveningSlots';
      const detail=row('00시대','');
      detail.id='midnightSlots';
      detail.tabIndex=-1;
      const night = prediction.blocks.find(b => b.id === '22-24');
      row('예보','성수 전체 · 오늘 추정 '+night.forecast+'÷지난주 '+night.last_week+'건');
      row('실시간','가게 선주문 수 · 판매 중 최고 할인율');
      row('가산 가정','선주문당 +15%(최대 3건) · 최대 할인율만큼 한 번');
      row('확률','1 − exp(−평균) · 5~95%로 제한');
      row('한계','매장 검증 전 · 건수는 내림~올림');
      row('빈 원','자정 이후 결제 표본 적음');
      row('연장 손익','연장 선결제 − 재료·포장 − 수수료 − 인건비·공과금');
      row('1건 더','연장 주문 평균 1건 추가 · 인건비와 공과금은 동일');
      row('비용 가정','정상가 40% · 선결제 5% · 시간당 15,480원과 2,000원');
      row('기준선','막대는 선결제액 · 세로선은 비용 · 사장님 인건비 제외');
    }
    if (prediction) {
      group('결제 예보와 실측',prediction.date.slice(5).replace('-','/')+' 밤 · OA-22385 · OA-21285 · OA-15486');
      row('상권',prediction.area+' · 전체 업종');
      if (extra?.tonight_signals) row('예보 입력','OA-21285 인구·날씨·행사 · OA-15486 문화행사');
      row('기준','지난주 × 행사·혼잡도·날씨');
      row('비교',rule);
      row('오차','예보와 실측의 차이 ÷ 실측');
      row('집계','10분 단위 · 6칸 중 3칸 이상 · 15건 이상');
      row('비교 시각','한 줄은 1시간 · 채운 점은 비교한 10분');
      for (const block of prediction.blocks) {
        const pair = comparison(prediction,block);
        if (!pair) continue;
        row(block.label,'예보 '+Math.round(pair.forecast)+' · 실측 '+pair.actual+' · 오차 '+pair.error_pct+'%');
        row('비교 칸',pair.expected_slots+'칸 중 '+pair.slots+'칸 · 지난주 '+pair.last_week+'건');
      }
      row('인증',prediction.date.slice(5).replace('-','/')+' '+prediction.fixed_at.slice(11,16)+' 배율과 근거 · DigiCert');
      row('원문','업종명 ‘편의점’ · 집계는 전체 업종');
      if (prediction.blocks.at(-1).last_week != null) row('지난주','자정 이후 12칸 중 7칸 관측');
    }
    if (range) {
      group('시간대와 업종별 결제',dates+' · OA-22385');
      row('관측',dates+' · '+(range.days || range.nights)+'일 · 10분 단위');
      row('표본','신한카드 내국인 · 미공개 구간 있음');
      if (extra?.profile_payments.usable) row('결제 비율','공개 칸 평균 · 건수·금액 기준 미표기');
      if (extra?.ticket.usable) row('건당 금액','금액 중간값 ÷ 건수 · 가운데 50% 범위');
    }
    if (history) {
      row('23시 결제','해당 시간 공개 건수 ÷ 22시대 공개 건수');
      for (const {category,pct,observed_days} of history.keep_22_to_23) {
        row(category,pct+'%'+(observed_days ? ' · '+observed_days+'일만 관측' : ''));
      }
    }
    if (facts) {
      row('시간당 결제','성수 전체 업종 · 10분 공개 칸 평균 × 6');
      row('집계 기준','6칸 중 3칸 이상 공개된 밤만 평균');
      row('시간대','금·토 6일 · 일~목 15일 · 00~01시는 전날 밤');
      row('표본 적음','자정 이후 공개 칸 부족 · 결제 과대 추정 가능');
      row('요일','요일별 3일 · 일요일 밤 11시는 2일');
    }
    if (range) {
      group('인구와 지하철 이용',dates+' · OA-21285'+(extra?.subway.usable ? ' / 10월 · OA-12252' : ''));
    }
    if (history) {
      row('생활인구','23시대 추정 범위 중간값 평균');
      for (const {area,value} of history.people_23h) row(area,number(value)+'명 · 추정');
    }
    if (facts) {
      const gap = facts.gap.hours.find(d=>d.hour===23);
      if (gap.usable && !extra?.gap_visitors?.usable) {
        row('밤 9시 대비','인구와 결제 각각 밤 9시 평균 = 100');
        row('밤 11시',gap.nights_total+'일 중 '+gap.nights_held+'일 사람 지수가 더 높음');
      }
      row('인구','OA-21285 · 시간대별 추정 중간값 평균 · 거주자 포함');
    }
    if (extra) {
      if (extra.gap_visitors.usable) {
        row('방문객 추정','OA-21285 · 인구 중간값 × 비거주 비율');
        row('밤 9시 대비','방문객과 결제 각각 밤 9시 평균 = 100');
        row('밤 11시',extra.gap_visitors.nights_total+'일 중 '+extra.gap_visitors.nights_held+'일 방문객 지수가 더 높음');
      }
      if (extra.profile_people.usable) row('연령·성별','OA-21285 · 거주자 포함 · 60대와 70세 이상 합산');
      if (extra.subway.usable) {
        row('지하철','2026년 10월 합계 ÷ 31 · 승하차 구분 없음');
        row('자료 번호','OA-12252 · 원표에는 번호 없음');
      }
    }
  }

  async function read(name) {
    try {
      const response = await fetch('data/'+name+'.json');
      if (response.ok) {
        const data = await response.json();
        if (!data.sample) return data;
      }
    } catch {
      // 자료를 받을 수 없는 동안에도 주문은 유지한다.
    }
  }
  async function build() {
    const [prediction,history,facts,extra] = await Promise.all([
      read('forecast'),read('cliff'),read('hourly'),read('insights')
    ]);
    if (prediction && history) {
      historyData = history;
      inputs = history.nudge;
      hourlyData = facts;
    }
    if (prediction) {
      scorecard(prediction,extra?.tonight_signals);
      forecast(prediction);
    }
    if (history) {
      cliff(history);
      people(history);
    }
    if (facts) hourly(facts,prediction,extra,history);
    if (extra) showInsights(extra,{get,attach,chart,point,svg,label,number});
    sources(prediction,history,facts,extra);
    if (inputs) update(shop,target);
    get('noData').hidden = !!(prediction || history || facts || extra);
  }
  let ready;
  return {update,load:() => ready ??= build(),reset:() => select(tabs[0],false)};
})();
