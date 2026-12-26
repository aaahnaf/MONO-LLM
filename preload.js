const {contextBridge,ipcRenderer:ipc,webUtils}=require('electron');
let cb=()=>{};
ipc.on('site',(_,u)=>cb(u));
contextBridge.exposeInMainWorld('native',{
  load:(files,o)=>ipc.invoke('load',files.map(f=>typeof f==='string'?f:webUtils.getPathForFile(f)),o),
  unload:()=>ipc.invoke('unload'),
  grow:()=>ipc.invoke('grow'),
  onDesk:f=>ipc.on('desk-state',(_,t)=>f(t)),
  web:(q,onion,onSite)=>{cb=onSite;return ipc.invoke('web',q,onion)},
  cancel:()=>ipc.send('cancel'),
  stopGen:()=>ipc.send('stopgen'),
  desktop:v=>ipc.invoke('desk-enable',v),
  devGet:()=>ipc.invoke('dev-get'),
  devSave:o=>ipc.invoke('dev-save',o),
  devTest:()=>ipc.invoke('dev-test')
});
contextBridge.exposeInMainWorld('desk',{
  run:t=>ipc.send('desk-run',t),
  answer:v=>ipc.send('desk-answer',v),
  close:()=>ipc.send('desk-close'),
  onStatus:f=>ipc.on('desk-status',(_,s)=>f(s))
});

contextBridge.exposeInMainWorld('voice',{transcribe:wav=>ipc.invoke('transcribe',wav)});
contextBridge.exposeInMainWorld('hf',{
  search:o=>ipc.invoke('hf-search',o),
  files:id=>ipc.invoke('hf-files',id),
  mine:()=>ipc.invoke('hf-mine'),
  get:(id,g)=>ipc.invoke('hf-get',id,g),
  cancel:k=>ipc.send('hf-cancel',k),
  onProgress:f=>ipc.on('hf-progress',(_,p)=>f(p))
});
