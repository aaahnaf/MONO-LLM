// click to talk; a pause, or a second click, stops
globalThis.Mic=(btn,done,fail)=>{
  let live=null,pending=null;
  // forget words that are still being worked on
  const drop=()=>{pending=null;btn.classList.remove('wait')};
  const wav=chunks=>{
    const n=chunks.reduce((a,c)=>a+c.length,0),v=new DataView(new ArrayBuffer(44+n*2)),str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
    str(0,'RIFF');v.setUint32(4,36+n*2,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*2,true);
    let o=44;for(const c of chunks)for(const x of c){v.setInt16(o,Math.max(-1,Math.min(1,x))*32767,true);o+=2}
    return new Uint8Array(v.buffer);
  };
  const stop=async(keep,paused)=>{
    const m=live;if(!m)return;live=null;btn.classList.remove('on');
    m.stream?.getTracks().forEach(t=>t.stop());m.ctx?.close();
    if(!keep||!m.heard)return;
    const job=pending={};btn.classList.add('wait');
    try{const text=(await voice.transcribe(wav(m.chunks))).trim();if(pending!==job)return;if(text)done(text,paused);else fail('I did not catch any words')}
    catch(e){if(pending!==job)return;fail(e.message)}
    drop();
  };
  const start=async()=>{
    const m=live={chunks:[],heard:false,quiet:0,time:0};btn.classList.add('on');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(live!==m)return stream.getTracks().forEach(t=>t.stop());
      m.stream=stream;m.ctx=new AudioContext({sampleRate:16000});
      const node=m.ctx.createScriptProcessor(4096,1,1);
      node.onaudioprocess=e=>{
        if(live!==m)return;
        const d=e.inputBuffer.getChannelData(0),sec=d.length/16000;m.chunks.push(d.slice());m.time+=sec;
        if(Math.sqrt(d.reduce((a,x)=>a+x*x,0)/d.length)>.015){m.heard=true;m.quiet=0}else m.quiet+=sec;
        if(m.heard&&(m.quiet>1.6||m.time>60))stop(true,true);else if(!m.heard&&m.time>10){stop(false);fail('I heard nothing, check your microphone')}
      };
      m.ctx.createMediaStreamSource(stream).connect(node);node.connect(m.ctx.destination);
    }catch(e){if(live===m){stop(false);fail('microphone unavailable: '+e.message)}}
  };
  return{toggle(){if(speechSynthesis.speaking)return speechSynthesis.cancel();if(pending)return drop();live?stop(true,false):start()},off:()=>{drop();stop(false)}};
};
