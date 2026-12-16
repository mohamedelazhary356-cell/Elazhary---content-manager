
// Mohamed Elazhary Content Manager — external full system (Facebook + YouTube only)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,ROOT=__dirname,PUB=path.join(ROOT,'public'),DATA=path.join(ROOT,'data'),UP=path.join(ROOT,'uploads');
fs.mkdirSync(DATA,{recursive:true});fs.mkdirSync(UP,{recursive:true});
const STATE=path.join(DATA,'state.json'),SEED=path.join(DATA,'seed.json');
const seed=()=>JSON.parse(fs.readFileSync(SEED,'utf8'));
function ensure(s){s=s||{};for(const k of['questions','items','platforms','sourceFiles','competitors','lessons','experiments','jobs','notifications'])if(!Array.isArray(s[k]))s[k]=[];s.settings=s.settings||{};s.settings.phone=s.settings.phone||'01123855083';return s}
// ---------- persistent DB: DATABASE_URL (TiDB/MySQL or Postgres), fallback file+seed ----------
let db=null,dbMode='file';
async function initDb(){
  const url=process.env.DATABASE_URL; if(!url) return;
  try{
    if(/^postgres/.test(url)){const {Client}=require('pg');db=new Client({connectionString:url,ssl:{rejectUnauthorized:false}});await db.connect();
      await db.query('CREATE TABLE IF NOT EXISTS cm_state(id INT PRIMARY KEY,state JSONB,updated_at TIMESTAMPTZ DEFAULT now())');dbMode='postgres';}
    else{const mysql=require('mysql2/promise');db=await mysql.createConnection(url);
      await db.query('CREATE TABLE IF NOT EXISTS cm_state(id INT PRIMARY KEY,state LONGTEXT,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)');dbMode='mysql';}
    const cur=await dbGet(); if(!cur) await dbPut(ensure(seed())); // migration: seed once
    console.log('db',dbMode);
  }catch(e){console.error('DB init failed, file fallback:',e.message);db=null;dbMode='file';}
}
async function dbGet(){if(!db)return null;
  if(dbMode==='postgres'){const r=await db.query('SELECT state FROM cm_state WHERE id=1');return r.rows[0]?ensure(r.rows[0].state):null}
  const [r]=await db.query('SELECT state FROM cm_state WHERE id=1');return r[0]?ensure(JSON.parse(r[0].state)):null}
async function dbPut(s){if(!db)return;
  if(dbMode==='postgres')await db.query('INSERT INTO cm_state(id,state)VALUES(1,$1)ON CONFLICT(id)DO UPDATE SET state=$1,updated_at=now()',[JSON.stringify(s)]);
  else await db.query('INSERT INTO cm_state(id,state)VALUES(1,?)ON DUPLICATE KEY UPDATE state=VALUES(state)',[JSON.stringify(s)]);}
async function loadState(){const d=await dbGet().catch(()=>null);if(d)return d;
  try{return ensure(JSON.parse(fs.readFileSync(STATE,'utf8')))}catch{const s=ensure(seed());fs.writeFileSync(STATE,JSON.stringify(s));return s}}
async function saveState(s){s=ensure(s);fs.writeFileSync(STATE,JSON.stringify(s));await dbPut(s).catch(e=>console.error('db save',e.message));return s}
// ---------- duplicate guard ----------
const norm=t=>String(t||'').toLowerCase().replace(/[ً-ٰٟ]/g,'').replace(/[^a-z0-9؀-ۿ]+/g,' ').trim();
function dedupe(s){const seen=new Map(),removed=[];
  s.items=s.items.filter(i=>{const key=[i.platform,norm(i.title),(i.scheduledAt||'').slice(0,10)].join('|');
    if(seen.has(key)&&i.status!=='published'){removed.push(i.title);return false}seen.set(key,1);return true});
  const qs=new Set();s.questions=s.questions.filter(q=>{const k=norm(q.question);if(qs.has(k))return false;qs.add(k);return true});
  return removed}
function dupCheck(s,cand){return s.items.find(i=>i.platform===cand.platform&&norm(i.title)===norm(cand.title)&&(i.scheduledAt||'').slice(0,10)===(cand.scheduledAt||'').slice(0,10))}
// ---------- helpers ----------
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.ico':'image/x-icon','.json':'application/json','.webmanifest':'application/manifest+json','.mp4':'video/mp4','.mp3':'audio/mpeg'};
function send(res,code,body,type='application/json'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-cache'});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body))}
const auth=req=>!!process.env.ADMIN_PASSWORD&&req.headers['x-admin-password']===process.env.ADMIN_PASSWORD;
function body(req){return new Promise(ok=>{let b='';req.on('data',c=>{b+=c;if(b.length>60e6)req.destroy()});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch{ok({})}})})}
const fbReady=()=>!!(process.env.FB_PAGE_ID&&process.env.FB_PAGE_ACCESS_TOKEN);
const ytReady=()=>!!(process.env.YOUTUBE_CLIENT_ID&&process.env.YOUTUBE_CLIENT_SECRET&&process.env.YOUTUBE_REFRESH_TOKEN);
// ---------- Facebook official Graph publish/schedule + answer comment ----------
async function fbPublish(item){
  if(!fbReady())throw new Error('فيسبوك غير مربوط: ضع FB_PAGE_ID و FB_PAGE_ACCESS_TOKEN في Render Environment');
  const base=`https://graph.facebook.com/v21.0/${process.env.FB_PAGE_ID}`;
  const when=item.scheduledAt&&new Date(item.scheduledAt)>new Date(Date.now()+600e3)?Math.floor(new Date(item.scheduledAt)/1000):null;
  let url,params;
  if(item.mediaUrl&&/\.(mp4|mov)/i.test(item.mediaUrl)){url=base+'/videos';params={file_url:item.mediaUrl,description:item.caption||item.title,title:item.title}}
  else if(item.mediaUrl){url=base+'/photos';params={url:item.mediaUrl,caption:item.caption||item.title}}
  else{url=base+'/feed';params={message:item.caption||item.title}}
  if(when){params.published=false;params.scheduled_publish_time=when}
  params.access_token=process.env.FB_PAGE_ACCESS_TOKEN;
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)});
  const j=await r.json();if(!r.ok)throw new Error('Facebook: '+(j.error?.message||r.status));
  item.postId=j.id||j.post_id;item.postUrl='https://www.facebook.com/'+item.postId;return item}
async function fbComment(item,text){
  const r=await fetch(`https://graph.facebook.com/v21.0/${item.postId}/comments`,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({message:text,access_token:process.env.FB_PAGE_ACCESS_TOKEN})});
  const j=await r.json();if(!r.ok)throw new Error('Facebook comment: '+(j.error?.message||r.status));return j.id}
// ---------- YouTube official OAuth + resumable upload + comment ----------
async function ytToken(){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,client_secret:process.env.YOUTUBE_CLIENT_SECRET,refresh_token:process.env.YOUTUBE_REFRESH_TOKEN,grant_type:'refresh_token'})});
  const j=await r.json();if(!r.ok)throw new Error('YouTube OAuth: '+(j.error_description||j.error||r.status));return j.access_token}
async function ytPublish(item){
  if(!ytReady())throw new Error('يوتيوب غير مربوط: ضع YOUTUBE_CLIENT_ID و YOUTUBE_CLIENT_SECRET و YOUTUBE_REFRESH_TOKEN في Render Environment');
  if(!item.mediaUrl)throw new Error('يوتيوب يحتاج رابط ملف فيديو مباشر (mediaUrl) للرفع');
  const tok=await ytToken();
  const meta={snippet:{title:item.title.slice(0,100),description:item.caption||'',categoryId:'27'},
    status:{privacyStatus:item.scheduledAt&&new Date(item.scheduledAt)>new Date()?'private':'public',
      ...(item.scheduledAt&&new Date(item.scheduledAt)>new Date()?{publishAt:new Date(item.scheduledAt).toISOString()}:{}),selfDeclaredMadeForKids:false}};
  const init=await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {method:'POST',headers:{Authorization:'Bearer '+tok,'Content-Type':'application/json','X-Upload-Content-Type':'video/*'},body:JSON.stringify(meta)});
  if(!init.ok)throw new Error('YouTube init: '+init.status);
  const session=init.headers.get('location');
  const vid=await fetch(item.mediaUrl);if(!vid.ok)throw new Error('تعذر جلب ملف الفيديو');
  const buf=Buffer.from(await vid.arrayBuffer());
  const up=await fetch(session,{method:'PUT',headers:{'Content-Type':'video/*','Content-Length':buf.length},body:buf});
  const j=await up.json();if(!up.ok)throw new Error('YouTube upload: '+(j.error?.message||up.status));
  item.postId=j.id;item.postUrl='https://www.youtube.com/watch?v='+j.id;return item}
async function ytComment(item,text){
  const tok=await ytToken();
  const r=await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet',{method:'POST',
    headers:{Authorization:'Bearer '+tok,'Content-Type':'application/json'},
    body:JSON.stringify({snippet:{videoId:item.postId,topLevelComment:{snippet:{textOriginal:text}}}})});
  const j=await r.json();if(!r.ok)throw new Error('YouTube comment: '+(j.error?.message||r.status));return j.id}
// ---------- auto answer reveal (24h) + due publish, hourly ----------
async function tick(){
  try{const s=await loadState();let changed=false;const now=Date.now();
    for(const i of s.items){
      if(i.status==='scheduled'&&i.scheduledAt&&new Date(i.scheduledAt)<=now&&!i.postId&&(i.platform==='facebook'?fbReady():ytReady())){
        try{i.platform==='facebook'?await fbPublish(i):await ytPublish(i);i.status='published';i.publishedAt=new Date().toISOString();changed=true}
        catch(e){i.lastError=e.message;changed=true}}
      const due=i.publishedAt?new Date(i.publishedAt).getTime()+(i.answerRevealDelayHours||24)*36e5:null;
      if(i.answerKey&&!i.answerRevealedAt&&due&&due<=now){
        const text='✅ الإجابة الصحيحة: '+i.answerKey+(i.explanation?'\n'+i.explanation:'')+'\nMR / MOHAMED ELAZHARY';
        try{if(i.postId&&(i.platform==='facebook'?fbReady():ytReady())){
          i.platform==='facebook'?await fbComment(i,text):await ytComment(i,text);
          i.answerRevealedAt=new Date().toISOString();}
          else i.answerRevealDue=true;changed=true}
        catch(e){i.lastError=e.message;changed=true}}}
    if(changed)await saveState(s);
  }catch(e){console.error('tick',e.message)}}
setInterval(tick,3600e3);
// ---------- analytics ----------
function analytics(s){const by={};for(const i of s.items){const k=i.platform+'/'+(i.format||'post');
    by[k]=by[k]||{count:0,published:0,views:0,likes:0,comments:0,shares:0,subs:0};
    const b=by[k];b.count++;if(i.status==='published')b.published++;
    b.views+=+i.views||0;b.likes+=+i.likes||0;b.comments+=+i.comments||0;b.shares+=+i.shares||0;b.subs+=+i.subscriptions||0}
  const top=[...s.items].filter(i=>i.views).sort((a,b)=>b.views-a.views).slice(0,10)
    .map(i=>({title:i.title,platform:i.platform,views:i.views,hook:i.hook||'',scheduledAt:i.scheduledAt}));
  const hours={};for(const i of s.items)if(i.views&&i.scheduledAt){const h=new Date(i.scheduledAt).getUTCHours();hours[h]=(hours[h]||0)+i.views}
  return{by,top,hours,totals:{items:s.items.length,questions:s.questions.length,
    published:s.items.filter(i=>i.status==='published').length,scheduled:s.items.filter(i=>i.status==='scheduled').length}}}
// ---------- server ----------
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/api/health')return send(res,200,{ok:true,app:'Mohamed Elazhary Content Manager',timezone:'Africa/Cairo',db:dbMode});
  if(u.pathname.startsWith('/api/')){
    if(!auth(req))return send(res,401,{error:'unauthorized'});
    try{
      if(u.pathname==='/api/status')return send(res,200,{db:dbMode,facebook:fbReady(),youtube:ytReady(),
        envNeeded:[...(!process.env.DATABASE_URL?['DATABASE_URL']:[]),...(!fbReady()?['FB_PAGE_ID','FB_PAGE_ACCESS_TOKEN']:[]),
        ...(!ytReady()?['YOUTUBE_CLIENT_ID','YOUTUBE_CLIENT_SECRET','YOUTUBE_REFRESH_TOKEN']:[])]});
      if(u.pathname==='/api/state'&&req.method==='GET')return send(res,200,await loadState());
      if(u.pathname==='/api/state'&&req.method==='PUT'){const s=ensure(await body(req));const removed=dedupe(s);await saveState(s);
        return send(res,200,{ok:true,duplicatesRemoved:removed})}
      if(u.pathname==='/api/backup'&&req.method==='GET'){const s=await loadState();
        res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename=content-manager-backup.json'});
        return res.end(JSON.stringify({exportedAt:new Date().toISOString(),state:s},null,2))}
      if(u.pathname==='/api/import'&&req.method==='POST'){const b=await body(req);const s=ensure(b.state||b);dedupe(s);await saveState(s);
        return send(res,200,{ok:true,questions:s.questions.length,items:s.items.length})}
      if(u.pathname==='/api/analytics')return send(res,200,analytics(await loadState()));
      if(u.pathname==='/api/publish'&&req.method==='POST'){const b=await body(req);const s=await loadState();
        const i=s.items.find(x=>String(x.id)===String(b.itemId));if(!i)return send(res,404,{error:'item not found'});
        const dup=s.items.find(x=>x!==i&&x.postId&&norm(x.title)===norm(i.title)&&x.platform===i.platform);
        if(dup&&!b.force)return send(res,409,{error:'تكرار محتمل: نفس العنوان منشور قبل كده على نفس المنصة',postUrl:dup.postUrl});
        i.platform==='facebook'?await fbPublish(i):await ytPublish(i);
        i.status=new Date(i.scheduledAt||0)>new Date()?'scheduled':'published';
        if(i.status==='published')i.publishedAt=new Date().toISOString();
        await saveState(s);return send(res,200,{ok:true,postUrl:i.postUrl,status:i.status})}
      if(u.pathname==='/api/reveal-due'&&req.method==='POST'){await tick();return send(res,200,{ok:true})}
      if(u.pathname==='/api/upload'&&req.method==='POST'){const b=await body(req);const name=path.basename(b.name||'file');
        const fn=Date.now()+'-'+name;fs.writeFileSync(path.join(UP,fn),Buffer.from(b.data||'','base64'));
        return send(res,200,{ok:true,name,url:'/uploads/'+fn})}
      if(u.pathname==='/api/voice-job'&&req.method==='POST'){const b=await body(req);const s=await loadState();
        const job={id:Date.now(),type:b.type||'reel',title:b.title||'',grade:b.grade||'',script:b.script||'',
          audioName:b.audioName||'',audioUrl:b.audioUrl||'',status:'queued',
          note:'تنظيف الصوت والمونتاج بالمشاهد المتزامنة يتم في Muse؛ السيستم الخارجي يسجل المهمة ويتابع حالتها',
          createdAt:new Date().toISOString()};
        s.jobs.unshift(job);await saveState(s);return send(res,200,{ok:true,job})}
      return send(res,404,{error:'not found'});
    }catch(e){return send(res,400,{error:e.message})}
  }
  if(u.pathname.startsWith('/uploads/')){const fp=path.join(UP,path.basename(u.pathname));
    if(!fs.existsSync(fp))return send(res,404,'not found','text/plain');
    return send(res,200,fs.readFileSync(fp),mime[path.extname(fp)]||'application/octet-stream')}
  const f=u.pathname==='/'?'index.html':u.pathname.slice(1),fp=path.join(PUB,f);
  if(!fp.startsWith(PUB)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())return send(res,404,'not found','text/plain');
  send(res,200,fs.readFileSync(fp),mime[path.extname(fp)]||'application/octet-stream');
}).listen(PORT,async()=>{await initDb();console.log('listening',PORT,'db',dbMode);tick()});
