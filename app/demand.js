'use strict';

// 시간대별 결제와 생활인구는 가게 주문과 별개인 정적 자료다.
const demand = (() => {
  const get = id => document.getElementById(id);
  const tabs = [get('ordersTab'),get('demandTab'),get('menuTab')];
  const desktop = matchMedia('(min-width:1024px)');
  const compact = matchMedia('(max-width:1023px) and (max-height:739px)');
  const wide = matchMedia('(min-width:1280px)');
  function placeDashboard() {
    const overview = !get('ordersPanel').hidden;
    const charts = desktop.matches && overview;
    const manage = wide.matches && overview;
    const demandHost = charts ? get('insights') : get('demandPanel');
    if (get('forecast').parentNode !== demandHost) {
      for (const id of ['forecast','scorecard','cliff']) demandHost.append(get(id));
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
  get('dailyEstimate').onclick = get('payments').onclick = () => select(tabs[1]);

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
  function attach(point,detail) {
    const {title,value,rows,source} = detail;
    point.classList.add('point');
    point.setAttribute('aria-label',[title,value,...rows,source].join(', '));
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
      get('tipSource').textContent = source;
      tip.hidden = false;
      const box = point.getBoundingClientRect();
      const x = box.left + box.width/2;
      const left = Math.max(12,Math.min(innerWidth-12-tip.offsetWidth,x-tip.offsetWidth/2));
      const above = box.top-tip.offsetHeight-10;
      const below = above < get('ownerTabs').getBoundingClientRect().bottom+8;
      tip.style.left = left+'px';
      tip.style.top = (below ? box.bottom+10 : above)+'px';
      tip.style.setProperty('--arrow',Math.max(16,Math.min(tip.offsetWidth-16,x-left))+'px');
      tip.classList.toggle('below',below);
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
  document.addEventListener('scroll',dismiss,true);
  window.addEventListener('resize',dismiss);
  const cardSource = data => data.source.match(/상권현황\(([^,]+), ([^)]+)/).slice(1).join(' · ');
  const proofSource = data => data.fixed_at.slice(11,16)+' 시점 인증 · '+data.proof.method.match(/RFC \d+/)[0];
  function averages(block,result,basis) {
    const slots = basis?.last_week_slots[block.id] ?? result.expected_slots;
    const mean = (n,count) => Math.round(n/count);
    return ['예보 '+mean(block.forecast,slots),'실측 '+mean(block.actual,result.observed_slots),'지난주 '+mean(block.last_week,slots)];
  }
  function scorecard(data,basis) {
    const rows = get('scoreRows');
    const peak = Math.max(...data.blocks.flatMap(b=>[b.forecast,b.actual]));
    const add = (parent,tag,cls,text) => {
      const node = document.createElement(tag);
      node.className = cls;
      if (text!==undefined) node.textContent = text;
      parent.append(node);
      return node;
    };
    for (const block of data.blocks) {
      const result = data.score?.[block.id];
      const scored = result?.status==='scored';
      const row = add(rows,'div','scorePair');
      const title = add(row,'div','scoreHead');
      add(title,'strong','',block.label);
      const hour = Number(block.id.split('-')[1])%24;
      const at = String(hour).padStart(2,'0')+':33';
      const verdict = scored ? '오차 '+Math.round(result.error_pct)+'%' :
        !result ? at+' 집계' : result.status==='no_forecast' ? '예보 없음' : '자료 부족';
      add(title,'span',scored ? 'errorPill' : result ? 'quietPill' : 'quietPill pending',verdict);
      const line = (label,name,count,detail) => {
        const button = add(row,'button','scoreLine '+name);
        button.type = 'button';
        add(button,'span','',label+' '+number(count));
        const marks = add(button,'span','coverage');
        const track = add(button,'span','scoreTrack');
        add(track,'span','bar').style.width = count/peak*100+'%';
        attach(button,{title:block.label+' '+label,value:number(count)+'건',...detail});
        return marks;
      };
      const past = '지난주 '+number(block.last_week)+'건';
      line('예보','target',block.forecast,{
        rows:[past,scored ? '오차 '+result.error_pct+'%' : data.category.split(' · ')[0]],
        source:proofSource(data)
      });
      if (!scored) continue;
      const {observed_slots:seen,expected_slots:total} = result;
      const slots = total+'칸 중 '+seen+'칸 수집';
      const marks = line('실측','actual',block.actual,{
        rows:[basis ? basis.slot_minutes+'분 단위 '+slots : slots,
          '칸당 평균 '+averages(block,result,basis).slice(0,2).join(' · ')],
        source:cardSource(data)
      });
      const filled = seen/total*6;
      for (let i=0;i<6;i++) add(marks,'i',i+1<=filled ? 'full' : i<filled ? 'half' : '');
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
          const bar = point(node,{x:x-step/2,y:base-height-20,width:step,height:height+20},{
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

  let inputs, shop, target, historyData;
  function compareHours(s,chosen,from,preorders,salePct) {
    const plot = get('byClosing');
    const start = from===60 ? '23:00' : s.cutoff;
    reading(get('horizon'),start+'부터 추가 주문 · 추정');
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
      const result = available && estimate({...inputs,keepByHour:inputs.keep_by_hour,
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
      attach(button,{
        title:at+'까지 추가 주문',value:pct+'% · 추정',
        rows:[start+'부터 '+range,thin ? '00시대 공개 '+historyData.korean_payments['00'].slots+'칸 · 추정' :
          '선주문 '+preorders+'건 · 타임세일 '+salePct+'%'],
        source:cardSource(historyData)
      });
    }
    return selected;
  }
  function update(s,time) {
    shop = s;
    target = time;
    get('dailyEstimate').hidden = get('payments').hidden = !inputs || !time;
    get('sampleTag').hidden = !inputs || !time || time.until<=120;
    const chosen = time || (s?.phase==='extended' && s.times.find(t=>t.until===s.until));
    get('outlook').hidden = !inputs || !chosen;
    if (!inputs || !chosen) return;
    const preorders = s.confirmed + Number(s.order?.status === 'sent');
    const salePct = Math.max(0,...s.menu.filter(d=>!d.soldOut).map(d=>d.salePct));
    const {pct,factors} = compareHours(s,chosen,time ? Math.max(60,s.until) : 60,preorders,salePct);
    reading(get('nudge'),chosen.at+'까지 열면 추가 주문 확률 '+pct+'%');
    reading(get('dailyPct'),pct+'%');
    reading(get('dailyUntil'),chosen.at+'까지');
    for (const id of ['nudgeBar','dailyBar']) get(id).setAttribute('stroke-dasharray',pct+' 100');
    factors.slice(0,5).forEach((text,index) => {
      const chip = get('factors').children[index];
      chip.setAttribute('aria-label',text);
      reading(chip.querySelector('strong'),text.split(' · ')[0].split(' ').at(-1));
    });
  }

  function sources(prediction,history) {
    const list = get('sources');
    function row(key,value) {
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      list.append(dt,dd);
      return dd;
    }
    if (inputs) {
      row('추정','연장 시간 중 추가 주문 1건 이상');
      row('평균','평소 '+inputs.base+'건(예시) × 시간 비율 × 예보 × 가산');
      row('시간 비율','30분마다 해당 시간 한식 비율의 절반씩 합산');
      const payments = history.korean_payments;
      for (const hour of ['23','00']) {
        const {count,slots} = payments[hour];
        const detail = row('한식 '+hour+'시',count+'÷'+payments['22'].count+'건 · 공개 '+slots+'칸/'+payments['22'].slots+'칸');
        if (hour==='00') {
          detail.id='midnightSlots';
          detail.tabIndex=-1;
          detail.textContent='성수 한식 00시대 공개 '+slots+'칸 · '+count+'÷'+payments['22'].count+'건';
          get('sampleTag').textContent='표본 적음 ('+slots+'칸)';
        }
      }
      const night = prediction.blocks.find(b => b.id === '22-24');
      row('예보','성수 전체 · 오늘 추정 '+night.forecast+'÷지난주 '+night.last_week+'건');
      row('실시간','가게 선주문 수 · 판매 중 최고 할인율');
      row('가산 가정','선주문당 +15%(최대 3건) · 최대 할인율만큼 한 번');
      row('확률','1 − exp(−평균) · 5~95%로 제한');
      row('한계','매장 검증 전 · 건수는 내림~올림');
      row('빈 원','자정 이후 한식 결제 표본 적음');
    }
    if (history) {
      const range = history.window;
      const start = range.from.slice(5).replace('-','/');
      const last = new Date(range.to);
      last.setUTCDate(last.getUTCDate()-1);
      row('관측',start+'–'+last.toISOString().slice(5,10).replace('-','/')+' · '+range.days+'일 · 10분 단위');
      row('결제','해당 시간 공개 건수 ÷ 22시대 공개 건수');
      for (const {category,pct,observed_days} of history.keep_22_to_23) {
        row(category,pct+'%'+(observed_days ? ' · '+observed_days+'일만 관측' : ''));
      }
      row('생활인구','23시대 추정 범위 중간값 평균');
      for (const {area,value} of history.people_23h) row(area,number(value)+'명 · 추정');
    }
    if (prediction) {
      row('상권',prediction.area+' · 전체 업종');
      row('기준','지난주 × 행사·혼잡도·날씨');
      const record=prediction.track_record;
      row('지난 검증',record.cases+'회 중 '+record.closer_than_last_week+'회 근접 · 지난주와 비교');
      row('오차','예보와 실측의 차이 ÷ 실측');
      row('집계','10분 단위 · 6칸 중 3칸 이상 · 15건 이상');
      row('수집률','점 6개 = 전체 구간 · 채운 만큼 수집');
      for (const block of prediction.blocks) {
        const result = prediction.score?.[block.id];
        if (!result) continue;
        const {observed_slots,expected_slots} = result;
        row(block.label,'실측 '+expected_slots+'칸 중 '+observed_slots+'칸 · 지난주 '+block.last_week+'건');
        if (result.status==='scored') {
          row('칸당 평균',averages(block,result,history?.forecast_basis).join(' · '));
          row('오차',block.label+' · '+result.error_pct+'%');
        }
      }
      row('인증',prediction.date.slice(5).replace('-','/')+' '+prediction.fixed_at.slice(11,16)+' 배율과 근거 · DigiCert');
      row('원문','업종명 ‘편의점’ · 집계는 전체 업종');
      if (prediction.blocks.at(-1).last_week != null) row('지난주','자정 이후 12칸 중 7칸 관측');
    }
    if (prediction || history) {
      row('표본','신한카드 내국인 · 미공개 구간 있음');
      row('서울시','도시데이터 OA-21285 · 상권 OA-22385'+
        (prediction ? '\n문화행사 OA-15486' : ''));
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
    const [prediction,history] = await Promise.all([read('forecast'),read('cliff')]);
    if (prediction && history) {
      historyData = history;
      inputs = history.nudge;
      update(shop,target);
    }
    if (prediction) {
      scorecard(prediction,history?.forecast_basis);
      forecast(prediction);
    }
    if (history) cliff(history);
    sources(prediction,history);
    get('noData').hidden = !!(prediction || history);
  }
  let ready;
  return {update,load:() => ready ??= build(),reset:() => select(tabs[0],false)};
})();
