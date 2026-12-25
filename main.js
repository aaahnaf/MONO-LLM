const {app,BrowserWindow,Menu,protocol,shell}=require('electron');
const fs=require('fs'),path=require('path');
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(()=>{
  const html=fs.readFileSync(path.join(__dirname,'dist','index.html'));
  // these two isolation headers let the model use several CPU cores
  protocol.handle('app',()=>new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'}}));
  Menu.setApplicationMenu(null);
  const win=new BrowserWindow({width:1100,height:760,minWidth:420,minHeight:560,backgroundColor:'#050505',title:'GGUF Chat'});
  win.webContents.setWindowOpenHandler(({url})=>{if(url.startsWith('https://'))shell.openExternal(url);return{action:'deny'}});
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.loadURL('app://chat/');
});
app.on('window-all-closed',()=>app.quit());
