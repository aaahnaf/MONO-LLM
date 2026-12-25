const fs=require('fs'),esbuild=require('esbuild');
const js=esbuild.buildSync({entryPoints:['src/app.js'],bundle:true,format:'esm',minify:true,write:false,logLevel:'error'}).outputFiles[0].text.replace(/<\/script/g,'<\\/script');
const wasm=fs.readFileSync('node_modules/@wllama/wllama/esm/wasm/wllama.wasm').toString('base64');
const tags='<script type="text/plain" id="wasm">'+wasm+'</script><script type="module">'+js+'</script>';
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',fs.readFileSync('src/page.html','utf8').replace('<!--SCRIPTS-->',()=>tags));
