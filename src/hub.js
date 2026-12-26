// Hugging Face browser
const el=(tag,cls,text='')=>{const d=document.createElement(tag);d.className=cls;d.textContent=text;return d};
const size=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':Math.ceil(n/1e6)+' MB';
const count=n=>Intl.NumberFormat('en',{notation:'compact'}).format(n||0);
export function hub(load){
  const css=el('style','',`#hub{position:fixed;inset:0;z-index:8;background:var(--bg);overflow:auto;padding:18px}#hub .w{width:min(760px,100%);margin:auto;display:grid;gap:10px}
#hub .bar{display:flex;gap:8px;flex-wrap:wrap}#hub input,#hub select{background:var(--s);border:1px solid var(--line);border-radius:99px;padding:9px 16px;color:inherit}#hub input{flex:1;min-width:160px}
#hub button{border:1px solid var(--line);border-radius:99px;background:var(--s);padding:6px 16px}#hub .card{border:1px solid var(--line);border-radius:18px;background:var(--s);padding:12px 16px;overflow-wrap:anywhere}
#hub .head{display:flex;justify-content:space-between;gap:12px;cursor:pointer}#hub small{color:var(--mute)}#hub .q{display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap}#hub .q b{min-width:90px}#hub .q span{flex:1;color:var(--mute);font-size:13px}`);
  const page=el('section',''),wrap=el('div','w'),bar=el('div','bar'),search=el('input',''),task=el('select',''),close=el('button','','Close'),note=el('small',''),list=el('div','w'),more=el('button','','Show more');
  page.id='hub';page.hidden=true;search.placeholder='Search Hugging Face models';search.type='search';
  for(const[v,t]of[['text-generation','Text'],['image-text-to-text','Vision + text'],['all','All GGUF'],['mine','Downloaded']]){const o=el('option','',t);o.value=v;task.append(o)}
  bar.append(search,task,close);wrap.append(bar,note,list,more);page.append(wrap);document.head.append(css);document.body.append(page);
  const open=el('button','ic');open.title='Get models from Hugging Face';open.setAttribute('aria-label',open.title);
  open.innerHTML='<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>';
  document.querySelector('.tools').prepend(open);
  const jobs=new Map();
  function row(id,g,all){
    const key=id+'/'+g.name,r=el('div','q'),info=el('span','',g.name+' · '+size(g.size)),b=el('button',''),eye=/mmproj/i.test(g.name);
    let paths=g.local;
    const label=()=>b.textContent=jobs.has(key)?'Cancel':paths?'Load':'Download';
    // a row drawn while its file is still downloading picks the download up
    const follow=job=>{
      job.info=info;label();
      job.done.then(p=>{paths=g.local=p;info.textContent=g.name+' · downloaded'},e=>{info.textContent=/abort/i.test(e.message)?g.name+' · paused, Download resumes it':e.message.replace(/^.*Error: /,'')}).then(label);
    };
    r.append(el('b','',eye?'Vision add-on':g.label),info,b);
    jobs.has(key)?follow(jobs.get(key)):label();
    b.onclick=()=>{
      if(jobs.has(key))return window.hf.cancel(key);
      if(paths){
        if(eye)return note.textContent='Load the model itself. A downloaded vision add-on loads with it.';
        // vision add-ons rarely share the model's name, so hand it over explicitly
        const add=all.find(x=>/mmproj/i.test(x.name)&&x.local);
        page.hidden=true;return load(add?[...paths,add.local[0]]:paths);
      }
      const job={};jobs.set(key,job);job.done=window.hf.get(id,g).finally(()=>jobs.delete(key));note.textContent='';follow(job);
    };
    return r;
  }
  window.hf.onProgress(p=>{const info=jobs.get(p.key)?.info;if(info)info.textContent=`${size(p.done)} of ${size(p.total)} · ${Math.floor(p.done/p.total*100)}%`});
  function card(m){
    const c=el('div','card'),head=el('div','head'),files=el('div','');files.hidden=true;
    head.append(el('b','',m.id),el('small','',`↓ ${count(m.downloads)} · ♥ ${count(m.likes)}`));c.append(head,files);
    head.onclick=async()=>{
      files.hidden=!files.hidden;if(files.hidden||files.childElementCount)return;
      files.append(el('small','','Loading sizes…'));
      try{const gs=await window.hf.files(m.id);files.replaceChildren(...gs.map(g=>row(m.id,g,gs)));if(!gs.length)files.append(el('small','','No GGUF files here.'))}
      catch(e){files.replaceChildren();files.hidden=true;note.textContent=e.message}
    };
    return c;
  }
  let next,seq=0,timer;
  async function show(cont){
    const id=++seq;more.hidden=true;note.textContent='Loading…';
    if(!cont)list.replaceChildren();
    try{
      if(task.value==='mine'){
        const all=await window.hf.mine(),mine=all.filter(g=>(g.id+g.name).toLowerCase().includes(search.value.toLowerCase()));
        if(id!==seq)return;
        list.replaceChildren(...mine.map(g=>{const c=el('div','card');c.append(el('b','',g.id),row(g.id,g,all.filter(x=>x.id===g.id)));return c}));
        return note.textContent=mine.length?'':'Nothing downloaded yet.';
      }
      const r=await window.hf.search({q:search.value,task:task.value,next:cont?next:null});
      if(id!==seq)return;
      next=r.next;list.append(...r.models.map(card));more.hidden=!next;note.textContent=list.childElementCount?'Click a model to pick a quant. Bigger is better quality but needs more memory.':'No models found.';
    }catch(e){if(id===seq)note.textContent='Could not reach Hugging Face. Check your internet connection. '+e.message}
  }
  open.onclick=()=>{page.hidden=false;show()};close.onclick=()=>page.hidden=true;more.onclick=()=>show(true);task.onchange=()=>show();
  search.oninput=()=>{clearTimeout(timer);timer=setTimeout(show,400)};
}
