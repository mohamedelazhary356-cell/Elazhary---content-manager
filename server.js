
// Mohamed Elazhary Content Manager — external full system (Facebook + YouTube only)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{spawn,spawnSync}=require('child_process');
const PORT=process.env.PORT||3000,ROOT=__dirname,PUB=path.join(ROOT,'public'),DATA=path.join(ROOT,'data'),UP=path.join(ROOT,'uploads');
fs.mkdirSync(DATA,{recursive:true});fs.mkdirSync(UP,{recursive:true});
const STATE=path.join(DATA,'state.json'),SEED=path.join(DATA,'seed.json');
const seed=()=>JSON.parse(fs.readFileSync(SEED,'utf8'));
function ensure(s){s=s||{};for(const k of['questions','items','platforms','sourceFiles','competitors','lessons','experiments','jobs','notifications'])if(!Array.isArray(s[k]))s[k]=[];s.settings=s.settings||{};s.settings.phone=s.settings.phone||'01123855083';return s}
// ---------- persistent DB: DATABASE_URL (TiDB/MySQL or Postgres), fallback file+seed ----------
let db=null,dbMode='file',ytRefreshTokenDb=null;
async function initDb(){
  const url=process.env.DATABASE_URL; if(!url) return;
  try{
    if(/^postgres/.test(url)){const {Client}=require('pg');db=new Client({connectionString:url,ssl:{rejectUnauthorized:false}});await db.connect();
      await db.query('CREATE TABLE IF NOT EXISTS cm_state(id INT PRIMARY KEY,state JSONB,updated_at TIMESTAMPTZ DEFAULT now())');
      await db.query('CREATE TABLE IF NOT EXISTS cm_secrets(name TEXT PRIMARY KEY,value TEXT NOT NULL,updated_at TIMESTAMPTZ DEFAULT now())');dbMode='postgres';}
    else{const mysql=require('mysql2/promise');db=await mysql.createConnection(url);
      await db.query('CREATE TABLE IF NOT EXISTS cm_state(id INT PRIMARY KEY,state LONGTEXT,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)');
      await db.query('CREATE TABLE IF NOT EXISTS cm_secrets(name VARCHAR(100) PRIMARY KEY,value TEXT NOT NULL,updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP)');dbMode='mysql';}
    const cur=await dbGet(); if(!cur) await dbPut(ensure(seed())); // migration: seed once
    ytRefreshTokenDb=await secretGet('youtube_refresh_token');
    console.log('db',dbMode);
  }catch(e){console.error('DB init failed, file fallback:',e.message);db=null;dbMode='file';ytRefreshTokenDb=null;}
}
// secrets live in their own table — never in state, backup, export or any page
async function secretGet(name){if(!db)return null;
  if(dbMode==='postgres'){const r=await db.query('SELECT value FROM cm_secrets WHERE name=$1',[name]);return r.rows[0]?.value||null}
  const [r]=await db.query('SELECT value FROM cm_secrets WHERE name=?',[name]);return r[0]?.value||null}
async function secretPut(name,value){if(!db)throw new Error('قاعدة البيانات غير متصلة');
  if(dbMode==='postgres')await db.query('INSERT INTO cm_secrets(name,value)VALUES($1,$2)ON CONFLICT(name)DO UPDATE SET value=$2,updated_at=now()',[name,value]);
  else await db.query('INSERT INTO cm_secrets(name,value)VALUES(?,?)ON DUPLICATE KEY UPDATE value=VALUES(value)',[name,value]);}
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
const ytRefreshToken=()=>ytRefreshTokenDb||process.env.YOUTUBE_REFRESH_TOKEN||null;
const ytReady=()=>!!(process.env.YOUTUBE_CLIENT_ID&&process.env.YOUTUBE_CLIENT_SECRET&&ytRefreshToken());
// ---------- YouTube re-authorization (admin starts it, Mohamed consents, token saved to DB, never shown) ----------
const ytRedirect=req=>{const proto=req.headers['x-forwarded-proto']||'https';
  return (process.env.PUBLIC_URL||proto+'://'+req.headers.host)+'/auth/youtube/callback'};
const ytState=()=>{const exp=Date.now()+10*60e3;
  const sig=crypto.createHmac('sha256',process.env.ADMIN_PASSWORD||'').update(String(exp)).digest('hex');
  return exp+'.'+sig};
const ytStateOk=s=>{const [exp,sig]=String(s||'').split('.');
  if(!exp||+exp<Date.now())return false;
  const good=crypto.createHmac('sha256',process.env.ADMIN_PASSWORD||'').update(exp).digest('hex');
  return sig&&sig.length===good.length&&crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(good))};
function ytAuthUrl(req){const p=new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,
  redirect_uri:ytRedirect(req),response_type:'code',access_type:'offline',prompt:'consent',
  scope:'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.force-ssl https://www.googleapis.com/auth/youtube.readonly',
  state:ytState()});
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+p}
async function ytCallback(req,res,u){
  const page=(title,body)=>send(res,200,'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>'+title+'</title><body style="font-family:sans-serif;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.8"><h2>'+title+'</h2>'+body+'</body></html>','text/html; charset=utf-8');
  if(u.searchParams.get('error'))return page('إعادة ربط يوتيوب','<p>اتلغى التفويض أو اترفض. ارجع للإعدادات وحاول تاني.</p>');
  if(!ytStateOk(u.searchParams.get('state')))return page('إعادة ربط يوتيوب','<p>الرابط انتهى أو غير صالح. ارجع للإعدادات واضغط «إعادة ربط يوتيوب» من جديد.</p>');
  const code=u.searchParams.get('code');if(!code)return page('إعادة ربط يوتيوب','<p>مفيش كود تفويض. حاول تاني من الإعدادات.</p>');
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({code,client_id:process.env.YOUTUBE_CLIENT_ID,client_secret:process.env.YOUTUBE_CLIENT_SECRET,
      redirect_uri:ytRedirect(req),grant_type:'authorization_code'})});
  const j=await r.json();
  if(!r.ok||!j.refresh_token)return page('إعادة ربط يوتيوب','<p>فشل تبادل الكود: '+(j.error_description||j.error||r.status)+'</p><p>تأكد إن رابط الرجوع ده مضاف في Google Cloud ← Credentials ← Authorized redirect URIs:<br><b>'+ytRedirect(req)+'</b></p>');
  try{await secretPut('youtube_refresh_token',j.refresh_token);ytRefreshTokenDb=j.refresh_token}
  catch(e){return page('إعادة ربط يوتيوب','<p>تم التفويض لكن الحفظ في قاعدة البيانات فشل ('+e.message+'). الربط لسه ما اتجددش — ارجع للإعدادات واضغط «إعادة ربط يوتيوب» من جديد.</p>')}
  return page('تم التفويض والحفظ ✅','<p>اتحفظ الربط الجديد تلقائيًا في قاعدة بيانات السيستم، ومش محتاج تنسخ أو تحط أي قيمة في Render.</p><p>ارجع للإعدادات واضغط «اختبار الربط» للتأكد إن يوتيوب بقى شغال.</p>')}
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
    body:new URLSearchParams({client_id:process.env.YOUTUBE_CLIENT_ID,client_secret:process.env.YOUTUBE_CLIENT_SECRET,refresh_token:ytRefreshToken(),grant_type:'refresh_token'})});
  const j=await r.json();if(!r.ok)throw new Error('YouTube OAuth: '+(j.error_description||j.error||r.status));return j.access_token}
async function ytPublish(item){
  if(!ytReady())throw new Error('يوتيوب غير مربوط: ضع YOUTUBE_CLIENT_ID و YOUTUBE_CLIENT_SECRET في Render Environment واضغط «إعادة ربط يوتيوب» من الإعدادات');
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

// ---------- v3: connection test / analytics sync / keep-awake / ffmpeg pipeline ----------
const ffmpegOk=(()=>{try{return spawnSync('ffmpeg',['-version']).status===0}catch{return false}})();
async function connectionTest(){
  const out={db:{configured:!!process.env.DATABASE_URL,mode:dbMode,ok:dbMode!=='file'},
    facebook:{configured:fbReady(),ok:false},youtube:{configured:ytReady(),ok:false},ffmpeg:ffmpegOk,publishedTestPost:false};
  if(fbReady()){try{const r=await fetch(`https://graph.facebook.com/v21.0/${process.env.FB_PAGE_ID}?fields=id,name,fan_count&access_token=${encodeURIComponent(process.env.FB_PAGE_ACCESS_TOKEN)}`);
    const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);
    out.facebook={configured:true,ok:true,pageId:j.id,pageName:j.name,followers:j.fan_count??null}}catch(e){out.facebook.error=e.message}}
  if(ytReady()){try{const tok=await ytToken();
    const r=await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',{headers:{Authorization:'Bearer '+tok}});
    const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);const c=j.items?.[0];
    out.youtube={configured:true,ok:!!c,channelId:c?.id||null,channelTitle:c?.snippet?.title||null,
      subscribers:c?+c.statistics.subscriberCount:null,views:c?+c.statistics.viewCount:null,videos:c?+c.statistics.videoCount:null}}
    catch(e){out.youtube.error=e.message}}
  return out}
async function analyticsSync(){
  const s=await loadState();const res={facebook:{updated:0,errors:[]},youtube:{updated:0,errors:[]},syncedAt:new Date().toISOString()};
  if(fbReady())for(const i of s.items.filter(x=>x.platform==='facebook'&&x.postId)){
    try{const r=await fetch(`https://graph.facebook.com/v21.0/${i.postId}?fields=shares,likes.summary(true),comments.summary(true),insights.metric(post_impressions_unique,post_video_views)&access_token=${encodeURIComponent(process.env.FB_PAGE_ACCESS_TOKEN)}`);
      const j=await r.json();if(!r.ok)throw new Error(j.error?.message||r.status);
      i.likes=j.likes?.summary?.total_count??i.likes;i.comments=j.comments?.summary?.total_count??i.comments;
      i.shares=j.shares?.count??i.shares;
      for(const m of j.insights?.data||[]){const v=m.values?.[0]?.value;if(typeof v==='number')i.views=Math.max(i.views||0,v)}
      i.syncedAt=res.syncedAt;res.facebook.updated++}catch(e){res.facebook.errors.push({title:i.title,error:e.message})}}
  else res.facebook.error='غير مربوط';
  if(ytReady()){try{const tok=await ytToken();const items=s.items.filter(x=>x.platform==='youtube'&&x.postId);
    for(let k=0;k<items.length;k+=50){const batch=items.slice(k,k+50);
      const r=await fetch('https://www.googleapis.com/youtube/v3/videos?part=statistics&id='+batch.map(x=>x.postId).join(','),
        {headers:{Authorization:'Bearer '+tok}});const j=await r.json();
      if(!r.ok)throw new Error(j.error?.message||r.status);
      for(const v of j.items||[]){const i=batch.find(x=>x.postId===v.id);if(!i)continue;
        i.views=+v.statistics.viewCount||0;i.likes=+v.statistics.likeCount||0;i.comments=+v.statistics.commentCount||0;
        i.syncedAt=res.syncedAt;res.youtube.updated++}}
    const ct=await connectionTest();res.youtube.channel={subscribers:ct.youtube.subscribers,views:ct.youtube.views,videos:ct.youtube.videos};
    s.settings.youtubeStats=res.youtube.channel}catch(e){res.youtube.errors.push({error:e.message})}}
  else res.youtube.error='غير مربوط';
  s.settings.lastAnalyticsSync=res.syncedAt;await saveState(s);return res}
// ffmpeg job pipeline: clean-voice | clip | transcode | thumbnail. Input: uploaded file name or https URL. Honest limit: free Render CPU/RAM, large files may time out; scene-synced montage stays in Muse.
async function runProcessJob(job){
  const s0=await loadState();const j=s0.jobs.find(x=>x.id===job.id)||job;
  const done=async(patch)=>{const s=await loadState();const x=s.jobs.find(y=>y.id===job.id);if(x)Object.assign(x,patch);await saveState(s)};
  if(!ffmpegOk)return done({status:'failed',error:'ffmpeg غير متاح على هذه الاستضافة — المعالجة تتم في Muse'});
  try{await done({status:'processing',startedAt:new Date().toISOString()});
    let input;
    if(job.inputUrl&&/^https:\/\//.test(job.inputUrl)){const r=await fetch(job.inputUrl);if(!r.ok)throw new Error('تعذر جلب الملف');
      const buf=Buffer.from(await r.arrayBuffer());if(buf.length>80e6)throw new Error('الملف أكبر من 80MB — حد الاستضافة المجانية، عالجه في Muse');
      input=path.join(UP,'in-'+job.id+path.extname(new URL(job.inputUrl).pathname||'.bin'));fs.writeFileSync(input,buf)}
    else{input=path.join(UP,path.basename(job.inputName||job.audioName||''));if(!fs.existsSync(input))throw new Error('الملف المرفوع غير موجود')}
    const ext=job.type==='clean-voice'?'.mp3':job.type==='thumbnail'?'.jpg':'.mp4';
    const outName='processed-'+job.id+ext,out=path.join(UP,outName);let args;
    if(job.type==='clean-voice')args=['-y','-i',input,'-af','highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11','-c:a','libmp3lame','-q:a','2',out];
    else if(job.type==='clip')args=['-y','-ss',String(+job.start||0),'-i',input,'-t',String(Math.min(+job.duration||30,120)),'-c:v','libx264','-preset','veryfast','-c:a','aac',out];
    else if(job.type==='thumbnail')args=['-y','-ss',String(+job.start||1),'-i',input,'-frames:v','1','-q:v','2',out];
    else args=['-y','-i',input,'-vf','scale=min(1920\\,iw):-2','-c:v','libx264','-preset','veryfast','-c:a','aac',out];
    await new Promise((ok,no)=>{const pr=spawn('ffmpeg',args);let err='';pr.stderr.on('data',d=>err+=d);
      const to=setTimeout(()=>{pr.kill();no(new Error('انتهت مهلة المعالجة على الاستضافة المجانية'))},10*60e3);
      pr.on('close',c=>{clearTimeout(to);c===0?ok():no(new Error('ffmpeg: '+err.slice(-300)))})});
    await done({status:'done',outputUrl:'/uploads/'+outName,finishedAt:new Date().toISOString(),
      note:'اتعالج بـ ffmpeg. المونتاج بالمشاهد الواقعية المتزامنة مع الصوت يفضل في Muse.'});
  }catch(e){await done({status:'failed',error:e.message})}}

// ---------- server ----------
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname==='/api/health'||u.pathname==='/api/ping')return send(res,200,{ok:true,app:'Mohamed Elazhary Content Manager',timezone:'Africa/Cairo',db:dbMode,facebookConfigured:fbReady(),youtubeConfigured:ytReady(),databaseConfigured:!!process.env.DATABASE_URL,ffmpeg:ffmpegOk,ts:new Date().toISOString()});
  if(u.pathname==='/auth/youtube/callback'){try{return await ytCallback(req,res,u)}catch(e){return send(res,500,'خطأ: '+e.message,'text/plain; charset=utf-8')}}
  if(u.pathname.startsWith('/api/')){
    if(!auth(req))return send(res,401,{error:'unauthorized'});
    try{
      if(u.pathname==='/api/status')return send(res,200,{db:dbMode,facebook:fbReady(),youtube:ytReady(),
        envNeeded:[...(!process.env.DATABASE_URL?['DATABASE_URL']:[]),...(!fbReady()?['FB_PAGE_ID','FB_PAGE_ACCESS_TOKEN']:[]),
        ...(!process.env.YOUTUBE_CLIENT_ID?['YOUTUBE_CLIENT_ID']:[]),...(!process.env.YOUTUBE_CLIENT_SECRET?['YOUTUBE_CLIENT_SECRET']:[]),...(!ytRefreshToken()?['YOUTUBE_REFRESH_TOKEN أو إعادة ربط يوتيوب من الإعدادات']:[])]});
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

      if(u.pathname==='/api/youtube/reauth'&&req.method==='POST'){
        if(!process.env.YOUTUBE_CLIENT_ID||!process.env.YOUTUBE_CLIENT_SECRET)
          return send(res,400,{error:'ضع YOUTUBE_CLIENT_ID و YOUTUBE_CLIENT_SECRET في Render Environment الأول'});
        return send(res,200,{ok:true,authUrl:ytAuthUrl(req),redirectUri:ytRedirect(req)})}
      if(u.pathname==='/api/connection-test'&&req.method==='POST')return send(res,200,await connectionTest());
      if(u.pathname==='/api/analytics/sync'&&req.method==='POST')return send(res,200,await analyticsSync());
      if(u.pathname==='/api/jobs'&&req.method==='GET'){const s=await loadState();return send(res,200,{ffmpeg:ffmpegOk,jobs:s.jobs})}
      if(u.pathname==='/api/process-job'&&req.method==='POST'){const b=await body(req);const s=await loadState();
        const job={id:Date.now(),type:b.type||'clean-voice',title:b.title||'',inputName:b.inputName||'',inputUrl:b.inputUrl||'',
          start:b.start||0,duration:b.duration||30,status:'queued',createdAt:new Date().toISOString()};
        s.jobs.unshift(job);await saveState(s);runProcessJob(job);
        return send(res,200,{ok:true,job,note:'تابع الحالة من /api/jobs أو تبويب الصوت والريلز'})}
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
  const f=u.pathname==='/'?'index.html':u.pathname==='/privacy'?'privacy.html':u.pathname.slice(1),fp=path.join(PUB,f);
  if(!fp.startsWith(PUB)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())return send(res,404,'not found','text/plain');
  send(res,200,fs.readFileSync(fp),mime[path.extname(fp)]||'application/octet-stream');
}).listen(PORT,async()=>{await initDb();console.log('listening',PORT,'db',dbMode);tick()});
