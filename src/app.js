import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
globalThis.pdfjsWorker=pdfWorker;
import {Wllama} from '@wllama/wllama';
import {marked} from 'marked';
import DOMPurify from 'dompurify';
const $=id=>document.getElementById(id);
let ai=null, history=[], stop=null, busy=false;
let timer,files=[];
const status=(t,stay)=>{const s=$('status');s.textContent=t;s.classList.add('show');clearTimeout(timer);if(!stay)timer=setTimeout(()=>s.classList.remove('show'),5000)};
const limit=()=>Math.max(2000,((+$('ctx').value||4096)-1500)*3);
const size=m=>typeof m.content==='string'?m.content.length:m.content[0].text.length;
function wasmURL(){const s=atob($('wasm').textContent.trim()),b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return URL.createObjectURL(new Blob([b],{type:'application/wasm'}))}
let url;
const el=(tag,cls,text='')=>{const d=document.createElement(tag);d.className=cls;d.textContent=text;return d};
const near=()=>{const l=$('log');return l.scrollHeight-l.scrollTop-l.clientHeight<120};
const down=()=>$('log').scrollTo({top:$('log').scrollHeight,behavior:'smooth'});
function bubble(who,text){$('empty').hidden=true;const d=el('div','msg '+who,text);$('col').appendChild(d);down();return d}
function reset(){history=[];files=[];chips();cur=Date.now();view=[];$('col').querySelectorAll('.msg').forEach(n=>n.remove());$('empty').hidden=false}
async function search(q,signal){
  const u='https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=3&prop=extracts&exintro=1&explaintext=1&exchars=600&exlimit=3&gsrsearch='+encodeURIComponent((q.replace(/\b(what|who|when|where|why|how|is|are|was|were|the|a|an|of|tell|me|about|please|can|you|do|does|did)\b/gi,' ').replace(/[?]/g,'').trim()||q).slice(0,280));
  const r=await fetch(u,{signal});if(!r.ok)throw new Error(r.status);
  return Object.values((await r.json()).query?.pages||{}).sort((x,y)=>x.index-y.index);
}
function lock(v){busy=v;$('send').disabled=v||!ai;$('stop').hidden=!stop;$('send').hidden=!!stop;document.body.classList.toggle('busy',v);$('load').disabled=v}
async function load(list){
  if(!list.length||busy)return;
  lock(true); document.body.className='loading busy'; $('name').textContent='Loading…'; status('Loading your model. This can take a minute.',true);
  try{
    if(ai){await ai.exit();ai=null}
    url=url||wasmURL();
    const w=new Wllama({default:url}); w.setCompat(null);
    await w.loadModel(list,{n_ctx:+$('ctx').value||4096,n_gpu_layers:$('gpu').checked?999:0});
    ai=w; $('name').textContent=(list.find(f=>!/mmproj/i.test(f.name))||list[0]).name.replace(/\.gguf$/i,''); status('Model ready');
  }catch(err){$('name').textContent='Load model';status('Could not load the model: '+(err.message||err)+'. Try a smaller one or turn off GPU.',true)}
  document.body.className=ai?'ready':''; lock(false);
}
function chips(){
  $('chips').replaceChildren(...files.map(f=>{const c=el('span','chip',f.name),x=el('button','','×');x.setAttribute('aria-label','Remove '+f.name);x.onclick=()=>{files=files.filter(y=>y!==f);chips()};c.append(x);return c}));
}
async function read(f){
  if(/^image\/(png|jpeg)$/.test(f.type))return {name:f.name,image:await f.arrayBuffer()};
  let text='';
  if(/\.pdf$/i.test(f.name)){
    const doc=await pdfjs.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise;
    for(let p=1;p<=doc.numPages&&text.length<=limit();p++){const c=await(await doc.getPage(p)).getTextContent();text+=c.items.map(x=>(x.str||'')+(x.hasEOL?'\n':'')).join('')+'\n'}
    if(!text.trim())throw new Error('this PDF has no text in it, it may be a scan');
  }else{
    text=await f.slice(0,2e6).text();
    if(text.includes('\u0000'))throw new Error('this file type is not supported');
  }
  return {name:f.name,text};
}
async function add(list){
  const models=list.filter(f=>/\.gguf$/i.test(f.name));
  if(models.length)await load(models);
  for(const f of list.filter(f=>!models.includes(f))){
    try{files.push(await read(f));chips()}catch(err){status('Could not add '+f.name+': '+err.message)}
  }
}
let cur=Date.now(),view=[],chats=[];
// Chrome blocks module workers on pages opened from disk, so use a classic worker there
if(location.protocol==='file:'){const W=window.Worker;window.Worker=class extends W{constructor(u){super(u)}}}
try{chats=JSON.parse(localStorage.getItem('chats'))||[]}catch{}
const copy=(t,b)=>navigator.clipboard.writeText(t).then(()=>{b.textContent='Copied';setTimeout(()=>b.textContent='Copy',1500)});
function format(node,text){
  node.innerHTML=DOMPurify.sanitize(marked.parse(text,{breaks:true}),{USE_PROFILES:{html:true},FORBID_TAGS:['img','style','form','input','video','audio','source','picture'],FORBID_ATTR:['style','class','id','background']});
  node.querySelectorAll('a').forEach(l=>{l.target='_blank';l.rel='noopener'});
  node.querySelectorAll('pre').forEach(p=>{const b=el('button','copy','Copy');b.onclick=()=>copy(p.firstChild.textContent,b);p.append(b)});
}
function actions(out,text,info,retry){
  const row=el('div','acts'),c=el('button','','Copy');c.onclick=()=>copy(text,c);row.append(c);
  if(retry){const r=el('button','retry','Retry');r.onclick=retry;row.append(r)}
  row.append(el('span','',info||''));out.append(row);
}
const store=()=>{try{localStorage.setItem('chats',JSON.stringify(chats))}catch{status('Browser storage is full, this chat was not saved')}list()};
function save(){
  const h=history.map(m=>Array.isArray(m.content)?{role:m.role,content:m.content[0].text}:m);
  chats=[{id:cur,title:view[0].text.slice(0,60),h,view},...chats.filter(c=>c.id!==cur)].slice(0,30);store();
}
function show(c){
  if(busy)return; reset(); cur=c.id; history=c.h.slice(); view=c.view.slice(); $('empty').hidden=true;
  for(const m of view){
    if(m.role==='user'){if(m.names?.length){const r=el('div','msg files');m.names.forEach(x=>r.append(el('span','chip',x)));$('col').append(r)}bubble('user',m.text)}
    else{const o=bubble('bot',''),b=el('div','body');format(b,m.text);o.append(b);actions(o,m.text)}
  }
  $('side').classList.remove('open');
}
function list(){
  $('list').replaceChildren(...chats.map(c=>{const r=el('div','item'),t=el('button','t',c.title),x=el('button','x','×');t.onclick=()=>show(c);x.setAttribute('aria-label','Delete chat');x.onclick=e=>{e.stopPropagation();if(busy)return;chats=chats.filter(y=>y!==c);if(c.id===cur)reset();store()};r.append(t,x);return r}));
  if(!chats.length)$('list').append(el('small','','Your chats will appear here.'));
}
async function send(){
  const typed=$('input').value.trim(); if(busy||(!typed&&!files.length))return;
  if(!ai)return status('Load a model first');
  const images=files.filter(f=>f.image), docs=files.filter(f=>!f.image), sent=files;
  if(images.length&&!ai.supportInputModality('image'))return status('This model cannot see images. Load a vision model together with its mmproj file.',true);
  const text=typed||'Describe or summarize the attached files.';
  files=[]; chips(); $('input').value=''; $('input').style.height='';
  if(sent.length){const row=el('div','msg files');sent.forEach(f=>row.append(el('span','chip',f.name)));$('empty').hidden=true;$('col').append(row)}
  bubble('user',text); view.push({role:'user',text,names:sent.map(f=>f.name)});
  const room=Math.floor(limit()/(docs.length||1));
  const attached=docs.map(f=>'File '+f.name+':\n'+f.text.slice(0,room)).join('\n\n');
  const full=attached?attached+'\n\n'+text:text;
  const wrap=t=>images.length?[{type:'text',text:t},...images.map(f=>({type:'image',data:f.image}))]:t;
  if(docs.some(f=>f.text.length>room))status('Long file: only the first part fits. Raise the context size to include more.',true);
  const out=bubble('bot',''), think=el('details','think'), tbody=el('div','tb'), body=el('div','body live'), dots=el('div','dots');
  think.append(el('summary','','Thinking'),tbody); think.hidden=true; think.open=true; dots.append(el('i',''),el('i',''),el('i',''));
  out.append(think,body,dots);
  const thinking=$('think').checked;
  let n=0,t0=0,queued=false,raw='', reason='', reply='', shown='', pages=[];
  stop=new AbortController(); lock(true);
  const paint=()=>{
    let r=reason, v=raw; const end=v.indexOf('</think>'), start=v.indexOf('<think>');
    if(end>=0){r+=v.slice(0,end).replace('<think>','');v=v.slice(end+8)}
    else if(start>=0){r+=v.slice(start+7);v=v.slice(0,start)}
    reply=v.trimStart(); const stick=near();
    think.hidden=!(thinking&&r.trim()); tbody.textContent=r.trim();
    if(reply&&think.open&&!think.dataset.done){think.open=false;think.dataset.done=1;think.firstChild.textContent='Thought process'}
    if(reply!==shown){format(body,reply);shown=reply} dots.hidden=!!reply; if(stick)down();
  };
  try{
    let prompt=full;
    if($('web').checked){
      status('Searching Wikipedia…',true);let failed=false;
      try{pages=await search(text,stop.signal)}catch(err){if(err.name==='AbortError')throw err;failed=true}
      status(pages.length?'Found '+pages.length+' sources':failed?'Could not reach Wikipedia, answering from the model':'No results found, answering from the model');
      if(pages.length)prompt='Use these notes if they are relevant.\n'+pages.map(p=>p.title+': '+p.extract).join('\n')+'\n\n'+full;
    }
    history.push({role:'user',content:wrap(full)});
    while(history.length>2&&history.reduce((n,m)=>n+size(m),0)>limit()*1.3)history.splice(0,2);
    const sys=$('sys').value.trim(), msgs=[...history.slice(0,-1),{role:'user',content:wrap(prompt)}];
    await ai.createChatCompletion({
      messages:sys?[{role:'system',content:sys},...msgs]:msgs,
      chat_template_kwargs:{enable_thinking:thinking},
      stream:true, max_tokens:2048, temperature:+$('temp').value, abortSignal:stop.signal,
      onData:c=>{const d=c.choices?.[0]?.delta||{};reason+=d.reasoning_content||'';raw+=d.content||'';t0=t0||performance.now();n++;if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;paint()})}}
    });
  }catch(err){if(err.name!=='AbortError')status('Reply failed: '+(err.message||err)+'. Try New chat or a larger context.')}
  paint(); dots.remove(); body.classList.remove('live');
  if(pages.length&&reply){const s=el('div','src');pages.forEach(p=>{const l=el('a','',p.title);l.href='https://en.wikipedia.org/?curid='+p.pageid;l.target='_blank';l.rel='noopener';s.append(l)});out.append(s)}
  if(reply)history.push({role:'assistant',content:reply});
  else{if(history.at(-1)?.role==='user')history.pop();if(!(thinking&&reason+raw))out.remove();view.pop()}
  if(reply){view.push({role:'bot',text:reply});save();
    const speed=n>2?((n-1)/((performance.now()-t0)/1000)).toFixed(1)+' tokens/s':'';
    actions(out,reply,speed,()=>{if(busy)return;history.splice(-2);view.splice(-2);out.previousElementSibling.remove();if(sent.length)out.previousElementSibling.remove();out.remove();files=sent;$('input').value=typed;send()})}
  stop=null; lock(false);
}
$('send').onclick=send;
$('stop').onclick=()=>stop?.abort();
$('new').onclick=()=>{if(!busy)reset()};
$('input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send()}};
$('gear').onclick=e=>{e.stopPropagation();$('gear').setAttribute('aria-expanded',$('panel').classList.toggle('open'))};
addEventListener('click',e=>{if(!$('panel').contains(e.target))$('panel').classList.remove('open')});
$('load').onclick=()=>$('file').click(); $('clip').onclick=()=>$('attach').click();
$('file').onchange=e=>{load([...e.target.files]);e.target.value=''};
$('attach').onchange=e=>{add([...e.target.files]);e.target.value=''};
$('input').oninput=e=>{const t=e.target;t.style.height='auto';t.style.height=t.scrollHeight+'px'};
document.querySelectorAll('.ideas button').forEach(b=>b.onclick=()=>{$('input').value=b.textContent;$('input').focus()});
$('web').onchange=e=>status(e.target.checked?(navigator.onLine?'Web on: your questions are sent to Wikipedia':'You are offline, so web search will not work'):'Web off');
['dragenter','dragover'].forEach(n=>addEventListener(n,e=>{e.preventDefault();document.body.classList.add('drag')}));
addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')});
addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');add([...e.dataTransfer.files])});
list();
$('menu').onclick=e=>{e.stopPropagation();$('side').classList.toggle('open')};
addEventListener('click',e=>{if(e.target.isConnected&&!$('side').contains(e.target))$('side').classList.remove('open')});
addEventListener('keydown',e=>{if(e.key==='Escape'){stop?.abort();$('side').classList.remove('open');$('panel').classList.remove('open')}});
