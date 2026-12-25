const {contextBridge,ipcRenderer:ipc,webUtils}=require('electron');
let cb=()=>{};
ipc.on('site',(_,u)=>cb(u));
contextBridge.exposeInMainWorld('native',{
  load:(files,o)=>ipc.invoke('load',files.map(f=>webUtils.getPathForFile(f)),o),
  unload:()=>ipc.invoke('unload'),
  web:(q,onion,onSite)=>{cb=onSite;return ipc.invoke('web',q,onion)},
  cancel:()=>ipc.send('cancel'),
  stopGen:()=>ipc.send('stopgen'),
  desktop:v=>ipc.invoke('desk-enable',v)
});
contextBridge.exposeInMainWorld('desk',{
  run:t=>ipc.send('desk-run',t),
  answer:v=>ipc.send('desk-answer',v),
  close:()=>ipc.send('desk-close'),
  onStatus:f=>ipc.on('desk-status',(_,s)=>f(s))
});
