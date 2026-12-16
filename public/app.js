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
<button onclick="setStatus(${JSON.stringify(i.id)},'scheduled')">اعتماد وجدولة</button><button class="alt" onclick="setStatus(${JSON.stringify(i.id)},'published')">تعليم كمنشور</button>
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
