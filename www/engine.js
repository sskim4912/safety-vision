// 모델 불러오기와 판독
import{N,BAD,OPP,RULE,NAME}from'./classes.js';
import{Capacitor,registerPlugin}from'./capacitor-core.js';
const Det=registerPlugin('Detector');export const hasNative=Capacitor.isNativePlatform()&&Capacitor.isPluginAvailable('Detector');
const TOTAL=40949306;
// 판독 방식. auto·ane·gpu는 Core ML, web은 웹뷰 안의 ONNX Runtime
export let ep='',mode='web',ops={},inner=0;let ort,sess,webEp='';const ready=new Set,UNIT={auto:'all',ane:'ane',gpu:'gpu',cpu:'cpu'};
const pre=document.createElement('canvas'),pc=pre.getContext('2d',{willReadFrequently:true});
export const dim=s=>[s.videoWidth||s.width,s.videoHeight||s.height];
export const iou=(a,b)=>{const x=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0])),y=Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1])),i=x*y;return i/((a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-i+1e-9)};
const label=o=>{const t=o.ane+o.gpu+o.cpu;if(!t)return'Core ML';const[k,n]=Object.entries(o).sort((a,b)=>b[1]-a[1])[0];return({ane:'Neural Engine',gpu:'GPU (Core ML)',cpu:'CPU (Core ML)'})[k]+` ${Math.round(n/t*100)}%`};
export async function setMode(m,progress=()=>{}){
 if(m!=='web'&&hasNative)try{const r=await Det.load({size:640,units:UNIT[m]});ready.add(m+640);ops={ane:0,gpu:0,cpu:0,...r.ops};mode=m;ep=label(ops);return}catch(e){console.warn('Core ML 사용 실패: '+e.message)}
 if(!sess)await bootWeb(progress);mode='web';ep=webEp;ops={}}
export async function benchmark(size,units){const r=await Det.benchmark({size,units});return{ms:r.ms,who:label({ane:0,gpu:0,cpu:0,...r.ops})}}
async function bootWeb(progress){
 ort=await import('./ort.webgpu.min.js');ort.env.wasm.numThreads=1;
 ort.env.wasm.wasmPaths={mjs:new URL('./ort-wasm-simd-threaded.asyncify.js',document.baseURI).href,wasm:new URL('./ort-wasm-simd-threaded.asyncify.wasm',document.baseURI).href};
 const buf=new Uint8Array(TOTAL);let n=0;
 for(const f of['model1.bin','model2.bin']){const r=await fetch(f);if(!r.ok)throw Error('모델 불러오기 실패 '+r.status);const b=new Uint8Array(await r.arrayBuffer());buf.set(b,n);n+=b.length;progress(n/TOTAL)}
 if(n!==TOTAL)throw Error('모델 파일이 완전하지 않습니다');
 const blank=document.createElement('canvas');blank.width=640;blank.height=384;
 let gpu=false;try{const a=navigator.gpu&&await navigator.gpu.requestAdapter();gpu=!!a&&a.features.has('shader-f16')}catch{}
 if(gpu)try{sess=await ort.InferenceSession.create(buf,{executionProviders:['webgpu']});await inferWeb(blank,640);webEp='웹 GPU'}catch(e){console.warn('GPU 사용 실패: '+e.message);sess=null}
 if(!sess){sess=await ort.InferenceSession.create(buf,{executionProviders:['wasm']});await inferWeb(blank,640);webEp='웹 CPU'}}
// 반환: R=겹침을 정리한 객체(20% 이상), M=클래스별 최고 점수(기준 미만 포함)
export const infer=(src,size)=>mode==='web'?inferWeb(src,size):inferNative(src,size);
function fit(src,size,iw,ih){const[W,H]=dim(src),s=size/Math.max(W,H),w=Math.round(W*s),h=Math.round(H*s);iw??=Math.ceil(w/32)*32;ih??=Math.ceil(h/32)*32;
 if(pre.width!==iw||pre.height!==ih){pre.width=iw;pre.height=ih}
 pc.fillStyle='rgb(114,114,114)';pc.fillRect(0,0,iw,ih);pc.imageSmoothingQuality='high';pc.drawImage(src,0,0,w,h);return{W,H,s,iw,ih}}
const toBox=(a,b,bw,bh,{s,W,H})=>[Math.max(0,(a-bw/2)/s),Math.max(0,(b-bh/2)/s),Math.min(W,(a+bw/2)/s),Math.min(H,(b+bh/2)/s)];
const nms=B=>{B.sort((a,b)=>b.p-a.p);const R=[];for(const q of B)if(!R.some(r=>r.c===q.c&&iou(r.b,q.b)>.5))R.push(q);return R};
async function inferNative(src,size){const f=fit(src,size,size,size),r=await Det.detect({image:pre.toDataURL('image/jpeg',.95).split(',')[1],size,units:UNIT[mode]});inner=r.ms;
 return{R:nms(r.found.map(([c,p,x,y,w,h])=>({c:N[c][0],p,b:toBox(x,y,w,h,f)}))),M:Object.fromEntries(r.top.map((v,i)=>[N[i][0],v]))}}
async function inferWeb(src,size){
 const f=fit(src,size),{iw,ih}=f,t0=performance.now();
 const d=pc.getImageData(0,0,iw,ih).data,n=iw*ih,x=new Float32Array(n*3);for(let i=0,j=0;i<n;i++,j+=4){x[i]=d[j]/255;x[i+n]=d[j+1]/255;x[i+2*n]=d[j+2]/255}
 const t=new ort.Tensor('float32',x,[1,3,ih,iw]),r=await sess.run({[sess.inputNames[0]]:t}),o=r[sess.outputNames[0]],y=await o.getData(),K=o.dims[2],C=o.dims[1]-4,B=[],M={};
 for(let c=0;c<C;c++){let m=0;const q=(4+c)*K;for(let k=0;k<K;k++)if(y[q+k]>m)m=y[q+k];M[N[c][0]]=m}
 for(let k=0;k<K;k++){let m=.2,ci=-1;for(let c=0;c<C;c++){const v=y[(4+c)*K+k];if(v>m){m=v;ci=c}}
  if(ci>=0){const a=y[k],b=y[K+k],bw=y[2*K+k],bh=y[3*K+k];B.push({c:N[ci][0],p:m,b:toBox(a,b,bw,bh,f)})}}
 t.dispose?.();o.dispose?.();inner=performance.now()-t0;return{R:nms(B),M}}
// 표시할 객체 D와 경고 A
export function judge(R,T){
 const D=[];
 for(const r of R){if(r.p<T)continue;const o=R.find(q=>q.c===OPP[r.c]&&q.p>=.25&&iou(q.b,r.b)>.5);
  if(o&&o.p>r.p&&o.p>=T)continue;const badc=BAD[r.c]?r.c:o?.c;
  D.push({...r,k:o?'warn':BAD[r.c]?'bad':'ok',t:o?NAME[badc]+' 의심':NAME[r.c],why:BAD[badc],unsure:!!o})}
 const A=[];for(const d of D)if(d.k==='bad')A.push(['bad',d.why,d.c]);else if(d.unsure)A.push(['warn',d.why+' 의심, 직접 확인',d.c]);
 for(const[k,r]of Object.entries(RULE))if(D.some(d=>r.when.includes(d.c))&&!R.some(q=>q.c===r.need&&q.p>.3))A.push(['warn',r.text,k]);
 return{D,A:[...new Map(A.map(a=>[a[1],a])).values()]}}
