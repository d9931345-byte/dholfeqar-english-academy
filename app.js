const courses=[
{id:"six",name:"السادس الإعدادي",en:"Sixth Preparatory",desc:"المنهج والقواعد والأدب والإنشاء.",ico:"🎓"},
{id:"five",name:"الخامس الإعدادي",en:"Fifth Preparatory",desc:"شرح الوحدات والتمارين والواجبات.",ico:"📘"},
{id:"third",name:"الثالث المتوسط",en:"Third Intermediate",desc:"شرح مبسط ومراجعات شاملة.",ico:"🏫"},
{id:"foundation",name:"دورة التأسيس",en:"English Foundation",desc:"تعلم اللغة من الصفر والمحادثة.",ico:"🌍"}];
const card=c=>`<article class="course" onclick="go('courses')"><div class="ico">${c.ico}</div><b>${c.name}</b><small>${c.en}</small><p>${c.desc}</p></article>`;
document.getElementById('homeCourses').innerHTML=courses.map(card).join('');
document.getElementById('courseList').innerHTML=courses.map(c=>`<article class="listitem"><b>${c.ico} ${c.name}</b><p>${c.desc}</p><span class="tag">دروس مجانية + دورات مدفوعة</span></article>`).join('');
function go(id){document.querySelectorAll('.page').forEach(x=>x.classList.toggle('hidden',x.id!==id));document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('selected',x.dataset.page===id));window.scrollTo({top:0,behavior:'smooth'})}
document.querySelectorAll('.nav button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.page)));
document.getElementById('loginTop').onclick=()=>go('account');
document.getElementById('adminLoginTop').onclick=()=>go('admin');
function toast(s){let t=document.getElementById('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2300)}
function demoLogin(){let n=document.getElementById('studentName').value.trim();if(!n){toast('اكتب اسم الطالب أولاً');return}document.getElementById('studentStatus').textContent='أهلاً '+n+' — هذا دخول تجريبي فقط.'}
function startQuiz(){let q=document.getElementById('quiz');q.innerHTML='<b>Choose the correct answer: She ___ to school every day.</b><br>'+['go','goes','going'].map((a,i)=>`<button class="gold" onclick="answer(${i})">${a}</button>`).join('');}
function answer(i){document.getElementById('quiz').innerHTML=i===1?'<b style="color:green">Correct! أحسنت.</b>':'<b style="color:#a33">Not quite. الإجابة الصحيحة: goes.</b>'}
function addLesson(){let title=document.getElementById('lessonTitle').value.trim();if(!title){toast('أدخل عنوان المحتوى');return}let items=JSON.parse(localStorage.getItem('demoLessons')||'[]');items.unshift({title,type:document.getElementById('lessonType').value,stage:document.getElementById('lessonStage').value});localStorage.setItem('demoLessons',JSON.stringify(items));document.getElementById('lessonTitle').value='';renderAdmin();toast('أضيف المحتوى لهذا الجهاز تجريبياً')}
function renderAdmin(){let items=JSON.parse(localStorage.getItem('demoLessons')||'[]');document.getElementById('adminItems').innerHTML=items.length?items.map(x=>`<div class="listitem"><b>${escapeHtml(x.title)}</b><p>${escapeHtml(x.type)} • ${escapeHtml(x.stage)}</p></div>`).join(''):'<p class="muted">لا يوجد محتوى بعد.</p>'}
function escapeHtml(s){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
renderAdmin();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));