const {contextBridge,ipcRenderer:ipc,webUtils}=require('electron');
let cb=()=>{};
ipc.on('site',(_,u)=>cb(u));
contextBridge.exposeInMainWorld('native',{
  load:(files,o)=>ipc.invoke('load',files.map(f=>webUtils.getPathForFile(f)),o),
  unload:()=>ipc.invoke('unload'),
  web:(q,onion,onSite)=>{cb=onSite;return ipc.invoke('web',q,onion)},
  cancel:()=>ipc.send('cancel')
});
