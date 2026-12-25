const fs=require('fs'),esbuild=require('esbuild');
const js=esbuild.buildSync({entryPoints:['src/app.js'],bundle:true,format:'esm',minify:true,write:false,logLevel:'error'}).outputFiles[0].text.replace(/<\/script/g,'<\\/script');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',fs.readFileSync('src/page.html','utf8').replace('<!--SCRIPTS-->',()=>'<script type="module">'+js+'</script>'));
