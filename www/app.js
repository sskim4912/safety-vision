import{N,BAD,OPP,RULE,WEAK,UNTRAINED,COND,NAME,GROUPS}from'./classes.js';
import*as E from'./engine.js';import*as M from'./metrics.js';import*as DB from'./store.js';
const $=i=>document.getElementById(i),el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e},pct=v=>v==null?'–':Math.round(v*100)+'%';
const IDS=Object.fromEntries(N.map((n,i)=>[n[0],i])),COL={bad:'#ff3b30',warn:'#ffd21f',ok:'#7fd0ff'};
let pref={conf:50,size:'640',auto:false,mode:'auto'};try{Object.assign(pref,JSON.parse(localStorage.pref||'{}'))}catch{}
const keep=()=>{try{localStorage.pref=JSON.stringify(pref)}catch{}};
let recs=[],cur=null,target=null,win=[],stream=null,run=0,busy=false,ready=false,hist=[],autoAt={};
const video=document.createElement('video');video.playsInline=true;video.muted=true;
let tt;const toast=s=>{$('toast').textContent=s;$('toast').hidden=false;(document.querySelector('dialog[open]')||document.body).append($('toast'));clearTimeout(tt);tt=setTimeout(()=>$('toast').hidden=true,2600)};
const ask=(m,y='삭제')=>new Promise(r=>{$('am').textContent=m;$('ay').textContent=y;$('ay').onclick=()=>{$('ask').close();r(true)};$('an').onclick=()=>$('ask').close();$('ask').onclose=()=>r(false);$('ask').showModal()});

/* 화면 이동 */
function go(p){for(const s of['cam','check','log','stat'])$('p-'+s).hidden=s!==p;for(const b of document.querySelectorAll('nav button'))b.dataset.p===p?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');if(p!=='cam')stop();({check:drawCheck,log:drawLog,stat:drawStat})[p]?.();scrollTo(0,0)}
document.querySelector('nav').onclick=e=>e.target.dataset.p&&go(e.target.dataset.p);

/* 그리기 */
function paint(cv,src,boxes){const[W,H]=E.dim(src);if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H}const g=cv.getContext('2d');g.drawImage(src,0,0,W,H);const u=Math.max(W,H)/640;g.lineWidth=3*u;g.font=`700 ${15*u}px -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif`;g.textBaseline='middle';
 for(const d of boxes){const[x,y,X,Y]=d.b,w=g.measureText(d.t).width+12*u,h=22*u;g.strokeStyle=g.fillStyle=d.col;g.setLineDash(d.dash?[8*u,6*u]:[]);g.strokeRect(x,y,X-x,Y-y);const lx=Math.max(0,Math.min(x,W-w)),ly=y>h?y-h:Math.max(0,y);g.fillRect(lx,ly,w,h);g.fillStyle=d.col===COL.bad?'#fff':'#111';g.fillText(d.t,lx+6*u,ly+h/2)}g.setLineDash([])}
const boxes=D=>[...D].sort((a,b)=>(a.k!=='ok')-(b.k!=='ok')).map(d=>({b:d.b,t:`${d.t} ${pct(d.p)}`,col:COL[d.k]}));
function grab(src){const c=document.createElement('canvas');[c.width,c.height]=E.dim(src);c.getContext('2d').drawImage(src,0,0);return c}

/* 판독 결과 표시 */
const T=()=>pref.conf/100;
const score=(c)=>RULE[c]?+cur.A.some(a=>a[2]===c):cur.M[c]||0;
const seen=c=>RULE[c]?score(c)===1:cur.R.some(r=>r.c===c&&r.p>=T());
function render(stable){const{D,A}=cur;paint($('out'),cur.raw,boxes(D));$('out').hidden=false;$('hello').hidden=true;
 const S=stable||A,a=S.find(x=>x[0]==='bad')||S[0];$('alert').hidden=!a;if(a){$('alert').className=a[0];const t=(a[0]==='bad'?'위험: ':'확인: ')+a[1]+(S.length>1?` 외 ${S.length-1}건`:'');if($('alert').textContent!==t)$('alert').textContent=t}
 $('cnt').textContent=D.length?`${D.length}개`:'';$('list').replaceChildren(...A.map(x=>el('li',{},el('b',{textContent:x[1],style:'color:'+COL[x[0]]}),el('span',{textContent:x[0]==='bad'?'위험':'확인'}))),...D.filter(d=>d.k==='ok').map(d=>el('li',{},el('b',{textContent:d.t}),el('span',{textContent:pct(d.p)}))),...(A.length||D.length?[]:[el('li',{},el('span',{textContent:'찾은 것이 없습니다.'}))]));
 $('rec').disabled=false;if(target)drawTarget()}
function drawTarget(){const s=$('ts'),on=cur&&seen(target),p=cur?score(target):0;
 $('tn').textContent=NAME[target];$('tl').style.left=T()*100+'%';$('tl').hidden=!!RULE[target];$('tm').style.width=p*100+'%';
 s.textContent=!cur?'카메라로 비추거나 사진을 고르세요':on?`감지됨${RULE[target]?'':' '+pct(p)}`:'감지 안 됨';s.className='st '+(cur?on?'on':'off':'');
 const h=win.length;$('ti').textContent=!cur?'':(RULE[target]?'':`점수 ${pct(p)}, 기준 ${pref.conf}%. `)+(h>1?`최근 ${h}장 중 ${win.filter(Boolean).length}장에서 감지`:'');
 $('tw').textContent=RULE[target]?.tip||(WEAK[target]?'알려진 약점: '+WEAK[target]:'');$('tyes').disabled=$('tno').disabled=!cur}
function setTarget(c){target=c;win=[];cur=null;$('target').hidden=!c;$('rec').hidden=!!c;$('out').hidden=true;$('hello').hidden=false;$('alert').hidden=true;$('list').replaceChildren();$('rec').disabled=true;if(c){go('cam');drawTarget()}}
$('tx').onclick=()=>{setTarget(null);go('check')};

async function analyze(src,size,kind){const t=performance.now(),{R,M:m}=await E.infer(src,size),ms=performance.now()-t;cur={raw:src,R,M:m,size,ms,kind,...E.judge(R,T())};if(target){win.push(seen(target));if(win.length>30)win.shift()}return cur}
async function loop(id){while(id===run&&stream){if(video.readyState>=2&&!busy){busy=true;try{await analyze(grab(video),+pref.size,'live');if(id!==run)break;
    hist.push(cur.A.map(a=>a[1]));if(hist.length>3)hist.shift();const S=cur.A.filter(a=>hist.filter(h=>h.includes(a[1])).length>=2);render(S);$('perf').textContent=`${E.ep} 판독, 한 장에 ${(cur.ms/1000).toFixed(2)}초 (초당 ${(1000/cur.ms).toFixed(1)}장), 모델만 ${Math.round(E.inner)}ms`;
    const now=Date.now(),b=S.find(a=>a[0]==='bad'&&!(now-autoAt[a[1]]<1e4));if(pref.auto&&!target&&b){autoAt[b[1]]=now;await save({auto:true});toast('자동 기록: '+b[1])}}
   catch(e){toast('판독 오류: '+e.message);stop()}finally{busy=false}}await new Promise(r=>setTimeout(r,E.ep==='웹 CPU'?300:E.mode==='web'?30:0))}}
function stop(){run++;stream?.getTracks().forEach(t=>t.stop());stream=null;$('live').hidden=true;$('cam').textContent='카메라 시작'}
$('cam').onclick=async()=>{if(stream)return stop();try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});video.srcObject=stream;await video.play();hist=[];win=[];$('live').hidden=false;$('cam').textContent='카메라 멈춤';loop(++run)}catch(e){stop();toast(e.name==='NotFoundError'?'카메라를 찾지 못했습니다.':'설정 > 안전판독에서 카메라를 허용해 주세요.')}};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;stop();toast('사진을 판독하고 있습니다.');while(busy)await new Promise(r=>setTimeout(r,50));busy=true;const url=URL.createObjectURL(f);
 try{const im=new Image;im.src=url;await im.decode();const s=Math.min(1,1920/Math.max(im.naturalWidth,im.naturalHeight)),c=el('canvas',{width:Math.round(im.naturalWidth*s),height:Math.round(im.naturalHeight*s)});c.getContext('2d').drawImage(im,0,0,c.width,c.height);win=[];await analyze(c,960,'photo');render();$('perf').textContent=`${E.ep} 판독, 입력 960, ${(cur.ms/1000).toFixed(1)}초`}catch(x){toast('사진을 판독하지 못했습니다: '+x.message)}finally{URL.revokeObjectURL(url);busy=false}};
$('conf').value=pref.conf;$('size').value=pref.size;$('auto').checked=pref.auto;$('cv').textContent=pref.conf+'%';
$('conf').oninput=()=>{pref.conf=+$('conf').value;$('cv').textContent=pref.conf+'%';keep();if(cur){Object.assign(cur,E.judge(cur.R,T()));render()}};$('size').onchange=()=>{pref.size=$('size').value;keep()};$('auto').onchange=()=>{pref.auto=$('auto').checked;keep()};

/* 판독 방식과 속도 비교 */
$('mode').value=pref.mode;$('mode').disabled=!E.hasNative;if(!E.hasNative)$('mode').value='web';$('bench').hidden=!E.hasNative;
const engineText=()=>E.mode==='web'?E.ep==='웹 GPU'?'웹 방식으로 GPU를 씁니다. Core ML보다 느릴 수 있습니다.':'하드웨어 가속 없이 CPU로 판독해 느립니다.':`하드웨어 가속 사용 중: ${E.ep} 연산`;
$('mode').onchange=async()=>{stop();$('mode').disabled=$('cam').disabled=true;toast('판독 방식을 바꾸고 있습니다.');while(busy)await new Promise(r=>setTimeout(r,30));busy=true;try{await E.setMode($('mode').value);pref.mode=E.mode;$('mode').value=E.mode;keep();$('perf').textContent=engineText()}catch(e){toast('바꾸지 못했습니다: '+e.message)}finally{busy=false;$('mode').disabled=$('cam').disabled=false}};
$('bench').onclick=async()=>{stop();while(busy)await new Promise(r=>setTimeout(r,30));busy=true;$('bench').disabled=$('cam').disabled=true;const rows=[];
 try{for(const size of[640,960])for(const[u,t]of[['ane','Neural Engine'],['gpu','GPU'],['cpu','CPU']]){$('bo').textContent=`재는 중: ${t} ${size}`;try{const r=await E.benchmark(size,u);rows.push([`${t} ${size}`,r.ms.toFixed(1)+'ms',r.who])}catch(e){rows.push([`${t} ${size}`,'실패',e.message])}}
  $('bo').replaceChildren(tbl(['방식','한 장','주로 맡은 칩'],rows),el('p',{className:'note',textContent:'모델 계산만 잰 30번의 중간값입니다. 카메라와 화면 표시 시간은 빠져 있습니다.'}))}finally{busy=false;$('bench').disabled=$('cam').disabled=false}};

/* 기록 */
const jpg=c=>new Promise((r,j)=>c.toBlob(b=>b?b.arrayBuffer().then(r,j):j(Error('사진을 만들지 못했습니다')),'image/jpeg',.88));
async function save(x={}){const c=cur,[w,h]=E.dim(c.raw),t=Date.now();let id=t;while(recs.some(r=>r.id===id))id++;
 const r={id,t,kind:c.kind,ep:E.ep,size:c.size,ms:Math.round(c.ms),conf:T(),w,h,alerts:c.A.map(a=>a[1]),dets:c.R.map(d=>({c:d.c,p:+d.p.toFixed(4),b:d.b.map(Math.round)})),missed:[],cond:[],note:'',done:false,img:await jpg(c.raw),...x};
 try{await DB.put(r)}catch(e){toast('저장하지 못했습니다: '+e.message);throw e}recs.push(r);return r}
$('rec').onclick=async()=>{stop();while(busy)await new Promise(r=>setTimeout(r,30));if(!cur)return;try{review(await save())}catch{}};
async function verdict(present){const s=seen(target),o=present?s?'hit':'miss':s?'false':'none',p=score(target);$('tyes').disabled=$('tno').disabled=true;
 try{await save({target,outcome:o,score:p,done:true});toast({hit:'맞음: 잘 감지했습니다',miss:'놓침으로 기록했습니다',false:'오판으로 기록했습니다',none:'맞음: 없을 때 감지하지 않았습니다'}[o])}catch{}$('tyes').disabled=$('tno').disabled=false}
$('tyes').onclick=()=>verdict(true);$('tno').onclick=()=>verdict(false);

/* 점검표 */
let flt='전체';const FL=['전체','시험 안 함','문제 있음','문제 없음'];
function drawCheck(){const S=M.tally(recs),none={};for(const r of recs)if(r.outcome==='none')none[r.target]=(none[r.target]||0)+1;
 const state=c=>{const s=S[c]||{tp:0,fp:0,fn:0};return s.fp+s.fn?'문제 있음':s.tp||none[c]?'문제 없음':'시험 안 함'},all=GROUPS.flatMap(g=>g[1]),n=all.filter(c=>state(c)!=='시험 안 함').length;
 $('cs').textContent=`판독할 수 있는 객체 ${N.length}종과 경고 규칙 ${Object.keys(RULE).length}개. 지금까지 ${n}개를 시험했습니다.`;
 $('flt').replaceChildren(...FL.map(f=>{const b=el('button',{textContent:f,onclick:()=>{flt=f;drawCheck()}});b.setAttribute('aria-pressed',f===flt);return b}));
 const q=$('q').value.trim();$('groups').replaceChildren(...GROUPS.flatMap(([g,cs])=>{const v=cs.filter(c=>(flt==='전체'||state(c)===flt)&&(!q||(NAME[c]+c).includes(q)));return v.length?[el('h2',{textContent:`${g} (${v.length})`}),el('ul',{className:'list'},...v.map(c=>{const s=S[c]||{tp:0,fp:0,fn:0},st=state(c);
  return el('li',{},el('div',{className:'l'},el('b',{textContent:NAME[c]}),el('span',{textContent:st==='시험 안 함'?(WEAK[c]?'시험 안 함, 알려진 약점 있음':st):`감지 ${s.tp}, 놓침 ${s.fn}, 오판 ${s.fp}`+(none[c]?`, 없을 때 정상 ${none[c]}`:''),style:'color:'+({'문제 있음':'var(--amber)','문제 없음':'var(--good)'}[st]||'var(--mute)')})),el('button',{textContent:'시험',onclick:()=>setTarget(c)}))}))]:[]}));
 if(!$('groups').children.length)$('groups').append(el('p',{className:'note',textContent:'해당하는 항목이 없습니다.'}));$('un').textContent=UNTRAINED.join(', ')+'는 학습하지 않아 감지하지 못합니다.'}
$('q').oninput=drawCheck;

/* 기록 목록 */
let lf='전체',lim=40,urls=[];const LF={'전체':()=>1,'평가 안 함':r=>!r.done,'틀린 것':r=>['miss','false'].includes(r.outcome)||r.dets.some(d=>d.v==='wrong')||r.missed.length>0,'자동 기록':r=>r.auto};
const when=t=>new Date(t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});
const OUT={hit:'감지함',miss:'놓침',false:'오판 (없는데 감지)',none:'없을 때 감지 안 함'};
function desc(r){if(r.target)return`${NAME[r.target]}: ${OUT[r.outcome]}`;const d=r.dets.filter(d=>d.p>=r.conf);return r.done?`맞음 ${d.filter(x=>x.v==='ok').length}, 틀림 ${d.filter(x=>x.v==='wrong').length}, 놓침 ${r.missed.length}`:`${r.auto?'자동 기록, ':''}평가 안 함 (${d.length}개 찾음)`}
function drawLog(){urls.forEach(URL.revokeObjectURL);urls=[];const v=recs.filter(LF[lf]).sort((a,b)=>b.id-a.id),mb=recs.reduce((a,r)=>a+r.img.byteLength,0)/1e6;
 $('ls').textContent=recs.length?`${recs.length}건, 사진 ${mb.toFixed(1)}MB. 평가하지 않은 기록 ${recs.filter(r=>!r.done).length}건은 성적에 들어가지 않습니다.`:'아직 기록이 없습니다. 판독 화면에서 장면을 기록하거나 점검표에서 시험해 보세요.';$('exp').disabled=$('wipe').disabled=!recs.length;
 $('lf').replaceChildren(...Object.keys(LF).map(f=>{const b=el('button',{textContent:f,onclick:()=>{lf=f;lim=40;drawLog()}});b.setAttribute('aria-pressed',f===lf);return b}));
 $('recs').replaceChildren(...v.slice(0,lim).map(r=>{const u=URL.createObjectURL(new Blob([r.img],{type:'image/jpeg'}));urls.push(u);return el('li',{},el('img',{className:'thumb',src:u,alt:'',loading:'lazy'}),el('div',{className:'l'},el('b',{textContent:desc(r)}),el('span',{textContent:when(r.t)})),el('button',{textContent:'열기',onclick:()=>review(r)}))}));$('more').hidden=v.length<=lim}
$('more').onclick=()=>{lim+=40;drawLog()};
$('wipe').onclick=async()=>{if(await ask(`기록 ${recs.length}건을 모두 삭제할까요? 되돌릴 수 없습니다.`)){await DB.clear();recs=[];drawLog()}};

/* 장면 평가 */
let rv=null,img=null,drawing=false,drag=null;
const shown=r=>r.dets.filter(d=>d.p>=r.conf);
function rvPaint(extra){const b=rv.target?[...rv.dets].filter(d=>d.p>=rv.conf).map(d=>({b:d.b,t:`${NAME[d.c]} ${pct(d.p)}`,col:d.c===rv.target?COL.warn:COL.ok})):shown(rv).map((d,i)=>({b:d.b,t:`${i+1}. ${NAME[d.c]} ${pct(d.p)}`,col:d.v==='ok'?'#3ddc97':d.v==='wrong'?COL.bad:BAD[d.c]?COL.warn:COL.ok}));
 paint($('shot'),img,[...b,...rv.missed.filter(m=>m.b).map(m=>({b:m.b,t:'놓침: '+NAME[m.c],col:COL.warn,dash:true})),...(extra?[extra]:[])])}
async function review(r){rv=r;drawing=false;const u=URL.createObjectURL(new Blob([r.img],{type:'image/jpeg'}));img=new Image;img.src=u;await img.decode();URL.revokeObjectURL(u);img=grab(Object.assign(img,{width:img.naturalWidth,height:img.naturalHeight}));$('dr').showModal();$('dr').scrollTop=0;rvDraw()}
const upd=()=>DB.put(rv).catch(e=>toast('저장하지 못했습니다: '+e.message));
function rvDraw(){rvPaint();$('dt').textContent=when(rv.t);$('dm').textContent=`${rv.kind==='live'?'카메라':'사진'}, ${rv.ep}, 입력 ${rv.size}, ${(rv.ms/1000).toFixed(2)}초, 기준 ${pct(rv.conf)}`+(rv.target?`. 항목 시험: ${desc(rv)}`:'');const t=!!rv.target;for(const i of['allok','draw','addno','done'])$(i).hidden=t;
 $('draw').setAttribute('aria-pressed',drawing);$('shot').style.touchAction=drawing?'none':'auto';$('draw').textContent=drawing?'사진 위를 끌어 표시하세요':'네모로 표시하기';
 const S=shown(rv);$('dl').replaceChildren(...(S.length?S.map((d,i)=>{const mk=(v,t)=>{const b=el('button',{textContent:t,disabled:!!rv.target,onclick:async()=>{if(v==='wrong'){const x=await pick('실제로는 무엇인가요?',true);if(x===undefined)return;d.v='wrong';d.real=x||undefined}else{d.v='ok';delete d.real}rv.done=false;upd();rvDraw()}});b.dataset.v=v;b.setAttribute('aria-pressed',d.v===v);return b};
  return el('li',{},el('div',{className:'l'},el('b',{textContent:`${i+1}. ${NAME[d.c]}`}),el('span',{textContent:pct(d.p)+(d.v==='wrong'?d.real?`, 실제: ${NAME[d.real]}`:', 아무것도 아님':'')})),...(t?[]:[mk('ok','맞음'),mk('wrong','틀림')]))}):[el('li',{},el('span',{textContent:'찾은 것이 없습니다.'}))]));$('allok').hidden=t||!S.length;
 $('ml').replaceChildren(...rv.missed.map((m,i)=>el('li',{},el('div',{className:'l'},el('b',{textContent:NAME[m.c]}),el('span',{textContent:m.b?'위치 표시함':'위치 없음'})),el('button',{textContent:'빼기',onclick:()=>{rv.missed.splice(i,1);rv.done=false;upd();rvDraw()}}))));
 $('dc').replaceChildren(...COND.map(c=>{const b=el('button',{textContent:c,onclick:()=>{rv.cond=rv.cond.includes(c)?rv.cond.filter(x=>x!==c):[...rv.cond,c];upd();rvDraw()}});b.setAttribute('aria-pressed',rv.cond.includes(c));return b}));
 if(document.activeElement!==$('note'))$('note').value=rv.note;$('done').textContent=rv.done?'평가 완료됨':'평가 완료'}
$('note').onchange=()=>{rv.note=$('note').value;upd()};
$('allok').onclick=()=>{for(const d of shown(rv)){d.v='ok';delete d.real}rv.done=false;upd();rvDraw()};
$('done').onclick=()=>{const n=shown(rv).filter(d=>!d.v).length;if(n)return toast(`아직 표시하지 않은 것이 ${n}개 있습니다.`);rv.done=true;upd();toast('성적에 반영했습니다.');$('dr').close()};
$('dx').onclick=()=>$('dr').close();$('dr').onclose=()=>{$('p-log').hidden||drawLog();$('p-stat').hidden||drawStat()};
$('dd').onclick=async()=>{if(await ask('이 기록을 삭제할까요?')){await DB.del(rv.id);recs=recs.filter(r=>r!==rv);$('dr').close()}};
$('draw').onclick=()=>{drawing=!drawing;rvDraw();if(drawing)$('dr').scrollTop=0};
const miss=async b=>{const c=await pick('무엇을 놓쳤나요?');if(c){rv.missed.push(b?{c,b}:{c});rv.done=false;upd()}drawing=false;rvDraw()};$('addno').onclick=()=>miss();
const pt=e=>{const q=$('shot').getBoundingClientRect(),f=(v,m)=>Math.round(Math.max(0,Math.min(1,v))*m);return[f((e.clientX-q.left)/q.width,rv.w),f((e.clientY-q.top)/q.height,rv.h)]},box=(a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
$('shot').onpointerdown=e=>{if(!drawing)return;$('shot').setPointerCapture(e.pointerId);drag=pt(e)};$('shot').onpointermove=e=>{if(drag)rvPaint({b:box(drag,pt(e)),t:'놓친 것',col:COL.warn,dash:true})};
$('shot').onpointerup=e=>{if(!drag)return;const b=box(drag,pt(e));drag=null;if(b[2]-b[0]<12||b[3]-b[1]<12){rvPaint();return toast('조금 더 크게 끌어 주세요.')}miss(b)};$('shot').onpointercancel=()=>{drag=null;rvPaint()};
// 고른 코드. 'none' 허용이면 null, 취소는 undefined
function pick(title,none){return new Promise(r=>{let out;const q=$('pq');q.value='';const list=()=>{const v=N.filter(n=>!q.value.trim()||n[1].includes(q.value.trim()));$('pl').replaceChildren(el('li',{},el('b',{textContent:title})),...(none?[el('li',{},el('div',{className:'l'},el('b',{textContent:'아무것도 아님 / 목록에 없음'})),el('button',{textContent:'선택',onclick:()=>{out=null;$('pk').close()}}))]:[]),...v.map(n=>el('li',{},el('div',{className:'l'},el('b',{textContent:n[1]})),el('button',{textContent:'선택',onclick:()=>{out=n[0];$('pk').close()}}))))};q.oninput=list;list();$('px').onclick=()=>$('pk').close();$('pk').onclose=()=>r(out);$('pk').showModal()})}
const nameOf=r=>{const d=new Date(r.t),z=(n,l=2)=>String(n).padStart(l,'0');return`${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}_${z(r.id%1000,3)}`};
const shareIt=async(n,b)=>{try{await DB.share(n,b)}catch(e){/cancel/i.test(e.message)||toast('내보내지 못했습니다: '+e.message)}};
$('sh1').onclick=async()=>{rvPaint();shareIt(nameOf(rv)+'_marked.jpg',new Blob([await jpg($('shot'))],{type:'image/jpeg'}))};$('sh2').onclick=()=>shareIt(nameOf(rv)+'.jpg',new Blob([rv.img],{type:'image/jpeg'}));

/* 성적 */
function classRows(){return Object.entries(M.tally(recs)).map(([c,s])=>[c,s,M.rate(s)]).filter(([,s])=>s.tp+s.fp+s.fn).sort((a,b)=>(a[2].r??1)+(a[2].p??1)-(b[2].r??1)-(b[2].p??1))}
function tbl(head,rows){return el('table',{},el('thead',{},el('tr',{},...head.map(h=>el('th',{textContent:h})))),el('tbody',{},...rows.map(r=>el('tr',{},...r.map(v=>el('td',{textContent:v}))))))}
function drawStat(){const d=recs.filter(r=>r.done),s=M.sum(M.tally(recs)),q=M.rate(s),b=$('stat');b.replaceChildren(el('h1',{textContent:'성적'}));
 if(!d.length)return b.append(el('p',{textContent:'아직 평가한 기록이 없습니다.'}),el('p',{className:'note',textContent:'장면을 기록해 맞음·틀림을 표시하거나, 점검표에서 항목을 시험하면 여기에 성적이 나옵니다.'}));
 const k=(v,t)=>el('div',{},el('strong',{textContent:v}),el('span',{textContent:t})),sw=M.swaps(recs,OPP,BAD),live=recs.filter(r=>r.kind==='live').map(r=>r.ms).sort((a,b)=>a-b);
 b.append(el('p',{textContent:`평가한 기록 ${d.length}건 기준입니다.`}),el('div',{className:'kpi'},k(pct(q.p),'정밀도'),k(pct(q.r),'재현율'),k(String(s.tp+s.fn),'실제 물체 수'),k(String(s.fn),'놓침'),k(String(s.fp),'오판'),k(live.length?(live[live.length>>1]/1000).toFixed(2)+'초':'–','실시간 한 장')),
 el('p',{className:'note',textContent:'정밀도는 찾았다고 한 것 중 맞은 비율, 재현율은 실제로 있는 것 중 찾은 비율입니다. 항목마다 10번 이상 시험해야 믿을 만합니다.'}),
 el('h2',{textContent:'정상·불량을 바꿔 판정'}),tbl(['구분','횟수'],[['불량을 정상으로 (더 위험)',sw.missedBad],['정상을 불량으로',sw.falseAlarm]]),
 el('h2',{textContent:'항목별 (낮은 순)'}),tbl(['항목','감지','놓침','오판','정밀도','재현율'],classRows().map(([c,s,r])=>[NAME[c]+(s.tp+s.fn+s.fp<10?' *':''),s.tp,s.fn,s.fp,pct(r.p),pct(r.r)])),el('p',{className:'note',textContent:'* 10번 미만이라 참고만 하세요.'}));
 const cs=M.byCond(recs,COND);if(cs.length)b.append(el('h2',{textContent:'촬영 조건별'}),tbl(['조건','물체','정밀도','재현율'],cs.map(([c,s])=>{const r=M.rate(s);return[c,r.n,pct(r.p),pct(r.r)]})));
 const th=[];for(let t=20;t<=90;t+=10){const S=M.sum(M.tally(recs,t/100)),r=M.rate(S);if(S.tp+S.fp+S.fn)th.push([t+'%',r.n,pct(r.p),pct(r.r)])}
 if(th.length)b.append(el('h2',{textContent:'표시 기준을 바꾸면'}),tbl(['기준','물체','정밀도','재현율'],th),el('p',{className:'note',textContent:'기록할 때의 기준보다 낮은 값은 계산하지 않아, 줄마다 대상 기록 수가 다를 수 있습니다.'}));
 b.append(el('button',{className:'main',textContent:'성적표 내보내기 (CSV)',style:'width:100%;margin-top:16px',onclick:()=>shareIt('성적표.csv',new Blob([sumCsv()],{type:'text/csv'}))}))}
const sumCsv=()=>M.csv([['코드','항목','감지','놓침','오판','정밀도','재현율'],...classRows().map(([c,s,r])=>[c,NAME[c],s.tp,s.fn,s.fp,r.p?.toFixed(4),r.r?.toFixed(4)])]);
$('exp').onclick=async()=>{$('exp').disabled=true;toast('묶고 있습니다.');try{const F=[],rows=[['파일','시각','입력','방식','입력크기','초','기준','항목시험','결과','코드','이름','점수','판정','실제','x1','y1','x2','y2','촬영조건','메모']];let lab=0;
 for(const r of[...recs].sort((a,b)=>a.id-b.id)){const n=nameOf(r);F.push([`images/${n}.jpg`,new Uint8Array(r.img)]);const y=M.yolo(r,IDS);if(y!=null){F.push([`labels/${n}.txt`,y]);lab++}
  const base=[n+'.jpg',new Date(r.t).toISOString(),r.kind,r.ep,r.size,(r.ms/1000).toFixed(3),r.conf,r.target?NAME[r.target]:'',r.target?OUT[r.outcome]:r.done?'평가 완료':'평가 안 함'],end=[r.cond.join(' '),r.note];
  const ds=[...shown(r).map(d=>[d.c,NAME[d.c],d.p,{ok:'맞음',wrong:'틀림'}[d.v]||'',d.real?NAME[d.real]:'',...d.b]),...r.missed.map(m=>[m.c,NAME[m.c],'','놓침','',...(m.b||['','','',''])])];for(const x of ds.length?ds:[Array(9).fill('')])rows.push([...base,...x,...end])}
 F.push(['records.csv',M.csv(rows)],['summary.csv',sumCsv()],['classes.txt',N.map(n=>n[0]).join('\n')+'\n'],['records.json',JSON.stringify(recs.map(({img,...r})=>({...r,file:nameOf(r)+'.jpg'})))],['README.txt',`기록 ${recs.length}건, 학습용 라벨 ${lab}건.\nlabels 폴더에는 모든 물체를 평가하고 놓친 것의 위치까지 표시한 장면만 들어 있습니다.\n`]);
 await shareIt(`safety_records_${nameOf({t:Date.now(),id:0}).slice(0,15)}.zip`,DB.zip(F))}catch(e){toast('내보내지 못했습니다: '+e.message)}finally{$('exp').disabled=false}};

/* 시작 */
go('cam');DB.all().then(r=>recs=r).catch(e=>toast('기록을 불러오지 못했습니다: '+e.message));
E.setMode(E.hasNative?pref.mode:'web',v=>{$('bar').value=v}).then(()=>{console.info('SAFETY_READY '+E.mode+' '+E.ep);$('mode').value=E.mode;ready=true;$('st').textContent='준비됐습니다.';$('bar').hidden=true;$('cam').disabled=false;$('pick').classList.remove('off');$('perf').textContent=engineText()}).catch(e=>{console.error('SAFETY_FAILED '+e.message);$('st').textContent='시작하지 못했습니다: '+e.message+' 앱을 완전히 닫았다가 다시 열어 주세요.';$('bar').hidden=true});
