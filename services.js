// Hugging Face downloads and offline speech-to-text
const {app,ipcMain,net}=require('electron');
const fs=require('fs'),path=require('path'),crypto=require('crypto'),sock=require('net'),{spawn}=require('child_process');
const HF='https://huggingface.co',root=()=>path.join(app.getPath('userData'),'models'),jobs=new Map();
const safeId=id=>{if(!/^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(id))throw new Error('bad model name');return id};
function local(id,file){
  if(!/\.gguf$/i.test(file)||file.split(/[\\/]/).includes('..'))throw new Error('bad file name');
  return path.join(root(),safeId(id).replace('/','__'),...file.split('/'));
}
async function get(url,opt){
  const r=await net.fetch(url,opt);
  if(r.status===401||r.status===403)throw new Error('this model is private or needs you to accept its terms on Hugging Face');
  if(!r.ok)throw new Error('Hugging Face answered '+r.status);
  return r;
}
// one row per quant: split files are grouped together
function group(id,files){
  const out=new Map();
  for(const f of files){
    const name=f.path.replace(/-\d{5}-of-\d{5}(?=\.gguf$)/i,''),g=out.get(name)||{name,size:0,files:[]};
    g.size+=f.size;g.files.push({path:f.path,size:f.size});out.set(name,g);
  }
  return[...out.values()].map(g=>{
    const paths=g.files.map(f=>local(id,f.path)).sort();
    return{...g,label:g.name.match(/(?:I?Q\d\w*|TQ\d\w*|BF16|F16|F32)(?=[.\-/]|$)/i)?.[0].toUpperCase()||'GGUF',local:paths.every(p=>fs.existsSync(p))?paths:null};
  }).sort((a,b)=>a.size-b.size);
}
ipcMain.handle('hf-search',async(_,{q,task,next})=>{
  const url=next?.startsWith(HF+'/api/')?next:HF+'/api/models?'+new URLSearchParams({filter:'gguf',...(task!=='all'&&{pipeline_tag:task}),sort:'downloads',direction:-1,limit:40,search:q});
  const r=await get(url);
  return{next:r.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1],models:(await r.json()).map(m=>({id:m.id,downloads:m.downloads,likes:m.likes}))};
});
ipcMain.handle('hf-files',async(_,id)=>group(id,(await(await get(`${HF}/api/models/${safeId(id)}/tree/main?recursive=true`)).json()).filter(f=>f.type==='file'&&/\.gguf$/i.test(f.path))));
ipcMain.handle('hf-mine',()=>{
  if(!fs.existsSync(root()))return[];
  return fs.readdirSync(root()).flatMap(d=>{
    const id=d.replace('__','/'),base=path.join(root(),d);
    const files=fs.readdirSync(base,{recursive:true}).map(String).filter(f=>/\.gguf$/i.test(f)).map(f=>({path:f.split(path.sep).join('/'),size:fs.statSync(path.join(base,f)).size}));
    // half of a split model is not loadable, so it is not listed
    return group(id,files).filter(g=>+(g.files[0].path.match(/-of-(\d{5})\.gguf$/i)?.[1]||1)===g.files.length).map(g=>({...g,id}));
  });
});
ipcMain.on('hf-cancel',(_,name)=>jobs.get(name)?.abort());
ipcMain.handle('hf-get',async(e,id,g)=>{
  const key=id+'/'+g.name;if(jobs.has(key))throw new Error('already downloading');
  const stop=new AbortController();jobs.set(key,stop);
  let done=0,told=0;const out=[];
  try{
    for(const f of g.files){
      const to=local(id,f.path),part=to+'.part';fs.mkdirSync(path.dirname(to),{recursive:true});out.push(to);
      if(fs.existsSync(to)){done+=f.size;continue}
      let have=fs.existsSync(part)?fs.statSync(part).size:0;
      if(have<f.size){
        const r=await get(`${HF}/${id}/resolve/main/${f.path.split('/').map(encodeURIComponent).join('/')}`,{signal:stop.signal,headers:have?{Range:`bytes=${have}-`}:{}});
        if(r.status!==206)have=0;
        const h=await fs.promises.open(part,have?'a':'w');done+=have;
        try{
          for await(const c of r.body){
            await h.write(c);done+=c.length;
            if(Date.now()-told>300){told=Date.now();e.sender.send('hf-progress',{key,done,total:g.size})}
          }
        }finally{await h.close()}
      }else done+=have;
      if(fs.statSync(part).size!==f.size){if(fs.statSync(part).size>f.size)fs.rmSync(part);throw new Error('download is incomplete, press Download to resume')}
      fs.renameSync(part,to);
    }
    return out.sort();
  }finally{jobs.delete(key)}
});

const voice=f=>path.join(app.isPackaged?process.resourcesPath:__dirname,'voice',f),key=crypto.randomBytes(24).toString('hex');
let ear,ready;
const listen=()=>ready||=(async()=>{
  if(!['engine.exe','tiny.gguf','whistle.gguf','silero.bin'].every(f=>fs.existsSync(voice(f))))throw new Error('voice files are missing, build the app with the GitHub workflow');
  const port=await new Promise(r=>{const s=sock.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
  let log='',dead=false;
  // the engine insists on a language model, so it gets a 1 MB placeholder
  const p=ear=spawn(voice('engine.exe'),['--server','-m',voice('tiny.gguf'),'--stt-model',voice('whistle.gguf'),'--stt-vad-model',voice('silero.bin'),'--host','127.0.0.1','--port',String(port),'--api-key',key,'-c','128','-ngl','0'],{windowsHide:true});
  p.stderr.on('data',d=>log=(log+d).slice(-300));p.stdout.resume();
  const gone=e=>{dead=true;if(e?.message)log=e.message;if(ear===p)ready=null};p.on('error',gone);p.on('exit',()=>gone());
  for(const until=Date.now()+60000;!dead&&Date.now()<until;){
    try{if((await fetch(`http://127.0.0.1:${port}/health`)).ok)return port}catch{}
    await new Promise(r=>setTimeout(r,200));
  }
  p.kill();throw new Error('the speech engine did not start. '+log.trim().split('\n').pop());
})().catch(e=>{ready=null;throw e});
ipcMain.handle('transcribe',async(_,wav)=>{
  const port=await listen(),body=new FormData();body.append('file',new Blob([wav],{type:'audio/wav'}),'speech.wav');
  const r=await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions`,{method:'POST',headers:{Authorization:'Bearer '+key},body,signal:AbortSignal.timeout(60000)});
  if(!r.ok)throw new Error((await r.text()).slice(0,150));
  return(await r.json()).text||'';
});
app.on('will-quit',()=>ear?.kill());
