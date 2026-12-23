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
    const [m,wasm,bytes,yml]=await Promise.all([
      import('./ort.js'), // ONNX Runtime Web 1.31.1, MIT License
      file(ORT+'ort-wasm-simd-threaded.wasm','4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'),
      file(DIR+'inference.onnx','9ef676d6ed3c88256a2d92c640c44f25b0c40947e111b14b8be8f594091563e6'),
      file(DIR+'inference.yml')]);
    const ort=m.InferenceSession?m:m.default;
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
