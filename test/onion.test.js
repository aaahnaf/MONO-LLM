// node --test : a fake Tor SOCKS port with fake onion sites behind it
const test=require('node:test'),assert=require('node:assert'),net=require('net'),http=require('http'),zlib=require('zlib'),crypto=require('crypto');
const {browse,parse}=require('../onion');
const on=c=>c.repeat(56)+'.onion',E=on('e'),A=on('a'),B=on('b'),D=on('d'),C=on('c'),F=on('f'),G=on('g');
const asked=[],posts=[];let canary=0;

const site=http.createServer((q,r)=>{
  const host=q.headers.host,u=new URL(q.url,'http://'+host);
  const html=(b,h={})=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8',...h});r.end(b)};
  const go=to=>{r.writeHead(302,{Location:to});r.end()};
  if(u.pathname==='/canary'){canary++;return html('leak')}
  if(host===E){
    if(u.pathname==='/blacklist/banned/')return html(crypto.createHash('md5').update(B).digest('hex'));
    if(u.pathname==='/')return html('<form action="/search/"><input name="q"><input type="hidden" name="tok" value="7"></form>');
    assert.equal(u.searchParams.get('tok'),'7');
    return html([A,B,D].map(h=>`<li><a href="/search/redirect?search_term=x&amp;redirect_url=http://${h}/">Site ${h[0]}</a><p>About ${h[0]}</p></li>`).join(''));
  }
  if(host===C)return html(`<title>Quiet forum</title>forum talk<a href="http://${G}/">Next</a>`);
  if(host===G)return html('<title>Far forum</title>forum archive');
  if(host===F)return html('<title>forum xxx</title>adult forum');
  if(u.pathname==='/')return html(`<title>Forum A</title><a href="/news">News</a><a href="/trap">Trap</a><a href="http://${B}/">Banned</a><a href="https://example.com/">Clear</a><a href="http://${C}/">Quiet</a><a href="http://${F}/">Other</a><a href="/files/memo.pdf">Memo</a>
    <form action="/find"><input type="search" name="q"></form><form method="post" action="/post"><input type="hidden" name="csrf" value="tok9"><textarea name="msg"></textarea></form>`,{'Set-Cookie':'sid=abc; Path=/'});
  if(u.pathname==='/news'){r.writeHead(200,{'Content-Type':'text/html','Content-Encoding':'gzip'});return r.end(zlib.gzipSync('<title>News</title><p>Caf&eacute; &amp; headlines &#x263a;</p>'))}
  if(u.pathname==='/trap')return go(`http://127.0.0.1:${site.address().port}/canary`);
  if(u.pathname==='/find')return html('<title>Found</title>results for '+u.searchParams.get('q'));
  if(u.pathname==='/post'){let b='';q.on('data',d=>b+=d);return q.on('end',()=>{posts.push([b,q.headers.cookie]);go('/thanks')})}
  if(u.pathname==='/thanks')return html('<title>Thanks</title>posted');
  r.writeHead(404);r.end();
});
const tor=net.createServer(c=>{
  let step=0;c.on('error',()=>{});
  const data=d=>{
    if(step===0){step=1;return c.write(Buffer.from([5,2]))}
    if(step===1){step=2;return c.write(Buffer.from([1,0]))}
    const host=d.subarray(5,5+d[4]).toString();asked.push(host);
    if(host===D)return c.end(Buffer.from([5,4,0,1,0,0,0,0,0,0]));
    c.off('data',data);
    const up=net.connect(site.address().port,'127.0.0.1',()=>{c.write(Buffer.from([5,0,0,1,0,0,0,0,0,0]));c.pipe(up).pipe(c)});
    up.on('error',()=>c.destroy());
  };
  c.on('data',data);
});
const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',r));
test.before(async()=>{await listen(site);await listen(tor)});
test.after(()=>{tor.close();site.close()});

const run=(task,script,extra={})=>{
  const prompts=[],steps=[...script];
  return browse(task,{ports:[tor.address().port],engines:['http://'+E],ask:async m=>{prompts.push(m[1].content);return steps.shift()||{action:'done',n:0,text:''}},...extra}).then(pages=>({pages,prompts,text:JSON.stringify(pages)}));
};
const act=(action,n=0,text='',values)=>({action,n,text,...(values&&{values})});

test('search keeps only live, unbanned sites; open and search form work',async()=>{
  const x=await run('find forums',[act('search',0,'forum'),act('open',1),act('open',1),act('open',1)]);
  assert.match(x.pages[0].extract,new RegExp(A));
  assert.doesNotMatch(x.pages[0].extract,new RegExp(B+'|'+D));
  assert.match(x.text,/headlines ☺/);
  assert.ok(!asked.includes(B),'banned site must never be contacted');
  const y=await run(`look at ${A}.`,[act('form',1,'tor news')]);
  assert.match(y.text,/results for tor news/);
});
test('redirects cannot leave onion space',async()=>{
  const x=await run(`open http://${A}/`,[act('open',2)]);
  assert.equal(canary,0);
  assert.match(x.prompts[1],/failed: blocked address/);
  assert.ok(asked.every(h=>h.endsWith('.onion')));
});
test('posting needs the person to say yes',async()=>{
  const no=await run(`http://${A}/`,[act('form',2,'hello')],{confirm:async()=>false});
  assert.equal(posts.length,0);assert.match(no.prompts[1],/did not allow/);
  const yes=await run(`http://${A}/`,[act('form',2,'hello')],{confirm:async f=>f.values.msg==='hello'});
  assert.deepEqual(posts,[['csrf=tok9&msg=hello','sid=abc']]);
  assert.match(yes.text,/posted/);
});
test('works when the model cannot answer at all',async()=>{
  const x=await run('forum',[],{ask:async()=>{throw new Error('no json')}});
  assert.match(x.text,/Forum A/);
});
test('stop, missing Tor and abuse requests',async()=>{
  const c=new AbortController();c.abort();
  await assert.rejects(run('forum',[],{signal:c.signal}));
  await assert.rejects(run('forum',[],{ports:[1]}),/Tor is not running/);
  await assert.rejects(run('child porn',[]),/not allowed/);
});
test('parser handles relative links and select defaults',()=>{
  const p=parse('<a href="b?x=1&amp;y=2#f">B</a><form><select name="s"><option value="1"><option value="2" selected></select></form>',`http://${A}/d/`);
  assert.equal(p.links[0].url,`http://${A}/d/b?x=1&y=2`);
  assert.equal(p.forms[0].fields[0].value,'2');
});

test('direct search lists only online sites',async()=>{
  const {research}=require('../onion');
  const r=await research('find active sites about news on tor',{ports:[tor.address().port],engines:['http://'+E]});
  assert.ok(r.length&&r[0].list);
  assert.ok(r.every(x=>x.url.includes('.onion')));
});

test('deeper search finds unlisted and adult sites but skips child-exploitation and banned ones',async()=>{
  const {research}=require('../onion');
  const r=await research('find secret sites about forum',{ports:[tor.address().port],engines:['http://'+E]});
  const got=JSON.stringify(r.map(x=>x.url));
  assert.ok(got.includes(C));
  assert.ok(got.includes(F),'adult-content results are no longer filtered');
  assert.ok(!got.includes(B),'abuse-blocklisted sites remain blocked');
});

test('deepest search goes more than one link out',async()=>{
  const {research}=require('../onion');
  const r=await research('find the deepest sites about forum',{ports:[tor.address().port],engines:['http://'+E]});
  assert.ok(r.some(x=>x.url.includes(G)&&x.linked===2));
});

test('news questions read official newsrooms and keep evidence',async()=>{
  const {research}=require('../onion');
  const r=await research('news about headlines',{ports:[tor.address().port],engines:['http://'+E],newsrooms:[{name:'Test Desk',url:'http://'+A+'/'}]});
  assert.ok(r[0].official&&r[0].at&&/^[0-9a-f]{64}$/.test(r[0].hash));
});

test('investigations list linked documents',async()=>{
  const {research}=require('../onion');
  const r=await research('find sites about what the forum is hiding',{ports:[tor.address().port],engines:['http://'+E],newsrooms:[]});
  assert.ok(r.some(x=>x.docs.some(d=>d.endsWith('memo.pdf'))));
});
