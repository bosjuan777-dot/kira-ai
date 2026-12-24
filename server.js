'use strict';
require('dotenv').config();
const express=require('express');
const path=require('path');
const crypto=require('crypto');
const net=require('net');
const fs=require('fs');
const helmet=require('helmet');
const {Pool}=require('pg');
const app=express(),PORT=process.env.PORT||3000;
// Tanpa APP_PASSWORD server hanya melayani perangkat ini. Untuk dibuka ke jaringan atau hosting, wajib pakai sandi.
const APP_PASSWORD=process.env.APP_PASSWORD||'';
if(APP_PASSWORD&&(APP_PASSWORD.length<8||/^(replace|ganti)/i.test(APP_PASSWORD))){console.error('APP_PASSWORD minimal 8 karakter dan bukan contoh.');process.exit(1);}
const HOST=APP_PASSWORD?(process.env.HOST||'0.0.0.0'):'127.0.0.1';
const VAULT_FILE=path.join(__dirname,'data','ai-vault.enc'),KEY_FILE=path.join(__dirname,'data','vault.key');
const db=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:process.env.DATABASE_SSL_REJECT_UNAUTHORIZED!=='false'}:undefined,max:5,idleTimeoutMillis:30000,connectionTimeoutMillis:10000}):null;
let dbReady=false;
async function initDatabase(){if(!db)return;await db.query(`CREATE TABLE IF NOT EXISTS nexus_workspaces (user_sub TEXT PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);await db.query(`CREATE TABLE IF NOT EXISTS nexus_audit_log (id BIGSERIAL PRIMARY KEY, user_sub TEXT, event TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);dbReady=true;}
const OWNER='owner';
app.disable('x-powered-by');
app.set('trust proxy',process.env.TRUST_PROXY==='1'?1:false);
app.use(helmet({crossOriginEmbedderPolicy:false,referrerPolicy:{policy:'strict-origin-when-cross-origin'},contentSecurityPolicy:{directives:{upgradeInsecureRequests:process.env.FORCE_HTTPS==='true'?[]:null,defaultSrc:["'self'"],scriptSrc:["'self'","'unsafe-inline'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'",'data:','https:'],connectSrc:["'self'",'https:'],objectSrc:["'none'"],baseUri:["'self'"],frameAncestors:["'none'"],formAction:["'self'"]}}}));
const failures=new Map();
app.use((req,res,next)=>{
 if(req.path==='/health')return next();
 if(!APP_PASSWORD){
  // Menolak nama host asing agar situs lain tidak bisa menjangkau server lokal lewat DNS rebinding.
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.get('host')||'')?next():res.status(403).json({error:'Atur APP_PASSWORD untuk membuka server dari alamat lain.'});
 }
 const ip=req.ip||'unknown',now=Date.now();let f=failures.get(ip);if(!f||now-f.start>15*60*1000)f={start:now,count:0};
 if(f.count>=20)return res.status(429).json({error:'Terlalu banyak sandi salah. Coba lagi nanti.'});
 const given=Buffer.from((req.get('authorization')||'').replace(/^Basic /,''),'base64').toString('utf8');
 const hash=x=>crypto.createHash('sha256').update(x).digest();
 if(given&&crypto.timingSafeEqual(hash(given.slice(given.indexOf(':')+1)),hash(APP_PASSWORD)))return next();
 if(given){f.count++;failures.set(ip,f);}
 res.set('WWW-Authenticate','Basic realm="NEXUS Kira", charset="UTF-8"').status(401).json({error:'Sandi aplikasi diperlukan.'});
});
app.use(express.json({limit:'6mb',strict:true}));
const rate=(windowMs,max)=>{const buckets=new Map();return (req,res,next)=>{const key=req.ip||'unknown',now=Date.now();let b=buckets.get(key);if(!b||now-b.start>windowMs)b={start:now,count:0};b.count++;buckets.set(key,b);if(b.count>max)return res.status(429).json({error:'Terlalu banyak permintaan. Coba lagi nanti.'});next();};};
const aiRate=rate(60*1000,30),adminRate=rate(60*1000,40);
function sameOrigin(req,res,next){const origin=req.get('origin');if(origin){try{if(new URL(origin).host!==req.get('host'))return res.status(403).json({error:'Origin tidak diizinkan.'});}catch{return res.status(403).json({error:'Origin tidak valid.'});}}next();}
const envKeys=name=>String(process.env[name]||'').split(',').map(x=>x.trim()).filter(x=>x&&x!=='replace-me');
const keysOf=p=>p.keyEnv?envKeys(p.keyEnv):(p.apiKeys||(p.apiKey?[p.apiKey]:[]));
function parseProviders(){let raw=[];try{raw=JSON.parse(process.env.AI_PROVIDERS||'[]');}catch{console.error('AI_PROVIDERS bukan JSON valid; semua provider dinonaktifkan.');}
 return raw.filter(p=>p&&typeof p.id==='string'&&/^[a-z0-9_-]{2,40}$/i.test(p.id)&&typeof p.name==='string'&&typeof p.baseUrl==='string'&&typeof p.model==='string'&&typeof p.keyEnv==='string'&&envKeys(p.keyEnv).length).map(p=>({...p,baseUrl:p.baseUrl.replace(/\/+$/,'')}));}
// Kunci vault: ADMIN_VAULT_SECRET bila diisi, selain itu dibuat otomatis di data/vault.key.
function vaultKey(){let secret=process.env.ADMIN_VAULT_SECRET||'';
 if(secret&&(secret.length<32||/^(replace|ganti)/i.test(secret)))throw new Error('ADMIN_VAULT_SECRET harus acak, minimal 32 karakter.');
 if(!secret){fs.mkdirSync(path.dirname(KEY_FILE),{recursive:true,mode:0o700});try{secret=fs.readFileSync(KEY_FILE,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;secret=crypto.randomBytes(32).toString('hex');fs.writeFileSync(KEY_FILE,secret,{mode:0o600,flag:'wx'});}}
 return crypto.createHash('sha256').update(secret).digest();}
function readVault(){try{const raw=fs.readFileSync(VAULT_FILE,'utf8');const v=JSON.parse(raw);const decipher=crypto.createDecipheriv('aes-256-gcm',vaultKey(),Buffer.from(v.iv,'base64'));decipher.setAuthTag(Buffer.from(v.tag,'base64'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(v.data,'base64')),decipher.final()]).toString('utf8'));}catch(e){if(e.code==='ENOENT')return [];if(e.message.includes('ADMIN_VAULT_SECRET'))throw e;throw new Error('Vault AI tidak dapat dibuka. Periksa secret atau file vault.');}}
function writeVault(items){const dir=path.dirname(VAULT_FILE);fs.mkdirSync(dir,{recursive:true,mode:0o700});const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',vaultKey(),iv);const data=Buffer.concat([cipher.update(JSON.stringify(items),'utf8'),cipher.final()]);fs.writeFileSync(VAULT_FILE,JSON.stringify({iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')}),{mode:0o600});}
let vaultProviders=[];try{vaultProviders=readVault();}catch(e){console.error(e.message);}
let providers=[...parseProviders(),...vaultProviders];
function refreshProviders(){providers=[...parseProviders(),...readVault()];}
const providerId=x=>typeof x==='string'&&/^[a-z0-9_-]{2,40}$/i.test(x);
const safeModels=()=>providers.filter(p=>p.enabled!==false&&keysOf(p).length).map(p=>({id:p.id,name:p.name+' · '+p.model,model:p.model,group:p.name}));
const withAll=list=>list.length>1?[...list,{id:'all',name:'All · gabungan semua AI',model:'all',group:'Gabungan'}]:list;
// Mode All: tiap koneksi menjawab sendiri, gagal satu tidak menggagalkan yang lain.
async function askOne(p,messages,max_tokens,outer){const c=new AbortController(),stop=()=>c.abort(),t=setTimeout(stop,45000);outer.addEventListener('abort',stop);
 try{for(const key of keysOf(p)){const r=await ask(p,key,{model:p.model,messages,stream:false,max_tokens},c.signal);if([401,402,403,429].includes(r.status))continue;if(!r.ok)return null;const text=(await r.json()).choices?.[0]?.message?.content;return text?{p,text}:null;}return null;}
 catch{return null;}finally{clearTimeout(t);outer.removeEventListener('abort',stop);}}
const mask=k=>'••••'+String(k).slice(-4);
function safeUrl(value){let u;try{u=new URL(value);}catch{return '';}
 const h=u.hostname.toLowerCase(),v4=net.isIP(h)===4;
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||h==='localhost'||h.endsWith('.local')||h.endsWith('.internal')||(v4&&/^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h))||(h.startsWith('[')&&/^\[(::|f[cd]|fe80)/.test(h)))return '';
 return value.replace(/\/+$/,'');}
// Menerima satu atau banyak key, dipisah baris, spasi, atau koma.
const splitKeys=v=>[...new Set(String(v||'').split(/[\s,]+/).filter(Boolean))];
const badKeys=list=>!list.length||list.length>20||list.some(k=>k.length<8||k.length>500||/[^\x21-\x7e]/.test(k));
const guard=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){console.error(e.message);if(!res.headersSent)res.status(500).json({error:e.message});}};
app.get('/api/ai/models',(req,res)=>res.json({models:withAll(safeModels())}));
app.get('/api/providers',adminRate,guard((req,res)=>{refreshProviders();res.json({providers:providers.map(p=>({id:p.id,name:p.name,model:p.model,baseUrl:p.baseUrl,enabled:p.enabled!==false,fromEnv:!!p.keyEnv,keys:keysOf(p).map(mask)}))});}));
app.post('/api/providers',adminRate,sameOrigin,guard((req,res)=>{const {name,baseUrl,model}=req.body||{},keys=splitKeys(req.body?.apiKeys),url=safeUrl(baseUrl);
 if(typeof name!=='string'||name.trim().length<2||name.length>60)return res.status(400).json({error:'Nama harus 2 sampai 60 karakter.'});
 if(!url)return res.status(400).json({error:'Base URL harus HTTPS dan bukan alamat lokal.'});
 if(typeof model!=='string'||!model.trim()||model.length>120)return res.status(400).json({error:'Nama model wajib diisi.'});
 if(badKeys(keys))return res.status(400).json({error:'Isi 1 sampai 20 API key yang valid.'});
 const items=readVault();if(items.length>=30)return res.status(400).json({error:'Maksimal 30 koneksi.'});
 const id='ai-'+crypto.randomBytes(6).toString('hex');items.push({id,name:name.trim(),baseUrl:url,model:model.trim(),apiKeys:keys,enabled:true});
 writeVault(items);refreshProviders();res.status(201).json({ok:true,id});}));
app.patch('/api/providers/:id',adminRate,sameOrigin,guard((req,res)=>{const items=readVault(),p=items.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Koneksi tidak ditemukan.'});
 const {enabled,model,addKeys,removeKey}=req.body||{};let keys=keysOf(p);
 if(typeof enabled==='boolean')p.enabled=enabled;
 if(typeof model==='string'&&model.trim()&&model.length<=120)p.model=model.trim();
 if(addKeys!==undefined){const extra=splitKeys(addKeys);keys=[...new Set([...keys,...extra])];if(badKeys(extra)||badKeys(keys))return res.status(400).json({error:'Key tidak valid atau lebih dari 20.'});}
 if(Number.isInteger(removeKey)){if(keys.length<2)return res.status(400).json({error:'Key terakhir: hapus koneksinya saja.'});keys=keys.filter((_,i)=>i!==removeKey);}
 p.apiKeys=keys;delete p.apiKey;writeVault(items);refreshProviders();res.json({ok:true});}));
app.delete('/api/providers/:id',adminRate,sameOrigin,guard((req,res)=>{const items=readVault(),next=items.filter(x=>x.id!==req.params.id);if(next.length===items.length)return res.status(404).json({error:'Koneksi tidak ditemukan.'});writeVault(next);refreshProviders();res.json({ok:true});}));
// Daftar model diambil langsung dari provider agar nama model tidak perlu ditebak.
app.post('/api/providers/list-models',adminRate,sameOrigin,guard(async(req,res)=>{const url=safeUrl(req.body?.baseUrl),keys=splitKeys(req.body?.apiKeys);
 if(!url||badKeys(keys))return res.status(400).json({error:'Isi Base URL dan API key dulu.'});
 let r;for(const key of keys){r=await fetch(url+'/models',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)}).catch(()=>null);if(r?.ok)break;}
 if(!r?.ok)return res.status(502).json({error:'Daftar model tidak bisa diambil. Periksa key, atau ketik nama model sendiri.'});
 const d=await r.json().catch(()=>({}));res.json({models:(d.data||[]).map(m=>String(m.id||'').replace(/^models\//,'')).filter(Boolean).slice(0,500)});}));
const ask=(p,key,body,signal)=>fetch(p.baseUrl+'/chat/completions',{method:'POST',redirect:'error',signal,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(body)});
app.post('/api/providers/:id/test',adminRate,sameOrigin,guard(async(req,res)=>{refreshProviders();const p=providers.find(x=>x.id===req.params.id);if(!p)return res.status(404).json({error:'Koneksi tidak ditemukan.'});
 const results=[];for(const key of keysOf(p)){const r=await ask(p,key,{model:p.model,messages:[{role:'user',content:'Reply with OK'}],max_tokens:8},AbortSignal.timeout(15000)).catch(()=>null);results.push(mask(key)+': '+(r?.ok?'berhasil':r?'HTTP '+r.status:'tidak tersambung'));}
 res.json({message:results.join(' · ')});}));
const turn=new Map();
app.post('/api/ai/chat',aiRate,sameOrigin,async(req,res)=>{
 let {provider,messages,max_tokens}=req.body||{};
 if(!Array.isArray(messages)||messages.length<1||messages.length>40||messages.reduce((n,m)=>n+String(m?.content||'').length,0)>200000||messages.some(m=>!m||!['system','user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>100000))return res.status(400).json({error:'Format pesan tidak valid.'});
 const usable=providers.filter(x=>x.enabled!==false&&keysOf(x).length);let p=usable.find(x=>x.id===provider)||usable[0];
 if(!p)return res.status(503).json({error:'Belum ada koneksi AI aktif. Tambahkan di Pengaturan.'});
 const keys=keysOf(p),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
 res.on('close',()=>{if(!res.writableEnded)controller.abort();});
 if(provider==='all'&&usable.length>1&&(Number(max_tokens)||4500)>=2000){
  const got=(await Promise.all(usable.slice(0,6).map(x=>askOne(x,messages,4096,controller.signal)))).filter(Boolean);
  if(!got.length){clearTimeout(timer);return res.status(502).json({error:'Semua koneksi AI gagal menjawab. Tes tiap koneksi di Pengaturan.'});}
  p=got[0].p;
  if(got.length>1){const note='Berikut draf jawaban dari beberapa AI untuk pesan terakhir pengguna. Gabungkan menjadi satu jawaban terbaik: ambil bagian yang benar, perbaiki yang keliru, jangan sebut adanya draf.\n\n'+got.map((g,i)=>'Draf '+(i+1)+':\n'+g.text.slice(0,12000)).join('\n\n');
   messages=messages[0].role==='system'?[{role:'system',content:messages[0].content+'\n\n'+note},...messages.slice(1)]:[{role:'system',content:note},...messages];}
 }
 const body={model:p.model,messages,stream:true,...(/gpt-oss/i.test(p.model)?{reasoning_effort:'low'}:{}),max_tokens:Math.min(Math.max(Number(max_tokens)||4500,128),8192)};
 try{
  let upstream;const first=turn.get(p.id)||0;
  // Key yang kuotanya habis atau ditolak dilewati, lalu dicoba key berikutnya.
  for(let n=0;n<keys.length;n++){const i=(first+n)%keys.length;upstream=await ask(p,keys[i],body,controller.signal);
   if(![401,402,403,429].includes(upstream.status)){turn.set(p.id,i);break;}}
  if(!upstream.ok){const status=upstream.status;return res.status(status===429?429:502).json({error:status===429?'Provider sedang membatasi permintaan (semua key kena batas).':status===413?'Permintaan terlalu besar untuk kuota provider ini.':`Provider ${p.name} gagal (HTTP ${status}). Periksa key dan nama model.`});}
  res.status(200);res.set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no','Connection':'keep-alive'});
  const reader=upstream.body.getReader();
  for(;;){const {done,value}=await reader.read();if(done)break;if(!res.write(value))await new Promise(resolve=>res.once('drain',resolve));}
  res.end();
 }catch(e){if(!res.headersSent)res.status(502).json({error:e.name==='AbortError'?'Permintaan AI dibatalkan atau kehabisan waktu.':'Tidak dapat menghubungi provider AI.'});else res.end();}
 finally{clearTimeout(timer);}
});
app.get('/api/workspace',async(req,res)=>{if(!dbReady)return res.status(503).json({error:'Database belum siap. Atur DATABASE_URL dan restart server.'});try{// Bila belum ada data pemilik, pakai data terbaru dari versi lama (akun Google).
 const r=await db.query('SELECT data,updated_at FROM nexus_workspaces ORDER BY (user_sub=$1) DESC,updated_at DESC LIMIT 1',[OWNER]);res.json({workspace:r.rows[0]?.data||null,updatedAt:r.rows[0]?.updated_at||null});}catch(e){console.error('workspace read failed:',e.message);res.status(500).json({error:'Tidak dapat membaca workspace dari database.'});}});
app.put('/api/workspace',sameOrigin,async(req,res)=>{if(!dbReady)return res.status(503).json({error:'Database belum siap. Atur DATABASE_URL dan restart server.'});const data=req.body?.workspace;if(!data||typeof data!=='object'||Array.isArray(data)||JSON.stringify(data).length>5*1024*1024)return res.status(400).json({error:'Data workspace tidak valid atau terlalu besar (maksimal 5 MB).'});try{await db.query('INSERT INTO nexus_workspaces(user_sub,data) VALUES($1,$2::jsonb) ON CONFLICT(user_sub) DO UPDATE SET data=EXCLUDED.data,updated_at=NOW()',[OWNER,JSON.stringify(data)]);await db.query('INSERT INTO nexus_audit_log(user_sub,event) VALUES($1,$2)',[OWNER,'workspace_saved']);res.json({ok:true});}catch(e){console.error('workspace save failed:',e.message);res.status(500).json({error:'Tidak dapat menyimpan workspace ke database.'});}});
app.use(express.static(path.join(__dirname,'public'),{maxAge:'1h',etag:true}));
app.get('/health',(req,res)=>res.status(dbReady?200:503).json({ok:dbReady,app:'NEXUS Kira 16',database:dbReady?'connected':'not_ready',aiProviders:providers.length}));
(async()=>{try{if(db){await initDatabase();console.log('PostgreSQL connected.');}else console.warn('DATABASE_URL belum diatur; sinkronisasi workspace database belum aktif.');app.listen(PORT,HOST,()=>console.log(`NEXUS Kira 16 listening on ${HOST}:${PORT}; AI providers: ${providers.length}`));}catch(e){console.error('Database initialization failed:',e.message);process.exit(1);}})();
process.on('SIGTERM',async()=>{if(db)await db.end();process.exit(0);});
