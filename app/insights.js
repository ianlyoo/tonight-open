'use strict';

// 서울시가 공개한 상권 지표의 단위와 표본을 각 그래프의 상세 정보에도 표시한다.
function showInsights(data,{get,attach,chart,point,svg,label,number}) {
  const {visitors,profile_people:people,profile_payments:payments,ticket,tonight_signals:tonight,subway} = data;
  const hours = data.window.late_hours.match(/\d+/g);
  const shift = hours[0]+'~'+hours.at(-1)+'시';
  const pct = v=>v.toFixed(1)+'%';
  const add = (parent,tag,text) => {
    const item = document.createElement(tag);
    if (text!==undefined) item.textContent=text;
    parent.append(item);
    return item;
  };
  get('topics').querySelector('[data-topic=people]').hidden = !(visitors.usable || ticket.usable || people.usable && payments.usable);
  if (visitors.usable) {
    chart('visitBars',(node,w,h)=>{
      const step = w/visitors.hours.length, height=h-45;
      return visitors.hours.map((r,i)=>{
        const x = step*(i+.5), width = Math.min(34,step*.62);
        const split = r.non_resident_pct/(r.non_resident_pct+r.resident_pct)*height;
        const rows = [r.nights+'일 평균 · 응답 시점별 비거주·거주 비율'];
        const segment = (name,value,y,size,style,top,bottom) => {
          const group = point(node,{x:i*step,y:top,width:step,height:bottom-top},{
            title:r.label+' '+name,value:pct(value)+' · 추정',rows,source:visitors.source
          });
          svg(group,'rect',{x:x-width/2,y,width,height:size,rx:4,class:'bar '+style});
          return group;
        };
        const non = segment('비거주',r.non_resident_pct,22,split-1,'highlight',0,22+split);
        segment('거주',r.resident_pct,23+split,height-split-1,'contrast',22+split,h);
        label(non,x,15,Math.round(r.non_resident_pct),'value highlight');
        label(node,x,h-4,r.label.slice(0,2),'time');
        return r.label+' 비거주 '+pct(r.non_resident_pct)+' 거주 '+pct(r.resident_pct);
      });
    });
    get('visitCard').hidden = false;
  }
  if (people.usable && payments.usable) {
    const combined = hours[0]+'-'+hours.at(-1);
    const pop = people.by_hour[combined], pay = payments.by_hour[combined];
    const popCard = {rows:[shift+' '+data.window.nights+'일 평균 · 인구 추정치의 연령·성별 비율'],source:people.source+' · 거주자 포함'};
    const payCard = {rows:[shift+' 공개 10분 칸 평균 · 서울시 비율 항목 그대로(건수·금액 기준 미표기)'],source:payments.source};
    chart('ageBars',(node,w,h)=>{
      const ages = Object.keys(pay.age_pct);
      const last = ages.at(-1);
      const bands = ['0',...ages];
      const step = w/bands.length, middle = h/2, width=Math.min(36,step*.58);
      const peak = Math.max(...Object.values(pay.age_pct),...Object.values(pop.age_pct));
      return bands.map((age,i)=>{
        const name = age==='0' ? '0~9' : age===last ? age+'+' : age+'대';
        const population = age===last ? pop.age_pct[age]+pop.age_pct['70'] : pop.age_pct[age];
        const x = step*(i+.5);
        const segment = (v,above) => {
          const size = (middle-35)*v/peak;
          const y = above ? middle-14-size : middle+14;
          const group = point(node,{x:step*i,y:above?0:middle,width:step,height:middle},{
            title:name+' '+(above?'인구':'결제'),value:pct(v)+(above?' · 추정':''),
            ...(above ? popCard : payCard)
          });
          const style = above?'highlight':'contrast';
          svg(group,'rect',{x:x-width/2,y,width,height:size,rx:4,class:'bar '+style+(above?'':' mirrored')});
          label(group,x,above?y-6:y+size+16,v.toFixed(1),'value '+style);
        };
        segment(population,true);
        if (age in pay.age_pct) segment(pay.age_pct[age],false);
        else label(node,x,middle+29,'—','time');
        label(node,x,middle+5,name,'time');
        return name+' 인구 '+pct(population)+(age in pay.age_pct?' · 결제 '+pct(pay.age_pct[age]):'');
      });
    });
    get('ageCard').hidden = false;
    function split(title,parts,basis) {
      const row = add(get('splits'),'div');
      row.className = 'split plot horizontal';
      add(row,'strong',title);
      const scale = add(row,'div');
      for (const [name,value] of parts) {
        const button = add(scale,'button');
        button.type = 'button';
        const segment = add(button,'i');
        segment.className = 'bar';
        segment.style.width = value+'%';
        add(button,'span',name+' '+pct(value));
        attach(button,{title:title+' · '+name,value:pct(value)+(basis===popCard?' · 추정':''),...basis});
      }
    }
    split('인구 추정',[['남',pop.sex_pct.male],['여',pop.sex_pct.female]],popCard);
    split('결제 비율',[['남',pay.sex_pct.male],['여',pay.sex_pct.female]],payCard);
    split('결제 유형',[['개인',pay.kind_pct.personal],['법인',pay.kind_pct.corporate]],payCard);
    get('profileCard').hidden = false;
  }
  if (ticket.usable) {
    const {median,q1,q3,range_halfwidth_pct_median:uncertainty} = ticket;
    const band = get('ticketBand');
    band.style.setProperty('--median',(median-q1)/(q3-q1)*100+'%');
    get('ticketValue').textContent = '중앙값 '+number(median)+'원';
    for (const v of [q1,q3]) add(get('ticketBounds'),'span',number(v)+'원');
    attach(band,{title:'결제 한 건당 추정',value:number(q1)+'~'+number(q3)+'원',
      rows:['중앙값 '+number(median)+'원',shift+' 10분 칸 · 금액 구간 중간값 ÷ 건수 · 구간 폭 ±'+Math.round(uncertainty)+'%'],
      source:ticket.source+' · 상권 전체 업종'});
    get('ticketCard').hidden = false;
  }
  if (tonight) {
    const {weather,crowd,events_counted:events,blocks} = tonight;
    const at = tonight.date.slice(5).replace('-','/')+' '+blocks[0].frozen_at.slice(11,16);
    const proof = at+' 고정 예보의 입력값 · 시점 인증 원문과 같음';
    const source = 'OA-21285 인구·날씨·행사 · OA-15486 문화행사';
    const factor = (b,name)=>'×'+b.multipliers[name].toFixed(2);
    const signal = (id,name,detail)=>{
      const button = get(id);
      button.querySelector('span').textContent = name;
      attach(button,{...detail,source});
    };
    signal('weather',weather.temp_c+'° · 강수 '+weather.precip_type,{
      title:'기온과 강수 '+factor(blocks[0],'weather'),value:weather.temp_c+'°C',
      rows:['강수 '+weather.precip_type+' · 일몰 '+weather.sunset,proof]
    });
    signal('crowd',crowd.time.slice(11,13)+'시 '+crowd.level,{
      title:'혼잡 예측 '+factor(blocks[0],'people'),value:number(crowd.min)+'~'+number(crowd.max)+'명',
      rows:[crowd.time.slice(-5)+' '+crowd.level+' · 추정',proof]
    });
    const event = events[0];
    const span = event.period.split('~').map(d=>d.slice(5).replace('-','/')).join('~');
    const name = event.title.replace(/^\[.*?\] /,'');
    const weights = blocks.map(b=>b.block.slice(0,2)+'시 '+factor(b,'event')).join(' · ');
    const excluded = tonight.not_in_forecast.map(e=>e.title.replace(/^.*《|》$/g,'')).join(' · ');
    const eventTitle='성동구 공연 '+events.length+'건';
    const detail = {title:eventTitle,value:name,rows:[event.place+' · '+span,at+' 반영 · '+weights],excluded,source};
    get('eventTitle').textContent=eventTitle;
    signal('eventSignal',eventTitle,detail);
    get('signalTime').textContent = blocks[0].frozen_at.slice(11,16)+' 예보 기준';
    get('signals').hidden = false;
    const info = get('eventInfo');
    info.querySelector('strong').textContent = name;
    info.querySelector('span').textContent = event.place+' · '+span;
    attach(info,detail);
    get('eventCard').hidden = false;
  }
  if (subway.usable) {
    const [a,b] = subway.stations;
    const ym = a.ym.slice(0,4)+'년 '+a.ym.slice(4)+'월';
    const days = new Date(Date.UTC(Number(a.ym.slice(0,4)),Number(a.ym.slice(4)),0)).getUTCDate();
    const dataset = subway.dataset.match(/OA-\d+/)[0];
    get('railTime').textContent = ym+' 하루 평균';
    chart('railBars',(node,w,h)=>{
      const hours = Object.keys(a.per_day);
      const step = w/hours.length, base=h-24, width=Math.min(step*.27,24);
      const peak = Math.max(...[a,b].flatMap(s=>Object.values(s.per_day)));
      return hours.map((hour,i)=>{
        const center = step*(i+.5);
        [a,b].forEach((s,lane)=>{
          const value = s.per_day[hour];
          const group = point(node,{x:step*(i+lane/2),y:0,width:step/2,height:base},{
            title:s.station+'역 '+hour+'시대',value:number(value)+'명',
            rows:[ym+' 하루 평균(월 합계 ÷ '+days+') · 승하차 구분 없음'],
            source:dataset+'(기획안 표기) · '+a.station+'역·'+b.station+'역 '+a.line
          });
          const x = center+(lane?1.5:-width-1.5);
          const size = Math.max(1.5,(base-25)*value/peak);
          svg(group,'rect',{x,y:base-size,width,height:size,rx:4,class:'bar '+(lane?'contrast':'highlight')});
          if (!lane) label(group,center,base-size-7,number(value),'value');
        });
        label(node,center,h-5,hour+'시','time');
        return hour+'시 성수 '+number(a.per_day[hour])+'명 · 뚝섬 '+number(b.per_day[hour])+'명';
      });
    });
    get('railCard').hidden = false;
  }
}
