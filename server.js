const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000,ROOT=__dirname,PUB=path.join(ROOT,'public'),DATA=path.join(ROOT,'data'),UP=path.join(ROOT,'uploads');
fs.mkdirSync(DATA,{recursive:true});fs.mkdirSync(UP,{recursive:true});
const STATE=path.join(DATA,'state.json'),SEED=path.join(DATA,'seed.json');
function loadState(){try{return JSON.parse(fs.readFileSync(STATE,'utf8'))}catch{const s=JSON.parse(fs.readFileSync(SEED,'utf8'));fs.writeFileSync(STATE,JSON.stringify(s));return s}}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.mp4':'video/mp4'};
function send(res,code,body,type='application/json'){res.writeHead(code,{'Content-Type':type});res.end(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body))}
function auth(req){const p=process.env.ADMIN_PASSWORD;return !!p&&req.headers['x-admin-password']===p}
function body(req){return new Promise(ok=>{let b='';req.on('data',c=>{b+=c;if(b.length>40e6)req.destroy()});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch{ok({})}})})}
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname==='/api/health')return send(res,200,{ok:true,app:'Mohamed Elazhary Content Manager',timezone:'Africa/Cairo'});
 if(u.pathname.startsWith('/api/')){
  if(!auth(req))return send(res,401,{error:'unauthorized'});
  if(u.pathname==='/api/state'&&req.method==='GET')return send(res,200,loadState());
  if(u.pathname==='/api/state'&&req.method==='PUT'){fs.writeFileSync(STATE,JSON.stringify(await body(req)));return send(res,200,{ok:true})}
  if(u.pathname==='/api/upload'&&req.method==='POST'){const b=await body(req);const name=path.basename(b.name||'file');fs.writeFileSync(path.join(UP,Date.now()+'-'+name),Buffer.from(b.data||'','base64'));return send(res,200,{ok:true,name})}
  return send(res,404,{error:'not found'});
 }
 const f=u.pathname==='/'?'index.html':u.pathname.slice(1),fp=path.join(PUB,f);
 if(!fp.startsWith(PUB)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())return send(res,404,'not found','text/plain');
 send(res,200,fs.readFileSync(fp),mime[path.extname(fp)]||'application/octet-stream');
}).listen(PORT,()=>console.log('listening',PORT));
