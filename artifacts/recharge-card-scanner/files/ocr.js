// PaddleOCR (PP-OCRv6 tiny) text-line reader, on the phone. Its files are downloaded once, checked, and kept in IndexedDB.
const ORT='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
const DIR='https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/resolve/main/';

const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('ocr-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=async(mode,f)=>{const d=await db();try{return await new Promise((ok,no)=>{const t=d.transaction('f',mode),q=f(t.objectStore('f'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})}finally{d.close()}};
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');

async function file(url,want){
  let b=await tx('readonly',s=>s.get(url)).catch(()=>null);
  if(b)return b;
  const r=await fetch(url);
  if(!r.ok)throw new Error('download failed ('+r.status+'): '+url.split('/').pop());
  b=await r.arrayBuffer();
  if(want&&await sha(b)!==want)throw new Error('the downloaded file is not the expected one: '+url.split('/').pop());
  await tx('readwrite',s=>s.put(b,url));
  return b;
}

let ready;
export function load(){
  return ready??=(async()=>{
    const [js,wasm,bytes,yml]=await Promise.all([
      file(ORT+'ort.wasm.bundle.min.mjs','51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd'),
      file(ORT+'ort-wasm-simd-threaded.wasm','4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'),
      file(DIR+'inference.onnx','9ef676d6ed3c88256a2d92c640c44f25b0c40947e111b14b8be8f594091563e6'),
      file(DIR+'inference.yml')]);
    const m=await import(URL.createObjectURL(new Blob([js],{type:'text/javascript'}))),ort=m.InferenceSession?m:m.default;
    ort.env.wasm.numThreads=1;ort.env.wasm.wasmBinary=wasm;
    const lines=new TextDecoder().decode(yml).split('\n'),chars=[''];
    for(let k=lines.findIndex(l=>/character_dict:/.test(l))+1;k<lines.length&&/^\s*- /.test(lines[k]);k++){
      let c=lines[k].replace(/^\s*- /,'').replace(/\r$/,'');
      if(/^'.*'$/.test(c))c=c.slice(1,-1).replace(/''/g,"'");else if(/^".*"$/.test(c))c=c.slice(1,-1);
      chars.push(c);
    }
    chars.push(' ');
    const session=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm']});
    return {ort,session,chars,dig:[...'0123456789'].map(s=>chars.indexOf(s))};
  })().catch(e=>{ready=null;throw e});
}

// Photos: PP-OCRv6 tiny detection finds the lines of text, at any angle.
let finder;
const loadFinder=()=>finder??=(async()=>{
  const {ort}=await load();
  const b=await file('https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_det_onnx/resolve/main/inference.onnx','193bab7a04fca699a6c82e6abb5b81bdb28177f0abd4062552b04908dafb19f8');
  return ort.InferenceSession.create(new Uint8Array(b),{executionProviders:['wasm']});
})().catch(e=>{finder=null;throw e});

// The lines in a canvas, looked at with its longer side at `side` pixels: centre, length, height, angle.
async function lines(canvas,side){
  const session=await loadFinder(),{ort}=await load(),w=canvas.width,h=canvas.height,s=Math.min(2,side/Math.max(w,h));
  const W=Math.max(32,Math.round(w*s/32)*32),H=Math.max(32,Math.round(h*s/32)*32),n=W*H;
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});
  g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,W,H);
  const px=g.getImageData(0,0,W,H).data,x=new Float32Array(3*n),mean=[.485,.456,.406],std=[.229,.224,.225];
  for(let i=0;i<n;i++)for(let ch=0;ch<3;ch++)x[ch*n+i]=(px[i*4+2-ch]/255-mean[ch])/std[ch];
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',x,[1,3,H,W])}),d=out[session.outputNames[0]].data;
  const seen=new Uint8Array(n),found=[],kx=w/W,ky=h/H;
  for(let i=0;i<n;i++){
    if(seen[i]||d[i]<=.2)continue;
    const blob=[i];seen[i]=1;let p=0,mx=0,my=0;
    for(let j=0;j<blob.length;j++){
      const q=blob[j],X=q%W,Y=(q-X)/W;p+=d[q];mx+=X;my+=Y;
      for(let v=Math.max(0,Y-1);v<=Math.min(H-1,Y+1);v++)for(let u=Math.max(0,X-1);u<=Math.min(W-1,X+1);u++){const r=v*W+u;if(!seen[r]&&d[r]>.2){seen[r]=1;blob.push(r)}}
    }
    const m=blob.length;if(m<12||p/m<.4)continue;
    mx/=m;my/=m;let xx=0,yy=0,xy=0;
    for(const q of blob){const X=(q%W-mx)*kx,Y=(Math.floor(q/W)-my)*ky;xx+=X*X;yy+=Y*Y;xy+=X*Y}
    const a=Math.atan2(2*xy,xx-yy)/2,co=Math.cos(a),si=Math.sin(a);let l=1e9,r=-1e9,t=1e9,b=-1e9;
    for(const q of blob){const X=(q%W-mx)*kx,Y=(Math.floor(q/W)-my)*ky,U=X*co+Y*si,V=Y*co-X*si;l=Math.min(l,U);r=Math.max(r,U);t=Math.min(t,V);b=Math.max(b,V)}
    const L=r-l+kx,T=b-t+ky,e=L*T*1.4/(2*(L+T)),U=(l+r)/2,V=(t+b)/2; // the model marks the middle of a line: grow it back
    found.push({x:(mx+.5)*kx+U*co-V*si,y:(my+.5)*ky+U*si+V*co,w:L+2*e,h:T+2*e,a});
  }
  return found;
}
// Groups of digits of one code can be found apart: also give what neighbours on one line make together.
function joined(ls){
  const all=[...ls];
  for(const first of ls){
    let a=first;const co=Math.cos(a.a),si=Math.sin(a.a),left=new Set(ls);left.delete(first);
    for(let go=true;go;){
      go=false;
      for(const b of left){
        const dx=b.x-a.x,dy=b.y-a.y,U=dx*co+dy*si,V=dy*co-dx*si,turn=Math.abs(Math.sin(b.a-a.a));
        if(b.h/first.h<.6||b.h/first.h>1.6||Math.abs(V)>first.h*.5||(b.w>b.h*2&&turn>.17)||Math.abs(U)-(a.w+b.w)/2>first.h*1.5)continue;
        const l=Math.min(-a.w/2,U-b.w/2),r=Math.max(a.w/2,U+b.w/2),m=(l+r)/2;
        a={x:a.x+m*co,y:a.y+m*si,w:r-l,h:Math.max(a.h,b.h),a:a.a};left.delete(b);go=true;break;
      }
    }
    if(a!==first&&!all.some(o=>Math.hypot(o.x-a.x,o.y-a.y)<a.h*.5&&Math.abs(o.w-a.w)<a.h))all.push(a);
  }
  return all;
}
// A turned piece of a canvas, upright.
export function piece(canvas,l,w=l.w,h=l.h,min=0){
  const c=document.createElement('canvas'),k=Math.max(min/w,Math.min(1,1600/w));
  c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  const g=c.getContext('2d');g.imageSmoothingQuality='high';
  g.translate(c.width/2,c.height/2);g.scale(k,k);g.rotate(-l.a);g.translate(-l.x,-l.y);g.drawImage(canvas,0,0);return c;
}
// Every long number in a photo, the largest print first: {code, sure, same: how many of 3 readings agree, line}.
// got.box: where the text is, when it's a small part of the photo; given back as box, that part is looked at closer.
// (Closer by cropping: a larger picture for the finder takes more memory than some phones have, and then minutes.)
export async function numbers(canvas,box){
  let found;
  if(box){
    const c=document.createElement('canvas');c.width=Math.round(box.w);c.height=Math.round(box.h);c.getContext('2d').drawImage(canvas,-box.x,-box.y);
    found=(await lines(c,960)).map(l=>({...l,x:l.x+box.x,y:l.y+box.y}));
  }else found=await lines(canvas,960);
  const got=await readAll(canvas,found);
  got.box=box?null:around(canvas,found);
  return got;
}
function around(canvas,ls){
  const w=canvas.width,h=canvas.height;let l=w*.2,r=w*.8,t=h*.2,b=h*.8; // nothing found: the middle
  if(ls.length){
    l=t=1e9;r=b=-1e9;
    for(const o of ls){const co=Math.abs(Math.cos(o.a)),si=Math.abs(Math.sin(o.a)),u=(o.w*co+o.h*si)/2+o.h,v=(o.w*si+o.h*co)/2+o.h;l=Math.min(l,o.x-u);r=Math.max(r,o.x+u);t=Math.min(t,o.y-v);b=Math.max(b,o.y+v)}
    l=Math.max(0,l);t=Math.max(0,t);r=Math.min(w,r);b=Math.min(h,b);
  }
  return Math.max(r-l,b-t)<Math.max(w,h)*.75?{x:Math.round(l),y:Math.round(t),w:Math.max(32,r-l),h:Math.max(32,b-t)}:null;
}
async function readAll(canvas,found){
  const ls=joined(found).filter(l=>l.w>l.h*3).sort((a,b)=>b.w-a.w).slice(0,40),got=[];
  for(const l of ls){
    let best=null;
    for(const line of [l,{...l,a:l.a+Math.PI}]){
      const r=await read(piece(canvas,line));
      if(!best||r.code.replace(/\?/g,'').length*r.sure>best.code.replace(/\?/g,'').length*best.sure||(!best.sure&&r.code.length>best.code.length))best={...r,line};
      if(r.code.length>=12&&r.sure>=.8)break;
    }
    if(best.code.length<10)continue; // a date, a price
    best.same=1;
    for(const z of [.85,1.15])if((await read(piece(canvas,best.line,best.line.w*(z>1?1.03:1),best.line.h*z))).code===best.code)best.same++;
    got.push(best);
  }
  got.sort((a,b)=>b.same-a.same||b.sure-a.sure);
  return got.filter((r,i)=>!got.some((o,j)=>j!==i&&(o.code===r.code?j<i:o.code.includes(r.code)))).sort((a,b)=>b.line.h-a.line.h);
}

// canvas: one line of text. Gives its digits (? for one it can't read) and how sure it is of each.
export async function read(canvas){
  const {ort,session,chars,dig}=await load(),H=48;
  const w=Math.max(16,Math.min(1600,Math.round(canvas.width*H/canvas.height))),W=Math.max(320,Math.ceil(w/8)*8);
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d',{willReadFrequently:true});
  g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,w,H);
  const px=g.getImageData(0,0,W,H).data,n=W*H,x=new Float32Array(3*n);
  for(let y=0;y<H;y++)for(let i=0;i<w;i++){const p=y*W+i;for(let ch=0;ch<3;ch++)x[ch*n+p]=px[p*4+2-ch]/127.5-1}
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',x,[1,3,H,W])});
  const o=out[session.outputNames[0]],[,T,C]=o.dims,d=o.data;
  let prev='';const segs=[[]];
  for(let t=0;t<T;t++){
    const b=t*C;let top=0;for(let k=1;k<C;k++)if(d[b+k]>d[b+top])top=k;
    if(!top){prev='';continue}
    let q=0;for(let k=1;k<10;k++)if(d[b+dig[k]]>d[b+dig[q]])q=k;
    const p=d[b+dig[q]],s=segs[segs.length-1];
    if(top===dig[q]||p>.1){
      if(prev===q){const l=s[s.length-1];if(p>l.p)l.p=p}else s.push({d:q,p});
      prev=q;
    }else if(/\p{L}/u.test(chars[top]||'')){
      // a letter: an unreadable digit when alone, the printing around the code when several follow
      if(prev!=='L'+top)s.push({d:'?',p:0});
      prev='L'+top;
      if(s.length>2&&s.slice(-3).every(e=>e.d==='?'))segs.push([]);
    }else prev='';
  }
  for(const s of segs){while(s.length&&s[0].d==='?')s.shift();while(s.length&&s[s.length-1].d==='?')s.pop()}
  const best=segs.reduce((a,s)=>s.length>a.length?s:a);
  return {code:best.map(s=>s.d).join(''),sure:best.length?Math.min(...best.map(s=>s.p)):0};
}
