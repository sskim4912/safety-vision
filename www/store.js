// 기록 보관(IndexedDB), ZIP 만들기, 아이폰 공유
import{Capacitor,registerPlugin}from'./capacitor-core.js';
const Files=registerPlugin('Filesystem'),Share=registerPlugin('Share');
const open=()=>new Promise((r,j)=>{const q=indexedDB.open('safety-records',1);q.onupgradeneeded=()=>q.result.createObjectStore('rec',{keyPath:'id'});q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
let db;const run=async(mode,f)=>{db??=await open();return new Promise((r,j)=>{const t=db.transaction('rec',mode),q=f(t.objectStore('rec'));t.oncomplete=()=>r(q.result);t.onerror=t.onabort=()=>j(t.error||q.error)})};
// 사진은 ArrayBuffer로 둔다 (WebKit에서 Blob 보관이 불안정한 경우가 있다)
export const put=r=>run('readwrite',s=>s.put(r)),del=id=>run('readwrite',s=>s.delete(id)),all=()=>run('readonly',s=>s.getAll()),clear=()=>run('readwrite',s=>s.clear());
const T=new Uint32Array(256).map((_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^n>>>1:n>>>1;return n>>>0});
const crc=b=>{let c=~0;for(let i=0;i<b.length;i++)c=T[(c^b[i])&255]^c>>>8;return~c>>>0};
// 압축 없이 묶는 ZIP. files: [이름, Uint8Array|문자열][]
export function zip(files){const E=new TextEncoder,out=[],cd=[];let off=0;const d=new Date(),dt=(d.getFullYear()-1980)<<25|(d.getMonth()+1)<<21|d.getDate()<<16|d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1;
 for(const[name,v]of files){const n=E.encode(name),b=typeof v==='string'?E.encode(v):v,c=crc(b),h=new DataView(new ArrayBuffer(30)),g=new DataView(new ArrayBuffer(46));
  h.setUint32(0,0x04034b50,1);h.setUint16(4,20,1);h.setUint16(6,0x800,1);h.setUint32(10,dt,1);h.setUint32(14,c,1);h.setUint32(18,b.length,1);h.setUint32(22,b.length,1);h.setUint16(26,n.length,1);
  g.setUint32(0,0x02014b50,1);g.setUint16(4,20,1);g.setUint16(6,20,1);g.setUint16(8,0x800,1);g.setUint32(12,dt,1);g.setUint32(16,c,1);g.setUint32(20,b.length,1);g.setUint32(24,b.length,1);g.setUint16(28,n.length,1);g.setUint32(42,off,1);
  out.push(h,n,b);cd.push(g,n);off+=30+n.length+b.length}
 const size=cd.reduce((a,x)=>a+x.byteLength,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,1);e.setUint16(8,files.length,1);e.setUint16(10,files.length,1);e.setUint32(12,size,1);e.setUint32(16,off,1);
 return new Blob([...out,...cd,e],{type:'application/zip'})}
const b64=b=>new Promise((r,j)=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.onerror=()=>j(f.error);f.readAsDataURL(b)});
export async function share(name,blob){
 if(!Capacitor.isNativePlatform()){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9e3);return}
 const P={path:name,directory:'CACHE'},S=3<<20;await Files.writeFile({...P,data:await b64(blob.slice(0,S))});
 for(let i=S;i<blob.size;i+=S)await Files.appendFile({...P,data:await b64(blob.slice(i,i+S))});
 const{uri}=await Files.getUri(P);try{await Share.share({files:[uri]})}finally{Files.deleteFile(P).catch(()=>{})}}
