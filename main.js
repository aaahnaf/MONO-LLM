const {app,BrowserWindow,Menu,protocol,shell,ipcMain,session,dialog}=require('electron');
const fs=require('fs'),path=require('path'),net=require('net'),crypto=require('crypto'),{spawn}=require('child_process'),agent=require('./agent');
require('./services');
const onions=require('./onion');
if(!app.requestSingleInstanceLock())app.quit();
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
let server,port,web;
const key=crypto.randomBytes(24).toString('hex');

const bin=()=>path.join(app.isPackaged?process.resourcesPath:__dirname,'llama',process.platform==='win32'?'llama-server.exe':'llama-server');
const unload=()=>{const p=server;server=null;if(!p?.pid||p.exitCode!==null||p.signalCode!==null)return Promise.resolve();return new Promise(r=>{p.once('exit',r);p.kill()})};
const freePort=()=>new Promise(r=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
let cur,queue=Promise.resolve(),last=[],gen=new AbortController();
ipcMain.on('stopgen',()=>{gen.abort();gen=new AbortController()});
ipcMain.handle('unload',unload);
ipcMain.handle('grow',()=>queue=queue.catch(()=>{}).then(async()=>{
  if(!cur||cur.ctx>=cur.max)return cur?.ctx;
  const old={...cur};
  try{await boot(old.model,old.proj,{...old.o,n_ctx:Math.min(old.max,old.ctx*2)})}
  catch{await boot(old.model,old.proj,{...old.o,n_ctx:old.ctx});cur.max=old.ctx}
  return cur.ctx;
}));
ipcMain.handle('load',(_,files,o)=>queue=queue.catch(()=>{}).then(()=>load(files,o)));
const words=f=>path.basename(f).toLowerCase().split(/[-_. ]+/).filter(w=>w.length>1&&!/^(mmproj|gguf|model|i?q\d.*|b?f(16|32)|k|m|s)$/.test(w));
function nearby(model){
  const dir=path.dirname(model),w=words(model);
  return fs.readdirSync(dir).filter(f=>/mmproj.*\.gguf$/i.test(f)).map(f=>[words(f).filter(x=>w.includes(x)).length,path.join(dir,f)]).sort((a,b)=>b[0]-a[0]).find(x=>x[0])?.[1];
}
async function load(files,o){
  const picked=files.find(f=>/mmproj/i.test(path.basename(f)));
  let models=files.filter(f=>!/mmproj/i.test(path.basename(f))).sort();
  if(!models.length)models=last;
  if(!models.length)throw new Error('that is only the vision add-on (mmproj). Select the model too');
  const model=models[0],auto=picked?null:nearby(model);
  let info;
  try{info=await fit(model,picked||auto,o)}catch(e){if(!auto)throw e;info=await fit(model,null,o)}
  last=models;return{...info,name:path.basename(model)};
}
// try the asked context first, then halve it (down to 4096) if the computer cannot hold it
async function fit(model,proj,o){
  for(let n=o.n_ctx;;n=Math.max(4096,n>>1)){
    try{return await boot(model,proj,{...o,n_ctx:n})}catch(e){if(n<=4096||/took too long/.test(e.message))throw e}
  }
}
async function boot(model,proj,o){
  await unload();port=await freePort();
  let log='',dead=false;
  const p=server=spawn(bin(),['-m',model,...(proj?['--mmproj',proj]:[]),'--host','127.0.0.1','--port',String(port),'--api-key',key,'-c',String(o.n_ctx),...(o.n_gpu_layers?[]:['--device','none','-ngl','0']),'--parallel','1','--cache-reuse','256','--spec-type','ngram-mod','--jinja','--reasoning-format','deepseek'],{windowsHide:true});
  p.stderr.on('data',d=>log=(log+d).slice(-1500));p.stdout.resume();
  p.on('error',e=>{log=e.message;dead=true});p.on('exit',()=>dead=true);
  const until=Date.now()+600000;
  while(!dead){
    if(Date.now()>until){p.kill();throw new Error('the model took too long to load')}
    try{if((await fetch(`http://127.0.0.1:${port}/health`)).ok){
      const auth={headers:{Authorization:'Bearer '+key}};
      const props=await(await fetch(`http://127.0.0.1:${port}/props`,auth)).json(),m=props.modalities||{};
      // the engine lowers the context for models trained on less: report the real size
      const ctx=props.default_generation_settings?.n_ctx||o.n_ctx;
      let top=o.n_ctx;try{top=(await(await fetch(`http://127.0.0.1:${port}/v1/models`,auth)).json()).data[0].meta.n_ctx_train||top}catch{}
      cur={model,proj,o,ctx,max:Math.max(ctx,Math.min(top,131072))};
      agent.reset();
      return{vision:!!m.vision,audio:!!m.audio,ctx:cur.ctx,max:cur.max};
    }}catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  throw new Error(log.trim().split('\n').slice(-3).join(' ')||'engine stopped');
}

const ask=async(messages,schema,signal,warm,retry)=>{
    if(!server)throw new Error('Please load a model first.');
    const r=await fetch(`http://127.0.0.1:${port}/v1/chat/completions`,{method:'POST',signal:AbortSignal.any([signal,AbortSignal.timeout(120000)]),headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({messages,temperature:retry?0.4:0,repeat_penalty:retry?1.15:1.05,max_tokens:warm||1200,cache_prompt:true,chat_template_kwargs:{enable_thinking:false},...(schema&&{response_format:{type:'json_object',schema}})})}).catch(e=>{throw e.message==='fetch failed'?new Error('the model stopped, load it again'):e});
    if(!r.ok)throw new Error((await r.text()).slice(0,150));
    const j=await r.json();
    if(warm)return;
    const msg=j.choices?.[0]?.message||{},out=msg.content||msg.reasoning_content||'',json=out.replace(/<think>[\s\S]*?<\/think>/g,'').match(/\{[\s\S]*\}/);
    if(!json)throw new Error('the model did not answer with an action, try an instruct model');
    let result;try{result=JSON.parse(json[0])}catch{throw new Error('the model did not finish its answer')}
    if(signal.aborted)throw new DOMException('stopped','AbortError');
    return result;
  };

const text=h=>h.replace(/<(script|style|noscript|nav|header|footer)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&#x27;|&#39;/g,"'").replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const dec=s=>{try{return decodeURIComponent(s)}catch{return s}};
const local=u=>/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(new URL(u).hostname);
ipcMain.on('cancel',()=>web?.abort());
ipcMain.handle('web',async(e,q,onion)=>{
  web=new AbortController();const stop=web.signal;
  // anything about .onion goes through the onion browser, never through Chromium
  if(onion||/\.onion\b/i.test(q))return onions[/\.onion\b/i.test(q)||!onions.wantsList(q)&&/\b(open|visit|go to|click|log ?in|sign ?(up|in)|register|post|reply|submit|fill)\b/i.test(q)?'browse':'research'](q,{ask,signal:stop,cacheFile:path.join(app.getPath('userData'),'onion-blocklist.json'),
    onSite:t=>e.sender.send('site',t),
    confirm:async f=>(await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender),{type:'question',buttons:['Cancel','Send'],defaultId:0,cancelId:0,message:'Let the model send this form?',detail:f.url+'\n\n'+Object.entries(f.values).map(([k,v])=>k+': '+v).join('\n').slice(0,1500)})).response===1});
  const ses=session.fromPartition('web');
  const get=async u=>{
    if(local(u))throw new Error('blocked address');
    e.sender.send('site',u);
    const r=await ses.fetch(u,{signal:AbortSignal.any([stop,AbortSignal.timeout(12000)]),headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0'}});
    if(r.url&&local(r.url))throw new Error('blocked address');
    if(!r.ok||!/text|html|json/.test(r.headers.get('content-type')||''))throw new Error('unreadable page '+r.status);
    return (await r.text()).slice(0,800000);
  };
  let links=q.match(/https?:\/\/[^\s<>"]+|\b[a-z2-7]{56}\.onion[^\s<>"]*/gi)?.map(u=>u.startsWith('http')?u:'http://'+u);
  if(!links){
    const h=await get('https://html.duckduckgo.com/html/?q='+encodeURIComponent(q.slice(0,300)));
    links=[...h.matchAll(/class="result__a"[^>]*href="[^"]*uddg=([^"&]+)/g)].map(m=>dec(m[1]));
  }
  const pages=await Promise.allSettled([...new Set(links)].slice(0,5).map(async url=>{
    const h=await get(url);
    return{url,title:text(h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||url).slice(0,70),extract:text(h).slice(0,1200)};
  }));
  return pages.filter(p=>p.status==='fulfilled').map(p=>p.value).slice(0,3);
});

app.whenReady().then(()=>{
  const html=fs.readFileSync(path.join(__dirname,'dist','index.html'));
  protocol.handle('app',async r=>{
    const u=new URL(r.url);
    if(u.pathname.startsWith('/v1/'))return fetch(`http://127.0.0.1:${port}${u.pathname}`,{method:r.method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:await r.text(),signal:AbortSignal.any([r.signal,gen.signal])});
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  });
  Menu.setApplicationMenu(null);
  const win=new BrowserWindow({width:1100,height:760,minWidth:420,minHeight:560,backgroundColor:'#050505',title:'GGUF Chat',webPreferences:{preload:path.join(__dirname,'preload.js')}});
  win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://')&&!/\.onion\.?$/i.test(new URL(url).hostname))shell.openExternal(url);return{action:'deny'}});
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.loadURL('app://chat/');
  app.on('second-instance',()=>{if(win.isDestroyed())return;if(win.isMinimized())win.restore();win.show();win.focus()});
  agent.setup(win,ask);
});
app.on('will-quit',unload);
app.on('window-all-closed',()=>app.quit());
