// 기록으로 성적을 계산한다. 화면과 무관한 순수 함수만 둔다.
// 기록: {done, conf, target, outcome, dets:[{c,p,v:'ok'|'wrong'|undefined,real}], missed:[{c,b}], cond:[]}
const Z=()=>({tp:0,fp:0,fn:0});
export function tally(recs,T){
 const S={},at=c=>S[c]??=Z();
 for(const r of recs){if(!r.done||(T!=null&&T<r.conf-1e-9))continue;const th=T??r.conf;
  if(r.target){const c=r.target,p=r.outcome==='hit'||r.outcome==='false'?(r.score??1):0;
   if(r.outcome==='hit')p>=th?at(c).tp++:at(c).fn++;else if(r.outcome==='miss')at(c).fn++;else if(r.outcome==='false'&&p>=th)at(c).fp++;else if(r.outcome==='none')at(c);continue}
  for(const d of r.dets){if(d.v==='ok')d.p>=th?at(d.c).tp++:at(d.c).fn++;else if(d.v==='wrong'){if(d.p>=th)at(d.c).fp++;if(d.real)at(d.real).fn++}}
  for(const m of r.missed||[])at(m.c).fn++}
 return S}
export const rate=s=>({n:s.tp+s.fn,p:s.tp+s.fp?s.tp/(s.tp+s.fp):null,r:s.tp+s.fn?s.tp/(s.tp+s.fn):null});
export const sum=S=>Object.values(S).reduce((a,s)=>({tp:a.tp+s.tp,fp:a.fp+s.fp,fn:a.fn+s.fn}),Z());
export function byCond(recs,conds){return conds.map(c=>[c,sum(tally(recs.filter(r=>r.cond?.includes(c))))]).filter(([,s])=>s.tp+s.fp+s.fn)}
// 정상을 불량으로, 불량을 정상으로 바꿔 판정한 횟수
export function swaps(recs,OPP,BAD){const o={falseAlarm:0,missedBad:0};for(const r of recs)if(r.done&&!r.target)for(const d of r.dets)if(d.v==='wrong'&&d.real&&OPP[d.c]===d.real)BAD[d.c]?o.falseAlarm++:o.missedBad++;return o}
// 2차 학습용 YOLO 라벨. 위치를 모르는 누락이 있으면 불완전하므로 null
export function yolo(r,ids){
 if(!r.done||r.target||r.dets.some(d=>d.p>=r.conf&&!d.v)||(r.missed||[]).some(m=>!m.b))return null;
 const L=[];for(const d of r.dets){if(d.p<r.conf)continue;const c=d.v==='ok'?d.c:d.real;if(c)L.push([c,d.b])}for(const m of r.missed||[])L.push([m.c,m.b]);
 return L.map(([c,b])=>[ids[c],(b[0]+b[2])/2/r.w,(b[1]+b[3])/2/r.h,(b[2]-b[0])/r.w,(b[3]-b[1])/r.h].map((v,i)=>i?v.toFixed(6):v).join(' ')).join('\n')+(L.length?'\n':'')}
export const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{let s=String(v??'');if(/^[=+\-@]/.test(s)&&isNaN(s))s="'"+s;return/[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}).join(',')).join('\r\n')+'\r\n';
