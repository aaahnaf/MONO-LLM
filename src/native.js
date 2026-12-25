// same interface as the old in-browser engine, but talks to native llama-server
const uri=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(new Blob([b]))});
export class Native{
  async loadModel(files,o){this.info=await window.native.load([...files],o)}
  async grow(){this.info.ctx=await window.native.grow()}
  async exit(){await window.native.unload()}
  supportInputModality(k){return this.info[k==='audio'?'audio':'vision']}
  async createChatCompletion({messages,abortSignal,onData,...rest}){
    messages=await Promise.all(messages.map(async m=>!Array.isArray(m.content)?m:{...m,content:await Promise.all(m.content.map(async p=>p.type==='audio'?{type:'input_audio',input_audio:{data:(await uri(p.data)).split(',')[1],format:p.format}}:p.type==='image'?{type:'image_url',image_url:{url:await uri(p.data)}}:p))}));
    abortSignal?.addEventListener('abort',()=>window.native.stopGen());
    const r=await fetch('/v1/chat/completions',{method:'POST',signal:abortSignal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...rest,messages,cache_prompt:true})});
    if(!r.ok)throw new Error((await r.text()).slice(0,300));
    const rd=r.body.pipeThrough(new TextDecoderStream()).getReader();let buf='';
    for(;;){
      const {value,done}=await rd.read();if(done)break;
      const lines=(buf+value).split('\n');buf=lines.pop();
      for(const l of lines){
        if(!l.startsWith('data: ')||l.includes('[DONE]'))continue;
        const j=JSON.parse(l.slice(6));if(j.error)throw new Error(j.error.message);onData(j);
      }
    }
  }
}
