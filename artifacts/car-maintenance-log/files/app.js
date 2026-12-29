// The screens
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let view='home',cur=null,msg='',att=[],sure='',find='',open='',keeping=false,tt;
function toast(t){const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(tt);tt=setTimeout(()=>e.hidden=true,4000)}
const nice=d=>d?new Date(d+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'No date';
const kms=n=>Number(n).toLocaleString('en-US').replace(/,/g,' ')+' km';
const money=(n,c)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:/TND|DT/i.test(c)?3:2,maximumFractionDigits:3}).replace(/,/g,' ')+' '+c;
const btn=(a,t,c='',v='')=>`<button data-a="${a}" data-v="${esc(v)}" class="${c}">${t}</button>`;
const two=(a,t,again,v='')=>btn(a,sure===a+v?again:t,'warn',v);
const picker=(cam,t,c='')=>`<label class="pick ${c}" style="margin:0;font-size:16px">${t}<input type="file" accept="image/*" ${cam?'capture="environment"':'multiple'} data-pick hidden></label>`;
const thumbs=l=>l.length?`<div class="thumbs">${l.map(k=>`<button data-a="zoom" data-v="${esc(k)}" aria-label="Open the photo"><img data-pic="${esc(k)}" alt=""></button>`).join('')}</div>`:'';
const byText=()=>{const m=chosen();return 'Read only by '+(m?esc(m.name)+' on your own computer.':'a model on your own computer.')};

function composer(){
  const c=car();
  return `<div class="card"><h2>${c?'Add or ask':'Add your first car'}</h2>
  <p class="dim">${c?'Photograph an invoice, a tyre, the registration card or the dashboard. Or write what was done, a question, or what to fix in what’s saved.':'Photograph the registration card or an invoice, and the car’s details are filled in from it.'}</p>
  ${att.length?`<div class="thumbs">${att.map((u,i)=>`<div class="att"><button data-a="bigatt" data-v="${i}" aria-label="See photo ${i+1} big"><img src="${u}" alt=""></button><button class="x" data-a="unatt" data-v="${i}" aria-label="Remove photo ${i+1}">✕</button></div>`).join('')}</div><p class="dim">Tap a photo to see it big.</p>`:''}
  <textarea id="msg" rows="2" dir="auto" aria-label="Message" placeholder="${att.length?'Optional: front tyres changed today, save the numbers':c?'When was the last oil change?':'Or write it: Toyota Yaris, AB-123-CD, 60 000 km'}">${esc(msg)}</textarea>
  <div class="row">${picker(1,'📷 Camera',att.length?'':'main')}${picker(0,'🖼️ Photos')}</div>
  ${btn('send',att.length?'Read '+(att.length>1?'the photos':'the photo'):'Send','wide'+(att.length?' main':'')).replace('<button','<button style="margin-top:8px"')}
  <p class="dim" id="by">${byText()}</p>
  ${btn('manual',c?'Type in a repair instead':'Type in the car instead','wide').replace('<button','<button style="margin-top:8px"')}</div>`;
}
const inbox=()=>S.inbox.map(e=>`<div class="card"><h2>${busy.has(e.id)?'Reading…':e.p?'Ready to check':'Not read yet'}</h2>
  ${e.text?`<p dir="auto">${esc(e.text)}</p>`:''}${busy.has(e.id)?`<p class="dim" style="display:flex;gap:10px;align-items:center"><span class="spin"></span>Your computer is reading it. This can take a minute or more.</p>`:e.p?`<p class="dim">${esc(e.p.reply)}</p>`:`<p class="late">${esc(e.err||'The reading was interrupted.')}</p><p class="dim">It stays here. Try again when your computer is on.</p>`}
  ${thumbs(e.pics)}${busy.has(e.id)?'':`<div class="row">${e.p?btn('check','Check and save','main',e.id):btn('retry','Try again','main',e.id)}${two('drop','Discard','Tap again to discard',e.id)}</div>`}</div>`).join('');
const dueText=x=>[x.a!==null&&(x.a<0?-x.a+' days late':x.a===0?'today':'in '+x.a+' days'),x.k!==null&&(x.k<=0?kms(-x.k)+' over':'in '+kms(x.k))].filter(Boolean).join(', ');
const lastOil=c=>sorted(c).find(r=>r.d&&oilRec(r));
function dueCard(c){
  const l=c.next.map(n=>({n,x:due(c,n)})).sort((a,b)=>['late','soon',''].indexOf(a.x.s)-['late','soon',''].indexOf(b.x.s)||(a.n.d||'9').localeCompare(b.n.d||'9'));
  return `<div class="card"><h2>Coming up</h2>${l.map(({n,x})=>`<div class="item"><div><b dir="auto">${esc(n.what)}</b><br><span class="dim">${[n.d&&nice(n.d),n.km&&kms(n.km)].filter(Boolean).join(' or ')}</span><br><span class="${x.s||'dim'}">${dueText(x)}</span></div>${n.d?btn('cal','📅','',n.id).replace('<button','<button style="margin-inline-start:auto" aria-label="Add to my calendar"'):''}${two('done','Done','Tap again',n.id).replace('class="warn"','')}</div>`).join('')||'<p class="dim">Nothing planned. Add the insurance, the inspection or the next oil change.</p>'}
  ${lastOil(c)&&!c.next.some(n=>isOil(n.what))?btn('oil','Plan the next oil change','wide').replace('<button','<button style="margin-bottom:8px"'):''}${btn('addnext','Add something due','wide')}</div>`;
}
const dotText=d=>{const m=String(d).match(/(\d\d)(\d\d)$/);return m&&+m[1]>=1&&+m[1]<=53?'made week '+ +m[1]+', 20'+m[2]:d?'DOT '+esc(d):''};
function wheel(c,[k,n]){
  const w=c.wheels[k];
  return `<button class="wheel" data-a="wheel" data-v="${k}"><span class="dim">${n}</span>${w?`<b class="num">${esc(w.size||'Size not saved')}</b><span>${esc([w.index,w.brand,w.model].filter(Boolean).join(' '))}</span><span class="dim">${[dotText(w.dot),esc(w.pressure),w.d&&'fitted '+nice(w.d)].filter(Boolean).join('<br>')}</span>`:'<span>Add</span>'}</button>`;
}
const tyres=c=>`<div class="card"><h2>Tyres</h2><div class="axle">${wheel(c,WHEELS[0])}<div class="body" aria-hidden="true"></div>${wheel(c,WHEELS[1])}${wheel(c,WHEELS[2])}${wheel(c,WHEELS[3])}</div><div style="margin-top:8px">${wheel(c,WHEELS[4]).replace('class="wheel"','class="wheel" style="min-height:46px"')}</div>
  ${c.old.length?`<details style="margin-top:10px"><summary>Tyres taken off (${c.old.length})</summary>${[...c.old].reverse().map(w=>`<p class="dim">${WHEELS.find(x=>x[0]===w.pos)[1]}: ${esc(tyreLine(w))}. Off ${nice(w.offD)}${w.km&&w.offKm>w.km?', after '+kms(w.offKm-w.km):''}</p>`).join('')}</details>`:''}</div>`;
function vHome(){
  const c=car();if(!c)return `<h1>Garage</h1>${inbox()}${composer()}`;
  return `<div class="top"><h1 dir="auto">${esc(carName(c))}</h1>${c.plate?`<span class="plate">${esc(c.plate)}</span>`:''}</div>
  <div class="top"><div class="km">${c.km?kms(c.km).replace(' km',' <small>km</small>'):'<small>Odometer not saved</small>'}${c.kmD?`<div class="dim" style="font-weight:400">on ${nice(c.kmD)}</div>`:''}</div>${btn('km','Update km')}</div>
  ${inbox()}${S.last?`<div class="card"><p class="dim" dir="auto">${esc(S.last.q)}</p><p dir="auto" style="white-space:pre-wrap">${esc(S.last.a)}</p>${btn('clear','Close')}</div>`:''}${composer()}${dueCard(c)}${tyres(c)}`;
}
function vHist(){
  const c=car(),l=sorted(c).filter(r=>!find||norm([r.title,r.garage,r.note,...r.items.map(i=>i.n)].join(' ')).includes(norm(find)));
  const sum={};c.recs.forEach(r=>{if(r.total!==''){const y=(r.d||'').slice(0,4)||'No date';(sum[y]=sum[y]||{})[r.cur]=(sum[y][r.cur]||0)+ +r.total}});
  return `<h1>History</h1><input id="find" type="search" style="margin-top:12px" aria-label="Search the history" placeholder="Search: filter, brakes, a garage" value="${esc(find)}">
  ${find?'':Object.keys(sum).length?`<div class="card"><h2>Spent</h2>${Object.keys(sum).sort().reverse().map(y=>`<div class="item"><span>${y}</span><b class="num">${Object.entries(sum[y]).map(x=>money(x[1],esc(x[0]))).join('<br>')}</b></div>`).join('')}</div>`:''}
  <div class="card">${l.map(r=>`<div class="item" style="display:block"><button class="plain" style="display:flex;justify-content:space-between;gap:10px;width:100%" data-a="open" data-v="${r.id}" aria-expanded="${open===r.id}"><span><b dir="auto">${esc(r.title)}</b><br><span class="dim">${[nice(r.d),r.km&&kms(r.km),esc(r.garage)].filter(Boolean).join(' · ')}</span></span>${r.total!==''?`<b class="num">${money(r.total,esc(r.cur))}</b>`:''}</button>
  ${open===r.id?`${r.items.map(i=>`<div class="item"><span dir="auto">${esc(i.n)}${i.q!==''&&i.q!==1?' × '+i.q:''}</span><span class="num">${i.p!==''?money(i.p,esc(r.cur)):''}</span></div>`).join('')}${r.note?`<p dir="auto">${esc(r.note)}</p>`:''}${thumbs(r.pics)}<div class="row">${btn('editrec','Edit','',r.id)}${two('delrec','Delete','Tap again to delete',r.id)}</div>`:''}</div>`).join('')||`<p class="dim">${find?'Nothing matches.':'No repairs saved yet. Photograph an invoice from the Car page.'}</p>`}</div>`;
}
function vInfo(){
  const c=car(),l=[...CARF.filter(f=>c[f[0]]).map(f=>[f[1],f[0]==='first'?nice(c.first):c[f[0]]]),...c.facts.map(f=>[f.n,f.v])];
  return `<h1>Details</h1><div class="card">${l.map(x=>`<div class="item"><span class="dim">${esc(x[0])}</span><b dir="auto" style="text-align:end">${esc(x[1])}</b></div>`).join('')||'<p class="dim">Nothing yet. A photo of the registration card fills most of it.</p>'}${btn('editcar','Edit the details','wide')}</div>
  <div class="card"><h2>Registration card</h2>${c.docs.length?thumbs(c.docs)+'<p class="dim">Tap a photo to see it big.</p>':'<p class="dim">No photo yet. Photograph it from the Car page.</p>'}</div>
  <div class="card"><h2>Cars</h2>${btn('newcar','Add another car','wide')}<div style="height:8px"></div>${two('delcar','Delete '+esc(carName(c)),'Tap again: its history and photos go too',c.id).replace('class="warn"','class="warn wide"')}</div>
  <div class="card"><h2>Reading</h2><label>Local model<select id="reader"></select></label><p class="dim" id="who"></p></div>
  <div class="card"><h2>Backup</h2><p class="dim">Copies everything as text, to keep somewhere safe. Photos aren’t in it.</p>${btn('copy','Copy my data','wide')}<label>Paste a backup<textarea id="paste" rows="2" dir="ltr"></textarea></label>${two('restore','Restore it','Tap again: this replaces everything here')}</div>`;
}

// The form where everything is checked before it's saved
const fld=(path,label,v,o='')=>`<label>${label}<input data-p="${path}" value="${esc(v)}" ${o||'dir="auto"'}></label>`;
const N='inputmode="decimal" data-t="num"',K='inputmode="numeric" data-t="km"',D='type="date"';
// One change the model proposes, in words
function fixText(c,f){
  const o=c&&target(c,f.k,f.id),b=s=>`<b dir="auto">${esc(s)}</b>`;
  const name=f.k==='car'?'The car':f.k==='tyre'?'Tyre, '+WHEELS.find(w=>w[0]===f.id)[1].toLowerCase():!o?'Not saved any more':f.k==='rec'?o.title+(o.d?', '+nice(o.d):''):f.k==='due'?o.what:f.id;
  if(f.op==='delete')return `<span class="late">Delete</span> ${f.k==='photo'?'this photo':b(name)+(f.k==='rec'&&o&&o.pics.length?'<br><span class="dim">With the photos still in it</span>':'')}`;
  if(f.op==='read')return 'Read this photo again, as a new entry';
  if(f.op==='move'){const r=f.to!=='card'&&c&&target(c,'rec',f.to);return 'Move this photo to '+b(f.to==='card'?'Registration card':r?r.title:'a repair not saved any more')}
  const say=(k,v)=>Array.isArray(v)?v.map(i=>i.n+(i.p!==''?' '+i.p:'')).join(', ')||'none':(k==='d'||k==='first')&&v?nice(v):v||(v===0&&k==='total'?'0':'none');
  return b(name)+SETS[f.k].filter(s=>s[1] in f.set).map(s=>`<br><span class="dim">${esc(s[2])}: ${esc(say(s[1],o?o[s[1]]:''))} →</span> <span dir="auto">${esc(say(s[1],f.set[s[1]]))}</span>`).join('');
}
function vCheck(){
  const e=cur,p=e.p,fix=p.fix||[],c=carOf(e.car),was=k=>c&&c[k]&&e.mode!=='car'?` (now ${esc(c[k])})`:'',ck=Object.keys(p.car);
  return `<h1>${e.mode==='car'?'Car details':e.mode==='wheel'?'Tyre':e.mode==='rec'?'Edit':'Check, then save'}</h1>${thumbs(e.pics||[])}
  ${!e.mode&&(e.pics||[]).length?`<label>Keep ${e.pics.length>1?'these photos':'this photo'} in<select data-a2="kind"><option value="other">History</option><option value="card" ${p.kind==='card'?'selected':''}>Registration card</option></select></label>`:''}
  ${fix.length?`<div class="card"><h2>Changes to what’s saved</h2>${fix.map((f,n)=>`<div class="item"><div style="flex:1;min-width:0">${fixText(c,f)}${f.k==='photo'?thumbs([f.id]):''}</div><button data-a="rm" data-v="fix.${n}" aria-label="Leave out this change">✕</button></div>`).join('')}<p class="dim">Nothing changes until you save. ✕ leaves a change out.${fix.some(f=>f.op==='delete')?' What is deleted can’t be brought back.':''}</p></div>`:''}
  ${!e.mode&&!fix.length&&S.cars.length?`<label>Car<select data-a2="car">${S.cars.map(x=>`<option value="${x.id}" ${x.id===e.car?'selected':''}>${esc(carName(x))}${x.plate?', '+esc(x.plate):''}</option>`).join('')}<option value="" ${c?'':'selected'}>A new car</option></select></label>`:''}
  ${!e.mode&&c&&c.plate&&p.car.plate?`<p class="late">The plate read here is not this car’s. Choose the right car, or a new one.</p>`:''}
  ${ck.length?`<div class="card"><h2>Car</h2>${CARF.filter(f=>ck.includes(f[0])).map(f=>fld('car.'+f[0],f[1]+was(f[0]),p.car[f[0]],f[0]==='first'?D:'dir="auto"')).join('')}</div>`:''}
  ${e.mode==='wheel'||fix.length?'':`<div class="card">${fld('km','Odometer (km)',p.km||'',K)}<p class="soon" id="kmw">${kmWarn()}</p></div>`}
  ${p.rec?`<div class="card"><h2>Work done</h2>${fld('rec.title','What',p.rec.title)}<div class="two">${fld('rec.d','Date',p.rec.d,D)}${fld('rec.garage','Garage',p.rec.garage)}</div>
    <p class="dim">Lines, with the price of each</p>${p.rec.items.map((i,n)=>`<div class="line"><input data-p="rec.items.${n}.n" value="${esc(i.n)}" dir="auto" aria-label="Line ${n+1}"><input data-p="rec.items.${n}.p" value="${esc(i.p)}" ${N} aria-label="Price of line ${n+1}"><button data-a="rm" data-v="rec.items.${n}" aria-label="Remove line ${n+1}">✕</button></div>`).join('')}${btn('add','Add a line','wide','item')}
    <div class="two">${fld('rec.total','Total',p.rec.total,N)}${fld('rec.cur','Currency',p.rec.cur)}</div><p class="soon" id="sumw">${sumWarn()}</p>${fld('rec.note','Note',p.rec.note)}</div>`:''}
  ${p.tyres.length?`<div class="card"><h2>Tyres</h2>${p.tyres.map((t,n)=>`<div class="sub">${e.mode?`<b>${WHEELS.find(w=>w[0]===t.pos)[1]}</b>`:`<label>Which wheel<select data-p="tyres.${n}.pos"><option value="">Choose…</option>${[['all','All four'],['front','Both front'],['rear','Both rear'],...WHEELS].map(o=>`<option value="${o[0]}" ${t.pos===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>`}
    <div class="two">${TYF.map(f=>fld(`tyres.${n}.${f[0]}`,f[1],t[f[0]])).join('')}</div>${e.mode?'<p class="dim">Clear every box to remove this tyre.</p>':`<label class="tick"><input type="checkbox" data-p="tyres.${n}.fitted" ${t.fitted?'checked':''}>New tyre, just fitted</label>${btn('rm','Remove','',`tyres.${n}`)}`}</div>`).join('')}</div>`:''}
  ${p.facts.length||e.mode==='car'?`<div class="card"><h2>Other details</h2>${p.facts.map((f,n)=>`<div class="line" style="grid-template-columns:1fr 1fr 44px"><input data-p="facts.${n}.n" value="${esc(f.n)}" dir="auto" aria-label="Name"><input data-p="facts.${n}.v" value="${esc(f.v)}" dir="auto" aria-label="Value"><button data-a="rm" data-v="facts.${n}" aria-label="Remove">✕</button></div>`).join('')}${e.mode==='car'?btn('add','Add a detail','wide','fact'):''}</div>`:''}
  ${p.next.length?`<div class="card"><h2>Coming up</h2>${p.next.map((x,n)=>`<div class="sub"><label>What<input data-p="next.${n}.what" value="${esc(x.what)}" list="kinds" dir="auto"></label><div class="two">${fld(`next.${n}.d`,'On',x.d,D)}${fld(`next.${n}.km`,'Or at (km)',x.km||'',K)}</div>${x.auto&&(x.auto.d||x.auto.km)?`<p class="dim">Worked out as ${OIL.months} months or ${kms(OIL.km)} after this oil change. Change it if you like.</p>`:''}<label class="tick"><input type="checkbox" data-p="next.${n}.cal" ${x.cal?'checked':''}>Add to my calendar too</label>${btn('rm','Remove','',`next.${n}`)}</div>`).join('')}<p class="dim">With a date, the phone reminds you a week before and on the day.</p></div>`:''}
  <datalist id="kinds">${['Oil change','Insurance','Inspection','Road tax','Timing belt','Brake pads','Battery','Tyre rotation'].map(x=>`<option>${x}</option>`).join('')}</datalist>
  ${e.mode||fix.length?'':`<div class="row">${p.rec?'':btn('add','+ Repair','','rec')}${btn('add','+ Tyre','','tyre')}${btn('add','+ Due','','next')}</div>`}
  <div class="row">${btn('back',e.mode||!e.saved?'Cancel':'Later')}${btn('keep','Save','main')}</div>`;
}
function kmWarn(){const c=cur&&carOf(cur.car),k=cur&&cur.p.km;return c&&k&&!cur.mode&&k<c.km&&(!cur.p.rec||!cur.p.rec.d||cur.p.rec.d>=c.kmD)?'This is less than the '+kms(c.km)+' already saved. Check it.':''}
function sumWarn(){
  const r=cur&&cur.p.rec;if(!r||r.total===''||!r.items.length||r.items.some(i=>i.p===''))return '';
  const s=r.items.reduce((a,i)=>a+ +i.p,0);return Math.abs(s-r.total)>.02?'The lines add up to '+money(s,r.cur)+', not the total. It may be the tax or the stamp, or a wrong digit.':'';
}

function draw(top){
  if(!car()&&view!=='check')view='home';
  const tabs=S.cars.length>1&&view!=='check'?`<div class="cars">${S.cars.map(c=>btn('sel',esc(carName(c)),c===car()?'on':'',c.id)).join('')}</div>`:'';
  $('#m').innerHTML=tabs+{home:vHome,hist:vHist,info:vInfo,check:vCheck}[view]();
  $('#n').hidden=view==='check'||!car();$('#n').style.display=$('#n').hidden?'none':'';
  $('#n').innerHTML=[['home','Car'],['hist','History'],['info','Details']].map(x=>btn('go',x[1],view===x[0]?'on':'',x[0])).join('');
  document.querySelectorAll('[data-pic]').forEach(async i=>{const u=await getPic(i.dataset.pic).catch(()=>'');if(u)i.src=u;else i.alt='Photo not on this phone'});
  if($('#who'))who();if(top)scrollTo(0,0);
}
// A reading that ends must not take away what is being typed
function refresh(){
  if(view!=='home')return;const t=$('#msg'),f=t&&document.activeElement===t,s=f?[t.selectionStart,t.selectionEnd]:0;draw();
  if(f){$('#msg').focus({preventScroll:true});$('#msg').setSelectionRange(...s)}
}
async function who(){
  await reader();const m=chosen(),l=locals||[],s=$('#reader');
  if($('#by'))$('#by').innerHTML=byText();
  if(!s)return;
  s.innerHTML=(m?'':'<option value="">Any local model</option>')+l.map(x=>`<option value="${esc(x.id)}" ${x===m?'selected':''}>${esc(x.name)}</option>`).join('');s.disabled=!l.length;
  $('#who').textContent='Photos and questions only ever go to your own computer, never to the cloud. '+(!l.length?'No local model can be found now. Is the computer on?':!m?'':m.ready?'This model is ready.':'This model starts when asked, so the first reading takes longer.')+' To read photos, choose a model that can see images.';
}
const empty=o=>({reply:'',car:{},km:0,tyres:[],rec:null,facts:[],next:[],...o});
const edit=e=>{cur={id:'',car:car()?car().id:'',text:'',pics:[],mode:'',...e};view='check';draw(1)};
const allCar=c=>Object.fromEntries(CARF.map(f=>[f[0],c?c[f[0]]:'']));
const blankTyre=pos=>({pos,fitted:false,...Object.fromEntries(TYF.map(f=>[f[0],'']))});
const at=path=>{const l=path.split('.'),k=l.pop();return [l.reduce((o,x)=>o[x],cur.p),k]};
async function attach(files){
  for(const f of files){if(att.length>=4){toast('Up to 4 photos at a time');break}try{att.push(await shrink(f))}catch(e){toast('This picture can’t be opened')}}
  view='home';draw();
}
const A={
  go(v){view=v;sure='';draw(1)},sel(v){S.sel=v;S.last=null;open='';save();draw(1)},clear(){S.last=null;save();draw()},
  unatt(v){att.splice(+v,1);draw()},bigatt(v){show(att[+v],+v)},
  async send(){
    const text=msg.trim();if(!text&&!att.length)return toast('Write something or add a photo first');
    const e={id:uid('i'),car:car()?car().id:'',text,pics:[],p:null,err:'',saved:true},l=att;att=[];
    try{for(const u of l){const k=uid('p');await photos('readwrite',s=>s.put(u,k));e.pics.push(k)}}catch(x){dropPics(e.pics);att=l;return toast('Could not save the photo: the storage is full')}
    msg='';S.last=null;S.inbox.unshift(e);save();draw(1);return readIn(e);
  },
  manual(){edit({p:car()?empty({rec:blankRec()}):empty({car:allCar()}),mode:car()?'':'car'})},
  retry(v){readIn(S.inbox.find(e=>e.id===v))},check(v){cur=S.inbox.find(e=>e.id===v);cur.mode='';view='check';draw(1)},
  drop(v){const e=S.inbox.find(x=>x.id===v);S.inbox=S.inbox.filter(x=>x!==e);dropPics(e.pics);save();draw()},
  km(){edit({p:empty()});const i=$('[data-p=km]');i&&i.focus()},
  addnext(){edit({p:empty({next:[{what:'',d:'',km:0}]})})},
  oil(){const r=lastOil(car());edit({p:empty({next:[{what:'Oil change',d:addMonths(r.d,OIL.months),km:r.km?r.km+OIL.km:0,cal:true}]})})},
  cal(v){const c=car();return toCal(c,c.next.find(n=>n.id===v))},
  done(v){const c=car();c.next=c.next.filter(n=>n.id!==v);save();plan();draw()},
  wheel(v){edit({mode:'wheel',p:empty({tyres:[{...blankTyre(v),...car().wheels[v],pos:v}]})})},
  open(v){open=open===v?'':v;draw()},
  editrec(v){const r=car().recs.find(x=>x.id===v);edit({mode:'rec',rec:v,p:empty({km:r.km,rec:{title:r.title,d:r.d,garage:r.garage,items:r.items.map(i=>({...i})),total:r.total,cur:r.cur,note:r.note}})})},
  delrec(v){const c=car(),r=c.recs.find(x=>x.id===v);c.recs=c.recs.filter(x=>x!==r);dropPics(r.pics);save();draw()},
  editcar(){const c=car();edit({mode:'car',p:empty({car:allCar(c),km:c.km,facts:c.facts.map(f=>({...f}))})})},
  newcar(){edit({mode:'car',car:'',p:empty({car:allCar()})})},
  delcar(v){const c=carOf(v);dropPics([...c.docs,...c.recs.flatMap(r=>r.pics),...S.inbox.filter(e=>e.car===v).flatMap(e=>e.pics)]);S.cars=S.cars.filter(x=>x!==c);S.inbox=S.inbox.filter(e=>e.car!==v);S.sel='';S.last=null;save();plan();view='home';draw(1)},
  add(v){const p=cur.p;if(v==='item')p.rec.items.push({n:'',q:'',p:''});if(v==='fact')p.facts.push({n:'',v:''});if(v==='rec')p.rec=blankRec();if(v==='tyre')p.tyres.push(blankTyre(''));if(v==='next')p.next.push({what:'',d:'',km:0});draw()},
  rm(v){const [o,k]=at(v);o.splice(+k,1);if(cur.saved)save();draw()},
  back(){view=cur.mode==='rec'?'hist':cur.mode==='car'&&car()?'info':'home';cur=null;draw(1)},
  async keep(){
    const w=problem(cur);if(w)return toast(w);const m=cur.mode;
    if(m==='car'&&!cur.car&&!Object.values(cur.p.car).some(Boolean))return toast('Fill in at least a name or a plate');
    if(!m&&!holds(cur.p)&&!cur.pics.length)return toast('There is nothing to save');
    // A repair typed by hand: its next oil change is shown before anything is saved
    if(addOil(cur)){if(cur.saved)save();draw();const i=$('[data-p^="next."]');if(i)i.closest('.card').scrollIntoView({block:'center'});return toast('Next oil change filled in. Check it, then Save')}
    // Photos to read again are copied first, as the same changes may delete them
    const again=[],who=cur.car;
    if(keeping)return;keeping=true;
    try{for(const f of (cur.p.fix||[]).filter(f=>f.op==='read')){const u=await getPic(f.id);if(!u)continue;const k=uid('p');await photos('readwrite',s=>s.put(u,k));again.push({id:uid('i'),car:who,text:'',pics:[k],p:null,err:'',saved:true})}}
    catch(x){return toast('Could not copy the photo: the storage is full')}finally{keeping=false}
    if(!cur)return;S.inbox.unshift(...again);
    const cal=cur.p.next.filter(n=>n.cal&&n.d&&n.what),c=apply(cur);cur=null;view=m==='rec'?'hist':m==='car'?'info':'home';draw(1);toast('Saved');
    for(const n of cal)await toCal(c,n);
    for(const e of again)await readIn(e);
  },
  async zoom(v){const u=await getPic(v);if(!u)return toast('The photo isn’t on this phone');show(u)},
  async copy(){try{await LC.tool('copy_text',{text:JSON.stringify({...S,inbox:[]})});toast('Copied')}catch(e){toast('Could not copy')}},
  restore(){}
};
// The photo over the whole screen; n is its place among those being added, which can be removed from there
let shown=-1;
function show(u,n=-1){const b=$('#big');shown=n;$('#big img').src=u;b.className='';$('#bigrm').hidden=n<0;b.hidden=false;b.scrollTo(0,0)}
const TWICE=['drop','done','delrec','delcar'];
document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,v=b.dataset.v;
  if(a==='restore'){
    const t=$('#paste').value;let o;try{o=JSON.parse(t);if(!Array.isArray(o.cars)||!o.cars.every(c=>c&&c.id&&Array.isArray(c.recs)&&c.recs.every(r=>Array.isArray(r.items)&&Array.isArray(r.pics))))throw 0}catch(e){return toast('That isn’t a backup from this app')}
    if(sure!=='restore'){sure='restore';b.textContent='Tap again: this replaces everything here';return}
    sure='';S={...fresh(),...o,inbox:S.inbox,planned:S.planned,reader:S.reader,cars:o.cars.map(c=>({...newCar(),...c}))};save();plan();view='home';return draw(1);
  }
  if(TWICE.includes(a)&&sure!==a+v){sure=a+v;return draw()}
  sure='';A[a](v);
});
document.addEventListener('input',ev=>{
  const t=ev.target;if(t.id==='msg')msg=t.value;
  if(t.id==='find'){find=t.value;const p=t.selectionStart;draw();$('#find').focus();$('#find').setSelectionRange(p,p)}
  if(t.dataset.p&&cur){const [o,k]=at(t.dataset.p);o[k]=t.type==='checkbox'?t.checked:t.dataset.t==='num'?num(t.value):t.dataset.t==='km'?kmNum(t.value):t.value;
    if(o.auto&&k in o.auto)o.auto[k]=false;
    if(t.dataset.p==='rec.d'||t.dataset.p==='km'){oilDates(cur);cur.p.next.forEach((n,i)=>{if(n.auto)for(const f of ['d','km']){const x=$(`[data-p="next.${i}.${f}"]`);if(x&&n.auto[f])x.value=n[f]||''}})}
    if(cur.saved)save();if($('#kmw'))$('#kmw').textContent=kmWarn();if($('#sumw'))$('#sumw').textContent=sumWarn()}
});
document.addEventListener('change',ev=>{
  const t=ev.target;if('pick' in t.dataset){const f=[...t.files];t.value='';if(f.length)attach(f)}
  if(t.id==='reader'){S.reader=t.value;save();who()}
  if(t.dataset.a2==='kind'){const p=cur.p;p.kind=t.value;if(t.value==='card'){p.recOff=p.rec;p.rec=null}else p.rec=p.rec||p.recOff||null;if(cur.saved)save();draw()}
  if(t.dataset.a2==='car'){cur.car=t.value;oilDates(cur);if(cur.saved)save();draw()}
});
$('#big img').onclick=()=>$('#big').classList.toggle('z');$('#bigx').onclick=()=>$('#big').hidden=true;
$('#bigrm').onclick=()=>{$('#big').hidden=true;A.unatt(shown)};
draw();who();
LC?.onShare?.(({title,text,url,files})=>{const t=[title,text,url].filter(Boolean).join('\n');if(t)msg=msg||t;attach((files||[]).filter(f=>f.type.startsWith('image/')))});
