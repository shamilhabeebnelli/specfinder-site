import{matchesModel}from'./search.js';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const [idx,photos,purls]=await Promise.all([fetch('data/index.json').then(r=>r.json()).then(async j=>{try{const r=await fetch('data/brand/index-extra.json');if(r.ok){const x=await r.json();const m=new Map(j.brands.map(b=>[b.b,b]));for(const b of x.brands||[])m.set(b.b,b);j.brands=[...m.values()];j.items=j.items.concat(x.items||[])}}catch(e){}return j}),fetch('data/photos.json').then(r=>r.json()),Promise.all(Array.from({length:20},(_,i)=>fetch('data/pu-'+(i==16?'haier':i==17?'t3':i==18?'t4':i==19?'t5':i)+'.json').then(r=>r.ok?r.json():{}).catch(()=>({})))).then(a=>{const m={};a.forEach(o=>{for(const k in o)m[k]=/^(https?:\/\/|img\/)/.test(o[k])?o[k]:'https://cdn.shopify.com/s/files/1/'+o[k]});return m})]);
const items=idx.items.map(([id,brand,model,category,identityOnly])=>({id,brand,model,category,identityOnly:!!identityOnly}));
const brands=idx.brands,fileOf=Object.fromEntries(brands.map(b=>[b.b,b.f])),catsOf=Object.fromEntries(brands.map(b=>[b.b,b.cats]));
const cache=new Map();
async function loadBrand(b){if(!cache.has(b))cache.set(b,Promise.all(fileOf[b].split(',').map(u=>fetch(u).then(r=>r.json()))).then(ds=>Object.fromEntries(ds.flatMap(d=>d.records).map(x=>[x.id,x]))));return cache.get(b);}
const fieldsOf=r=>(r&&r.groups?r.groups.flatMap(g=>g.items):[]);
const S={brand:'',cat:'All',q:'',real:false,sort:'az',page:1,pick:[]},PER=25;
const tabs=document.querySelector('.app-tabs'),view=$('view');
const btn=document.createElement('button');btn.type='button';btn.id='tab-browse';btn.className='file-button';btn.textContent='All models';btn.setAttribute('aria-pressed','false');
tabs.insertBefore(btn,tabs.firstChild);
const root=document.createElement('section');root.id='nlx-root';root.hidden=true;view.parentNode.insertBefore(root,view);
function show(on){root.hidden=!on;view.hidden=on;document.body.classList.toggle('nlx-wide',on);btn.classList.toggle('is-selected',on);btn.setAttribute('aria-pressed',on);
 if(on)['tab-finder','tab-compare'].forEach(i=>{$(i).classList.remove('is-selected');$(i).setAttribute('aria-pressed','false');});}
btn.addEventListener('click',()=>{show(true);draw();});
['tab-finder','tab-compare'].forEach(i=>$(i).addEventListener('click',()=>show(false)));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function setv(el,v,ev){el.value=v;el.dispatchEvent(new Event(ev,{bubbles:true}));}
async function openInFinder(it){
 $('tab-finder').click();await wait(30);
 setv($('sf-brand'),it.brand,'change');await wait(60);
 setv($('sf-query'),it.model,'input');await wait(60);
 const m=[...document.querySelectorAll('#sf-listwrap .model')].find(x=>x.dataset.id===it.id);
 if(m)m.click();else{$('sf-query').value=it.model;}
 $('sf-result').scrollIntoView({behavior:'smooth',block:'start'});
}
async function openCompare(){
 const [a,b]=S.pick.map(id=>items.find(x=>x.id===id));
 $('tab-compare').click();await wait(40);
 for(const [slot,it] of [['left',a],['right',b]]){
  setv($('cmp-'+slot),it.model,'input');await wait(60);
  const c=[...document.querySelectorAll('.sf-compare-choice-button')].find(x=>x.dataset.slot===slot&&x.dataset.id===it.id);
  if(c){c.click();await wait(60);}
 }
}
function filtered(){
 let l=items;
 if(S.brand)l=l.filter(x=>x.brand===S.brand);
 if(S.cat!=='All')l=l.filter(x=>(x.category||'Other')===S.cat);
 if(S.q.trim())l=l.filter(x=>matchesModel(x,S.q));
 if(S.real)l=l.filter(x=>!x.identityOnly);
 return l;
}
let token=0;
async function draw(){
 const my=++token;
 const all=filtered();
 const cats=S.brand?['All',...(catsOf[S.brand]||[])]:['All',...[...new Set(items.map(x=>x.category||'Other'))].sort()];
 const pages=Math.max(1,Math.ceil(all.length/PER));if(S.page>pages)S.page=pages;
 root.innerHTML=`<div class="nlx-grid">
 <aside class="nlx-side" aria-label="Filters"><h2>Filters</h2>
  <label for="nlx-brand">Brand</label><select id="nlx-brand" class="sf-select"><option value="">All brands</option>${brands.map(b=>`<option ${b.b===S.brand?'selected':''} value="${esc(b.b)}">${esc(b.b)}</option>`).join('')}</select>
  <label for="nlx-cat">Category</label><select id="nlx-cat" class="sf-select">${cats.map(c=>`<option ${c===S.cat?'selected':''} value="${esc(c)}">${esc(c)}</option>`).join('')}</select>
  <label for="nlx-q">Model name or number</label><input id="nlx-q" class="file-field" type="text" autocomplete="off" value="${esc(S.q)}">
  <label class="nlx-check"><input id="nlx-real" type="checkbox" ${S.real?'checked':''}> Only records with captured specifications</label>
  <label for="nlx-sort">Sort by</label><select id="nlx-sort" class="sf-select"><option value="az" ${S.sort==='az'?'selected':''}>Model A to Z</option><option value="fields" ${S.sort==='fields'?'selected':''}>Most fields captured (pick a brand)</option></select>
  <button type="button" id="nlx-reset" class="file-button is-ghost is-compact">Reset filters</button>
  <p class="nlx-note">Dated official-source captures. No prices or stock are shown, because none are captured. Missing values show a dash and are never invented.</p>
 </aside>
 <div class="nlx-main"><div class="nlx-bar"><strong>${all.length.toLocaleString('en-IN')}</strong> ${all.length===1?'model':'models'}${S.brand?'':' · pick a brand to load spec columns and the fields ring'}
  <span class="nlx-tray" id="nlx-tray"></span></div>
  <div class="nlx-table" id="nlx-table" role="table" aria-label="Models"><div class="nlx-empty">Loading…</div></div>
  <div class="nlx-pager" id="nlx-pager"></div></div></div>`;
 const rerender=()=>{S.page=1;draw();};
 $('nlx-brand').onchange=e=>{S.brand=e.target.value;S.cat='All';rerender();};
 $('nlx-cat').onchange=e=>{S.cat=e.target.value;rerender();};
 $('nlx-q').oninput=e=>{S.q=e.target.value;S.page=1;clearTimeout(window._nlxT);window._nlxT=setTimeout(async()=>{const p=e.target.selectionStart;await draw();const n=$('nlx-q');n.focus();n.setSelectionRange(p,p);},180);};
 $('nlx-real').onchange=e=>{S.real=e.target.checked;rerender();};
 $('nlx-sort').onchange=e=>{S.sort=e.target.value;rerender();};
 $('nlx-reset').onclick=()=>{Object.assign(S,{brand:'',cat:'All',q:'',real:false,sort:'az',page:1});draw();};
 let recs=null;
 if(S.brand){try{recs=await loadBrand(S.brand);}catch(e){$('nlx-table').innerHTML='<div class="nlx-empty nlx-err">Could not load this brand\'s data file. Check the connection and try again.</div>';return;}}
 if(my!==token)return;
 let list=all.slice();
 if(S.sort==='fields'&&recs)list.sort((a,b)=>fieldsOf(recs[b.id]).length-fieldsOf(recs[a.id]).length||a.model.localeCompare(b.model));
 else list.sort((a,b)=>a.brand.localeCompare(b.brand)||a.model.localeCompare(b.model,undefined,{numeric:true}));
 const start=(S.page-1)*PER,pageItems=list.slice(start,start+PER);
 // spec columns: the 3 most commonly captured labels in the filtered set
 let cols=[],maxF=1;
 if(recs){const cnt=new Map();for(const it of all)maxF=Math.max(maxF,fieldsOf(recs[it.id]).length);
  for(const it of pageItems){const f=fieldsOf(recs[it.id]);const seen=new Set();for(const x of f){if(!seen.has(x.label)){seen.add(x.label);cnt.set(x.label,(cnt.get(x.label)||0)+1);}}}
  cols=[...cnt.entries()].filter(([l])=>!/^(Product name|Brand|Model( Name| Number)?|SKU)$/i.test(l)).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x[0]);}
 const head=`<div class="nlx-row nlx-head" role="row"><span>Model</span>${cols.map(c=>`<span title="${esc(c)}">${esc(c)}</span>`).join('')}${recs?'<span class="nlx-c">Fields</span>':'<span>Category</span>'}<span class="nlx-act"></span></div>`;
 const rows=pageItems.map(it=>{
  const r=recs?recs[it.id]:null,f=fieldsOf(r),img=photos[it.model]||(r&&(r.photo||r.image))||purls[it.id]||'';
  const th=img?`<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'nlx-ph',textContent:'No photo'}))">`:`<span class="nlx-ph" title="No official photo found for this model">No photo</span>`;
  const cells=cols.map(c=>{const x=f.find(y=>y.label===c);return`<span data-l="${esc(c)}"><em>${x?esc(String(x.value).slice(0,40)):'—'}</em></span>`;}).join('');
  const pct=recs?Math.round(100*f.length/maxF):0;
  const ring=recs?`<span class="nlx-c"><span class="nlx-ring" style="--p:${pct}" title="${f.length} fields captured (${pct}% of the most-complete record in this filter)"><b>${f.length}</b></span></span>`:`<span><em>${esc(it.category||'Other')}</em></span>`;
  const on=S.pick.includes(it.id);
  return`<div class="nlx-row" role="row" data-id="${esc(it.id)}"><span class="nlx-name">${th}<span><strong>${esc(it.model)}</strong><small>${esc(it.brand)} · ${esc(it.category||'Other')}${it.identityOnly?' · identity only':''}</small></span></span>${cells}${ring}<span class="nlx-act"><button type="button" class="file-button is-compact nlx-open" data-id="${esc(it.id)}">Details</button><button type="button" class="file-button is-compact nlx-cmp ${on?'is-selected':''}" aria-pressed="${on}" data-id="${esc(it.id)}">${on?'Added':'+ Compare'}</button></span></div>`;}).join('');
 $('nlx-table').style.setProperty('--nc',cols.length||1);$('nlx-table').innerHTML=pageItems.length?head+rows:'<div class="nlx-empty"><strong>No captured match.</strong> Try a shorter model number or another brand. Missing models can be requested from the Find a model tab.</div>';
 $('nlx-pager').innerHTML=pages>1?`<button type="button" class="file-button is-compact" id="nlx-prev" ${S.page<=1?'disabled':''}>Previous</button><span>Page ${S.page} of ${pages.toLocaleString('en-IN')}</span><button type="button" class="file-button is-compact" id="nlx-next" ${S.page>=pages?'disabled':''}>Next</button>`:'';
 if(pages>1){$('nlx-prev').onclick=()=>{S.page--;draw();};$('nlx-next').onclick=()=>{S.page++;draw();};}
 const tray=()=>{const t=$('nlx-tray');if(!t)return;t.innerHTML=S.pick.length?`Compare: ${S.pick.map(id=>esc(items.find(x=>x.id===id).model)).join(' vs ')} ${S.pick.length===2?'<button type="button" class="file-button is-selected is-compact" id="nlx-go">Compare now</button>':'<small>(pick one more)</small>'} <button type="button" class="file-button is-ghost is-compact" id="nlx-clr">Clear</button>`:'';
  if($('nlx-go'))$('nlx-go').onclick=openCompare;if($('nlx-clr'))$('nlx-clr').onclick=()=>{S.pick=[];draw();};};
 tray();
 $('nlx-table').querySelectorAll('.nlx-open').forEach(b=>b.onclick=()=>openInFinder(items.find(x=>x.id===b.dataset.id)));
 $('nlx-table').querySelectorAll('.nlx-cmp').forEach(b=>b.onclick=()=>{const id=b.dataset.id;if(S.pick.includes(id))S.pick=S.pick.filter(x=>x!==id);else{S.pick.push(id);if(S.pick.length>2)S.pick.shift();}draw();});
}
for(let i=0;i<100&&!view.innerHTML.trim();i++)await wait(50);
btn.click();
