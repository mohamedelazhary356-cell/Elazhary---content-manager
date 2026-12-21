const $=id=>document.getElementById(id);let S=null,PW='',tab='dash';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const H=()=>({'Content-Type':'application/json','x-admin-password':PW});
async function save(){await fetch('/api/state',{method:'PUT',headers:H(),body:JSON.stringify(S)});render()}
$('enter').onclick=async()=>{PW=$('password').value;const r=await fetch('/api/state',{headers:H()});if(!r.ok){$('msg').textContent='كلمة السر غلط أو غير مضبوطة في الاستضافة';return}S=await r.json();$('login').hidden=true;$('app').hidden=false;render()};
const TABS=[['dash','لوحة المتابعة'],['accounts','الحسابات'],['questions','بنك الأسئلة'],['items','الجدولة والمحتوى'],['lessons','الدروس وحزم الريلز'],['files','رفع الملفات'],['competitors','المنافسون'],['experiments','التجارب'],['settings','الإعدادات']];
function render(){$('tabs').innerHTML=TABS.map(([k,n])=>`<button class="${tab===k?'on':''}" onclick="tab='${k}';render()">${n}</button>`).join('');({dash,accounts,questions,items,lessons,files,competitors,experiments,settings}[tab])()}
const gradeOf=q=>{const f=S.sourceFiles.find(x=>x.id===q.sourceFileId);return f?f.grade:''};
function dash(){const c=s=>S.items.filter(i=>i.status===s).length;$('view').innerHTML=`<div class="grid">
<div class="stat"><b>${S.questions.length}</b>سؤال في البنك</div><div class="stat"><b>${S.items.length}</b>عنصر محتوى</div>
<div class="stat"><b>${c('scheduled')}</b>مجدول داخليًا</div><div class="stat"><b>${c('published')}</b>منشور</div>
<div class="stat"><b>${S.sourceFiles.length}</b>ملف مصدر</div><div class="stat"><b>${S.competitors.length}</b>منافس</div></div>
<div class="card"><h2>خطة النشر اليومية (القاهرة)</h2><p>فضولي: يوتيوب 14:00 + فيسبوك 14:30 · دروس رابعة/خامسة/ساتة 15:00/16:00/17:00 · 6 ريلز مراجعة فيسبوك 15:30–20:30 · شورتا امتحانات يوتيوب · كشف الإجابات بعد 24 ساعة 21:00 · أغلفة 21:30 · لوحة 22:00</p>
<p class="muted">فيسبوك ويوتيوب فقط. النشر الفعلي من النسخة الخارجية يحتاج توكن صفحة فيسبوك وOAuth يوتيوب في إعدادات الاستضافة؛ من غيرهم السيستم يجهز ويجدول داخليًا.</p></div>
<div class="card"><h2>أقرب المجدول</h2>${S.items.filter(i=>i.status==='scheduled').slice(0,10).map(i=>`<div class="item"><span class="badge">${i.platform==='facebook'?'فيسبوك':'يوتيوب'}</span> ${esc(i.title)}<br><span class="muted">${esc(i.scheduledAt||'')}</span></div>`).join('')}</div>`}
function accounts(){$('view').innerHTML=S.platforms.map((p,i)=>`<div class="card"><h2>${p.key==='facebook'?'فيسبوك':'يوتيوب'}</h2>
<label>الحساب<input id="h${i}" value="${esc(p.handle)}"></label><label>الرابط<input id="u${i}" value="${esc(p.url)}"></label>
<label>المتابعون<input id="f${i}" type="number" value="${p.followers??''}"></label><label>أفضل مواعيد<input id="w${i}" value="${esc(p.bestWindows)}"></label>
<label>ملاحظات<textarea id="n${i}">${esc(p.notes)}</textarea></label><button onclick="saveAcc(${i})">حفظ</button> <a href="${esc(p.url)}" target="_blank">فتح الحساب</a></div>`).join('')}
window.saveAcc=i=>{const p=S.platforms[i];p.handle=$('h'+i).value;p.url=$('u'+i).value;p.followers=$('f'+i).value||null;p.bestWindows=$('w'+i).value;p.notes=$('n'+i).value;save()};
let qFilter='';
function questions(){const list=S.questions.filter(q=>!qFilter||(q.question+gradeOf(q)+q.topic).includes(qFilter));
$('view').innerHTML=`<div class="card"><h2>بنك الأسئلة (${S.questions.length})</h2><input placeholder="ابحث بالسؤال أو الصف أو الدرس" value="${esc(qFilter)}" oninput="qFilter=this.value;questions()">
<h3>إضافة سؤال</h3><div class="row"><input id="nq" placeholder="السؤال"><input id="na" placeholder="الإجابة الصحيحة (خاصة)"><input id="nt" placeholder="الدرس/الموضوع"></div><button onclick="addQ()">إضافة</button></div>`+
list.slice(0,60).map(q=>`<div class="card"><span class="badge">${esc(gradeOf(q))}</span> <span class="badge">${esc(q.difficulty)}</span><h3>${esc(q.question)}</h3>
<p>${(q.choices||[]).map((c,i)=>'أبجد'[i]+') '+esc(c)).join('<br>')}</p>
<details><summary>الإجابة والشرح (خاص — لا يظهر في الكابشن)</summary><p><b>${esc(q.correctAnswer)}</b><br>${esc(q.explanation)}</p></details>
<button class="alt" onclick="card(${q.id})">تنزيل بطاقة السؤال</button><button class="alt" onclick="scheduleQ(${q.id})">جدولة فيسبوك+يوتيوب</button><button class="danger" onclick="delQ(${q.id})">حذف</button></div>`).join('')+(list.length>60?`<p>معروض 60 من ${list.length} — ضيّق البحث</p>`:'')}
window.addQ=()=>{S.questions.unshift({id:Date.now(),question:$('nq').value,correctAnswer:$('na').value,topic:$('nt').value,choices:[],explanation:'',difficulty:'متوسط',status:'approved'});save()};
window.delQ=id=>{S.questions=S.questions.filter(q=>q.id!==id);save()};
window.scheduleQ=id=>{const q=S.questions.find(x=>x.id===id);for(const platform of['facebook','youtube']){if(S.items.some(i=>i.questionId===id&&i.platform===platform&&i.status!=='published'))continue;
S.items.unshift({id:Date.now()+Math.random(),questionId:id,platform,format:'question',status:'scheduled',title:'سؤال علوم: '+q.question,caption:(q.hook||'')+'\n\n'+q.question+'\n'+(q.choices||[]).map((c,i)=>'أبجد'[i]+') '+c).join('\n')+'\n\nاكتب إجابتك في التعليقات.\n'+S.settings.cta+'\nMR / MOHAMED ELAZHARY · '+S.settings.phone,answerKey:q.correctAnswer,explanation:q.explanation,scheduledAt:new Date(Date.now()+864e5).toISOString(),answerRevealDelayHours:24})}save()};
window.card=id=>{const q=S.questions.find(x=>x.id===id),c=document.createElement('canvas');c.width=1080;c.height=1350;const x=c.getContext('2d');
x.fillStyle='#0a2a44';x.fillRect(0,0,1080,1350);x.fillStyle='#ff8c1a';x.fillRect(0,0,1080,18);x.direction='rtl';x.textAlign='right';x.fillStyle='#fff';
x.font='bold 54px Tahoma';wrap(x,q.question,1000,180,920,75);x.font='44px Tahoma';(q.choices||[]).forEach((ch,i)=>wrap(x,'أبجد'[i]+') '+ch,1000,620+i*130,920,60));
x.font='bold 40px Tahoma';x.fillStyle='#ffb35c';x.fillText('MR / MOHAMED ELAZHARY · '+S.settings.phone,1000,1280);
const a=document.createElement('a');a.download='question-card.png';a.href=c.toDataURL();a.click()};
function wrap(x,t,px,py,mw,lh){let line='',y=py;for(const w of t.split(' ')){if(x.measureText(line+w).width>mw){x.fillText(line,px,y);y+=lh;line=''}line+=w+' '}x.fillText(line,px,y)}
let iFilter='';
function items(){const list=S.items.filter(i=>!iFilter||(i.title+i.platform+i.status).includes(iFilter));
$('view').innerHTML=`<div class="card"><h2>الجدولة والمحتوى (${S.items.length}) — سجل منع التكرار</h2><input placeholder="ابحث بالعنوان أو facebook/youtube أو الحالة" oninput="iFilter=this.value;items()"></div>`+
list.slice(0,60).map(i=>`<div class="card"><span class="badge">${i.platform==='facebook'?'فيسبوك':'يوتيوب'}</span> <span class="badge">${esc(i.status)}</span> <span class="badge">${esc(i.format||'')}</span>
<h3>${esc(i.title)}</h3><p class="muted">${esc(i.scheduledAt||'')} ${i.postUrl?`· <a href="${esc(i.postUrl)}" target="_blank">رابط النشر</a>`:''}</p>
<details><summary>الكابشن</summary><p>${esc(i.caption)}</p><button class="alt" onclick="navigator.clipboard.writeText(S.items.find(x=>x.id==${JSON.stringify(i.id)}).caption)">نسخ الكابشن</button></details>
${i.answerKey?`<details><summary>الإجابة الخاصة</summary><p>${esc(i.answerKey)}<br>${esc(i.explanation||'')}</p></details>`:''}
<button onclick="publishItem(${JSON.stringify(i.id)})">نشر/جدولة فعليًا</button><button onclick="setStatus(${JSON.stringify(i.id)},'scheduled')">اعتماد وجدولة</button><button class="alt" onclick="setStatus(${JSON.stringify(i.id)},'published')">تعليم كمنشور</button>
<button class="alt" onclick="reveal(${JSON.stringify(i.id)})">كشف الإجابة</button><button class="danger" onclick="delItem(${JSON.stringify(i.id)})">حذف</button></div>`).join('')}
window.setStatus=(id,st)=>{const i=S.items.find(x=>x.id==id);i.status=st;if(st==='published')i.publishedAt=new Date().toISOString();save()};
window.reveal=id=>{S.items.find(x=>x.id==id).answerRevealedAt=new Date().toISOString();save()};
window.delItem=id=>{S.items=S.items.filter(x=>x.id!=id);save()};
function lessons(){$('view').innerHTML=`<div class="card"><h2>درس جديد وحزمة ريلز</h2>
<div class="row"><input id="lt" placeholder="عنوان الدرس"><input id="lg" placeholder="الصف"><input id="lu" placeholder="رابط الفيديو (اختياري)"></div>
<label>أهم نقاط الدرس<textarea id="lp" rows="3" placeholder="كل نقطة في سطر"></textarea></label>
<button onclick="addLesson()">إنشاء خطة نشر + 4 أفكار ريلز</button>
<p class="muted">الدروس الطويلة: مصغرة بصورة محمد. الريلز: غلاف خطاف من غير صورة. قص الفيديو الكبير يفضل هنا في Muse؛ الاستضافة المجانية ضعيفة في معالجة الفيديو.</p></div>`+
S.lessons.map(l=>`<div class="card"><h3>${esc(l.title)} — ${esc(l.grade)}</h3><p>${esc(l.points)}</p></div>`).join('')}
window.addLesson=()=>{const t=$('lt').value,g=$('lg').value;S.lessons.unshift({id:Date.now(),title:t,grade:g,points:$('lp').value,url:$('lu').value});
for(const platform of['facebook','youtube'])S.items.unshift({id:Date.now()+Math.random(),platform,format:'lesson',status:'draft',title:'مراجعة على درس '+t+' | '+g,caption:t+'\n'+S.settings.cta+'\nMR / MOHAMED ELAZHARY · '+S.settings.phone,scheduledAt:new Date(Date.now()+864e5).toISOString()});
$('lp').value.split('\n').filter(Boolean).slice(0,4).forEach(p=>S.items.unshift({id:Date.now()+Math.random(),platform:'facebook',format:'reel',status:'draft',title:'ريلز: '+p,caption:p+'\n'+S.settings.cta,scheduledAt:new Date(Date.now()+864e5).toISOString(),clipGuide:'قص 25-30 ثانية، الخطاف في أول ثانيتين'}));save()};
function files(){$('view').innerHTML=`<div class="card"><h2>رفع ملف مذكرة / فيديو / صورة</h2><input type="file" id="up"><button onclick="upload()">رفع</button><p id="upmsg" class="muted">الملفات على الاستضافة المجانية مؤقتة وقد تتمسح مع إعادة النشر.</p></div>
<div class="card"><h2>الملفات المصدر (${S.sourceFiles.length})</h2>${S.sourceFiles.map(f=>`<div class="item"><b>${esc(f.name)}</b><br><span class="muted">${esc(f.grade)} · ${esc(f.term)} · هدف ${f.targetQuestionCount} سؤال · ${esc(f.processingStatus)}</span></div>`).join('')}</div>`}
window.upload=async()=>{const f=$('up').files[0];if(!f)return;const buf=await f.arrayBuffer();let bin='';new Uint8Array(buf).forEach(b=>bin+=String.fromCharCode(b));
const r=await fetch('/api/upload',{method:'POST',headers:H(),body:JSON.stringify({name:f.name,data:btoa(bin)})});
if(r.ok){S.sourceFiles.unshift({id:Date.now(),name:f.name,grade:'',term:'الترم الأول',targetQuestionCount:20,processingStatus:'uploaded'});save()}else $('upmsg').textContent='فشل الرفع'};
function competitors(){$('view').innerHTML=`<div class="card"><h2>المنافسون</h2><p class="muted">القسم فاضي لحد ما تضيف منافسين بنفسك.</p>
<div class="row"><input id="cn" placeholder="اسم المنافس"><input id="cl" placeholder="رابط فيسبوك/يوتيوب"><input id="cs" placeholder="نقاط القوة"></div>
<button onclick="addComp()">إضافة منافس</button></div>`+S.competitors.map(c=>`<div class="card"><h3>${esc(c.name)}</h3><p>${esc(c.link)}<br>${esc(c.strengths)}</p></div>`).join('')}
window.addComp=()=>{S.competitors.unshift({id:Date.now(),name:$('cn').value,link:$('cl').value,strengths:$('cs').value});save()};
function experiments(){$('view').innerHTML=`<div class="card"><h2>تجارب المحتوى الأسبوعية</h2><div class="row"><input id="eh" placeholder="الفرضية"><input id="em" placeholder="المقياس"><input id="et" placeholder="الهدف"></div><button onclick="addExp()">إضافة تجربة</button></div>`+
S.experiments.map(e=>`<div class="card"><h3>${esc(e.hypothesis)}</h3><p>${esc(e.metric)} · ${esc(e.target)} · ${esc(e.status||'جارية')}</p></div>`).join('')}
window.addExp=()=>{S.experiments.unshift({id:Date.now(),hypothesis:$('eh').value,metric:$('em').value,target:$('et').value,status:'جارية'});save()};
function settings(){const s=S.settings;$('view').innerHTML=`<div class="card"><h2>إعدادات الهوية</h2>
<label>رقم الهاتف على التصاميم<input id="phone" value="${esc(s.phone)}"></label>
<label>صوت الهوية<textarea id="voice">${esc(s.brandVoice)}</textarea></label>
<label>دعوة التفاعل<textarea id="cta">${esc(s.cta)}</textarea></label>
<label>الهدف الأسبوعي<textarea id="goal">${esc(s.weeklyGoal)}</textarea></label>
<label>ملاحظات الجمهور<textarea id="aud">${esc(s.audienceNotes)}</textarea></label>
<button onclick="saveSettings()">حفظ الإعدادات</button></div>`}
window.saveSettings=()=>{Object.assign(S.settings,{phone:$('phone').value,brandVoice:$('voice').value,cta:$('cta').value,weeklyGoal:$('goal').value,audienceNotes:$('aud').value});save()};
// ===== v2: calendar / analytics / covers / voice / connect / backup / notifications =====
TABS.splice(4,0,['calendar','التقويم'],['analytics','التحليلات'],['covers','الأغلفة والمصغرات'],['voice','الصوت والريلز']);
const _render=render;render=function(){$('tabs').innerHTML=TABS.map(([k,n])=>`<button class="${tab===k?'on':''}" onclick="tab='${k}';render()">${n}</button>`).join('');
({dash,accounts,questions,items,lessons,files,competitors,experiments,settings,calendar,analytics,covers,voice}[tab])()};
const GRADE_TIMES={'رابعة ابتدائي':'15:30','خامسة ابتدائي':'16:30','ساتة ابتدائي':'17:30','أولى إعدادي':'18:30','تانية إعدادي':'19:30','تالتة إعدادي':'20:30'};
function calendar(){const days=[...Array(7)].map((_,d)=>{const dt=new Date();dt.setDate(dt.getDate()+d);return dt});
$('view').innerHTML=`<div class="card"><h2>تقويم النشر — اسحب وأفلت لتغيير اليوم</h2>
<p class="muted">مواعيد ثابتة (القاهرة): فضولي يوتيوب 14:00/فيسبوك 14:30 · دروس 15:00/16:00/17:00 · ريلز مراجعة ${Object.entries(GRADE_TIMES).map(([g,t])=>g+' '+t).join(' · ')}</p></div>
<div class="cal">${days.map(dt=>{const key=dt.toISOString().slice(0,10);
return `<div class="day" ondragover="event.preventDefault()" ondrop="dropDay(event,'${key}')"><h3>${dt.toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'numeric'})}</h3>
${S.items.filter(i=>(i.scheduledAt||'').slice(0,10)===key).slice(0,12).map(i=>`<div class="chip" draggable="true" ondragstart="event.dataTransfer.setData('text','${i.id}')">
<span class="badge">${i.platform==='facebook'?'فيسبوك':'يوتيوب'}</span> ${esc(i.title.slice(0,60))}<br><span class="muted">${esc((i.scheduledAt||'').slice(11,16))} · ${esc(i.status)}</span></div>`).join('')||'<p class="muted">فاضي</p>'}</div>`}).join('')}</div>`}
window.dropDay=(e,key)=>{const id=e.dataTransfer.getData('text');const i=S.items.find(x=>String(x.id)===id);if(!i)return;
const grade=Object.keys(GRADE_TIMES).find(g=>i.title.includes(g));const t=grade?GRADE_TIMES[grade]:(i.scheduledAt||'').slice(11,16)||'15:30';
i.scheduledAt=key+'T'+t+':00';i.status='scheduled';save()};
async function analytics(){$('view').innerHTML='<div class="card">جاري التحليل…</div>';
const r=await fetch('/api/analytics',{headers:H()});const a=await r.json();
$('view').innerHTML=`<div class="grid"><div class="stat"><b>${a.totals.published}</b>منشور</div><div class="stat"><b>${a.totals.scheduled}</b>مجدول</div>
<div class="stat"><b>${a.totals.questions}</b>سؤال</div></div>
<div class="card"><h2>حسب المنصة والنوع</h2>${Object.entries(a.by).map(([k,b])=>`<div class="item"><b>${esc(k)}</b> — ${b.count} عنصر، ${b.published} منشور، مشاهدات ${b.views}، لايك ${b.likes}، تعليقات ${b.comments}، مشاركات ${b.shares}، مشتركون ${b.subs}</div>`).join('')}</div>
<div class="card"><h2>الأعلى مشاهدة / أفضل هوك</h2>${a.top.map(i=>`<div class="item">${esc(i.title)} — ${i.views} مشاهدة<br><span class="muted">${esc(i.hook)}</span></div>`).join('')||'<p class="muted">سجّل المشاهدات على العناصر عشان التحليل يشتغل</p>'}</div>
<div class="card"><h2>المشاهدات حسب ساعة النشر (UTC)</h2><p>${Object.entries(a.hours).map(([h,v])=>h+':00 ← '+v).join(' · ')||'لا بيانات بعد'}</p></div>`}
function covers(){$('view').innerHTML=`<div class="card"><h2>مولّد الأغلفة والمصغرات</h2>
<label>نوع الغلاف<select id="cvType"><option value="reel">ريل/شورت 1080×1920 — هوك كبير، من غير صورة محمد</option>
<option value="lesson">درس طويل 1280×720 — صورة محمد إلزامية</option></select></label>
<label>الهوك / عنوان المصغرة<input id="cvHook" placeholder="مثال: ليه التلج بيطفو ومش بيغرق؟"></label>
<label>الصف<input id="cvGrade" placeholder="مثال: الصف الخامس الابتدائي"></label>
<label>صورة محمد (للدرس الطويل فقط)<input type="file" id="cvPhoto" accept="image/*"></label>
<button onclick="makeCover()">إنشاء وتنزيل الغلاف</button>
<p class="muted">الريلز والشورتات: هوك فضولي ضخم من غير كشف الإجابة ومن غير صورة. الدروس الطويلة: صورة محمد كبيرة وكلمات قليلة ضخمة.</p></div>`}
window.makeCover=async()=>{const type=$('cvType').value,hook=$('cvHook').value||'سؤال علوم',grade=$('cvGrade').value;
const c=document.createElement('canvas');c.width=type==='reel'?1080:1280;c.height=type==='reel'?1920:720;const x=c.getContext('2d');
const g=x.createLinearGradient(0,0,c.width,c.height);g.addColorStop(0,'#0a2a44');g.addColorStop(1,'#123a5c');x.fillStyle=g;x.fillRect(0,0,c.width,c.height);
x.fillStyle='#ff8c1a';x.fillRect(0,0,c.width,16);x.direction='rtl';
if(type==='lesson'){const f=$('cvPhoto').files[0];if(!f){alert('الدرس الطويل لازم صورة محمد — اختر الصورة الأول');return}
const img=new Image();img.src=URL.createObjectURL(f);await img.decode();
x.save();x.beginPath();x.arc(c.width-260,c.height/2,210,0,7);x.clip();
const sc=Math.max(420/img.width,420/img.height);x.drawImage(img,c.width-260-img.width*sc/2,c.height/2-img.height*sc/2,img.width*sc,img.height*sc);x.restore();
x.strokeStyle='#ffb35c';x.lineWidth=10;x.beginPath();x.arc(c.width-260,c.height/2,210,0,7);x.stroke();
x.textAlign='right';x.fillStyle='#fff';x.font='bold 92px Tahoma';wrap(x,hook,c.width-540,240,640,115)}
else{x.textAlign='center';x.fillStyle='#fff';x.font='bold 118px Tahoma';wrapC(x,hook,c.width/2,700,940,150);
x.font='bold 64px Tahoma';x.fillStyle='#ffb35c';if(grade)x.fillText(grade,c.width/2,1500)}
x.textAlign='center';x.font='bold 42px Tahoma';x.fillStyle='#ffb35c';
x.fillText('MR / MOHAMED ELAZHARY · '+S.settings.phone,c.width/2,c.height-60);
const a=document.createElement('a');a.download=type+'-cover.png';a.href=c.toDataURL();a.click()};
function wrapC(x,t,cx,py,mw,lh){let line='',y=py;for(const w of t.split(' ')){if(x.measureText(line+w).width>mw){x.fillText(line,cx,y);y+=lh;line=''}line+=w+' '}x.fillText(line,cx,y)}
function voice(){S.jobs=S.jobs||[];$('view').innerHTML=`<div class="card"><h2>من صوتك لريل / درس</h2>
<div class="row"><input id="vjTitle" placeholder="العنوان"><input id="vjGrade" placeholder="الصف">
<select id="vjType"><option value="curiosity">ريل فضولي</option><option value="exam-reel">ريل مراجعة</option><option value="lesson">درس طويل</option></select></div>
<label>السكريبت<textarea id="vjScript" rows="3"></textarea></label>
<label>تسجيل صوتك<input type="file" id="vjAudio" accept="audio/*"></label>
<button onclick="addVoiceJob()">إرسال مهمة الصوت</button> <button class="alt" onclick="processJob('clean-voice')">تنظيف الصوت بـ ffmpeg</button> <button class="alt" onclick="processJob('clip')">قص أول 30 ثانية</button> <button class="alt" onclick="processJob('thumbnail')">استخراج صورة من الفيديو</button>
<p class="muted">السيستم يسجل المهمة ويرفع الصوت؛ تنظيف الصوت والمونتاج بمشاهد واقعية متزامنة من غير كلام مكتوب على الفيديو يتم في Muse، والحالة تظهر هنا.</p></div>
${S.jobs.map(j=>`<div class="card"><span class="badge">${esc(j.type)}</span> <span class="badge">${esc(j.status)}</span><h3>${esc(j.title)}</h3><p class="muted">${esc(j.grade)} · ${esc(j.createdAt||'')}</p><p>${esc(j.note||'')}</p>${j.outputUrl?`<a href="${j.outputUrl}" download>تنزيل الناتج</a>`:''}${j.error?`<p>${esc(j.error)}</p>`:''}</div>`).join('')}`}
window.addVoiceJob=async()=>{let audioUrl='',audioName='';const f=$('vjAudio').files[0];
if(f){const buf=await f.arrayBuffer();let bin='';new Uint8Array(buf).forEach(b=>bin+=String.fromCharCode(b));
const r=await fetch('/api/upload',{method:'POST',headers:H(),body:JSON.stringify({name:f.name,data:btoa(bin)})});
const j=await r.json();audioUrl=j.url;audioName=f.name}
const r=await fetch('/api/voice-job',{method:'POST',headers:H(),body:JSON.stringify({title:$('vjTitle').value,grade:$('vjGrade').value,type:$('vjType').value,script:$('vjScript').value,audioUrl,audioName})});
if(r.ok){const s=await(await fetch('/api/state',{headers:H()})).json();S=s;render()}else alert('فشل إرسال المهمة')};
// settings: connect status + backup/export/import + notifications (appended after original settings render)
const _settings=settings;settings=async function(){_settings();const r=await fetch('/api/status',{headers:H()});const st=await r.json();
$('view').innerHTML+=`<div class="card"><h2>الربط الرسمي والنشر الفعلي</h2>
<p>قاعدة البيانات: <b>${st.db==='file'?'ملف مؤقت — ضع DATABASE_URL عشان الثبات':'ثابتة ('+st.db+')'}</b><br>
فيسبوك: <b>${st.facebook?'مربوط':'غير مربوط'}</b> · يوتيوب: <b>${st.youtube?'مربوط':'غير مربوط'}</b></p>
${st.envNeeded.length?`<p class="muted">ضع القيم دي بنفسك في Render ← Environment (ما تتبعتش في الشات):<br><b>${st.envNeeded.join('<br>')}</b></p>`:'<p>كل الربط جاهز للنشر والجدولة الفعلية وكشف الإجابات تلقائيًا.</p>'}
<button class="alt" onclick="revealDue()">تشغيل كشف الإجابات المستحقة دلوقتي</button> <button onclick="connTest()">اختبار الربط (من غير نشر)</button> <button onclick="reauthYoutube()">إعادة ربط يوتيوب</button> <button onclick="syncAnalytics()">مزامنة التحليلات الحقيقية</button><pre id="connOut"></pre><p class="muted">Keep-awake: خدمة مجانية زي UptimeRobot تراقب /api/ping كل 10 دقايق. النوم ممكن يفضل على الخطة المجانية.</p></div>
<div class="card"><h2>نسخ احتياطي</h2>
<button onclick="exportBackup()">تنزيل نسخة احتياطية JSON</button>
<label>استيراد نسخة<input type="file" id="imp" accept=".json"></label>
<button class="alt" onclick="importBackup()">استيراد</button></div>
<div class="card"><h2>الإشعارات والتطبيق</h2>
<button onclick="enableNotif()">تفعيل إشعارات المتصفح</button>
<p class="muted">للتثبيت كتطبيق: زر «تثبيت التطبيق» أو من متصفح الموبايل «إضافة إلى الشاشة الرئيسية».</p></div>`};
window.revealDue=async()=>{await fetch('/api/reveal-due',{method:'POST',headers:H()});alert('اتشغل كشف الإجابات المستحقة (أكتر من 24 ساعة)')};
window.exportBackup=async()=>{const r=await fetch('/api/backup',{headers:H()});const b=await r.blob();
const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='content-manager-backup.json';a.click()};
window.importBackup=async()=>{const f=$('imp').files[0];if(!f)return;const j=JSON.parse(await f.text());
const r=await fetch('/api/import',{method:'POST',headers:H(),body:JSON.stringify(j)});
if(r.ok){S=await(await fetch('/api/state',{headers:H()})).json();render();alert('تم الاستيراد')}else alert('فشل الاستيراد')};
window.enableNotif=async()=>{if(!('Notification' in window))return alert('المتصفح لا يدعم الإشعارات');
const p=await Notification.requestPermission();if(p==='granted')new Notification('مدير محتوى محمد الأزهري',{body:'الإشعارات مفعلة — تنبيه قبل النشر وعند الفشل',icon:'/icon-192.png'})};
window.publishItem=async id=>{const r=await fetch('/api/publish',{method:'POST',headers:H(),body:JSON.stringify({itemId:id})});
const j=await r.json();if(r.ok){S=await(await fetch('/api/state',{headers:H()})).json();render();alert('تم: '+j.postUrl)}
else alert(j.error||'فشل النشر — تأكد من الربط في الإعدادات')};
// duplicate guard on question add + publish button hint in items
const _addQ=window.addQ;window.addQ=()=>{const q=$('nq').value;
if(S.questions.some(x=>x.question.trim()===q.trim()))return alert('تكرار: السؤال ده موجود في البنك قبل كده');_addQ()};

window.reauthYoutube=async()=>{const r=await fetch('/api/youtube/reauth',{method:'POST',headers:H()});const j=await r.json();
if(r.ok&&j.authUrl)location.href=j.authUrl;else alert(j.error||'فشل بدء إعادة ربط يوتيوب')};
window.connTest=async()=>{$('connOut').textContent='جاري الاختبار…';const r=await fetch('/api/connection-test',{method:'POST',headers:H()});$('connOut').textContent=JSON.stringify(await r.json(),null,2)};
window.syncAnalytics=async()=>{const r=await fetch('/api/analytics/sync',{method:'POST',headers:H()});const j=await r.json();alert('مزامنة: فيسبوك '+j.facebook.updated+' · يوتيوب '+j.youtube.updated);S=await(await fetch('/api/state',{headers:H()})).json();tab='analytics';render()};
window.processJob=async type=>{const f=$('vjAudio').files[0];if(!f)return alert('اختر الملف الأول');
const buf=await f.arrayBuffer();let bin='';new Uint8Array(buf).forEach(b=>bin+=String.fromCharCode(b));
const up=await(await fetch('/api/upload',{method:'POST',headers:H(),body:JSON.stringify({name:f.name,data:btoa(bin)})})).json();
const r=await fetch('/api/process-job',{method:'POST',headers:H(),body:JSON.stringify({type,title:$('vjTitle').value,inputName:up.url.split('/').pop(),start:0,duration:30})});
const j=await r.json();alert(r.ok?'بدأت المعالجة — تابع الحالة هنا بعد شوية':'فشل: '+(j.error||''));S=await(await fetch('/api/state',{headers:H()})).json();render()};
