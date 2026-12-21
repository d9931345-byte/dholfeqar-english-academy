// DHOLFEQAR ENGLISH ACADEMY — Supabase-connected version
const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
const courses = [
 {id:'six',name:'السادس الإعدادي',en:'Sixth Preparatory',desc:'المنهج والقواعد والأدب والإنشاء.',ico:'🎓'},
 {id:'five',name:'الخامس الإعدادي',en:'Fifth Preparatory',desc:'شرح الوحدات والتمارين والواجبات.',ico:'📘'},
 {id:'third',name:'الثالث المتوسط',en:'Third Intermediate',desc:'شرح مبسط ومراجعات شاملة.',ico:'🏫'},
 {id:'foundation',name:'دورة التأسيس',en:'English Foundation',desc:'تعلم اللغة من الصفر والمحادثة.',ico:'🌍'}
];
const $ = id => document.getElementById(id);
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function go(id){if(id==='admin'&&!window.__isAcademyAdmin){id='adminLogin'}document.querySelectorAll('.page').forEach(x=>x.classList.toggle('hidden',x.id!==id));document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('selected',x.dataset.page===id));window.scrollTo({top:0,behavior:'smooth'})}
window.go=go;
document.querySelectorAll('.nav button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.page)));
$('loginTop').onclick=()=>go('account');$('adminLoginTop').onclick=()=>go('adminLogin');
function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderStaticCourses(){ $('homeCourses').innerHTML=courses.map(c=>`<article class="course" onclick="go('courses')"><div class="ico">${c.ico}</div><b>${c.name}</b><small>${c.en}</small><p>${c.desc}</p></article>`).join(''); }

function setStudentUI(loggedIn) {
  $('studentLogout').classList.toggle('hidden', !loggedIn);
  $('studentSignIn').classList.toggle('hidden', loggedIn);
  $('studentSignUp').classList.toggle('hidden', loggedIn);
}


$('studentSignUp').onclick = async () => {
  const fullName = $('studentFullName').value.trim();
  const phone = $('studentPhone').value.trim();
  const city = $('studentCity').value.trim();
  const school = $('studentSchool').value.trim();
  const email = $('studentEmail').value.trim();
  const password = $('studentPassword').value;

  if (!fullName || !phone || !city || !school || !email || !password) {
    $('studentStatus').textContent = 'يرجى ملء جميع الحقول.';
    return;
  }

  if (password.length < 8) {
    $('studentStatus').textContent = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    return;
  }

  $('studentStatus').textContent = 'جارٍ إنشاء الحساب...';

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        phone: phone,
        city: city,
        school_name: school
      }
    }
  });

  if (error) {
    $('studentStatus').textContent = 'تعذر إنشاء الحساب: ' + error.message;
    return;
  }

  if (data.session) {
    await db.auth.signOut();
    setStudentUI(false);
    $('studentStatus').textContent =
      'تم إنشاء الحساب بنجاح. طلبك الآن بانتظار موافقة الإدارة، وبعد الموافقة يمكنك تسجيل الدخول.';
  } else {
    $('studentStatus').textContent =
      'تم إنشاء الحساب. افحص بريدك الإلكتروني لتأكيد التسجيل. بعد التأكيد سيبقى الحساب بانتظار موافقة الإدارة.';
  }
};

  

$('studentSignIn').onclick = async () => {
  const email = $('studentEmail').value.trim();
  const password = $('studentPassword').value;

  if (!email || !password) {
    $('studentStatus').textContent = 'أدخل البريد الإلكتروني وكلمة المرور.';
    return;
  }

  $('studentStatus').textContent = 'جارٍ تسجيل الدخول...';

  const { data, error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    $('studentStatus').textContent = 'تعذر تسجيل الدخول: ' + error.message;
    return;
  }

  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('role, full_name, approval_status')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError || !profile || profile.role !== 'student') {
    await db.auth.signOut();
    $('studentStatus').textContent = 'هذا الحساب ليس حساب طالب صالحاً.';
    setStudentUI(false);
    return;
  }

  if (profile.approval_status !== 'approved') {
    await db.auth.signOut();
    setStudentUI(false);
    $('studentStatus').textContent = profile.approval_status === 'rejected'
      ? 'عذراً، تم رفض طلب إنشاء الحساب. يرجى التواصل مع الإدارة.'
      : 'حسابك بانتظار موافقة الإدارة. حاول تسجيل الدخول بعد الموافقة.';
    return;
  }

  $('studentStatus').textContent = 'أهلاً بك ' + profile.full_name;
  setStudentUI(true);
};

$('studentLogout').onclick = async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    $('studentStatus').textContent = 'تعذر تسجيل الخروج: ' + error.message;
    return;
  }

  setStudentUI(false);
  $('studentStatus').textContent = 'تم تسجيل الخروج.';
};


function startQuiz(){const q=$('quiz');q.innerHTML='<b>Choose the correct answer: She ___ to school every day.</b><br>'+['go','goes','going'].map((a,i)=>`<button class="gold" onclick="answer(${i})">${a}</button>`).join('')}
function answer(i){$('quiz').innerHTML=i===1?'<b style="color:green">Correct! أحسنت.</b>':'<b style="color:#a33">Not quite. الإجابة الصحيحة: goes.</b>'}
window.startQuiz=startQuiz;window.answer=answer;
async function currentAdmin(){const {data:{user}}=await db.auth.getUser();if(!user)return false;const {data,error}=await db.from('profiles').select('role').eq('id',user.id).maybeSingle();if(error){console.error(error);return false}return data?.role==='admin'}

async function enforceStudentApproval() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  const { data: profile, error } = await db.from('profiles')
    .select('role, approval_status').eq('id', user.id).maybeSingle();
  if (error || !profile || profile.role !== 'student') return;
  if (profile.approval_status !== 'approved') {
    await db.auth.signOut();
    setStudentUI(false);
    $('studentStatus').textContent = profile.approval_status === 'rejected'
      ? 'تم رفض طلب الحساب. يرجى التواصل مع الإدارة.'
      : 'حسابك بانتظار موافقة الإدارة.';
  }
}

async function loadStudentApprovals() {
  if (!window.__isAcademyAdmin) return;
  const box = $('studentApprovals');
  if (!box) return;
  box.textContent = 'جارٍ تحميل حسابات الطلاب...';
  const { data, error } = await db.from('profiles')
    .select('id, full_name, phone, city, school_name, approval_status, created_at')
    .eq('role', 'student').order('created_at', { ascending: false });
  if (error) { box.textContent = 'تعذر تحميل حسابات الطلاب: ' + error.message; return; }
  if (!data || data.length === 0) { box.textContent = 'لا توجد حسابات طلاب حالياً.'; return; }
  const labels = { pending: 'بانتظار الموافقة', approved: 'مقبول', rejected: 'مرفوض' };
  box.innerHTML = data.map(student => `
    <article class="listitem">
      <b>${escapeHtml(student.full_name || 'اسم غير مسجل')}</b>
      <p>الهاتف: ${escapeHtml(student.phone || '—')}</p>
      <p>المدينة: ${escapeHtml(student.city || '—')}</p>
      <p>المدرسة: ${escapeHtml(student.school_name || '—')}</p>
      <span class="tag">${labels[student.approval_status] || student.approval_status}</span>
      ${student.approval_status !== 'approved' ? `<button class="gold" data-student-approve="${student.id}">قبول الطالب</button>` : ''}
      ${student.approval_status !== 'rejected' ? `<button class="outline" style="color:#a33" data-student-reject="${student.id}">رفض الطالب</button>` : ''}
    </article>`).join('');
  box.querySelectorAll('[data-student-approve]').forEach(button => {
    button.onclick = () => reviewStudentApproval(button.dataset.studentApprove, 'approved');
  });
  box.querySelectorAll('[data-student-reject]').forEach(button => {
    button.onclick = () => reviewStudentApproval(button.dataset.studentReject, 'rejected');
  });
}

async function reviewStudentApproval(studentId, decision) {
  if (!window.__isAcademyAdmin) return;
  const promptText = decision === 'approved'
    ? 'هل تريد قبول هذا الطالب والسماح له بالدخول؟'
    : 'هل تريد رفض هذا الطالب ومنعه من الدخول؟';
  if (!confirm(promptText)) return;
  const { error } = await db.from('profiles')
    .update({ approval_status: decision }).eq('id', studentId).eq('role', 'student');
  if (error) { alert('تعذر تحديث حالة الطالب: ' + error.message); return; }
  alert(decision === 'approved' ? 'تم قبول الطالب.' : 'تم رفض الطالب.');
  await loadStudentApprovals();
}
$('adminForgotPassword').onclick=async()=>{
  const email=$('adminEmail').value.trim();
  if(!email){
    $('adminLoginStatus').textContent='اكتب بريدك الإلكتروني أولاً.';
    return;
  }
  $('adminLoginStatus').textContent='جارٍ إرسال رابط الاستعادة...';
  const {error}=await db.auth.resetPasswordForEmail(email,{
    redirectTo:'https://d9931345-byte.github.io/dholfeqar-english-academy/'
  });
  $('adminLoginStatus').textContent=error
    ? 'تعذر إرسال الرابط: '+error.message
    : 'تم إرسال رابط الاستعادة إلى بريدك الإلكتروني. افحص الوارد والرسائل غير المرغوب بها.';
};

$('adminSaveNewPassword').onclick=async()=>{
  const password=$('adminNewPassword').value;
  if(password.length<8){
    $('adminLoginStatus').textContent='كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    return;
  }
  const {error}=await db.auth.updateUser({password});
  if(error){
    $('adminLoginStatus').textContent='تعذر تحديث كلمة المرور: '+error.message;
    return;
  }
  $('adminLoginStatus').textContent='تم تحديث كلمة المرور بنجاح.';
  $('adminResetBox').classList.add('hidden');
};

db.auth.onAuthStateChange((event, session)=>{
  if(event === 'PASSWORD_RECOVERY' && session){
    go('adminLogin');
    $('adminResetBox').classList.remove('hidden');
    $('adminLoginStatus').textContent='أدخل كلمة المرور الجديدة.';
    $('adminNewPassword').focus();
  }
});

(async function checkRecovery(){
  const hash = window.location.hash;
  if(hash.includes('type=recovery')){
    const {data, error} = await db.auth.getSession();

    if(error){
      $('adminLoginStatus').textContent='تعذر فتح جلسة الاستعادة: '+error.message;
      return;
    }

    if(data.session){
      go('adminLogin');
      $('adminResetBox').classList.remove('hidden');
      $('adminLoginStatus').textContent='أدخل كلمة المرور الجديدة.';
    }
  }
})();
$('adminSignIn').onclick=async()=>{const email=$('adminEmail').value.trim(),password=$('adminPassword').value;$('adminLoginStatus').textContent='جارٍ التحقق...';if(!email||!password){$('adminLoginStatus').textContent='أدخل البريد وكلمة المرور.';return}const {error}=await db.auth.signInWithPassword({email,password});if(error){$('adminLoginStatus').textContent='تعذر تسجيل الدخول: '+error.message;return}const ok=await currentAdmin();if(!ok){await db.auth.signOut();$('adminLoginStatus').textContent='هذا الحساب لا يملك صلاحية المدير.';return}window.__isAcademyAdmin=true;$('adminLoginStatus').textContent='تم تسجيل الدخول.';go('admin');await loadAdminData();};
$('adminLogout').onclick=async()=>{await db.auth.signOut();window.__isAcademyAdmin=false;go('home');toast('تم تسجيل الخروج')};

async function loadCourses(){
  const {data,error}=await db.from('courses')
    .select('*')
    .or('published.eq.true,is_published.eq.true')
    .order('created_at',{ascending:false});

  if(error){
    console.error(error);
    $('courseList').innerHTML='<p>تعذر تحميل الدورات حالياً.</p>';
    return;
  }

  const rows=data||[];

  $('courseList').innerHTML=rows.length?rows.map(c=>`
    <article class="listitem" onclick="openCourse('${c.id}')" style="cursor:pointer">
      <b>${escapeHtml(c.title)}</b>
      <p>${escapeHtml(c.description||'')}</p>
      <span class="tag">${c.is_free?'مجانية':Number(c.price_iqd||0).toLocaleString('en-US')+' د.ع'}</span>
      <p>اضغط لعرض المحاضرات ←</p>
    </article>
  `).join(''):'<p>لا توجد دورات منشورة حالياً.</p>';
}

let selectedCourseId = null;

async function openCourse(courseId) {
  selectedCourseId = courseId;

  const { data: course, error } = await db
    .from('courses')
    .select('id,title,price_iqd,is_free')
    .eq('id', courseId)
    .maybeSingle();

  if (error || !course) {
    toast('تعذر فتح الدورة.');
    return;
  }

  $('selectedCourseName').textContent =
    course.title + ' — ' +
    (course.is_free ? 'مجانية' :
    Number(course.price_iqd || 0).toLocaleString('en-US') + ' د.ع');

  $('paymentReceipt').value = '';
  $('paymentStudentStatus').textContent = '';

  $('enrollmentPanel').classList.remove('hidden');
  go('courses');

  $('enrollmentPanel').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

window.openCourse = openCourse;

$('cancelPaymentRequest').onclick = () => {
  $('enrollmentPanel').classList.add('hidden');
  selectedCourseId = null;
};



$('submitPaymentRequest').onclick = async () => {
  const status = $('paymentStudentStatus');

  const { data: { user } } = await db.auth.getUser();

  if (!user) {
    status.textContent = 'سجّل الدخول بحساب الطالب أولاً.';
    go('account');
    return;
  }

  if (!selectedCourseId) {
    status.textContent = 'اختر الدورة أولاً.';
    return;
  }

  status.textContent = 'جارٍ إرسال طلب الاشتراك...';

  const { error } = await db.rpc('create_payment_request', {
    p_course_id: selectedCourseId
  });

  if (error) {
    status.textContent = 'تعذر إرسال الطلب: ' + error.message;
    return;
  }

  status.textContent = 'تم إرسال طلب الاشتراك بنجاح. انتظر موافقة الأستاذ.';
};


  





function getYouTubeVideoId(value=''){
  try {
    const url = new URL(value.trim());
    let id = '';
    if (url.hostname === 'youtu.be' || url.hostname.endsWith('.youtu.be')) {
      id = url.pathname.split('/').filter(Boolean)[0] || '';
    } else if (['youtube.com','www.youtube.com','m.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
      else {
        const parts = url.pathname.split('/').filter(Boolean);
        if (['embed','shorts','live'].includes(parts[0])) id = parts[1] || '';
      }
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch (_) {
    return null;
  }
}

async function loadResources(courseId=null){
  let query=db.from('lessons')
    .select('title,lesson_type,live_url,file_path,video_id,created_at,courses(title)')
    .or('published.eq.true,is_published.eq.true')
    .order('created_at',{ascending:false});

  if(courseId){
    query=query.eq('course_id',courseId);
  }

  const {data,error}=await query;

  if(error){
    console.error(error);
    $('resourceList').innerHTML='<p>تعذر تحميل المحتوى حالياً.</p>';
    return;
  }

  const rows=data||[];
  const labels={recorded:'محاضرة مسجلة',live:'محاضرة مباشرة',pdf:'ملزمة PDF',homework:'واجب',announcement:'إعلان'};

  $('resourceList').innerHTML=rows.length?rows.map(x=>{
    const videoId = /^[A-Za-z0-9_-]{11}$/.test(x.video_id || '') ? x.video_id : getYouTubeVideoId(x.live_url || '');
    let content = '';
    if (x.lesson_type === 'recorded' && videoId) {
      content = `<div class="academy-video"><iframe src="https://www.youtube-nocookie.com/embed/${videoId}" title="${escapeHtml(x.title)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
    } else {
      const url=x.live_url||x.file_path;
      content = url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${x.lesson_type==='pdf'?'فتح / تحميل الملزمة':'فتح المحتوى'}</a>` : '';
    }
    return `<article class="listitem"><b>${escapeHtml(x.title)}</b><p>${labels[x.lesson_type]||'محتوى تعليمي'}</p>${content}</article>`;
  }).join(''):'<p>لا توجد محاضرات منشورة في هذه الدورة حالياً.</p>';
}


async function loadPaymentRequests() {
  if (!window.__isAcademyAdmin) return;

  const box = $('paymentRequests');
  box.textContent = 'جارٍ تحميل الطلبات...';

  const { data, error } = await db
    .from('payment_requests')
    .select(`
      id,
      amount_iqd,
      status,
      created_at,
      profiles!payment_requests_student_id_fkey(full_name, school_name),
      courses!payment_requests_course_id_fkey(title)
    `)
    .order('created_at', { ascending: false });

  if (error) {
    box.textContent = 'تعذر تحميل الطلبات: ' + error.message;
    return;
  }

  if (!data || data.length === 0) {
    box.textContent = 'لا توجد طلبات اشتراك حالياً.';
    return;
  }

  const labels = {
    pending: 'بانتظار المراجعة',
    approved: 'مقبول',
    rejected: 'مرفوض'
  };

  box.innerHTML = '';

  for (const request of data) {
    const item = document.createElement('article');
    item.className = 'listitem';

    item.innerHTML = `
      <b>${escapeHtml(request.profiles?.full_name || 'طالب')}</b>
      <p>المدرسة: ${escapeHtml(request.profiles?.school_name || 'غير محددة')}</p>
      <p>الدورة: ${escapeHtml(request.courses?.title || 'غير معروفة')}</p>
      <p>المبلغ: ${Number(request.amount_iqd).toLocaleString('en-US')} د.ع</p>
      <span class="tag">${labels[request.status] || request.status}</span>
      ${request.status === 'pending' ? `
        <button class="gold" data-approve="${request.id}">موافقة</button>
        <button class="outline" style="color:#a33" data-reject="${request.id}">رفض</button>
      ` : ''}
    `;

    box.appendChild(item);
  }

  box.querySelectorAll('[data-approve]').forEach(button => {
    button.onclick = () => reviewPaymentRequest(button.dataset.approve, 'approved');
  });

  box.querySelectorAll('[data-reject]').forEach(button => {
    button.onclick = () => reviewPaymentRequest(button.dataset.reject, 'rejected');
  });
}

  async function reviewPaymentRequest(id, decision) {
  const message = decision === 'approved'
    ? 'هل تأكدت من وصول المبلغ وتريد تفعيل اشتراك الطالب؟'
    : 'هل تريد رفض طلب الاشتراك؟';

  if (!confirm(message)) return;

  const { error } = await db.rpc('review_payment_request', {
    p_request_id: id,
    p_decision: decision
  });

  if (error) {
    alert('تعذر تنفيذ العملية: ' + error.message);
    return;
  }

  alert(decision === 'approved'
    ? 'تمت الموافقة وتفعيل الاشتراك.'
    : 'تم رفض طلب الاشتراك.');

  await loadPaymentRequests();
}

$('refreshPaymentRequests').onclick = loadPaymentRequests;


async function loadAdminData() {
  if (!window.__isAcademyAdmin) return;

  const { data, error } = await db
    .from('courses')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    $('adminItems').textContent =
      'تعذر تحميل البيانات: ' + error.message;
    return;
  }

  const rows = data || [];

  $('lessonCourse').innerHTML = rows.map(c =>
    `<option value="${c.id}">${escapeHtml(c.title)}</option>`
  ).join('');

  $('adminItems').innerHTML = rows.length
    ? rows.map(c => `
      <div class="listitem">
        <b>${escapeHtml(c.title)}</b>
        <p>${escapeHtml(c.stage || '')}</p>
        <span class="tag">
          ${c.published || c.is_published ? 'منشورة' : 'غير منشورة'}
        </span>
        <button class="outline"
          data-delete-course="${c.id}">
          حذف الدورة
        </button>
      </div>
    `).join('')
    : '<p class="muted">لا توجد دورات بعد.</p>';

  const { data: lessons, error: lessonError } = await db
    .from('lessons')
    .select('id,title,lesson_type,courses(title)')
    .order('created_at', { ascending: false });

  if (lessonError) {
    $('adminItems').innerHTML +=
      '<p>تعذر تحميل الدروس: ' + escapeHtml(lessonError.message) + '</p>';
  } else {
    $('adminItems').innerHTML += '<h3>إدارة الدروس</h3>';

    $('adminItems').innerHTML += (lessons || []).map(lesson => `
      <div class="listitem">
        <b>${escapeHtml(lesson.title)}</b>
        <p>الدورة: ${escapeHtml(lesson.courses?.title || 'غير معروفة')}</p>
        <button class="outline"
          data-delete-lesson="${lesson.id}">
          حذف الدرس
        </button>
      </div>
    `).join('');
  }

  $('adminItems').querySelectorAll('[data-delete-lesson]')
    .forEach(button => {
      button.onclick = async () => {
        const id = button.dataset.deleteLesson;

        if (!confirm('هل أنت متأكد من حذف هذا الدرس؟')) return;

        const { error } = await db
          .from('lessons')
          .delete()
          .eq('id', id);

        if (error) {
          alert('تعذر حذف الدرس: ' + error.message);
          return;
        }

        alert('تم حذف الدرس بنجاح.');
        await loadAdminData();
        await loadResources();
      };
    });

  $('adminItems').querySelectorAll('[data-delete-course]')
    .forEach(button => {
      button.onclick = async () => {
        alert('حذف الدورة مؤجل حتى نضيف حماية لسجلات الاشتراك وطلبات الدفع.');
      };
    });

  await loadPaymentRequests();
  await loadStudentApprovals();
}

$('saveCourse').onclick=async()=>{if(!window.__isAcademyAdmin)return go('adminLogin');const title=$('newCourseTitle').value.trim(),stage=$('newCourseStage').value.trim(),description=$('newCourseDesc').value.trim(),price=Math.max(0,Number($('newCoursePrice').value||0));if(!title||!stage){$('adminStatus').textContent='أدخل اسم الدورة والمرحلة.';return}const {error}=await db.from('courses').insert({title,stage,description,price_iqd:price,is_free:price===0,published:true,is_published:true});$('adminStatus').textContent=error?'فشل حفظ الدورة: '+error.message:'تم حفظ الدورة ونشرها بنجاح.';if(!error){$('newCourseTitle').value='';$('newCourseStage').value='';$('newCourseDesc').value='';await loadAdminData();await loadCourses()}};
$('saveLesson').onclick=async()=>{
  if(!window.__isAcademyAdmin)return go('adminLogin');
  const title=$('lessonTitle').value.trim(),course_id=$('lessonCourse').value,type=$('lessonType').value,link=$('lessonLink').value.trim();
  if(!title||!course_id){$('adminStatus').textContent='أدخل عنوان المحتوى واختر الدورة.';return}
  let videoId=null;
  if(type==='recorded'){
    videoId=getYouTubeVideoId(link);
    if(!videoId){$('adminStatus').textContent='أدخل رابط YouTube صحيحاً للمحاضرة المسجلة.';return}
  }
  const payload={course_id,title,lesson_type:type,live_url:type==='recorded'?null:(link||null),video_id:videoId,published:true,is_published:true,sort_order:0};
  const {error}=await db.from('lessons').insert(payload);
  $('adminStatus').textContent=error?'فشل نشر المحتوى: '+error.message:'تم نشر المحتوى بنجاح.';
  if(!error){$('lessonTitle').value='';$('lessonLink').value='';await loadAdminData();await loadResources()}
};
(async function init(){renderStaticCourses();await loadCourses();await loadResources();const ok=await currentAdmin();window.__isAcademyAdmin=ok;if(ok){go('admin');await loadAdminData()}else{await enforceStudentApproval();go('home')}if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));})();
