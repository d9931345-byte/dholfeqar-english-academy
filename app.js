// DHOLFEQAR ENGLISH ACADEMY — Supabase-connected version
const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
window.academyDb = db;
const courses = [
 {id:'six',name:'السادس الإعدادي',en:'Sixth Preparatory',desc:'المنهج والقواعد والأدب والإنشاء.',ico:'🎓'},
 {id:'five',name:'الخامس الإعدادي',en:'Fifth Preparatory',desc:'شرح الوحدات والتمارين والواجبات.',ico:'📘'},
 {id:'third',name:'الثالث المتوسط',en:'Third Intermediate',desc:'شرح مبسط ومراجعات شاملة.',ico:'🏫'},
 {id:'foundation',name:'دورة التأسيس',en:'English Foundation',desc:'تعلم اللغة من الصفر والمحادثة.',ico:'🌍'}
];
const $ = id => document.getElementById(id);
function toast(s){const t=$('toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function scrollToAcademyTarget(element, behavior='smooth') {
  if (!element) return;
  requestAnimationFrame(() => {
    const nav = document.querySelector('.nav');
    const navHeight = nav ? nav.getBoundingClientRect().height : 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = element.getBoundingClientRect().top + window.scrollY - navHeight - 12;
    window.scrollTo({top: Math.max(0, top), behavior: reducedMotion ? 'auto' : behavior});
  });
}
function go(id) {
  if (window.__mustChangeTempPassword && id !== 'account') { id = 'account'; toast('غيّر كلمة المرور المؤقتة أولاً.'); }
  if (id === 'admin' && !window.__isAcademyAdmin) id = 'adminLogin';
  if (id === 'studentHome' && !window.__isAcademyStudent) id = 'account';
  const target = $(id);
  document.body.classList.toggle('student-entry-mode', id === 'account');
  document.querySelectorAll('.page').forEach(x => x.classList.toggle('hidden', x.id !== id));
  document.querySelectorAll('.nav button').forEach(x => x.classList.toggle('selected', x.dataset.page === id));
  if (id === 'courses') { activeCourseStage = null; loadCourses(); }
  if (id === 'quickQuestions') { loadQuickQuestions(); loadQuickLeaderboard(); }
  if (id === 'materials') loadResources();
  if (id === 'examCenter' && typeof loadExamCenter === 'function') loadExamCenter();
  if (id === 'academyExams' && typeof loadAcademyExamCatalog === 'function') { loadAcademyExamCatalog(); loadAcademyExamHistory(); }
  if (id === 'studentResults' && typeof loadStudentExamResults === 'function') loadStudentExamResults();
  scrollToAcademyTarget(target);
}
window.go=go;

function showAdminSection(section) {
  if (!window.__isAcademyAdmin) return go('adminLogin');
  const sections = {
    home: $('adminHome'),
    courses: $('adminCoursesSection'),
    payments: $('adminPaymentsSection'),
    students: $('adminStudentsSection'),
    reports: $('adminProgressReportsSection'),
    activity: $('adminActivitySection'),
    examCenter: $('adminExamCenterSection'),
    quickQuestions: $('adminQuickQuestionsSection'),
    academyExams: $('adminAcademyExamsSection'),
    materials: $('adminMaterialsSection')
  };
  Object.entries(sections).forEach(([key, element]) => {
    if (element) element.classList.toggle('hidden', key !== section);
  });
  if (section === 'examCenter') { /* legacy payment administration retired */ }
  if (section === 'payments') loadPaymentRequests();
  if (section === 'students') loadStudentApprovals();
  if (section === 'activity') loadAdminActivity();
  if (section === 'reports') loadStudentProgressReports();
  if (section === 'courses') loadAdminData();
  if (section === 'exams') return showAdminSection('academyExams');
  if (section === 'quickQuestions') loadAdminQuickQuestions();
  if (section === 'academyExams') loadAdminAcademyExams();
  if (section === 'materials') loadAdminMaterials();
  scrollToAcademyTarget(section === 'home' ? $('adminHome') : sections[section]);
}
window.showAdminSection = showAdminSection;

document.querySelectorAll('.nav button').forEach(b=>b.addEventListener('click',()=>go(b.dataset.page)));
$('loginTop').onclick=()=>go(window.__isAcademyStudent ? 'studentHome' : 'account');
// Remember this browser/app as an owner device after a verified admin login.
// This marker only controls the shortcut's visibility; Supabase still verifies admin access.
const ADMIN_DEVICE_KEY='academy_admin_device_access';
function syncAdminEntry(){
  const button=$('adminLoginTop');
  if(!button)return;
  const show=localStorage.getItem(ADMIN_DEVICE_KEY)==='1';
  button.classList.toggle('hidden',!show);
  button.onclick=()=>go('admin');
}
syncAdminEntry();
$('loginTop').onclick=()=>go('account');

function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderStaticCourses(){ $('homeCourses').innerHTML=courses.map(c=>`<article class="course" onclick="showCoursesForStage('${c.name}')"><div class="ico">${c.ico}</div><b>${c.name}</b><small>${c.en}</small><p>${c.desc}</p></article>`).join(''); }


let studentSessionGuardTimer = null;
let studentSessionGuardBusy = false;
function stopStudentSessionGuard() {
  if (studentSessionGuardTimer) clearInterval(studentSessionGuardTimer);
  studentSessionGuardTimer = null;
}
function getJwtSessionId(accessToken) {
  try {
    const part = accessToken.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return payload.session_id || null;
  } catch { return null; }
}
async function checkStudentSessionDevice() {
  if (studentSessionGuardBusy) return;
  studentSessionGuardBusy = true;
  try {
    const { data: sessionData } = await db.auth.getSession();
    const session = sessionData?.session;
    if (!session?.access_token || !session.user?.id) return;
    const { data: profile } = await db.from("profiles").select("role,approval_status")
      .eq("id", session.user.id).maybeSingle();
    if (profile?.role !== "student" || profile.approval_status !== "approved") return;
    const now = new Date().toISOString();
    const { data: enrollment } = await db.from("enrollments").select("id")
      .eq("student_id", session.user.id).eq("status", "active")
      .or("starts_at.is.null,starts_at.lte." + now)
      .or("ends_at.is.null,ends_at.gt." + now).limit(1).maybeSingle();
    if (!enrollment) return;
    const currentSessionId = getJwtSessionId(session.access_token);
    const { data: activeSession, error } = await db.from("student_active_sessions")
      .select("session_id").eq("user_id", session.user.id).maybeSingle();
    if (error || (activeSession?.session_id && activeSession.session_id === currentSessionId)) return;
    await db.functions.invoke("student-auth", { body: { action: "logout" } });
    await db.auth.signOut({ scope: "local" });
    setStudentUI(false);
    const status = $("studentStatus");
    if (status) status.textContent = "تم تسجيل خروجك تلقائياً لأن حسابك فُتح من جهاز آخر. يمكنك تسجيل الدخول مجدداً من هذا الجهاز.";
    go("account");
  } finally {
    studentSessionGuardBusy = false;
  }
}
function startStudentSessionGuard() {
  stopStudentSessionGuard();
  checkStudentSessionDevice();
  studentSessionGuardTimer = setInterval(checkStudentSessionDevice, 15000);
}
window.addEventListener("focus", checkStudentSessionDevice);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkStudentSessionDevice();
});

function setStudentUI(loggedIn) {
  window.__isAcademyStudent = !!loggedIn;
  if (loggedIn) startStudentSessionGuard(); else stopStudentSessionGuard();
  // Keep owner-only admin shortcut available only on the activated device.
  syncAdminEntry();
  $('studentNavLink')?.classList.toggle('hidden', !loggedIn);
  $('loginTop').textContent = loggedIn ? 'لوحتي' : 'دخول الطالب';
  $('studentLogout').classList.toggle('hidden', !loggedIn);
  $('studentSignIn').classList.toggle('hidden', loggedIn);
  $('studentSignUp').classList.toggle('hidden', loggedIn);
  $('studentDashboard')?.classList.toggle('hidden', !loggedIn);
  if (loggedIn) {
    loadStudentDashboard();
    go('studentHome');
  }
}

async function loadStudentDashboard() {
  const dashboard = $('studentDashboard');
  if (!dashboard || dashboard.classList.contains('hidden')) return;
  const status = $('dashboardStatus');
  const coursesBox = $('dashboardCourses');
  const recentBox = $('dashboardRecentLessons');
  if (status) status.textContent = 'جارٍ تحديث لوحة الطالب...';
  if (coursesBox) coursesBox.innerHTML = '<p class="muted">جارٍ تحميل دوراتك...</p>';
  if (recentBox) recentBox.innerHTML = '<p class="muted">جارٍ تحميل المحاضرات...</p>';
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  const [profileResult, enrollmentResult] = await Promise.all([
    db.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
    db.from('enrollments').select('course_id,status').eq('student_id', user.id).eq('status', 'active')
  ]);
  if (profileResult.error || enrollmentResult.error) {
    if (status) status.textContent = 'تعذر تحميل لوحة الطالب. حاول تحديث الصفحة أو تواصل مع الإدارة.';
    if (coursesBox) coursesBox.innerHTML = '<p class="muted">تعذر تحميل الدورات حالياً.</p>';
    if (recentBox) recentBox.innerHTML = '<p class="muted">تعذر تحميل المحاضرات حالياً.</p>';
    return;
  }
  const name = profileResult.data?.full_name || 'طالبنا العزيز';
  $('dashboardStudentName').textContent = name;
  const courseIds = [...new Set((enrollmentResult.data || []).map(x => x.course_id).filter(Boolean))];
  $('dashboardCourseCount').textContent = String(courseIds.length);
  if (!courseIds.length) {
    $('dashboardCompletedCount').textContent = '0';
    $('dashboardProgressPercent').textContent = '0%';
    coursesBox.innerHTML = '<div class="dashboard-empty"><span>🎓</span><b>لم تشترك في دورة بعد</b><p>استكشف الدورات التعليمية واختر الدورة المناسبة لمرحلتك.</p><button class="gold" type="button" onclick="go(\'courses\')">عرض الدورات</button></div>';
    recentBox.innerHTML = '<p class="muted">ستظهر أحدث المحاضرات هنا بعد تفعيل اشتراكك.</p>';
    if (status) status.textContent = 'مرحباً بك في الأكاديمية. ابدأ رحلتك التعليمية باختيار دورة.';
    return;
  }
  const [courseResult, lessonResult, progressResult] = await Promise.all([
    db.from('courses').select('id,title,description').in('id', courseIds),
    db.from('lessons').select('id,title,lesson_type,course_id,created_at,sort_order').in('course_id', courseIds).or('published.eq.true,is_published.eq.true').order('created_at', {ascending:false}).limit(8),
    db.from('student_lesson_progress').select('course_id,lesson_id').eq('student_id', user.id).in('course_id', courseIds)
  ]);
  if (courseResult.error || lessonResult.error || progressResult.error) {
    if (status) status.textContent = 'تم تحميل جزء من البيانات فقط. تحقق من صلاحيات عرض تقدم الطالب.';
  }
  const courseRows = courseResult.data || [];
  const lessons = lessonResult.data || [];
  const progressRows = progressResult.data || [];
  const completedByCourse = {};
  progressRows.forEach(row => { (completedByCourse[row.course_id] ||= new Set()).add(row.lesson_id); });
  const lessonsByCourse = {};
  lessons.forEach(row => { (lessonsByCourse[row.course_id] ||= []).push(row); });
  // Fetch the complete published lesson totals for accurate progress indicators.
  const totalsResult = await db.from('lessons').select('id,course_id').in('course_id', courseIds).or('published.eq.true,is_published.eq.true');
  const totalsByCourse = {};
  (totalsResult.data || []).forEach(row => { (totalsByCourse[row.course_id] ||= new Set()).add(row.id); });
  let totalLessons = 0, completedLessons = 0;
  coursesBox.innerHTML = courseRows.length ? courseRows.map(course => {
    const total = (totalsByCourse[course.id] || new Set()).size;
    const completed = [...(completedByCourse[course.id] || new Set())].filter(id => (totalsByCourse[course.id] || new Set()).has(id)).length;
    const percent = total ? Math.round(completed / total * 100) : 0;
    totalLessons += total; completedLessons += completed;
    return '<article class="student-course-progress"><div class="student-course-progress-top"><span>🎓</span><div><b>' + escapeHtml(course.title) + '</b><small>' + escapeHtml(course.description || 'دورتك التعليمية النشطة') + '</small></div><strong>' + percent + '%</strong></div><div class="progress-track" role="progressbar" aria-label="نسبة إنجاز الدورة" aria-valuenow="' + percent + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + percent + '%"></span></div><div class="student-course-progress-bottom"><small>' + completed + ' من ' + total + ' درس مكتمل</small><button class="gold" type="button" data-dashboard-course="' + course.id + '">متابعة التعلّم ←</button></div></article>';
  }).join('') : '<p class="muted">لا توجد دورات نشطة لعرضها حالياً.</p>';
  coursesBox.querySelectorAll('[data-dashboard-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.dashboardCourse)));
  $('dashboardCompletedCount').textContent = String(completedLessons);
  $('dashboardProgressPercent').textContent = (totalLessons ? Math.round(completedLessons / totalLessons * 100) : 0) + '%';
  const typeLabels = {recorded:'محاضرة مسجلة',live:'محاضرة مباشرة',pdf:'ملزمة PDF',homework:'واجب',announcement:'إعلان'};
  const courseNames = Object.fromEntries(courseRows.map(course => [course.id, course.title]));
  recentBox.innerHTML = lessons.length ? lessons.slice(0,6).map(lesson => '<article class="student-recent-item"><span>📘</span><div><b>' + escapeHtml(lesson.title) + '</b><small>' + escapeHtml(courseNames[lesson.course_id] || 'دورة تعليمية') + ' • ' + (typeLabels[lesson.lesson_type] || 'محتوى تعليمي') + '</small></div><button class="outline" type="button" data-recent-course="' + lesson.course_id + '">فتح الدورة</button></article>').join('') : '<p class="muted">لا توجد محاضرات منشورة في دوراتك حتى الآن.</p>';
  recentBox.querySelectorAll('[data-recent-course]').forEach(button => button.addEventListener('click', () => openCourse(button.dataset.recentCourse)));
  if (status && !courseResult.error && !lessonResult.error && !progressResult.error && !totalsResult.error) status.textContent = 'تم تحديث لوحة الطالب بنجاح.';
  else if (status && totalsResult.error) status.textContent = 'تعذر حساب نسبة الإنجاز بدقة؛ تحقق من صلاحيات قراءة المحاضرات.';
}
$('dashboardRefresh')?.addEventListener('click', loadStudentDashboard);


let studentSignupMethod=null;
$('studentShowSignup').onclick=()=>{const panel=$('studentRegistrationFields');panel.classList.toggle('hidden');$('studentSignupDetails').classList.add('hidden');studentSignupMethod=null;};
function chooseStudentSignupMethod(method){
  studentSignupMethod=method;
  $('studentSignupDetails').classList.remove('hidden');
  $('studentUsernameField').classList.toggle('hidden',method!=='username');
  $('studentEmailField').classList.toggle('hidden',method!=='email');
  $('studentSignupMethodLabel').textContent=method==='email'?'✉ التسجيل بالبريد الإلكتروني':'＠ التسجيل باسم المستخدم';
  $('studentStatus').textContent='';
}
$('studentChooseEmail').onclick=()=>chooseStudentSignupMethod('email');
$('studentChooseUsername').onclick=()=>chooseStudentSignupMethod('username');
$('studentBackToMethods').onclick=()=>{$('studentSignupDetails').classList.add('hidden');studentSignupMethod=null;};
$('studentSignUp').onclick=async()=>{
  const b=$('studentSignUp');
  const normalizePhoneDigits = value => String(value || '').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) >= 0x6f0 ? digit.charCodeAt(0)-0x6f0 : digit.charCodeAt(0)-0x660)).replace(/[^0-9]/g, '');
  const p={full_name:$('studentFullName').value.trim(),phone:normalizePhoneDigits($('studentPhone').value),city:$('studentCity').value.trim(),school_name:$('studentSchool').value.trim(),grade_level:$('studentGradeLevel').value,password:$('studentSignupPassword').value};
  if(!studentSignupMethod){$('studentStatus').textContent='اختر طريقة التسجيل أولاً.';return;}
  if(Object.values(p).some(v=>!v)){$('studentStatus').textContent='يرجى إكمال جميع بيانات التسجيل.';return;}
  if(p.full_name.split(/\s+/).filter(Boolean).length<4){$('studentStatus').textContent='يجب أن يتكون الاسم من أربعة أسماء على الأقل.';return;}
  if(p.phone.replace(/\D/g,'').length!==11){$('studentStatus').textContent='رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط.';return;}
  if(p.password.length<8){$('studentStatus').textContent='كلمة المرور يجب أن تكون 8 أحرف على الأقل.';return;}
  if(studentSignupMethod==='username'){
    p.action='register';p.username=$('studentUsername').value.trim().toLowerCase();
    if(!/^[a-zA-Z0-9_]{4,24}$/.test(p.username)){$('studentStatus').textContent='اسم المستخدم يجب أن يكون 4–24 حرفاً إنجليزياً أو رقماً أو _.';return;}
  }else{
    p.email=$('studentSignupEmail').value.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)){$('studentStatus').textContent='أدخل بريداً إلكترونياً صحيحاً.';return;}
  }
  b.disabled=true;b.textContent='جارٍ إنشاء الحساب...';
  try{
    const registrationPayload = studentSignupMethod==='username' ? p : {...p, action:'register_email'};
    if(studentSignupMethod==='email') registrationPayload.email=p.email;
    const {data,error}=await db.functions.invoke('student-auth',{body:registrationPayload});
    if(error||!data?.success){$('studentStatus').textContent=data?.error||'تعذر إنشاء الحساب.';return;}
    $('studentSignupDetails').classList.add('hidden');
    $('studentRegistrationFields').classList.add('hidden');
    $('studentPassword').value='';$('studentSignupPassword').value='';
    if(data.session){
      const {data:sessionData,error:sessionError}=await db.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
      if(sessionError||!sessionData?.user){$('studentStatus').textContent='تم إنشاء الحساب، لكن تعذر فتح جلسة الدخول تلقائياً. سجّل الدخول ببياناتك.';return;}
      const {data:profile,error:profileError}=await db.from('profiles').select('role,full_name,approval_status,must_change_password').eq('id',sessionData.user.id).maybeSingle();
      if(profileError||!profile||profile.role!=='student'||profile.approval_status!=='approved'){
        await db.auth.signOut();
        $('studentStatus').textContent='تم إنشاء الحساب، لكن تعذر التحقق من موافقة الحساب. تواصل مع الإدارة.';
        return;
      }
      window.__mustChangeTempPassword=!!profile.must_change_password;
      if(window.__mustChangeTempPassword){
        setStudentUI(false);
        $('studentResetBox').classList.remove('hidden');
        $('studentStatus').textContent='تم إنشاء الحساب. غيّر كلمة المرور المؤقتة للمتابعة.';
        return;
      }
      $('studentStatus').textContent='أهلاً بك '+(profile.full_name||'في الأكاديمية')+'، تم تسجيل دخولك بنجاح.';
      setStudentUI(true);
      await loadAcademyNotifications();
      await loadExamCenter();
    }else{
      $('studentStatus').textContent=(data.message||'تم إنشاء الحساب.')+' يمكنك تسجيل الدخول باستخدام بياناتك.';
    }
  }catch(error){
    console.error('student signup failed',error);
    $('studentStatus').textContent='تعذر إنشاء الحساب حالياً. تحقق من البيانات وحاول مجدداً.';
  }finally{b.disabled=false;b.textContent='إنشاء حساب طالب';}
};

$('studentSignIn').onclick=async()=>{const id=$('studentEmail').value.trim(),password=$('studentPassword').value;if(!id||!password){$('studentStatus').textContent='أدخل اسم المستخدم أو البريد الإلكتروني وكلمة المرور.';return;}const r=await db.functions.invoke('student-auth',{body:{action:'login',identifier:id,password}});let data=r.data,error=r.error;if(error||!data?.session){$('studentStatus').textContent=data?.error||'اسم المستخدم/البريد أو كلمة المرور غير صحيحة.';return;}const s=await db.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});error=s.error;data={user:s.data?.user||data.user};if(error||!data.user){$('studentStatus').textContent='تعذر إنشاء جلسة الدخول الآمنة. حاول مجدداً.';return;}const {data:p,error:pe}=await db.from('profiles').select('role,full_name,approval_status,rejection_reason,must_change_password').eq('id',data.user.id).maybeSingle();if(pe||!p){await db.auth.signOut();$('studentStatus').textContent='تعذر التحقق من الحساب.';return;}if(p.role==='admin'){if(!await currentAdmin()){await db.auth.signOut();$('studentStatus').textContent='تعذر التحقق من صلاحية المدير.';return;}window.__isAcademyAdmin=true;localStorage.setItem(ADMIN_DEVICE_KEY,'1');syncAdminEntry();go('admin');showAdminSection('home');await loadAdminData();await loadAcademyNotifications();return;}if(p.must_change_password){window.__mustChangeTempPassword=true;setStudentUI(false);$('studentResetBox').classList.remove('hidden');$('studentStatus').textContent='يجب تغيير كلمة المرور المؤقتة قبل استخدام المنصة.';return;}if(p.approval_status!=='approved'){setStudentUI(false);$('studentStatus').textContent=p.approval_status==='rejected'?'تم رفض طلب حسابك. سبب الرفض: '+(p.rejection_reason||'يرجى التواصل مع الإدارة لمعرفة التفاصيل.'):'حسابك بانتظار موافقة الإدارة.';return;}window.__mustChangeTempPassword=false;$('studentStatus').textContent='أهلاً بك '+p.full_name;setStudentUI(true);await loadAcademyNotifications();await loadExamCenter();};

$('studentForgotPassword').onclick=async()=>{const id=$('studentEmail').value.trim();if(!id){$('studentStatus').textContent='أدخل بريدك الإلكتروني أو اسم المستخدم أولاً.';return;}if(!id.includes('@')){$('studentStatus').textContent='حساب اسم المستخدم: لإعادة تعيين كلمة المرور، تواصل مع الإدارة عبر واتساب.';return;}const {error}=await db.auth.resetPasswordForEmail(id,{redirectTo:'https://dholfeqaracademy.com/'});$('studentStatus').textContent=error?'تعذر إرسال رابط الاستعادة. تحقق من البريد وحاول مجدداً.':'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.';};

$('studentSaveNewPassword').onclick=async()=>{
  const button=$('studentSaveNewPassword');
  const password=$('studentNewPassword').value;
  if(password.length<8){$('studentStatus').textContent='كلمة المرور يجب أن تكون 8 أحرف على الأقل.';return;}
  button.disabled=true;
  button.textContent='جارٍ تحديث كلمة المرور...';
  try{
    let error;
    if(window.__mustChangeTempPassword){
      const result=await db.functions.invoke('student-auth',{body:{action:'change_temp_password',password}});
      error=result.error||(result.data?.success?null:new Error(result.data?.error||'تعذر تحديث كلمة المرور.'));
    }else{
      ({error}=await db.auth.updateUser({password}));
    }
    if(error){$('studentStatus').textContent=error.message||'تعذر تحديث كلمة المرور. حاول مجدداً.';return;}
    window.__mustChangeTempPassword=false;
    $('studentResetBox').classList.add('hidden');
    $('studentNewPassword').value='';
    const {data:{user}}=await db.auth.getUser();
    if(!user){
      $('studentStatus').textContent='تم تحديث كلمة المرور. سجّل الدخول الآن باستخدام كلمة المرور الجديدة.';
      setStudentUI(false);
      return;
    }
    const {data:profile,error:profileError}=await db.from('profiles')
      .select('role,full_name,approval_status,rejection_reason,must_change_password')
      .eq('id',user.id).maybeSingle();
    if(profileError||!profile){
      setStudentUI(false);
      $('studentStatus').textContent='تم تحديث كلمة المرور، لكن تعذر التحقق من حالة الحساب. أعد تحميل الصفحة أو تواصل مع الإدارة.';
      return;
    }
    if(profile.role!=='student'){
      setStudentUI(false);
      $('studentStatus').textContent='تم تحديث كلمة المرور. سجّل الدخول من حسابك لمتابعة الاستخدام.';
      return;
    }
    if(profile.must_change_password){
      window.__mustChangeTempPassword=true;
      $('studentResetBox').classList.remove('hidden');
      setStudentUI(false);
      $('studentStatus').textContent='يجب إكمال تغيير كلمة المرور قبل المتابعة.';
      return;
    }
    if(profile.approval_status!=='approved'){
      setStudentUI(false);
      $('studentStatus').textContent=profile.approval_status==='rejected'
        ?'تم تحديث كلمة المرور، لكن طلب حسابك مرفوض. سبب الرفض: '+(profile.rejection_reason||'يرجى التواصل مع الإدارة لمعرفة التفاصيل.')
        :'تم تحديث كلمة المرور بنجاح. حسابك بانتظار موافقة الإدارة، وستُفتح خدمات الطلاب بعد الموافقة.';
      return;
    }
    $('studentStatus').textContent='تم تحديث كلمة المرور بنجاح. أهلاً بك '+(profile.full_name||'في المنصة')+'.';
    setStudentUI(true);
    await loadAcademyNotifications();
    await loadExamCenter();
  }catch(error){
    console.error('student password update failed',error);
    $('studentStatus').textContent='حدث خطأ أثناء تحديث كلمة المرور. حاول مجدداً.';
  }finally{
    button.disabled=false;
    button.textContent='حفظ كلمة المرور الجديدة';
  }
};

$('studentLogout').onclick = async () => {
  await db.functions.invoke('student-auth', { body: { action: 'logout' } });
  const { error } = await db.auth.signOut({ scope: 'local' });

  if (error) {
    $('studentStatus').textContent = 'تعذر تسجيل الخروج: ' + error.message;
    return;
  }

  setStudentUI(false);
  go('account');
  $('notificationToggle')?.classList.add('hidden');
  $('notificationPanel')?.classList.add('hidden');
  unsubscribeAcademyNotifications();
  academyNotificationUserId=null;
  $('studentStatus').textContent = 'تم تسجيل الخروج.';
};


function startQuiz(){const q=$('quiz');q.innerHTML='<b>Choose the correct answer: She ___ to school every day.</b><br>'+['go','goes','going'].map((a,i)=>`<button class="gold" onclick="answer(${i})">${a}</button>`).join('')}
function answer(i){$('quiz').innerHTML=i===1?'<b style="color:green">Correct! أحسنت.</b>':'<b style="color:#a33">Not quite. الإجابة الصحيحة: goes.</b>'}
window.startQuiz=startQuiz;window.answer=answer;
let academyNotificationUserId=null;
let academyNotificationChannel=null;
let academyNotificationChannelUser=null;
function subscribeAcademyNotifications(userId){
  if(!userId||!db.channel)return;
  if(academyNotificationChannelUser===userId&&academyNotificationChannel)return;
  if(academyNotificationChannel){db.removeChannel(academyNotificationChannel);academyNotificationChannel=null;}
  academyNotificationChannelUser=userId;
  academyNotificationChannel=db.channel('academy-notifications-'+userId)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'academy_notifications',filter:'user_id=eq.'+userId},()=>{
      loadAcademyNotifications();
      if(typeof toast==='function') toast('لديك إشعار جديد');
    })
    .subscribe();
}
function unsubscribeAcademyNotifications(){
  if(academyNotificationChannel){db.removeChannel(academyNotificationChannel);academyNotificationChannel=null;}
  academyNotificationChannelUser=null;
}
async function loadAcademyNotifications(){
  const toggle=$('notificationToggle'), list=$('notificationList'), count=$('notificationUnreadCount');
  if(!toggle||!list||!count) return;
  const {data:{user}}=await db.auth.getUser();
  academyNotificationUserId=user?.id||null;
  if(!user){toggle.classList.add('hidden');unsubscribeAcademyNotifications();return;}
  subscribeAcademyNotifications(user.id);
  toggle.classList.remove('hidden');
  list.textContent='جارٍ تحميل الإشعارات...';
  const {data,error}=await db.from('academy_notifications')
    .select('id,title,body,category,created_at,read_at')
    .eq('user_id',user.id).order('created_at',{ascending:false}).limit(30);
  if(error){list.innerHTML='<p class="muted">تعذر تحميل الإشعارات. تأكد من إعداد جدول الإشعارات.</p>';count.classList.add('hidden');return;}
  const notifications=data||[];
  const unread=notifications.filter(n=>!n.read_at).length;
  count.textContent=unread>99?'99+':String(unread);
  count.classList.toggle('hidden',unread===0);
  const markAllButton=$('notificationMarkAllRead');
  if(markAllButton){
    markAllButton.disabled=unread===0;
    markAllButton.classList.toggle('hidden',unread===0);
  }
  if(!notifications.length){list.innerHTML='<p class="muted">لا توجد إشعارات جديدة حالياً.</p>';return;}
  list.innerHTML=notifications.map(n=>'<button type="button" class="notification-item'+(n.read_at?'':' unread')+'" data-notification-id="'+n.id+'"><strong>'+escapeHtml(n.title||'إشعار جديد')+'</strong><span>'+escapeHtml(n.body||'')+'</span><small>'+new Date(n.created_at).toLocaleString('ar-IQ')+'</small></button>').join('');
}
async function markAcademyNotificationRead(id){
  if(!academyNotificationUserId||!id)return;
  const {error}=await db.from('academy_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('user_id',academyNotificationUserId).is('read_at',null);
  if(error){toast('تعذر تحديث حالة الإشعار');return;}
  await loadAcademyNotifications();
}
async function markAllAcademyNotificationsRead(){
  if(!academyNotificationUserId)return;
  const button=$('notificationMarkAllRead');
  if(button)button.disabled=true;
  const {error}=await db.from('academy_notifications')
    .update({read_at:new Date().toISOString()})
    .eq('user_id',academyNotificationUserId).is('read_at',null);
  if(error){
    if(button)button.disabled=false;
    toast('تعذر تعليم الإشعارات كمقروءة');
    return;
  }
  await loadAcademyNotifications();
  toast('تم تعليم جميع الإشعارات كمقروءة');
}
$('notificationToggle')?.addEventListener('click',async()=>{
  const panel=$('notificationPanel'),toggle=$('notificationToggle');
  const opening=panel.classList.contains('hidden');
  panel.classList.toggle('hidden',!opening);
  toggle.setAttribute('aria-expanded',String(opening));
  if(opening) await loadAcademyNotifications();
});
$('notificationRefresh')?.addEventListener('click',loadAcademyNotifications);
$('notificationMarkAllRead')?.addEventListener('click',markAllAcademyNotificationsRead);
$('notificationList')?.addEventListener('click',event=>{
  const item=event.target.closest('[data-notification-id]');
  if(item) markAcademyNotificationRead(item.dataset.notificationId);
});
document.addEventListener('click',event=>{
  const center=$('notificationCenter');
  if(center&&!center.contains(event.target)){
    $('notificationPanel')?.classList.add('hidden');
    $('notificationToggle')?.setAttribute('aria-expanded','false');
  }
});

async function currentAdmin(){const {data:{user}}=await db.auth.getUser();if(!user)return false;const {data,error}=await db.from('profiles').select('role').eq('id',user.id).maybeSingle();if(error){console.error(error);return false}return data?.role==='admin'}

async function enforceStudentApproval() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  const { data: profile, error } = await db.from('profiles')
    .select('role, approval_status, must_change_password').eq('id', user.id).maybeSingle();
  if (error || !profile || profile.role !== 'student') return;
  if (profile.must_change_password) { window.__mustChangeTempPassword=true; setStudentUI(false); $('studentResetBox').classList.remove('hidden'); $('studentStatus').textContent='يجب تغيير كلمة المرور المؤقتة.'; return; }
  if (profile.approval_status !== 'approved') {
    setStudentUI(false);
    $('studentStatus').textContent = profile.approval_status === 'rejected'
      ? 'طلب حسابك مرفوض. الوصول إلى خدمات الطلاب متوقف؛ يرجى التواصل مع الإدارة.'
      : 'حسابك بانتظار موافقة الإدارة. بقي تسجيل دخولك محفوظاً، وستُفتح خدمات الطلاب بعد الموافقة.';
  }
}


async function loadStudentApprovals() {
  if (!window.__isAcademyAdmin) return;
  const box = $('studentApprovals');
  if (!box) return;
  box.textContent = 'جارٍ تحميل حسابات الطلاب...';
  const { data, error } = await db.from('profiles')
    .select('id, full_name, username, phone, city, school_name, grade_level, approval_status, rejection_reason, created_at, must_change_password')
    .eq('role', 'student').order('created_at', { ascending: false });
  if (error) { box.textContent = 'تعذر تحميل حسابات الطلاب: ' + error.message; return; }
  window.__academyStudents = data || [];
  renderStudentApprovals();
}
function renderStudentApprovals() {
  const box = $('studentApprovals');
  if (!box) return;
  const all = window.__academyStudents || [];
  const query = ($('studentSearch')?.value || '').trim().toLowerCase();
  const statusFilter = $('studentStatusFilter')?.value || 'all';
  const counts = {all:all.length,pending:0,approved:0,rejected:0};
  const normalizeStudentKey = value => String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const studentIdentityKey = student => [
    normalizeStudentKey(student.full_name),
    String(student.phone || '').replace(/\D/g, ''),
    normalizeStudentKey(student.school_name),
    String(student.grade_level || '')
  ].join('|');
  const identityCounts = new Map();
  all.forEach(student => {
    const key = studentIdentityKey(student);
    identityCounts.set(key, (identityCounts.get(key) || 0) + 1);
    if (Object.prototype.hasOwnProperty.call(counts, student.approval_status)) counts[student.approval_status]++;
  });
  const countBox = $('studentAdminCounts');
  if (countBox) countBox.innerHTML = `<span>كل الطلاب <b>${counts.all}</b></span><span>بانتظار الموافقة <b>${counts.pending}</b></span><span>مقبولون <b>${counts.approved}</b></span><span>مرفوضون <b>${counts.rejected}</b></span>`;
  const filtered = all.filter(student =>
    (statusFilter === 'all' || student.approval_status === statusFilter) &&
    [student.full_name,student.username,student.phone,student.school_name,student.city].some(value => String(value || '').toLowerCase().includes(query))
  );
  if (!filtered.length) { box.innerHTML = all.length ? '<p class="muted">لا توجد نتائج مطابقة للبحث.</p>' : '<p class="muted">لا توجد حسابات طلاب حالياً.</p>'; return; }
  const labels = {pending:'بانتظار الموافقة',approved:'مقبول',rejected:'مرفوض'};
  box.innerHTML = filtered.map(student => `
    <article class="student-admin-card">
      <div class="student-admin-main"><b>${escapeHtml(student.full_name || 'اسم غير مسجل')}</b><span class="tag">${labels[student.approval_status] || escapeHtml(student.approval_status || 'غير محدد')}</span>${identityCounts.get(studentIdentityKey(student)) > 1 ? '<span class="tag" style="background:#fff1d6;color:#805b16">تكرار محتمل — راجع الحساب</span>' : ''}</div>
      <p>اسم المستخدم: ${escapeHtml(student.username || 'حساب قديم بالبريد الإلكتروني')}</p>
      <p>📞 ${escapeHtml(student.phone || '—')}　•　${escapeHtml(student.city || '—')}</p>
      <p>المدرسة: ${escapeHtml(student.school_name || '—')}</p>
      <p>المرحلة الدراسية: ${escapeHtml(student.grade_level || 'غير محددة (حساب قديم)')}</p>
      ${student.approval_status === 'rejected' && student.rejection_reason ? `<p class="student-rejection-reason"><b>سبب الرفض:</b> ${escapeHtml(student.rejection_reason)}</p>` : ''}
      <div class="student-admin-actions">
        <button class="outline" data-student-profile="${student.id}">عرض ملف الطالب</button>
        <button class="outline" type="button" data-student-grade="${student.id}">تعديل المرحلة الدراسية</button>
        ${student.username ? `<button class="outline" type="button" data-student-reset="${student.id}">إعادة تعيين كلمة المرور</button>` : ''}
        ${student.approval_status !== 'approved' ? `<button class="gold" data-student-approve="${student.id}">قبول</button>` : ''}
        ${student.approval_status !== 'rejected' ? `<button class="outline" data-student-reject="${student.id}">رفض</button>` : `<button class="outline" type="button" data-student-edit-reason="${student.id}">تعديل سبب الرفض</button>`}
        <button class="outline student-delete-button" type="button" data-student-delete="${student.id}">حذف نهائي</button>
      </div>
    </article>`).join('');
  box.querySelectorAll('[data-student-profile]').forEach(b=>b.onclick=()=>openStudentProfile(b.dataset.studentProfile));
  box.querySelectorAll('[data-student-grade]').forEach(b=>b.onclick=()=>changeStudentGradeLevel(b.dataset.studentGrade));
  box.querySelectorAll('[data-student-reset]').forEach(b=>b.onclick=()=>adminResetStudentPassword(b.dataset.studentReset));
  box.querySelectorAll('[data-student-approve]').forEach(b=>b.onclick=()=>reviewStudentApproval(b.dataset.studentApprove,'approved'));
  box.querySelectorAll('[data-student-reject]').forEach(b=>b.onclick=()=>reviewStudentApproval(b.dataset.studentReject,'rejected'));
  box.querySelectorAll('[data-student-edit-reason]').forEach(b=>b.onclick=()=>editStudentRejectionReason(b.dataset.studentEditReason));
  box.querySelectorAll('[data-student-delete]').forEach(b=>b.onclick=()=>deleteStudentPermanently(b.dataset.studentDelete));
}
async function changeStudentGradeLevel(studentId) {
  if (!window.__isAcademyAdmin) return;
  const student = (window.__academyStudents || []).find(item => item.id === studentId);
  if (!student) { toast('تعذر العثور على حساب الطالب. حدّث قائمة الطلاب وحاول مجدداً.'); return; }
  const allowedGrades = ['السادس الإعدادي', 'الخامس الإعدادي', 'الثالث المتوسط'];
  const currentGrade = allowedGrades.includes(student.grade_level) ? student.grade_level : '';
  const entered = window.prompt(
    'تعديل المرحلة الدراسية للطالب: ' + (student.full_name || 'بدون اسم') +
    '\nاكتب المرحلة الجديدة كما هي تماماً:' +
    '\n1- السادس الإعدادي\n2- الخامس الإعدادي\n3- الثالث المتوسط',
    currentGrade || 'السادس الإعدادي'
  );
  if (entered === null) return;
  const grade = entered.trim();
  if (!allowedGrades.includes(grade)) {
    toast('المرحلة غير صحيحة. اختر إحدى المراحل الثلاث المعروضة.');
    return;
  }
  if (grade === currentGrade) { toast('الطالب مسجل بهذه المرحلة بالفعل.'); return; }
  if (!confirm('تأكيد تغيير مرحلة ' + (student.full_name || 'الطالب') + ' من "' + (currentGrade || 'غير محددة') + '" إلى "' + grade + '"؟ لن يتم حذف نتائجه أو بياناته السابقة.')) return;
  const { data, error } = await db.from('profiles')
    .update({ grade_level: grade })
    .eq('id', studentId).eq('role', 'student')
    .select('id, grade_level')
    .maybeSingle();
  if (error || !data || data.grade_level !== grade) {
    toast('تعذر تأكيد تغيير المرحلة. ' + (error?.message || 'لم يتم تحديث سجل الطالب.'));
    return;
  }
  toast('تم تحديث المرحلة الدراسية بنجاح.');
  await loadStudentApprovals();
  if (!$('studentProfileDetails')?.classList.contains('hidden')) await openStudentProfile(studentId);
}

async function editStudentRejectionReason(studentId) {
  if (!window.__isAcademyAdmin) return;
  const student = (window.__academyStudents || []).find(item => item.id === studentId && item.approval_status === 'rejected');
  if (!student) { toast('تعذر العثور على حساب مرفوض. حدّث قائمة الطلاب وحاول مجدداً.'); return; }
  const entered = window.prompt('اكتب سبب رفض حساب ' + (student.full_name || 'الطالب') + ':', student.rejection_reason || '');
  if (entered === null) return;
  const reason = entered.trim();
  if (!reason) { toast('اكتب سبب الرفض قبل الحفظ.'); return; }
  if (reason.length > 1000) { toast('سبب الرفض يجب ألا يتجاوز 1000 حرف.'); return; }
  const { data, error } = await db.from('profiles')
    .update({ rejection_reason: reason })
    .eq('id', studentId).eq('role', 'student').eq('approval_status', 'rejected')
    .select('id').maybeSingle();
  if (error || !data) { toast('تعذر حفظ سبب الرفض. حاول تحديث الصفحة.'); console.error('rejection reason update failed', error); return; }
  student.rejection_reason = reason;
  renderStudentApprovals();
  toast('تم تحديث سبب الرفض بنجاح.');
}
$('studentSearch')?.addEventListener('input', renderStudentApprovals);
$('studentStatusFilter')?.addEventListener('change', renderStudentApprovals);
async function loadAdminActivity() {
  if (!window.__isAcademyAdmin) return;
  const status=$('adminActivityStatus'), list=$('adminActivityList');
  const counts=$('adminActivityCounts');
  if(!status||!list)return;
  status.textContent='جارٍ تحميل سجل النشاط...'; list.innerHTML='';
  if(counts) counts.innerHTML='';
  const {data,error}=await db.from('academy_activity_log')
    .select('id,activity_type,title,details,created_at')
    .order('created_at',{ascending:false}).limit(100);
  if(error){status.textContent='تعذر تحميل السجل. تأكد من تنفيذ إعداد قاعدة البيانات وصلاحيات المدير.';return;}
  const all=data||[];
  if(!all.length){status.textContent='لا توجد أنشطة مسجلة بعد. ستظهر هنا العمليات الجديدة.';return;}
  const types=[['student','الطلاب','👥'],['payment','الاشتراكات','💳'],['lesson','الدروس','📚'],['exam','الاختبارات','📝']];
  if(counts) counts.innerHTML='<span class="activity-count total">آخر '+all.length+' نشاط</span>'+
    types.map(([key,label,icon])=>'<span class="activity-count">'+icon+' '+label+': <b>'+all.filter(x=>x.activity_type===key).length+'</b></span>').join('');
  const filter=$('activityTypeFilter')?.value||'all';
  const term=($('activitySearch')?.value||'').trim().toLocaleLowerCase();
  const visible=all.filter(item=>{
    const typeMatch=filter==='all'||item.activity_type===filter;
    const textMatch=!term||[item.title,item.details].some(value=>String(value||'').toLocaleLowerCase().includes(term));
    return typeMatch&&textMatch;
  });
  status.textContent='يعرض '+visible.length+' من أصل '+all.length+' نشاط حديث.';
  if(!visible.length){list.innerHTML='<p class="muted">لا توجد نتائج مطابقة للبحث أو التصفية.</p>';return;}
  list.innerHTML=visible.map(item=>'<article class="admin-activity-item"><span class="admin-activity-icon">'+
    ({student:'👥',payment:'💳',lesson:'📚',exam:'📝'}[item.activity_type]||'🔔')+
    '</span><div><strong>'+escapeHtml(item.title||'نشاط جديد')+'</strong><p>'+escapeHtml(item.details||'')+'</p><small>'+new Date(item.created_at).toLocaleString('ar-IQ')+'</small></div></article>').join('');
}
$('refreshAdminActivity')?.addEventListener('click',loadAdminActivity);
$('activityTypeFilter')?.addEventListener('change',loadAdminActivity);
let activitySearchTimer;
$('activitySearch')?.addEventListener('input',()=>{
  clearTimeout(activitySearchTimer);
  activitySearchTimer=setTimeout(loadAdminActivity,300);
});

async function loadStudentProgressReports() {
  if (!window.__isAcademyAdmin) return;
  const status=$('progressReportStatus'), list=$('studentProgressReportList');
  if (!status || !list) return;
  status.textContent='جارٍ إعداد تقارير تقدم الطلاب...';
  list.innerHTML='';
  window.__studentProgressReports=null;
  const [studentsResult,enrollmentsResult,lessonsResult,progressResult,coursesResult]=await Promise.all([
    db.from('profiles').select('id,full_name,phone,city').eq('role','student').eq('approval_status','approved').order('full_name'),
    db.from('enrollments').select('student_id,course_id,status').eq('status','active'),
    db.from('lessons').select('id,course_id').or('published.eq.true,is_published.eq.true'),
    db.from('student_lesson_progress').select('student_id,course_id,lesson_id'),
    db.from('courses').select('id,title')
  ]);
  const errors=[studentsResult.error,enrollmentsResult.error,lessonsResult.error,progressResult.error,coursesResult.error].filter(Boolean);
  if(errors.length) {
    status.textContent='تعذر تحميل بعض بيانات التقارير: '+errors.map(e=>e.message).join(' • ');
    list.innerHTML='<p class="muted">لم تُحمّل البيانات؛ لا يمكن الحكم على نشاط الطلاب قبل حل مشكلة الصلاحيات.</p>';
    return;
  }
  const students=studentsResult.data||[], enrollments=enrollmentsResult.data||[];
  const lessons=lessonsResult.data||[], progress=progressResult.data||[], courses=coursesResult.data||[];
  const courseNames=Object.fromEntries(courses.map(c=>[c.id,c.title]));
  const lessonsByCourse={};
  lessons.forEach(l=>{(lessonsByCourse[l.course_id] ||= new Set()).add(l.id);});
  const progressByStudent={};
  enrollments.forEach(e=>{
    if(!progressByStudent[e.student_id]) progressByStudent[e.student_id]={courseIds:new Set(),completedByCourse:{}};
    progressByStudent[e.student_id].courseIds.add(e.course_id);
  });
  progress.forEach(p=>{
    const student=progressByStudent[p.student_id];
    if(student && student.courseIds.has(p.course_id)) {
      (student.completedByCourse[p.course_id] ||= new Set()).add(p.lesson_id);
    }
  });
  const reports=students.map(student=>{
    const record=progressByStudent[student.id];
    if(!record || !record.courseIds.size) return null;
    let total=0,completed=0;
    const courseDetails=[];
    record.courseIds.forEach(courseId=>{
      const lessonIds=lessonsByCourse[courseId]||new Set();
      const done=record.completedByCourse[courseId]||new Set();
      const courseTotal=lessonIds.size;
      const courseCompleted=[...done].filter(id=>lessonIds.has(id)).length;
      total+=courseTotal; completed+=courseCompleted;
      courseDetails.push({title:courseNames[courseId]||'دورة',total:courseTotal,completed:courseCompleted});
    });
    const percent=total?Math.round(completed/total*100):0;
    return {...student,total,completed,percent,courseDetails};
  }).filter(Boolean).sort((a,b)=>b.percent-a.percent || b.completed-a.completed || String(a.full_name||'').localeCompare(String(b.full_name||''),'ar'));
  window.__studentProgressReports=reports;
  const noProgress=reports.filter(r=>r.completed===0).length;
  const started=reports.filter(r=>r.completed>0 && r.percent<100).length;
  const complete=reports.filter(r=>r.total>0 && r.percent===100).length;
  const summary=$('progressReportSummary');
  if(summary) summary.innerHTML='<span>طلاب باشتراك نشط <b>'+reports.length+'</b></span><span>بلا تقدم <b>'+noProgress+'</b></span><span>بدأوا التقدم <b>'+started+'</b></span><span>أكملوا الدروس <b>'+complete+'</b></span>';
  status.textContent='تم تحديث التقارير. الترتيب حسب نسبة إنجاز الدروس.';
  renderStudentProgressReports();
}
function renderStudentProgressReports() {
  const list=$('studentProgressReportList');
  if(!list) return;
  const query=($('progressReportSearch')?.value||'').trim().toLowerCase();
  const filter=$('progressReportFilter')?.value||'all';
  const all=window.__studentProgressReports;
  if(all===null || all===undefined) return;
  const rows=all.filter(r=>{
    const matchesQuery=[r.full_name,r.phone,...r.courseDetails.map(c=>c.title)].some(v=>String(v||'').toLowerCase().includes(query));
    const matchesFilter=filter==='zero'?r.completed===0:filter==='started'?r.completed>0&&r.percent<100:filter==='complete'?r.total>0&&r.percent===100:true;
    return matchesQuery&&matchesFilter;
  });
  if(!rows.length) {
    list.innerHTML=all.length?'<p class="muted">لا توجد نتائج مطابقة.</p>':'<p class="muted">لا يوجد طلاب لديهم اشتراك نشط حالياً.</p>';
    return;
  }
  list.innerHTML=rows.map((r,index)=>{
    const details=r.courseDetails.map(c=>'<small>'+escapeHtml(c.title)+': '+c.completed+'/'+c.total+'</small>').join('');
    return '<article class="student-progress-report-card"><div class="student-progress-report-top"><b>'+(index+1)+'. '+escapeHtml(r.full_name||'طالب دون اسم')+'</b><strong>'+r.percent+'%</strong></div><div class="progress-track" role="progressbar" aria-label="نسبة إنجاز '+escapeHtml(r.full_name||'الطالب')+'" aria-valuenow="'+r.percent+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+r.percent+'%"></span></div><p>'+r.completed+' من '+r.total+' درس مكتمل</p><div class="student-progress-course-details">'+details+'</div><small>📞 '+escapeHtml(r.phone||'—')+'</small></article>';
  }).join('');
}
$('progressReportSearch')?.addEventListener('input',renderStudentProgressReports);
$('progressReportFilter')?.addEventListener('change',renderStudentProgressReports);

async function openStudentProfile(studentId) {
  if (!window.__isAcademyAdmin) return;
  const student=(window.__academyStudents||[]).find(x=>x.id===studentId), panel=$('studentProfileDetails');
  if(!student||!panel)return;
  panel.classList.remove('hidden'); panel.innerHTML='<p>جارٍ تحميل ملف الطالب...</p>';
  const [er,pr,ar]=await Promise.all([
    db.from('enrollments').select('id,course_id,status,starts_at,ends_at,created_at').eq('student_id',studentId).order('created_at',{ascending:false}),
    db.from('payment_requests').select('id,course_id,amount_iqd,status,created_at').eq('student_id',studentId).order('created_at',{ascending:false}),
    db.from('academy_exam_attempts').select('id,exam_id,stage,status,final_score,total_points,submitted_at').eq('student_id',studentId).not('submitted_at','is',null).order('submitted_at',{ascending:false})
  ]);
  const enrollments=er.data||[],payments=pr.data||[],attempts=ar.data||[];
  const courseIds=[...new Set([...enrollments.map(x=>x.course_id),...payments.map(x=>x.course_id)].filter(Boolean))];
  const examIds=[...new Set(attempts.map(x=>x.exam_id).filter(Boolean))];
  const activeCourseIds=[...new Set(enrollments.filter(x=>x.status==='active').map(x=>x.course_id).filter(Boolean))];
  const [cr, xr, progressResult, lessonResult]=await Promise.all([
    courseIds.length?db.from('courses').select('id,title').in('id',courseIds):Promise.resolve({data:[],error:null}),
    examIds.length?db.from('academy_exams').select('id,title').in('id',examIds):Promise.resolve({data:[],error:null}),
    activeCourseIds.length?db.from('student_lesson_progress').select('course_id,lesson_id,completed_at').eq('student_id',studentId).in('course_id',activeCourseIds):Promise.resolve({data:[],error:null}),
    activeCourseIds.length?db.from('lessons').select('id,course_id').in('course_id',activeCourseIds).or('published.eq.true,is_published.eq.true'):Promise.resolve({data:[],error:null})
  ]);
  const cn=Object.fromEntries((cr.data||[]).map(x=>[x.id,x.title])), xn=Object.fromEntries((xr.data||[]).map(x=>[x.id,x.title]));
  const progressByCourse={};
  (progressResult.data||[]).forEach(item=>{
    if(!progressByCourse[item.course_id]) progressByCourse[item.course_id]={completed:new Set(),total:0};
    progressByCourse[item.course_id].completed.add(item.lesson_id);
  });
  (lessonResult.data||[]).forEach(item=>{
    if(!progressByCourse[item.course_id]) progressByCourse[item.course_id]={completed:new Set(),total:0};
    progressByCourse[item.course_id].total++;
  });
  const progressCards=activeCourseIds.map(id=>{
    const item=progressByCourse[id]||{completed:new Set(),total:0};
    const completed=Math.min(item.completed.size,item.total);
    const percent=item.total?Math.round(completed/item.total*100):0;
    return '<div class="student-record"><b>'+escapeHtml(cn[id]||'دورة')+'</b><strong>'+completed+' / '+item.total+' درس ('+percent+'%)</strong><div class="progress-track" role="progressbar" aria-valuenow="'+percent+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+percent+'%"></span></div></div>';
  }).join('');
  const sl={active:'نشط',pending:'قيد المراجعة',approved:'مقبول',rejected:'مرفوض',expired:'منتهي'};
  const dt=v=>v?new Date(v).toLocaleDateString('ar-IQ'):'—';
  const partial=[er.error,pr.error,ar.error,cr.error,xr.error,progressResult.error,lessonResult.error].some(Boolean);
  const loadError = result => result.error
    ? '<p class="student-data-note">تعذر تحميل هذه البيانات: '+escapeHtml(result.error.message||'خطأ غير معروف')+'</p>'
    : '';
  panel.innerHTML=`
    <div class="student-profile-head"><div><small>ملف الطالب</small><h3>${escapeHtml(student.full_name||'اسم غير مسجل')}</h3></div><button class="outline" type="button" id="closeStudentProfile">إغلاق</button></div>
    <div class="student-profile-facts">
      <p><b>الهاتف:</b> ${escapeHtml(student.phone||'—')}</p><p><b>المدينة:</b> ${escapeHtml(student.city||'—')}</p>
      <p><b>المدرسة:</b> ${escapeHtml(student.school_name||'—')}</p>
      <p><b>الصف أو المرحلة الدراسية:</b> ${escapeHtml(student.grade_level||'غير محددة (حساب قديم)')}</p><p><b>حالة الحساب:</b> ${sl[student.approval_status]||escapeHtml(student.approval_status||'—')}</p>
      <p><b>تاريخ التسجيل:</b> ${dt(student.created_at)}</p>
    </div>
    ${partial?'<p class="student-data-note">بعض السجلات لم تظهر بسبب صلاحيات قاعدة البيانات أو عدم توفر البيانات.</p>':''}
    <h4>الاشتراكات</h4>
    ${er.error?loadError(er):enrollments.length?enrollments.map(x=>`<div class="student-record"><b>${escapeHtml(cn[x.course_id]||'دورة')}</b><span>${sl[x.status]||escapeHtml(x.status||'—')}</span><small>من ${dt(x.starts_at)} إلى ${dt(x.ends_at)}</small></div>`).join(''):'<p class="muted">لا توجد اشتراكات مسجلة.</p>'}
    <h4>طلبات الدفع</h4>
    ${pr.error?loadError(pr):payments.length?payments.map(x=>`<div class="student-record"><b>${escapeHtml(cn[x.course_id]||'طلب دورة')}</b><span>${sl[x.status]||escapeHtml(x.status||'—')}</span><small>${Number(x.amount_iqd||0).toLocaleString('en-US')} د.ع • ${dt(x.created_at)}</small></div>`).join(''):'<p class="muted">لا توجد طلبات دفع.</p>'}
    <h4>تقدم الطالب في الدورات</h4>
    ${progressResult.error||lessonResult.error?loadError(progressResult.error?progressResult:lessonResult):progressCards||'<p class="muted">لا توجد دورات باشتراك نشط لعرض التقدم.</p>'}
    <h4>نتائج الاختبارات</h4>
    ${ar.error?loadError(ar):attempts.length?attempts.map(x=>`<div class="student-record"><b>${escapeHtml(xn[x.exam_id]||'اختبار')}</b><strong>${x.final_score===null?'بانتظار التصحيح':Number(x.final_score).toFixed(2)+' / 100'}</strong><small>${dt(x.submitted_at)} • ${x.final_score===null?'النتيجة قيد التصحيح':Math.round(Number(x.final_score))+'%'}</small></div>`).join(''):'<p class="muted">لا توجد محاولات اختبارات مسجلة.</p>'}`;
  $('closeStudentProfile').onclick=()=>panel.classList.add('hidden');
  scrollToAcademyTarget(panel);
}
async function adminResetStudentPassword(id){if(!window.__isAcademyAdmin||!id)return;const st=(window.__academyStudents||[]).find(x=>x.id===id);if(!st||!confirm('سيتم إلغاء كلمة الطالب الحالية وإنشاء كلمة مؤقتة جديدة. هل تريد المتابعة؟'))return;const {data,error}=await db.functions.invoke('student-auth',{body:{action:'admin_reset_password',student_id:id}});if(error||!data?.success){alert(data?.error||'تعذر إعادة التعيين.');return;}alert('كلمة المرور المؤقتة: '+data.temporary_password+'\nأرسلها للطالب عبر واتساب. سيُطلب منه تغييرها عند أول دخول. تظهر مرة واحدة فقط.');}

async function deleteStudentPermanently(studentId) {
  if (!window.__isAcademyAdmin || !studentId) return;
  const student=(window.__academyStudents||[]).find(x=>x.id===studentId);
  if(!student) return;
  const name=student.full_name||'هذا الطالب';
  if(!confirm(`تحذير: سيتم حذف حساب "${name}" نهائياً مع اشتراكاته وطلبات الدفع ونتائج اختباراته. لا يمكن التراجع عن هذه العملية. هل تريد المتابعة؟`)) return;
  if(prompt('للتأكيد النهائي، اكتب كلمة حذف')!=='حذف') return;
  const button=document.querySelector(`[data-student-delete="${studentId}"]`);
  if(button){button.disabled=true;button.textContent='جارٍ الحذف...';}
  const {error}=await db.rpc('admin_delete_student',{p_student_id:studentId});
  if(error){
    alert('تعذر حذف الطالب: '+error.message+'\nتأكد من تنفيذ ملف SQL الخاص بحذف الطلاب في Supabase.');
    if(button){button.disabled=false;button.textContent='حذف نهائي';}
    return;
  }
  $('studentProfileDetails')?.classList.add('hidden');
  alert('تم حذف حساب الطالب وبياناته المرتبطة نهائياً.');
  await loadStudentApprovals();
}
async function reviewStudentApproval(studentId, decision) {
  if (!window.__isAcademyAdmin) return;
  let rejectionReason = null;
  if (decision === 'rejected') {
    rejectionReason = window.prompt('اكتب سبب رفض طلب الطالب، وسيظهر له عند تسجيل الدخول:');
    if (rejectionReason === null) return;
    rejectionReason = rejectionReason.trim();
    if (!rejectionReason) { alert('يرجى كتابة سبب الرفض قبل تأكيد العملية.'); return; }
    if (rejectionReason.length > 1000) { alert('سبب الرفض طويل جداً. الحد الأقصى 1000 حرف.'); return; }
  } else if (!confirm('هل تريد قبول هذا الطالب والسماح له بالدخول؟')) {
    return;
  }
  const { error } = await db.from('profiles')
    .update({ approval_status: decision, rejection_reason: rejectionReason })
    .eq('id', studentId).eq('role', 'student');
  if (error) { alert('تعذر تحديث حالة الطالب: ' + error.message); return; }
  alert(decision === 'approved' ? 'تم قبول الطالب.' : 'تم رفض الطالب وحفظ سبب الرفض.');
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

async function showPasswordRecovery(session) {
  if (!session) return;
  const { data: userData } = await db.auth.getUser();
  const userId = userData?.user?.id;
  if (!userId) return;
  const { data: profile } = await db.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (profile?.role === 'student') {
    go('account');
    $('studentResetBox').classList.remove('hidden');
    $('studentStatus').textContent = 'تم التحقق من رابط الاستعادة. أدخل كلمة المرور الجديدة.';
    $('studentNewPassword').focus();
  } else {
    go('adminLogin');
    $('adminResetBox').classList.remove('hidden');
    $('adminLoginStatus').textContent = 'أدخل كلمة المرور الجديدة.';
    $('adminNewPassword').focus();
  }
}

db.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    setTimeout(() => showPasswordRecovery(session), 0);
  }
});

(async function checkRecovery() {
  if (!window.location.hash.includes('type=recovery')) return;
  const { data, error } = await db.auth.getSession();
  if (error) {
    $('studentStatus').textContent = 'تعذر فتح جلسة الاستعادة: ' + error.message;
    return;
  }
  if (data.session) await showPasswordRecovery(data.session);
})();
$('adminSignIn').onclick=async()=>{const email=$('adminEmail').value.trim(),password=$('adminPassword').value;$('adminLoginStatus').textContent='جارٍ التحقق...';if(!email||!password){$('adminLoginStatus').textContent='أدخل البريد وكلمة المرور.';return}const {error}=await db.auth.signInWithPassword({email,password});if(error){$('adminLoginStatus').textContent='تعذر تسجيل الدخول: '+error.message;return}const ok=await currentAdmin();if(!ok){await db.auth.signOut();$('adminLoginStatus').textContent='هذا الحساب لا يملك صلاحية المدير.';return}window.__isAcademyAdmin=true;localStorage.setItem(ADMIN_DEVICE_KEY,'1');syncAdminEntry();$('adminLoginStatus').textContent='تم تسجيل الدخول.';go('admin');showAdminSection('home');await loadAdminData();await loadAcademyNotifications();};
$('adminLogout').onclick=async()=>{await db.auth.signOut();window.__isAcademyAdmin=false;syncAdminEntry();go('home');toast('تم تسجيل الخروج')};

let activeCourseStage = null;
function showCoursesForStage(stage){
  activeCourseStage = stage || null;
  go('courses');
  loadCourses();
}
window.showCoursesForStage = showCoursesForStage;

async function loadCourses(){
  let query = db.from('courses')
    .select('id,title,description,is_free,price_iqd,created_at')
    .or('published.eq.true,is_published.eq.true');
  if(activeCourseStage) query = query.eq('stage', activeCourseStage);
  const {data,error}=await query.order('created_at',{ascending:false});
  if(error){
    console.error(error);
    $('courseList').innerHTML='<p>تعذر تحميل الدورات حالياً.</p>';
    return;
  }
  const rows=data||[];
  const heading = $('courseStageHeading');
  if (heading) heading.textContent = activeCourseStage ? 'دورات ' + activeCourseStage : 'جميع الدورات التعليمية';
  $('courseList').innerHTML=rows.length?rows.map(c=>`
    <article class="course-folder" onclick="openCourse('${c.id}')" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openCourse('${c.id}')}">
      <div class="course-folder-icon" aria-hidden="true">📁</div>
      <div class="course-folder-info"><b>${escapeHtml(c.title)}</b>
      <p>${escapeHtml(c.description||'')}</p>
      <span class="tag">${c.is_free?'مجانية':Number(c.price_iqd||0).toLocaleString('en-US')+' د.ع'}</span></div>
      <span class="course-folder-arrow" aria-hidden="true">‹</span>
    </article>
  `).join(''):'<p>لا توجد دورات منشورة حالياً.</p>';
}

let courseSearchTimer = null;
async function searchAcademyCourses(){
  const input=$('courseSearchInput'), status=$('courseSearchStatus'), results=$('courseSearchResults');
  const term=(input?.value||'').trim();
  if(!term){results?.classList.add('hidden');results.innerHTML='';status.textContent='';return;}
  if(term.length<2){status.textContent='اكتب حرفين على الأقل للبحث.';results.classList.add('hidden');return;}
  status.textContent='جارٍ البحث في المحتوى...';results.classList.remove('hidden');
  const pattern='%'+term.replace(/[%,()]/g,' ')+'%';
  const [coursesResult,unitsResult,lessonsResult]=await Promise.all([
    db.from('courses').select('id,title,description').or('published.eq.true,is_published.eq.true').ilike('title',pattern).limit(15),
    db.from('units').select('id,title,course_id').or('published.eq.true,is_published.eq.true').ilike('title',pattern).limit(25),
    db.from('lessons').select('id,title,course_id,unit_id,lesson_type').or('published.eq.true,is_published.eq.true').ilike('title',pattern).limit(30)
  ]);
  const foundCourses=coursesResult.data||[], foundUnits=unitsResult.data||[], foundLessons=lessonsResult.data||[];
  const courseIds=[...new Set([...foundUnits.map(x=>x.course_id),...foundLessons.map(x=>x.course_id)])];
  let parentCourses=[];
  if(courseIds.length){
    const {data}=await db.from('courses').select('id,title').in('id',courseIds);
    parentCourses=data||[];
  }
  const courseName=id=>[...foundCourses,...parentCourses].find(c=>c.id===id)?.title||'دورة تعليمية';
  const unitIds=[...new Set(foundLessons.map(x=>x.unit_id).filter(Boolean))];
  let parentUnits=[];
  if(unitIds.length){const {data}=await db.from('units').select('id,title').in('id',unitIds);parentUnits=data||[];}
  const unitName=id=>parentUnits.find(u=>u.id===id)?.title||'';
  const items=[
    ...foundCourses.map(c=>({type:'دورة',title:c.title,path:'',courseId:c.id})),
    ...foundUnits.map(u=>({type:'وحدة',title:u.title,path:courseName(u.course_id),courseId:u.course_id})),
    ...foundLessons.map(l=>({type:(l.lesson_type==='recorded'||l.lesson_type==='live')?'محاضرة':'درس',title:l.title,path:courseName(l.course_id)+(unitName(l.unit_id)?' ← '+unitName(l.unit_id):''),courseId:l.course_id}))
  ];
  const unique=items.filter((item,index)=>items.findIndex(x=>x.type===item.type&&x.title===item.title&&x.courseId===item.courseId)===index);
  if(coursesResult.error&&unitsResult.error&&lessonsResult.error){status.textContent='تعذر البحث حالياً. حاول مرة أخرى.';results.innerHTML='';return;}
  status.textContent=unique.length?'نتائج البحث: '+unique.length:'لا توجد نتائج مطابقة.';
  results.innerHTML=unique.map(item=>`
    <button type="button" class="course-search-result" data-course-id="${escapeHtml(item.courseId)}">
      <span class="course-search-result-type">${escapeHtml(item.type)}</span><span><b>${escapeHtml(item.title)}</b><small>${escapeHtml(item.path||'افتح الدورة لعرض محتواها')}</small></span><span aria-hidden="true">←</span>
    </button>`).join('');
  results.querySelectorAll('[data-course-id]').forEach(button=>button.addEventListener('click',()=>openCourse(button.dataset.courseId)));
}
$('courseSearchInput')?.addEventListener('input',()=>{
  clearTimeout(courseSearchTimer);
  courseSearchTimer=setTimeout(searchAcademyCourses,280);
});
$('clearCourseSearch')?.addEventListener('click',()=>{
  $('courseSearchInput').value='';
  $('courseSearchResults').classList.add('hidden');
  $('courseSearchResults').innerHTML='';
  $('courseSearchStatus').textContent='';
  $('courseSearchInput').focus();
});

let selectedCourseId = null;

async function openCourse(courseId) {
  selectedCourseId = courseId;
  const { data: course, error } = await db.from('courses')
    .select('id,title,price_iqd,is_free').eq('id', courseId).maybeSingle();
  if (error || !course) { toast('تعذر فتح الدورة.'); return; }

  $('selectedCourseName').textContent = course.title + ' — ' +
    (course.is_free ? 'مجانية' : Number(course.price_iqd || 0).toLocaleString('en-US') + ' د.ع');
  $('paymentStudentStatus').textContent = '';
  $('transferSenderName').value = '';
  $('transferReference').value = '';
  $('enrollmentPanel').classList.add('hidden');
  $('courseContentPanel').classList.add('hidden');

  const { data: { user } } = await db.auth.getUser();
  let canView = !!window.__isAcademyAdmin;
  if (user && !canView) {
    const { data: profile } = await db.from('profiles').select('role,approval_status')
      .eq('id', user.id).maybeSingle();
    if (profile?.role === 'student' && profile.approval_status === 'approved') {
      const { data: enrollment, error: enrollmentError } = await db.from('enrollments')
        .select('course_id').eq('course_id', courseId).eq('student_id', user.id)
        .eq('status', 'active').maybeSingle();
      canView = !enrollmentError && !!enrollment;
    }
  }

  go('courses');
  if (canView) {
    $('courseContentTitle').textContent = course.title;
    $('courseContentPanel').classList.remove('hidden');
    await loadCourseUnits(courseId);
    scrollToAcademyTarget($('courseContentPanel'));
  } else {
    $('enrollmentPanel').classList.remove('hidden');
    await loadAcademyPaymentDetails();
    scrollToAcademyTarget($('enrollmentPanel'));
  }
}

async function loadCourseUnits(courseId) {
  const box = $('courseUnits');
  box.textContent = 'جارٍ تحميل الوحدات...';
  const { data: { user } } = await db.auth.getUser();
  const canTrackProgress = !!user && !window.__isAcademyAdmin;
  const { data: units, error } = await db.from('units').select('id,title,description,sort_order')
    .eq('course_id', courseId).or('published.eq.true,is_published.eq.true')
    .order('sort_order', {ascending:true});
  if (error) { box.textContent = 'تعذر تحميل الوحدات أو لا تملك صلاحية الوصول.'; return; }
  if (!units?.length) { box.textContent = 'لا توجد وحدات منشورة في هذه الدورة حالياً.'; return; }
  box.innerHTML = '';
  let completedIds = new Set();
  if (canTrackProgress) {
    const { data: progress, error: progressError } = await db.from('student_lesson_progress')
      .select('lesson_id').eq('student_id', user.id).eq('course_id', courseId);
    if (!progressError) completedIds = new Set((progress || []).map(item => item.lesson_id));
    else console.warn('تعذر تحميل تقدم الطالب:', progressError.message);
  }
  let totalLessons = 0;
  let completedLessons = 0;
  for (const unit of units) {
    const section = document.createElement('section');
    section.className = 'unit-card';
    section.dataset.unitId = unit.id;
    section.classList.add('unit-folder');
    section.innerHTML = '<button class="unit-folder-toggle" type="button" aria-expanded="false"><span class="unit-folder-icon" aria-hidden="true">📂</span><span class="unit-folder-copy"><b>' + escapeHtml(unit.title) + '</b>' +
      (unit.description ? '<small>' + escapeHtml(unit.description) + '</small>' : '') +
      '</span><span class="unit-folder-chevron" aria-hidden="true">⌄</span></button>' +
      '<div class="unit-folder-content hidden"><div class="unit-lessons muted">جارٍ تحميل المحتوى...</div></div>';
    const unitToggle=section.querySelector('.unit-folder-toggle');
    const unitContent=section.querySelector('.unit-folder-content');
    unitToggle.addEventListener('click',()=>{
      const isOpen=unitToggle.getAttribute('aria-expanded')==='true';
      unitToggle.setAttribute('aria-expanded',String(!isOpen));
      unitContent.classList.toggle('hidden',isOpen);
      section.classList.toggle('unit-folder-open',!isOpen);
    });
    box.appendChild(section);
    const { data: lessons, error: lessonError } = await db.from('lessons')
      .select('id,title,lesson_type,live_url,file_path,video_id,sort_order')
      .eq('course_id', courseId).eq('unit_id', unit.id)
      .or('published.eq.true,is_published.eq.true').order('sort_order',{ascending:true});
    const target = section.querySelector('.unit-lessons');
    if (lessonError) { target.textContent = 'تعذر تحميل محتويات هذه الوحدة.'; continue; }
    const lessonRows = await Promise.all((lessons || []).map(async item => {
      if (!item.file_path || item.file_path.startsWith('http')) return {...item, file_url:item.file_path || null};
      const {data: signed, error: signedError} = await db.storage.from('academy-files').createSignedUrl(item.file_path, 3600);
      if (signedError) { console.warn('تعذر إنشاء رابط الملف:', signedError.message); return {...item, file_url:null}; }
      return {...item, file_url:signed?.signedUrl || null};
    }));
    totalLessons += lessonRows.length;
    completedLessons += lessonRows.filter(item => completedIds.has(item.id)).length;
    target.innerHTML = lessonRows.length ? lessonRows.map(item =>
      renderLessonCard(item, completedIds.has(item.id), canTrackProgress, courseId)).join('') :
      '<p class="muted">لا توجد محتويات منشورة في هذه الوحدة.</p>';
    target.querySelectorAll('[data-complete-lesson]').forEach(button => {
      button.onclick = () => completeStudentLesson(button.dataset.completeLesson, courseId, button);
    });
    const { data: exams, error: examsError } = await db.from('exams')
      .select('id,title,instructions,duration_minutes,pass_mark')
      .eq('course_id', courseId).eq('unit_id', unit.id).eq('published', true)
      .order('created_at', {ascending:true});
    if (!examsError && exams?.length) {
      const examWrap = document.createElement('div');
      examWrap.className = 'unit-exams';
      examWrap.innerHTML = '<h4>📝 اختبارات الوحدة</h4>' + exams.map(exam =>
        '<article class="listitem"><b>' + escapeHtml(exam.title) + '</b><p>' +
        Number(exam.duration_minutes || 20) + ' دقيقة • درجة النجاح ' +
        Number(exam.pass_mark || 50) + '%</p><button class="gold" type="button" data-start-exam="' +
        exam.id + '">ابدأ الاختبار</button></article>').join('');
      unitContent.appendChild(examWrap);
      examWrap.querySelectorAll('[data-start-exam]').forEach(btn =>
        btn.onclick = () => startStudentExam(btn.dataset.startExam));
    }
  }
  if (canTrackProgress && totalLessons) {
    const percent = Math.round((completedLessons / totalLessons) * 100);
    const summary = document.createElement('div');
    summary.className = 'listitem course-progress-summary';
    summary.innerHTML = '<b>تقدمك في الدورة</b><p>' + completedLessons + ' من ' + totalLessons +
      ' دروس مكتملة — ' + percent + '%</p><div class="progress-track" role="progressbar" aria-valuenow="' +
      percent + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + percent + '%"></span></div>';
    box.prepend(summary);
  }
}

async function completeStudentLesson(lessonId, courseId, button) {
  if (!lessonId || !courseId || !button || button.disabled) return;
  button.disabled = true;
  button.textContent = 'جارٍ حفظ الإنجاز...';
  const { data: { user } } = await db.auth.getUser();
  if (!user || window.__isAcademyAdmin) {
    button.disabled = false;
    button.textContent = 'تعذر تسجيل الإنجاز';
    return;
  }
  const { error } = await db.from('student_lesson_progress').insert({
    student_id: user.id,
    lesson_id: lessonId,
    course_id: courseId
  });
  if (error && error.code !== '23505') {
    console.error('حفظ تقدم الدرس:', error);
    button.disabled = false;
    button.textContent = 'إعادة المحاولة';
    toast('تعذر حفظ الإنجاز. تحقق من اشتراكك ثم حاول مجدداً.');
    return;
  }
  button.textContent = '✓ تم إكمال الدرس';
  button.classList.add('completed-lesson');
  button.disabled = true;
  await loadCourseUnits(courseId);
  toast('تم حفظ إكمال الدرس');
}

function renderLessonCard(x, completed = false, canTrackProgress = false, courseId = '') {
  const labels = {recorded:'محاضرة مسجلة',live:'محاضرة مباشرة',pdf:'ملزمة PDF',homework:'واجب',announcement:'إعلان',image:'صورة تعليمية'};
  const videoId = /^[A-Za-z0-9_-]{11}$/.test(x.video_id || '') ? x.video_id : getYouTubeVideoId(x.live_url || '');
  let content = '';
  if (x.lesson_type === 'recorded' && videoId) {
    content = '<div class="academy-video"><iframe src="https://www.youtube-nocookie.com/embed/' + videoId +
      '" title="' + escapeHtml(x.title) + '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>';
  } else {
    const url = x.file_url || x.live_url || '';
    const fileName = (x.file_path || x.live_url || '').toLowerCase().split('?')[0];
    const isImageFile = x.lesson_type === 'image' || ['.png','.jpg','.jpeg','.webp'].some(ext => fileName.endsWith(ext));
    if (url && isImageFile) {
      content = '<a class="lesson-image-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer"><img class="lesson-attachment-image" src="' + escapeHtml(url) + '" alt="' + escapeHtml(x.title) + '" loading="lazy"></a>';
    } else if (url) {
      content = '<a class="lesson-file-link" href="' + escapeHtml(url) + '" target="_blank" rel="noopener noreferrer">📄 فتح / تحميل ' + (x.lesson_type === 'pdf' ? 'الملزمة' : 'الملف') + '</a>';
    }
  }
  const progressButton = canTrackProgress
    ? '<button class="gold lesson-complete-button' + (completed ? ' completed-lesson' : '') +
      '" type="button" data-complete-lesson="' + x.id + '"' + (completed ? ' disabled' : '') + '>' +
      (completed ? '✓ تم إكمال الدرس' : 'تم إكمال الدرس') + '</button>'
    : '';
  const isLecture = x.lesson_type === 'recorded' || x.lesson_type === 'live';
  const visualType = isLecture ? 'lecture' : 'lesson';
  const visualLabel = isLecture ? 'محاضرة' : 'درس';
  const visualIcon = isLecture ? '▶' : '▤';
  return '<article class="listitem course-lesson-card ' + visualType + '-type">' +
    '<div class="course-lesson-heading"><span class="course-lesson-badge">' +
    visualIcon + ' ' + visualLabel + '</span><b>' + escapeHtml(x.title) + '</b></div><p>' +
    (labels[x.lesson_type] || 'محتوى تعليمي') + '</p>' + content + progressButton + '</article>';
}

async function refreshUnitChoices(courseId) {
  const select = $('lessonUnit');
  if (!select) return;
  if (!courseId) { select.innerHTML = '<option value="">اختر الدورة أولاً</option>'; return; }
  const { data, error } = await db.from('units').select('id,title').eq('course_id',courseId)
    .order('sort_order',{ascending:true});
  select.innerHTML = '<option value="">بدون وحدة (محتوى قديم/عام)</option>' +
    (error ? '' : (data || []).map(u => '<option value="' + u.id + '">' + escapeHtml(u.title) + '</option>').join(''));
}

async function loadAdminUnits() {
  if (!window.__isAcademyAdmin) return;
  const courseId = $('unitCourse').value;
  const box = $('adminUnits');
  if (!courseId) { box.textContent = 'اختر دورة لعرض وحداتها.'; return; }
  const { data, error } = await db.from('units').select('id,title,description,sort_order,published,is_published')
    .eq('course_id',courseId).order('sort_order',{ascending:true});
  if (error) { box.textContent = 'تعذر تحميل الوحدات: ' + error.message; return; }
  box.innerHTML = data?.length ? data.map(u => '<article class="listitem"><b>' + escapeHtml(u.title) +
    '</b><p>' + escapeHtml(u.description || '') + '</p><label>الترتيب</label><input type="number" min="0" value="' +
    Number(u.sort_order || 0) + '" data-unit-order="' + u.id + '"><button class="outline" data-unit-edit="' + u.id +
    '">تعديل الاسم والوصف</button> <button class="outline" data-unit-delete="' + u.id + '">حذف الوحدة</button></article>').join('') :
    '<p class="muted">لا توجد وحدات لهذه الدورة.</p>';
  box.querySelectorAll('[data-unit-edit]').forEach(btn => btn.onclick = async () => {
    const unitId = btn.dataset.unitEdit;
    const item = data.find(x => x.id === unitId);
    const title = prompt('اسم الوحدة:', item.title);
    if (title === null) return;
    if (!title.trim()) { alert('اسم الوحدة مطلوب.'); return; }
    const description = prompt('وصف الوحدة:', item.description || '');
    if (description === null) return;
    const sort = Number(box.querySelector('[data-unit-order="' + unitId + '"]').value || 0);
    const { error: updateError } = await db.from('units').update({
      title:title.trim(), description:description.trim() || null, sort_order:sort
    }).eq('id',unitId);
    if (updateError) { alert('تعذر تعديل الوحدة: ' + updateError.message); return; }
    await loadAdminUnits(); await refreshUnitChoices($('lessonCourse').value);
  });
  box.querySelectorAll('[data-unit-delete]').forEach(btn => btn.onclick = async () => {
    if (!confirm('حذف الوحدة؟ يجب نقل محتوياتها أو حذفها أولاً إذا كانت مرتبطة بدروس.')) return;
    const { error: deleteError } = await db.from('units').delete().eq('id',btn.dataset.unitDelete);
    if (deleteError) { alert('تعذر حذف الوحدة: ' + deleteError.message); return; }
    await loadAdminUnits(); await refreshUnitChoices($('lessonCourse').value);
  });
}
$('unitCourse').onchange = loadAdminUnits;
$('lessonCourse').onchange = () => refreshUnitChoices($('lessonCourse').value);
$('saveUnit').onclick = async () => {
  if (!window.__isAcademyAdmin) return go('adminLogin');
  const course_id = $('unitCourse').value, title = $('unitTitle').value.trim();
  const description = $('unitDescription').value.trim();
  if (!course_id || !title) { $('adminStatus').textContent = 'اختر الدورة واكتب اسم الوحدة.'; return; }
  const { data: existing, error: readError } = await db.from('units').select('sort_order')
    .eq('course_id',course_id).order('sort_order',{ascending:false}).limit(1);
  if (readError) { $('adminStatus').textContent = 'تعذر قراءة ترتيب الوحدات: ' + readError.message; return; }
  const { error } = await db.from('units').insert({course_id,title,description:description||null,
    sort_order:(existing?.[0]?.sort_order ?? -1)+1,published:true,is_published:true});
  $('adminStatus').textContent = error ? 'تعذر حفظ الوحدة: ' + error.message : 'تمت إضافة الوحدة.';
  if (!error) { $('unitTitle').value=''; $('unitDescription').value=''; await loadAdminUnits(); await refreshUnitChoices($('lessonCourse').value); }
};

window.openCourse = openCourse;

$('cancelPaymentRequest').onclick = () => {
  $('enrollmentPanel').classList.add('hidden');
  selectedCourseId = null;
};



async function loadAcademyPaymentDetails() {
  const status = $('paymentMethodStatus');
  const info = $('paymentMethodInfo');
  status.textContent = 'جارٍ تحميل بيانات التحويل...';
  info.classList.add('hidden');
  const { data, error } = await db.from('academy_payment_settings')
    .select('bank_name,card_number')
    .eq('id', 1).maybeSingle();
  if (error || !data || !data.card_number) {
    status.textContent = 'بيانات التحويل غير متاحة حالياً. يرجى التواصل مع الإدارة.';
    return;
  }
  $('paymentBankName').textContent = data.bank_name || '—';
  $('paymentCardNumber').textContent = data.card_number;
  info.classList.remove('hidden');
  status.textContent = 'حوّل مبلغ الدورة إلى الرقم أعلاه، ثم أدخل بيانات العملية.';
}
$('copyPaymentNumber').onclick = async () => {
  const value = $('paymentCardNumber').textContent.trim();
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    toast('تم نسخ رقم التحويل.');
  } catch (_) {
    toast('تعذر النسخ. يمكنك تحديد الرقم ونسخه يدوياً.');
  }
};

$('submitPaymentRequest').onclick = async () => {
  const status = $('paymentStudentStatus');
  const senderName = $('transferSenderName').value.trim();
  const reference = $('transferReference').value.trim();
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
  if (!senderName || !reference) {
    status.textContent = 'أدخل اسم صاحب التحويل ورقم مرجع العملية.';
    return;
  }
  if (senderName.length > 120 || reference.length > 100) {
    status.textContent = 'تحقق من طول بيانات التحويل.';
    return;
  }
  status.textContent = 'جارٍ إرسال طلب الاشتراك...';
  $('submitPaymentRequest').disabled = true;
  const { error } = await db.rpc('create_payment_request', {
    p_course_id: selectedCourseId,
    p_transfer_sender_name: senderName,
    p_transfer_reference: reference
  });
  $('submitPaymentRequest').disabled = false;
  if (error) {
    status.textContent = 'تعذر إرسال الطلب: ' + error.message;
    return;
  }
  status.textContent = 'تم إرسال طلب الاشتراك بنجاح. انتظر مراجعة الإدارة والتحقق من وصول المبلغ.';
  $('transferSenderName').value = '';
  $('transferReference').value = '';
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

async function loadResources(){
  const box=$('resourceList');
  if(!box)return;
  const stage=$('materialsStage')?.value||'';
  if(!stage){box.innerHTML='<p class="muted">اختر المرحلة الدراسية لعرض الملازم المتاحة.</p>';return}
  box.innerHTML='<p class="muted">جارٍ تحميل الملزمات...</p>';
  const {data,error}=await db.from('academy_materials').select('id,title,stage,subject,file_path,file_type,created_at').eq('stage',stage).order('created_at',{ascending:false});
  if(error){box.innerHTML='<p class="muted">تعذر تحميل المكتبة. تأكد من تنفيذ إعداد قسم الملازم في Supabase.</p>';return}
  if(!data?.length){box.innerHTML='<div class="materials-empty"><span>📚</span><b>لا توجد ملازم لهذه المرحلة حالياً</b><p>ستظهر الملفات هنا عندما تضيفها الإدارة.</p></div>';return}
  const rows=await Promise.all(data.map(async item=>{
    const {data:signed,error:signedError}=await db.storage.from('academy-files').createSignedUrl(item.file_path,3600);
    return {...item,url:signedError?null:signed?.signedUrl||null};
  }));
  box.innerHTML=rows.map(item=>'<article class="material-card"><div class="material-card-icon">'+(item.file_type==='application/pdf'?'📕':'🖼️')+'</div><div class="material-card-info"><b>'+escapeHtml(item.title)+'</b><span>'+escapeHtml(item.subject||'')+'</span><small>'+escapeHtml(item.stage)+'</small></div>'+(item.url?'<a class="material-open" href="'+escapeHtml(item.url)+'" target="_blank" rel="noopener noreferrer">فتح / تحميل</a>':'<span class="muted">تعذر فتح الملف</span>')+'</article>').join('');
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
      transfer_sender_name,
      transfer_reference,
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
      <p>اسم صاحب التحويل: ${escapeHtml(request.transfer_sender_name || '—')}</p>
      <p>مرجع العملية: ${escapeHtml(request.transfer_reference || '—')}</p>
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


async function loadAdminExams() {
  if (!window.__isAcademyAdmin) return;
  const courseId = $('examCourse')?.value || '';
  const list = $('adminExamsList');
  if (!list) return;
  list.textContent = 'جارٍ تحميل الاختبارات...';
  let query = db.from('exams')
    .select('id,title,course_id,unit_id,published,duration_minutes,pass_mark,units(title),courses(title,stage)')
    .order('created_at',{ascending:false});
  if (courseId) query = query.eq('course_id',courseId);
  const {data,error}=await query;
  if(error){list.textContent='تعذر تحميل الاختبارات: '+error.message;return;}
  list.innerHTML=data?.length?data.map(exam=>'<article class="listitem"><b>'+escapeHtml(exam.title)+'</b><p>'+
    escapeHtml(exam.courses?.title||'اختبار مستقل')+' • '+escapeHtml(exam.units?.title||'بدون وحدة')+' • '+Number(exam.duration_minutes||20)+' دقيقة • النجاح '+Number(exam.pass_mark||50)+'%</p>'+
    '<span class="tag">'+(exam.published?'منشور':'مسودة')+'</span> '+
    '<button class="outline" type="button" data-toggle-exam="'+exam.id+'" data-published="'+exam.published+'">'+
    (exam.published?'إلغاء النشر':'نشر الاختبار')+'</button> '+
    '<button class="outline" type="button" data-delete-exam="'+exam.id+'">حذف</button></article>').join(''):'<p class="muted">لا توجد اختبارات لهذه الدورة.</p>';
  list.querySelectorAll('[data-toggle-exam]').forEach(btn=>btn.onclick=async()=>{
    const exam= data.find(item=>item.id===btn.dataset.toggleExam);
    const nextPublished=btn.dataset.published!=='true';
    const {error}=await db.from('exams').update({published:nextPublished}).eq('id',btn.dataset.toggleExam);
    if(error){alert('تعذر تغيير حالة النشر: '+error.message);return;}
    if(nextPublished&&exam?.courses?.stage) await window.academySendContentPush?.({type:'course_exam',id:exam.id,stage:exam.courses.stage,title:'اختبار جديد: '+exam.title,body:'تم نشر اختبار جديد في إحدى دورات مرحلتك.'});
    await loadAdminExams();
  });
  list.querySelectorAll('[data-delete-exam]').forEach(btn=>btn.onclick=async()=>{
    if(!confirm('حذف الاختبار وجميع أسئلته؟'))return;
    const id=btn.dataset.deleteExam;
    // Let PostgreSQL enforce foreign-key rules atomically.
    const {error}=await db.from('exams').delete().eq('id',id);
    if(error){alert('تعذر حذف الاختبار. قد تكون له محاولات أو جلسات مرتبطة، ولم تُحذف بياناته: '+error.message);return;}
    await loadAdminExams(); await refreshQuestionExamChoices();
  });
}
async function refreshQuestionExamChoices(){
  const courseId=$('examCourse')?.value || '';
  const select=$('questionExam'); if(!select)return;
  let query=db.from('exams').select('id,title,course_id,courses(title,stage)').order('created_at',{ascending:false});
  if(courseId) query=query.eq('course_id',courseId);
  const {data,error}=await query;
  select.innerHTML=error?'<option value="">تعذر التحميل</option>':
    '<option value="">اختر الاختبار</option>'+(data||[]).map(e=>'<option value="'+e.id+'">'+escapeHtml(e.title)+(e.courses?.title?' — '+escapeHtml(e.courses.title):' — مستقل')+'</option>').join('');
}
let activeExamTimer = null;
let activeExamSaveTimer = null;

async function startStudentExam(examId){
  const {data:{user}}=await db.auth.getUser();
  if(!user){go('account');toast('سجّل الدخول بحساب طالب مقبول أولاً');return;}
  const {data:profile}=await db.from('profiles').select('role,approval_status').eq('id',user.id).maybeSingle();
  if(profile?.role!=='student'||profile.approval_status!=='approved'){go('account');toast('هذا الاختبار متاح لحساب الطالب المقبول فقط');return;}

  const examCenterPage=$('examCenter');
  // Reveal the exam center without calling go(), because go() always scrolls to page top.
  if(examCenterPage?.classList.contains('hidden')){
    document.querySelectorAll('.page').forEach(x=>x.classList.toggle('hidden',x.id!=='examCenter'));
    document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('selected',x.dataset.page==='examCenter'));
  }
  const area=$('studentExamArea');
  const examPanels=examCenterPage?.querySelectorAll('.exam-center-panel');
  if(examPanels?.length>=3){
    examPanels[0].classList.add('hidden');
    examPanels[1].classList.add('hidden');
    examPanels[2].classList.remove('hidden');
  }
  area.innerHTML='<p>جارٍ تجهيز الاختبار...</p>';

  // The server reuses an active session if the student returns to the same exam.
  const {data:sessionData,error:sessionError}=await db.rpc('start_exam_session',{p_exam_id:examId});
  if(sessionError){
    const alreadyCompleted =
      sessionError.message?.includes('لقد أكملت هذا الاختبار مسبقاً') ||
      sessionError.message?.includes('uq_exam_attempts_student_exam_submitted') ||
      sessionError.code === '23505';
    if(alreadyCompleted){
      area.innerHTML='<div class="listitem"><h3>أكملت هذا الاختبار مسبقاً</h3><p>تم تسجيل إجابتك وتسليم الاختبار بنجاح. يسمح النظام بمحاولة واحدة فقط لكل اختبار.</p><button type="button" class="outline" id="returnToExamList">العودة إلى الاختبارات</button></div>';
      const back=$('returnToExamList');
      if(back)back.onclick=()=>{
        if(examPanels?.length>=3){
          examPanels[0].classList.remove('hidden');
          examPanels[1].classList.remove('hidden');
          examPanels[2].classList.add('hidden');
        }
        renderExamCenterExams();
        const target=$('examCenterExams')?.closest('.exam-center-panel');
        if(target)scrollToAcademyTarget(target);
      };
    }else{
      area.textContent='تعذر بدء الاختبار: '+sessionError.message;
    }
    return;
  }
  const session=Array.isArray(sessionData)?sessionData[0]:sessionData;
  if(!session?.session_id||!session?.expires_at){area.textContent='لم يتم استلام بيانات جلسة الاختبار بشكل صحيح.';return;}

  const {data:questions,error:questionsError}=await db.rpc('get_exam_session_questions',{p_session_id:session.session_id});
  if(questionsError){area.textContent='تعذر تحميل الأسئلة: '+questionsError.message;return;}
  if(!questions?.length){area.textContent='هذا الاختبار لا يحتوي على أسئلة بعد.';return;}

  // Fetch only this student's saved answers through the protected RPC.
  let savedAnswers=[];
  const {data:savedData,error:savedError}=await db.rpc('get_exam_session_answers',{p_session_id:session.session_id});
  if(!savedError&&Array.isArray(savedData)) savedAnswers=savedData;
  else if(!savedError&&Array.isArray(savedData?.answers)) savedAnswers=savedData.answers;
  else if(savedError) console.warn('Saved answers could not be restored:',savedError.message);

  const savedMap=new Map((savedAnswers||[]).map(a=>[String(a.question_id),a.selected_option]));
  const duration=Math.max(1,Number(session.duration_minutes||20));
  const expiryMs=new Date(session.expires_at).getTime();
  const remainingSeconds=()=>Math.max(0,Math.ceil((expiryMs-Date.now())/1000));

  area.innerHTML='<div class="exam-heading"><h3>'+escapeHtml(session.exam_title||'الاختبار')+'</h3><p>'+
    escapeHtml(session.instructions||'اختر إجابة واحدة لكل سؤال.')+'</p><p class="tag">المدة: '+
    duration+' دقيقة</p><p id="examTimer" class="tag">الوقت المتبقي: --:--</p><p id="examSaveStatus" class="muted">تُحفظ إجاباتك تلقائياً.</p></div><form id="studentExamForm">'+
    questions.map((q,i)=>'<fieldset class="exam-question"><legend>'+(i+1)+'. '+escapeHtml(q.question)+
    ' ('+Number(q.points||1)+' درجات)</legend>'+((Array.isArray(q.options)?q.options:[]).map((opt,j)=>
    '<label class="exam-option"><input type="radio" name="q_'+q.question_id+'" value="'+j+'" '+
    (Number(savedMap.get(String(q.question_id)))===j?'checked':'')+'> '+escapeHtml(String(opt))+'</label>').join(''))+
    '</fieldset>').join('')+
    '<button class="gold" type="submit">تسليم الاختبار</button></form><div id="examResult"></div>';
  // Scroll only after the exam is fully rendered; avoid the page jumping back to the top.
  const focusExamArea=()=>{
    const top=area.getBoundingClientRect().top+window.scrollY-110;
    window.scrollTo({top:Math.max(0,top),behavior:'auto'});
  };
  requestAnimationFrame(()=>requestAnimationFrame(focusExamArea));

  const form=$('studentExamForm');
  let submitted=false;
  const collectAnswers=()=>questions.map(q=>{
    const chosen=form.querySelector('input[name="q_'+q.question_id+'"]:checked');
    return {question_id:q.question_id,selected_option:chosen?Number(chosen.value):null};
  });
  const saveAnswers=async()=>{
    if(submitted||remainingSeconds()<=0)return false;
    const status=$('examSaveStatus');
    if(status)status.textContent='جارٍ حفظ الإجابات...';
    const {error}=await db.rpc('save_exam_session_answers',{
      p_session_id:session.session_id,p_answers:collectAnswers()
    });
    if(status)status.textContent=error?'تعذر حفظ الإجابات؛ تحقق من الاتصال.':'تم حفظ إجاباتك.';
    return !error;
  };

  form.addEventListener('change',()=>{
    if(activeExamSaveTimer)clearTimeout(activeExamSaveTimer);
    activeExamSaveTimer=setTimeout(saveAnswers,350);
  });

  const updateTimer=()=>{
    const left=remainingSeconds();
    const timerBox=$('examTimer');
    if(timerBox)timerBox.textContent='الوقت المتبقي: '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
    if(left<=0){
      form.querySelectorAll('input').forEach(el=>el.disabled=true);
      if(!submitted)form.requestSubmit();
    }
  };

  form.onsubmit=async ev=>{
    ev.preventDefault();
    if(submitted)return;
    const timeExpired=remainingSeconds()<=0;
    if(!timeExpired&&!confirm('هل تريد تسليم إجاباتك الآن؟'))return;
    submitted=true;
    if(activeExamTimer)clearInterval(activeExamTimer);
    if(activeExamSaveTimer)clearTimeout(activeExamSaveTimer);
    const submit=form.querySelector('button[type="submit"]');
    submit.disabled=true;
    submit.textContent='جارٍ التصحيح...';
    const latestAnswers=collectAnswers();
    if(!timeExpired){
      const {error:saveError}=await db.rpc('save_exam_session_answers',{
        p_session_id:session.session_id,p_answers:latestAnswers
      });
      if(saveError){
        submitted=false;submit.disabled=false;submit.textContent='تسليم الاختبار';
        $('examResult').textContent='تعذر حفظ آخر إجاباتك: '+saveError.message;
        return;
      }
    }
    const {data:result,error:submitError}=await db.rpc('submit_exam_session',{
      p_session_id:session.session_id,p_answers:timeExpired?[]:latestAnswers
    });
    if(submitError){
      $('examResult').textContent='تعذر تسليم الاختبار: '+submitError.message;
      submit.disabled=false;submit.textContent='إعادة المحاولة';submitted=false;return;
    }
    const score=Array.isArray(result)?result[0]:result;
    if(!score){$('examResult').textContent='تم التسليم لكن لم تصل بيانات النتيجة.';return;}
    const {data:review,error:reviewError}=await db.rpc('get_exam_session_review',{p_attempt_id:score.attempt_id});
    let reviewHtml='';
    if(!reviewError&&Array.isArray(review)){
      reviewHtml='<h3>مراجعة الإجابات والتوضيحات</h3>'+review.map((q,i)=>
        '<article class="listitem"><b>'+(i+1)+'. '+escapeHtml(q.question)+'</b><p>إجابتك: '+
        escapeHtml(q.selected_option===null||q.selected_option===undefined?'لم تجب':String(q.options?.[q.selected_option]??q.selected_option))+
        '<br>الإجابة الصحيحة: '+escapeHtml(String(q.options?.[q.correct_option]??q.correct_option))+
        '<br>الدرجة: '+escapeHtml(String(q.earned_points??0))+' / '+escapeHtml(String(q.points??0))+
        '</p>'+(q.explanation?'<p>التوضيح: '+escapeHtml(q.explanation)+'</p>':'')+'</article>').join('');
    }else if(reviewError){reviewHtml='<p class="muted">تم حفظ النتيجة، لكن تعذرت مراجعة الإجابات حالياً.</p>';}
    const percentage=Number(score.percentage||0);
    const passMark=Number(session.pass_mark||50);
    $('examResult').innerHTML='<strong>انتهى الاختبار!</strong><p>درجتك: '+score.score+' من '+score.total_points+
      '</p><p>النسبة: '+percentage+'%</p><p>'+(percentage>=passMark?'أحسنت، اجتزت الاختبار.':'واصل التدريب وحاول تحسين نتيجتك.')+'</p>'+reviewHtml;
    form.querySelectorAll('input,button').forEach(el=>el.disabled=true);
    const status=$('examSaveStatus');if(status)status.textContent='تم تسليم الاختبار بنجاح.';
  };

  // Register submission handler before checking the clock. This also handles
  // a student returning after expiry: saved answers are submitted immediately.
  if(activeExamTimer)clearInterval(activeExamTimer);
  updateTimer();
  if(!submitted)activeExamTimer=setInterval(updateTimer,1000);
}
window.startStudentExam=startStudentExam;


async function loadStudentExamResults(){
  const status=$('studentResultsStatus'), list=$('studentResultsList'), summary=$('studentResultsSummary');
  if(!status||!list||!summary)return;
  status.textContent='جارٍ تحميل نتائجك...';list.innerHTML='';summary.innerHTML='';
  const {data:{user}}=await db.auth.getUser();
  if(!user){status.textContent='سجّل الدخول بحساب الطالب لعرض نتائجك.';return;}
  const {data:profile,error:profileError}=await db.from('profiles').select('role,approval_status').eq('id',user.id).maybeSingle();
  if(profileError||profile?.role!=='student'||profile?.approval_status!=='approved'){
    status.textContent='هذه الصفحة متاحة لحسابات الطلاب المقبولة فقط.';return;
  }
  const {data:attempts,error}=await db.from('academy_exam_attempts')
    .select('id,exam_id,stage,status,final_score,total_points,submitted_at')
    .eq('student_id',user.id).not('submitted_at','is',null)
    .order('submitted_at',{ascending:false}).limit(100);
  if(error){status.textContent='تفاصيل الخطأ: '+error.message+' (Code: '+error.code+')';return;}
  const rows=attempts||[];
  if(!rows.length){
    summary.innerHTML='<div class="exam-result-stat"><b>0</b><span>اختبارات مكتملة</span></div><div class="exam-result-stat"><b>—</b><span>متوسط الدرجات</span></div>';
    status.textContent='لم تُكمل أي اختبار بعد. ستظهر نتائجك هنا بعد تسليم أول اختبار.';
    return;
  }
  const examIds=[...new Set(rows.map(x=>x.exam_id).filter(Boolean))];
  const {data:exams,error:examError}=examIds.length
    ?await db.from('academy_exams').select('id,title,stage').in('id',examIds)
    :{data:[],error:null};
  if(examError){status.textContent='تعذر تحميل أسماء الاختبارات؛ أعد المحاولة لاحقاً.';return;}
  const examMap=Object.fromEntries((exams||[]).map(x=>[x.id,x]));
  const results=rows.map(a=>{
    const exam=examMap[a.exam_id]||{};
    const score=Number(a.final_score??0),total=100;
    const percent=Math.max(0,Math.min(100,Math.round(score)));
    const passMark=50;
    return {...a,title:exam.title||'اختبار',stage:exam.stage||'',score,total,percent,passed:percent>=passMark,passMark};
  });
  const passed=results.filter(x=>x.passed).length;
  const average=Math.round(results.reduce((sum,x)=>sum+x.percent,0)/results.length);
  summary.innerHTML='<div class="exam-result-stat"><b>'+results.length+'</b><span>اختبارات مكتملة</span></div>'+
    '<div class="exam-result-stat"><b>'+passed+'</b><span>اختبارات ناجحة</span></div>'+
    '<div class="exam-result-stat"><b>'+average+'%</b><span>متوسط النسب</span></div>';
  status.textContent='عرض '+results.length+' من أحدث نتائجك.';
  list.innerHTML=results.map((r,i)=>'<article class="exam-result-card">'+
    '<div class="exam-result-card-top"><div><small>اختبار '+(i+1)+'</small><h3>'+escapeHtml(r.title)+'</h3>'+
    '<p>'+escapeHtml(r.stage||'اختبار مستقل')+' • '+new Date(r.submitted_at).toLocaleDateString('ar-IQ')+'</p></div>'+
    '<span class="exam-result-status '+(r.passed?'passed':'failed')+'">'+(r.passed?'ناجح':'لم يجتز')+'</span></div>'+
    '<div class="exam-result-score"><strong>'+r.score+' / '+r.total+'</strong><b>'+r.percent+'%</b></div>'+
    '<div class="progress-track" role="progressbar" aria-label="نسبة نتيجة الاختبار" aria-valuenow="'+r.percent+'" aria-valuemin="0" aria-valuemax="100"><span style="width:'+r.percent+'%"></span></div>'+
    '<small>درجة النجاح المطلوبة: '+r.passMark+'%</small></article>').join('');
}
$('refreshStudentResults')?.addEventListener('click',loadStudentExamResults);

const examCenterStages=['السادس الإعدادي','الخامس الإعدادي','الثالث المتوسط','دورة التأسيس'];
let examCenterRows=[];
function renderExamCenterExams(stage=null){
  const examBox=$('examCenterExams');if(!examBox)return;
  const rows=stage?examCenterRows.filter(e=>e.stage===stage):examCenterRows;
  const heading=examBox.closest('.exam-center-panel')?.querySelector('h3');
  if(heading)heading.textContent=stage?'اختبارات '+stage:'الاختبارات المتاحة';
  const back=stage?'<button type="button" class="exam-stage-back" data-show-all-exams>عرض جميع الاختبارات</button>':'';
  const content=rows.length?rows.map(e=>'<article class="listitem exam-center-item"><b>'+escapeHtml(e.title)+'</b><p>'+escapeHtml(e.stage||'')+' • '+Number(e.duration_minutes||20)+' دقيقة</p><span class="tag">مجاني للمشتركين بالدورة</span><div class="exam-center-actions"><button class="gold" data-start="'+e.id+'">ابدأ الاختبار</button></div></article>').join(''):'<p>لا توجد اختبارات متاحة لك حالياً. تظهر الاختبارات بعد تفعيل اشتراكك في الدورة المرتبطة بها.</p>';
  examBox.innerHTML=back+content;
  examBox.querySelectorAll('[data-start]').forEach(b=>b.onclick=()=>startStudentExam(b.dataset.start));
  const allButton=examBox.querySelector('[data-show-all-exams]');
  if(allButton)allButton.onclick=()=>renderExamCenterExams();
}
async function loadExamCenter(){
  const stageBox=$('examCenterStages'),examBox=$('examCenterExams');if(!stageBox||!examBox)return;
  const {data:{user}}=await db.auth.getUser();
  let approved=false;
  if(user){const {data:p}=await db.from('profiles').select('role,approval_status').eq('id',user.id).maybeSingle();approved=p?.role==='student'&&p?.approval_status==='approved';}
  $('examCenterLoginNote').classList.toggle('hidden',approved);
  if(!approved){stageBox.innerHTML='';examBox.innerHTML='<p>سجّل الدخول بحساب طالب مقبول ومشترك بدورة فعّالة لعرض الاختبارات المتاحة.</p>';return;}
  const {data:exams,error}=await db.rpc('get_exam_center_catalog');
  if(error){examBox.textContent='تعذر تحميل الاختبارات: '+error.message;return;}
  examCenterRows=exams||[];
  stageBox.innerHTML=examCenterStages.map(stage=>{const count=examCenterRows.filter(e=>e.stage===stage).length;return '<button type="button" class="listitem exam-stage-card" data-stage="'+escapeHtml(stage)+'" aria-label="عرض اختبارات '+escapeHtml(stage)+'"><b>'+escapeHtml(stage)+'</b><p>'+count+' اختبار متاح للمشتركين</p><span>اضغط لعرض الاختبارات ←</span></button>';}).join('');
  stageBox.querySelectorAll('[data-stage]').forEach(button=>button.onclick=()=>{
    renderExamCenterExams(button.dataset.stage);
    stageBox.querySelectorAll('[data-stage]').forEach(card=>card.classList.toggle('selected',card===button));
    const target=$('examCenterExams')?.closest('.exam-center-panel');
    if(target)scrollToAcademyTarget(target);
  });
  renderExamCenterExams();
}
function setupExamAdmin(){
  if(!$('examCourse'))return;
  $('examCourse').onchange=async()=>{
    const courseId=$('examCourse').value;
    if(!courseId){
      $('examUnit').innerHTML='<option value="">بدون وحدة (اختبار مستقل)</option>';
    }else{
      const {data,error}=await db.from('units').select('id,title').eq('course_id',courseId).order('sort_order',{ascending:true});
      $('examUnit').innerHTML=error?'<option value="">تعذر تحميل الوحدات</option>':
        '<option value="">بدون وحدة</option>'+(data||[]).map(u=>'<option value="'+u.id+'">'+escapeHtml(u.title)+'</option>').join('');
    }
    await loadAdminExams();await refreshQuestionExamChoices();
  };
  $('saveExam').onclick=async()=>{
    if(!window.__isAcademyAdmin)return;
    const course_id=$('examCourse').value,title=$('examTitle').value.trim(),unit_id=$('examUnit').value||null;
    const duration_minutes=Number($('examDuration').value||20),pass_mark=Number($('examPassMark').value||50),stage=$('examStage').value;
    if(!title||!stage||!course_id){$('examAdminStatus').textContent='اكتب عنوان الاختبار واختر المرحلة والدورة المرتبطة به.';return;}
    if(unit_id&&!course_id){$('examAdminStatus').textContent='لا يمكن اختيار وحدة دون اختيار دورة.';return;}
    if(!Number.isInteger(duration_minutes)||duration_minutes<1||duration_minutes>240||!Number.isInteger(pass_mark)||pass_mark<0||pass_mark>100){
      $('examAdminStatus').textContent='تحقق من مدة الاختبار ودرجة النجاح.';return;
    }
    const {error}=await db.from('exams').insert({course_id,unit_id,title,stage,instructions:$('examInstructions').value.trim(),duration_minutes,pass_mark,published:false});
    $('examAdminStatus').textContent=error?'تعذر إنشاء الاختبار: '+error.message:'تم إنشاء الاختبار كمسودة. أضف الأسئلة ثم انشره.';
    if(!error){$('examTitle').value='';$('examInstructions').value='';$('examStage').value='';await loadAdminExams();await refreshQuestionExamChoices();}
  };
  $('saveQuestion').onclick=async()=>{
    if(!window.__isAcademyAdmin)return;
    const exam_id=$('questionExam').value,question=$('questionText').value.trim();
    const options=[0,1,2,3].map(i=>$('option'+i).value.trim());
    if(!exam_id||!question||options.some(x=>!x)){$('questionAdminStatus').textContent='اختر الاختبار واكتب السؤال والخيارات الأربعة.';return;}
    const points=Number($('questionPoints').value||1);
    if(!Number.isInteger(points)||points<1){$('questionAdminStatus').textContent='درجة السؤال يجب أن تكون رقماً صحيحاً موجباً.';return;}
    const {data:existing,error:readError}=await db.from('exam_questions').select('sort_order').eq('exam_id',exam_id).order('sort_order',{ascending:false}).limit(1);
    if(readError){$('questionAdminStatus').textContent='تعذر تجهيز السؤال: '+readError.message;return;}
    const sort_order=existing?.length?Number(existing[0].sort_order||0)+1:0;
    const {error}=await db.from('exam_questions').insert({exam_id,question,options,correct_option:Number($('correctOption').value),points,sort_order,explanation:$('questionExplanation').value.trim()||null});
    $('questionAdminStatus').textContent=error?'تعذر حفظ السؤال: '+error.message:'تم حفظ السؤال بنجاح.';
    if(!error){$('questionText').value='';$('questionExplanation').value='';[0,1,2,3].forEach(i=>$('option'+i).value='');}
  };
  $('refreshExams').onclick=loadAdminExams;
}

async function loadAdminOverview() {
  if (!window.__isAcademyAdmin) return;
  const status = $('adminOverviewStatus');
  if (status) status.textContent = 'جارٍ تحديث الإحصائيات...';
  const checks = [
    ['statStudents', db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student')],
    ['statPendingStudents', db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('approval_status', 'pending')],
    ['statActiveEnrollments', db.from('enrollments').select('id', { count: 'exact', head: true }).eq('status', 'active')],
    ['statPendingPayments', db.from('payment_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending')],
    ['statCourses', db.from('courses').select('id', { count: 'exact', head: true })],
    ['statExams', db.from('academy_exams').select('id', { count: 'exact', head: true })],
    ['statQuickParticipants', db.rpc('get_quick_question_participant_count')]
  ];
  const results = await Promise.all(checks.map(async ([id, request]) => {
    try { return { id, ...(await request) }; }
    catch (error) { return { id, error }; }
  }));
  let failed = false;
  results.forEach(result => {
    const target = $(result.id);
    if (!target) return;
    if (result.error) { target.textContent = '—'; failed = true; }
    else if (result.id === 'statQuickParticipants') target.textContent = Number(result.data || 0).toLocaleString('en-US');
    else target.textContent = Number(result.count || 0).toLocaleString('en-US');
  });
  if (status) {
    const updatedAt = new Intl.DateTimeFormat('ar-IQ', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
    status.textContent = (failed
      ? 'بعض الإحصائيات غير متاحة حالياً؛ تحقق من صلاحيات قراءة الجداول.'
      : 'تم تحديث الأرقام من قاعدة البيانات.') + ' آخر تحديث: ' + updatedAt;
  }
}
$('refreshAdminOverview')?.addEventListener('click', loadAdminOverview);

async function loadAdminData() {
  const courseListBox = $('adminCourseList');
  const lessonListBox = $('adminLessonList');
  if (!window.__isAcademyAdmin) {
    if (courseListBox) courseListBox.textContent = 'انتهت جلسة المدير أو لم يتم التحقق منها. سجّل الدخول مجدداً ثم حدّث القائمة.';
    if (lessonListBox) lessonListBox.textContent = 'يلزم تسجيل الدخول بحساب المدير لعرض المحتويات.';
    return;
  }
  if (courseListBox) courseListBox.textContent = 'جارٍ تحميل الدورات من قاعدة البيانات...';
  if (lessonListBox) lessonListBox.textContent = 'جارٍ تحميل الدروس والمحاضرات...';
  // The overview contains several independent count/RPC requests.
  // Do not block the course and lesson review lists while it refreshes.
  Promise.resolve().then(() => loadAdminOverview()).catch(overviewError => {
    console.warn('Admin overview could not refresh:', overviewError);
  });

  const { data, error } = await db
    .from('courses')
    .select('id,title,stage,published,is_published,created_at')
    .order('created_at', { ascending: false });

  if (error) {
    if (courseListBox) courseListBox.textContent = 'تعذر تحميل الدورات: ' + error.message;
    if (lessonListBox) lessonListBox.textContent = 'لم تُحمّل الدروس لأن استعلام الدورات فشل.';
    console.error('Admin courses query failed:', error);
    return;
  }

  const rows = data || [];

  // Some admin forms are intentionally absent in the current layout.
  // Populate optional selectors only when they exist so a missing form
  // cannot abort rendering the course/lesson review lists.
  if ($('examCourse')) {
    $('examCourse').innerHTML = '<option value="">اختر الدورة المرتبط بها الاختبار</option>' + rows.map(c => '<option value="'+c.id+'">'+escapeHtml(c.title)+'</option>').join('');
  }
  if ($('lessonCourse')) {
    $('lessonCourse').innerHTML = rows.map(c =>
      `<option value="${c.id}">${escapeHtml(c.title)}</option>`
    ).join('');
  }
  if ($('unitCourse')) $('unitCourse').innerHTML = $('lessonCourse')?.innerHTML || '';

  // Render the course list immediately; optional unit controls must not block it.
  $('adminCourseList').innerHTML = rows.length
    ? rows.map(c => `
      <article class="admin-content-row">
        <div class="admin-content-main"><b>${escapeHtml(c.title)}</b><small>${escapeHtml(c.stage || 'مرحلة غير محددة')}</small></div>
        <span class="tag">${c.published || c.is_published ? 'منشورة' : 'غير منشورة'}</span>
        <button class="outline" data-toggle-course-publish="${c.id}" type="button">${c.published || c.is_published ? 'إلغاء النشر' : 'إعادة النشر'}</button>
        <button class="outline admin-danger-action" data-delete-course="${c.id}" type="button">حذف</button>
      </article>
    `).join('')
    : '<p class="muted">لا توجد دورات بعد.</p>';

  const { data: lessons, error: lessonError } = await db
    .from('lessons')
    .select('id,title,lesson_type,courses(title)')
    .order('created_at', { ascending: false });

  if (lessonError) {
    $('adminLessonList').innerHTML = '<p class="muted">تعذر تحميل الدروس: ' + escapeHtml(lessonError.message) + '</p>';
  } else {
    $('adminLessonList').innerHTML = (lessons || []).length ? (lessons || []).map(lesson => `
      <article class="admin-content-row">
        <div class="admin-content-main"><b>${escapeHtml(lesson.title)}</b><small>${escapeHtml(lesson.courses?.title || 'دورة غير معروفة')}</small></div>
        <span class="admin-type-label">${escapeHtml(lesson.lesson_type || 'محتوى')}</span>
        <button class="outline admin-danger-action" data-delete-lesson="${lesson.id}" type="button">حذف</button>
      </article>
    `).join('') : '<p class="muted">لا توجد دروس أو محاضرات بعد.</p>';
  }

  // Load unit selectors after the review lists are already visible.
  try { if ($('lessonCourse')) await refreshUnitChoices($('lessonCourse').value); }
  catch (unitChoiceError) { console.warn('Unit choices could not refresh:', unitChoiceError); }
  try { await loadAdminUnits(); }
  catch (unitsError) {
    const unitsBox = $('adminUnits');
    if (unitsBox) unitsBox.textContent = 'تعذر تحميل الوحدات حالياً؛ قوائم الدورات والدروس متاحة أعلاه.';
    console.warn('Admin units could not load:', unitsError);
  }

  $('adminLessonList').querySelectorAll('[data-delete-lesson]')
    .forEach(button => {
      button.onclick = async () => {
        const id = button.dataset.deleteLesson;
        if (!confirm('هل أنت متأكد من حذف هذا الدرس؟')) return;
        const { error } = await db.from('lessons').delete().eq('id', id);
        if (error) { alert('تعذر حذف الدرس: ' + error.message); return; }
        alert('تم حذف الدرس بنجاح.');
        await loadAdminData();
        await loadResources();
      };
    });

  $('adminCourseList').querySelectorAll('[data-toggle-course-publish]')
    .forEach(button => {
      button.onclick = async () => {
        if (!window.__isAcademyAdmin) return;
        const id = button.dataset.toggleCoursePublish;
        const course = rows.find(item => item.id === id);
        if (!course) return;
        const currentlyPublished = Boolean(course.published || course.is_published);
        const nextState = !currentlyPublished;
        const actionLabel = nextState ? 'إعادة نشر' : 'إلغاء نشر';
        if (!confirm('هل تريد ' + actionLabel + ' الدورة «' + course.title + '»؟ لن يتم حذف الدورة أو الدروس أو سجلات الطلاب والمدفوعات.')) return;
        button.disabled = true;
        const { error: updateError } = await db.from('courses')
          .update({ published: nextState, is_published: nextState })
          .eq('id', id);
        if (updateError) {
          button.disabled = false;
          alert('تعذر تحديث حالة النشر: ' + updateError.message);
          return;
        }
        alert(nextState ? 'تمت إعادة نشر الدورة.' : 'تم إلغاء نشر الدورة، وبقيت جميع بياناتها محفوظة.');
        await loadAdminData();
        await loadCourses();
      };
    });

  $('adminCourseList').querySelectorAll('[data-delete-course]')
    .forEach(button => {
      button.onclick = async () => {
        if (!window.__isAcademyAdmin) return;
        const id = button.dataset.deleteCourse;
        const course = rows.find(item => item.id === id);
        if (!course) return;
        const [{ count: enrollmentCount, error: enrollmentError }, { count: paymentCount, error: paymentError }] = await Promise.all([
          db.from('enrollments').select('student_id', { count: 'exact', head: true }).eq('course_id', id),
          db.from('payment_requests').select('id', { count: 'exact', head: true }).eq('course_id', id)
        ]);
        if (enrollmentError || paymentError) { alert('تعذر التحقق من سجلات الدورة، لذلك لم يتم حذفها. حاول مرة أخرى.'); return; }
        if ((enrollmentCount || 0) > 0 || (paymentCount || 0) > 0) { alert('لا يمكن حذف هذه الدورة لأنها مرتبطة باشتراكات أو طلبات دفع. حفاظاً على سجلات الطلاب والمبالغ، اتركها دون حذف.'); return; }
        if (!confirm('هل أنت متأكد من حذف الدورة التجريبية «' + course.title + '»؟ سيتم حذف وحداتها ومحاضراتها أيضاً، ولا يمكن التراجع عن ذلك.')) return;
        const { error: lessonsError } = await db.from('lessons').delete().eq('course_id', id);
        if (lessonsError) { alert('تعذر حذف محاضرات الدورة: ' + lessonsError.message); return; }
        const { error: unitsError } = await db.from('units').delete().eq('course_id', id);
        if (unitsError) { alert('حُذفت المحاضرات، لكن تعذر حذف الوحدات: ' + unitsError.message); await loadAdminData(); return; }
        const { error: courseError } = await db.from('courses').delete().eq('id', id);
        if (courseError) { alert('تعذر حذف الدورة: ' + courseError.message); await loadAdminData(); return; }
        alert('تم حذف الدورة التجريبية ومحتوياتها بنجاح.');
        await loadAdminData();
        await loadCourses();
      };
    });

  await loadPaymentRequests();
  await loadStudentApprovals();
  await loadAdminExams();
  await refreshQuestionExamChoices();
}

$('refreshAdminContentLists')?.addEventListener('click', () => loadAdminData());

async function loadAdminMaterials(){
 if(!window.__isAcademyAdmin)return;
 const box=$('adminMaterialsList');if(!box)return;
 box.innerHTML='<p class="muted">جارٍ تحميل الملزمات...</p>';
 const {data,error}=await db.from('academy_materials').select('id,title,stage,subject,file_path,file_type,created_at').order('created_at',{ascending:false});
 if(error){box.innerHTML='<p class="muted">تعذر تحميل الملزمات. تأكد من تنفيذ إعداد قسم الملازم.</p>';return}
 if(!data?.length){box.innerHTML='<p class="muted">لم تضف أي ملزمة بعد.</p>';return}
 box.innerHTML=data.map(x=>'<article class="listitem material-admin-row"><b>'+escapeHtml(x.title)+'</b><p>'+escapeHtml(x.stage)+' · '+escapeHtml(x.subject||'بدون مادة')+'</p><small>'+(x.file_type==='application/pdf'?'PDF':'صورة')+'</small><button class="outline" type="button" data-delete-material="'+x.id+'">حذف الملزمة</button></article>').join('');
 box.querySelectorAll('[data-delete-material]').forEach(btn=>btn.onclick=async()=>{
   if(!confirm('هل تريد حذف هذه الملزمة نهائياً؟'))return;
   const id=btn.dataset.deleteMaterial,item=data.find(x=>x.id===id);if(!item)return;
   // Delete the database row first so a failed row deletion never leaves a broken visible link.
   const {error:rowError}=await db.from('academy_materials').delete().eq('id',id);
   if(rowError){alert('تعذر حذف بيانات الملزمة، ولم نحذف الملف: '+rowError.message);return}
   const {error:storageError}=await db.storage.from('academy-files').remove([item.file_path]);
   if(storageError){alert('حُذفت الملزمة من المنصة، لكن تعذر تنظيف الملف المخزن: '+storageError.message+' — يمكن تنظيفه لاحقاً من Storage.');}
   await loadAdminMaterials();await loadResources();
 });
}
$('saveMaterial')?.addEventListener('click',async()=>{
 if(!window.__isAcademyAdmin)return go('adminLogin');
 const title=$('materialTitle').value.trim(),stage=$('materialStage').value,subject=$('materialSubject').value.trim(),file=$('materialFile').files?.[0];
 const status=$('materialAdminStatus'),button=$('saveMaterial');
 if(!title||!stage||!file){status.textContent='أدخل عنوان الملزمة واختر المرحلة والملف.';return}
 const allowed=['application/pdf','image/jpeg','image/png','image/webp'];
 if(!allowed.includes(file.type)){status.textContent='الملف غير مدعوم. اختر PDF أو JPG أو PNG أو WebP.';return}
 if(file.size>20*1024*1024){status.textContent='حجم الملف أكبر من 20 ميغابايت.';return}
 button.disabled=true;
 let filePath=null;
 try{
  status.textContent='جارٍ رفع الملف إلى مكتبة الملازم...';
  const stageKey=stage==='السادس الإعدادي'?'sixth':stage==='الخامس الإعدادي'?'fifth':'third';
  const safeName=file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-90)||'material';
  filePath='library/'+stageKey+'/'+crypto.randomUUID()+'-'+safeName;
  const {error:uploadError}=await db.storage.from('academy-files').upload(filePath,file,{contentType:file.type,upsert:false});
  if(uploadError)throw uploadError;
  const {data:materialRow,error:insertError}=await db.from('academy_materials').insert({title,stage,subject:subject||null,file_path:filePath,file_type:file.type}).select('id').single();
  if(insertError){await db.storage.from('academy-files').remove([filePath]);throw insertError}
  await window.academySendContentPush?.({type:'material',id:materialRow.id,stage,title:'ملزمة جديدة: '+title,body:'تمت إضافة ملزمة جديدة إلى مكتبة مرحلتك الدراسية.'});
  status.textContent='تمت إضافة الملزمة بنجاح إلى قسم الملازم.';
  $('materialTitle').value='';$('materialSubject').value='';$('materialFile').value='';
  await loadAdminMaterials();if($('materialsStage')?.value===stage)await loadResources();
 }catch(error){console.error(error);status.textContent='تعذرت إضافة الملزمة: '+(error.message||'تحقق من إعدادات التخزين والصلاحيات.')}
 finally{button.disabled=false}
});
$('materialsStage')?.addEventListener('change',loadResources);
$('saveCourse').onclick=async()=>{if(!window.__isAcademyAdmin)return go('adminLogin');const title=$('newCourseTitle').value.trim(),stage=$('newCourseStage').value.trim(),description=$('newCourseDesc').value.trim(),price=Math.max(0,Number($('newCoursePrice').value||0));if(!title||!stage){$('adminStatus').textContent='أدخل اسم الدورة والمرحلة.';return}const {error}=await db.from('courses').insert({title,stage,description,price_iqd:price,is_free:price===0,published:true,is_published:true});$('adminStatus').textContent=error?'فشل حفظ الدورة: '+error.message:'تم حفظ الدورة ونشرها بنجاح.';if(!error){$('newCourseTitle').value='';$('newCourseStage').value='';$('newCourseDesc').value='';await loadAdminData();await loadCourses()}};
$('saveLesson').onclick=async()=>{
  if(!window.__isAcademyAdmin)return go('adminLogin');
  const title=$('lessonTitle').value.trim(),course_id=$('lessonCourse').value,type=$('lessonType').value,link=$('lessonLink').value.trim();
  if(!title||!course_id){$('adminStatus').textContent='أدخل عنوان المحتوى واختر الدورة.';return}
  if(['pdf','homework','image'].includes(type)&&!link){$('adminStatus').textContent='أدخل رابط الملف أو المحتوى المطلوب.';return}
  let videoId=null;
  if(type==='recorded'){
    videoId=getYouTubeVideoId(link);
    if(!videoId){$('adminStatus').textContent='أدخل رابط YouTube صحيحاً للمحاضرة المسجلة.';return}
  }
  if(type==='live'&&!link){$('adminStatus').textContent='أدخل رابط المحاضرة المباشرة.';return}
  const unit_id=$('lessonUnit').value || null;
  const saveButton=$('saveLesson'); saveButton.disabled=true;
  try{
    const payload={course_id,unit_id,title,lesson_type:type,live_url:link||null,file_path:null,video_id:videoId,published:true,is_published:true,sort_order:0};
    const {data:lessonRow,error}=await db.from('lessons').insert(payload).select('id').single();
    if(error) throw error;
    const {data:courseInfo}=await db.from('courses').select('stage').eq('id',course_id).maybeSingle();
    const contentLabel=type==='pdf'?'ملزمة جديدة':(type==='recorded'||type==='live'?'محاضرة جديدة':'محتوى تعليمي جديد');
    await window.academySendContentPush?.({type:'lesson',id:lessonRow.id,stage:courseInfo?.stage,title:contentLabel+': '+title,body:'تم نشر محتوى جديد في دورتك التعليمية.'});
    $('adminStatus').textContent='تم نشر المحتوى بنجاح.';
    $('lessonTitle').value='';$('lessonLink').value='';
    await loadAdminData();await loadResources();
  }catch(error){
    console.error('نشر المحتوى:',error);
    $('adminStatus').textContent='تعذر نشر المحتوى: '+(error.message||'تحقق من بيانات المحتوى.');
  }finally{saveButton.disabled=false}
};
setupExamAdmin();

function quickVisitorToken(){let t=localStorage.getItem('academy_quick_visitor');if(!t){t=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2))+Math.random().toString(36).slice(2);localStorage.setItem('academy_quick_visitor',t)}return t}
async function quickUser(){const r=await db.auth.getUser();return r.data?.user||null}
function quickStats(state,index){const x=(state?.counts||[]).find(v=>Number(v.option_index)===index);const n=Number(x?.votes||0),t=Number(state?.total_votes||0);return {votes:n,percent:t?Math.round(n/t*100):0}}
let quickSelectedStage='sixth';
function selectQuickStage(stage){quickSelectedStage=stage;document.querySelectorAll('[data-quick-stage]').forEach(b=>b.classList.toggle('selected',b.dataset.quickStage===stage));loadQuickQuestions();loadQuickLeaderboard();}
window.selectQuickStage=selectQuickStage;
async function loadQuickQuestions(options={}){
 const preservePosition=!!options.preservePosition;
 const savedScrollY=window.scrollY;
 const visibleCards=Array.from(document.querySelectorAll('#quickQuestionList .quick-question-card'));
 const anchorCard=options.anchorId
  ? visibleCards.find(card=>card.dataset.quickId===options.anchorId)
  : visibleCards.find(card=>card.getBoundingClientRect().bottom>0);
 const anchorId=options.anchorId||(anchorCard?.dataset.quickId||null);
 const anchorOffset=Number.isFinite(options.anchorOffset)
  ? options.anchorOffset
  : (anchorCard?.getBoundingClientRect().top??null);
 const list=$('quickQuestionList'),status=$('quickPublicStatus');if(!list)return;
 status.textContent='جارٍ تحميل الأسئلة...';
 if(!preservePosition)list.innerHTML='';
 const r=await db.from('quick_questions').select('id,question_text,question_type,options,allow_multiple,points,closes_at,created_at,stage,explanation').eq('is_published',true).eq('stage',quickSelectedStage).order('created_at',{ascending:false});
 if(r.error){status.textContent='تعذر تحميل الأسئلة. نفّذ ملف إعداد القسم في Supabase أولاً.';return}
 const qs=r.data||[];if(!qs.length){status.textContent='لا توجد أسئلة منشورة حالياً.';return}
 const u=await quickUser(),token=quickVisitorToken();
 const states=await Promise.all(qs.map(async q=>{const x=await db.rpc('get_quick_question_state',{p_question_id:q.id,p_visitor_token:u?null:token});return {id:q.id,state:x.error?null:x.data}}));
 const map=new Map(states.map(x=>[x.id,x.state]));
 status.textContent='الأسئلة المتاحة: '+qs.length;
 list.innerHTML=qs.map(q=>{
  const s=map.get(q.id)||{},expired=(q.closes_at&&new Date(q.closes_at)<=new Date())||s.closed,opts=Array.isArray(q.options)?q.options:[];
  let html='<article class="quick-question-card" data-quick-id="'+q.id+'"><div class="quick-card-meta"><span class="quick-type-pill '+q.question_type+'">'+(q.question_type==='poll'?'📊 استفتاء':'⚡ سؤال تعليمي')+'</span><span>'+(q.question_type==='quiz'?'⭐ '+q.points+' نقاط للطالب':'تصويت عام')+'</span></div><h3 class="quick-question-text" dir="auto">'+escapeHtml(q.question_text)+'</h3><div class="quick-options">';
  opts.forEach((o,i)=>{const selected=(s.selected_options||[]).includes(i),st=quickStats(s,i),correct=(s.correct_options||[]).includes(i);html+='<label class="quick-option '+(s.has_voted?'locked ':'')+(selected?'chosen ':'')+(s.has_voted&&correct?'correct':'')+'"><input type="'+(q.allow_multiple?'checkbox':'radio')+'" name="quick-'+q.id+'" value="'+i+'" '+(selected?'checked ':'')+(s.has_voted||expired?'disabled':'')+'><span class="quick-option-text">'+escapeHtml(String(o))+'</span>'+(s.has_voted&&q.question_type!=='poll'?'<span class="quick-option-result">'+st.votes+' · '+st.percent+'%</span>':'')+'<span class="quick-option-bar" style="width:'+(s.has_voted?st.percent:0)+'%"></span></label>'});
  html+='</div><div class="quick-card-footer"><span>'+(q.question_type==='poll'?'استطلاع رأي':'مجموع المشاركات: '+Number(s.total_votes||0))+'</span>';
  if(s.has_voted){if(q.question_type==='quiz')html+='<b class="'+(s.is_correct?'quick-correct-msg':'quick-wrong-msg')+'">'+(s.is_correct?'✓ إجابة صحيحة!':'✕ إجابة غير صحيحة')+(s.points_awarded?' +'+s.points_awarded+' نقطة':'')+'</b>';else html+='<b>تم تسجيل تصويتك</b>'}
  else if(expired)html+='<b>انتهى التصويت</b>';else if(q.allow_multiple)html+='<button class="gold quick-vote-btn" type="button">إرسال الإجابة</button>';else html+='<span class="muted">اختر إجابتك ليتم تسجيلها فوراً</span>';
  html+='</div>'+(s.has_voted&&q.question_type==='quiz'?(s.correct_options||[]).length?'<p class="quick-answer-note">الإجابة الصحيحة محددة باللون الأخضر.</p>':'':'')+(s.has_voted&&q.question_type==='quiz'&&q.explanation?'<section class="quick-explanation"><b>💡 توضيح الإجابة</b><p>'+escapeHtml(q.explanation)+'</p></section>':'')+'</article>';return html;
 }).join('');
 if(preservePosition){
  // Restore the same question to the same viewport position after the cards re-render.
  // Force an immediate scroll here; the site's global smooth scrolling causes iOS
  // Safari/PWA to animate from the old position and can make the page jump upward.
  const restorePosition=()=>{
   const currentCard=anchorId
    ? Array.from(list.querySelectorAll('.quick-question-card')).find(card=>card.dataset.quickId===anchorId)
    : null;
   const root=document.documentElement,previousBehavior=root.style.scrollBehavior;
   root.style.scrollBehavior='auto';
   if(currentCard&&anchorOffset!==null){
    const targetY=window.scrollY+currentCard.getBoundingClientRect().top-anchorOffset;
    window.scrollTo(0,Math.max(0,targetY));
   }else{
    window.scrollTo(0,Math.max(0,savedScrollY));
   }
   requestAnimationFrame(()=>{root.style.scrollBehavior=previousBehavior;});
  };
  requestAnimationFrame(()=>requestAnimationFrame(restorePosition));
 }

 async function submitQuickVote(card,btn){
  const selected=Array.from(card.querySelectorAll('input:checked')).map(x=>Number(x.value));
  if(!selected.length){toast('اختر إجابة أولاً');return}
  const anchorId=card.dataset.quickId;
  const anchorOffset=card.getBoundingClientRect().top;
  if(btn){btn.disabled=true;btn.textContent='جارٍ تسجيل الإجابة...'}else{card.querySelectorAll('input').forEach(x=>x.disabled=true)}
  const user=await quickUser(),res=await db.rpc('submit_quick_question_answer',{p_question_id:card.dataset.quickId,p_selected_options:selected,p_visitor_token:user?null:quickVisitorToken()});
  if(res.error){toast('تعذر تسجيل المشاركة: '+res.error.message);await loadQuickQuestions({preservePosition:true,anchorId,anchorOffset});return}
  if(res.data?.already_voted)toast('سبق أن شاركت في هذا السؤال');
  else if(res.data?.points_awarded>0)toast('أحسنت! حصلت على '+res.data.points_awarded+' نقاط');
  else if(res.data?.is_correct)toast('إجابة صحيحة!');
  else toast('تم تسجيل مشاركتك');
  await loadQuickQuestions({preservePosition:true,anchorId,anchorOffset});
  loadQuickLeaderboard();
 }
 list.querySelectorAll('.quick-option input[type="radio"]').forEach(input=>input.addEventListener('change',()=>submitQuickVote(input.closest('[data-quick-id]'))));
 list.querySelectorAll('.quick-vote-btn').forEach(btn=>btn.addEventListener('click',()=>submitQuickVote(btn.closest('[data-quick-id]'),btn)));

}
async function loadQuickLeaderboard(){
 const box=$('quickLeaderboardList');if(!box)return;
 const stageNames={sixth:'السادس الإعدادي',fifth:'الخامس الإعدادي',third:'الثالث المتوسط'};
 const stageName=stageNames[quickSelectedStage]||'المرحلة المختارة';
 box.innerHTML='<p class="muted">جارٍ تحميل متصدري '+stageName+'...</p>';
 const r=await db.rpc('get_quick_question_leaderboard_by_stage',{p_stage:quickSelectedStage});
 if(r.error){box.textContent='تعذر تحميل لوحة المتصدرين.';return}
 const rows=r.data||[];
 if(!rows.length){box.innerHTML='<div class="quick-leaderboard-empty"><b>🏆 لا يوجد متصدرون بعد</b><p>ابدأ بالإجابة الصحيحة واجمع أول نقاطك في '+stageName+'.</p></div>';return}
 const champion=rows[0];
 const others=rows.slice(1);
 box.innerHTML='<div class="quick-champion-card"><span class="quick-champion-crown">👑</span><small>بطل '+stageName+'</small><strong>'+escapeHtml(champion.name)+'</strong><b>'+Number(champion.points||0).toLocaleString('en-US')+' نقطة</b><span class="quick-champion-correct">'+Number(champion.correct_answers||0)+' إجابة صحيحة</span></div>'+
  '<div class="quick-leaderboard-list">'+others.map(x=>'<div class="quick-leader-row"><b>#'+x.rank+'</b><span>'+escapeHtml(x.name)+'</span><strong>'+Number(x.points||0).toLocaleString('en-US')+' نقطة</strong><small>'+Number(x.correct_answers||0)+' إجابة صحيحة</small></div>').join('')+'</div>';
}
let quickAdminSelectedStage='sixth';
async function loadAdminQuickQuestions(){
 const box=$('quickAdminList');if(!box)return;
 box.textContent='جارٍ تحميل الأسئلة...';
 const stages=[{id:'sixth',name:'السادس الإعدادي'},{id:'fifth',name:'الخامس الإعدادي'},{id:'third',name:'الثالث المتوسط'}];
 const [counts,rowsResult]=await Promise.all([
  Promise.all(stages.map(async stage=>{
   const [all,published,drafts]=await Promise.all([
    db.from('quick_questions').select('id',{count:'exact',head:true}).eq('stage',stage.id),
    db.from('quick_questions').select('id',{count:'exact',head:true}).eq('stage',stage.id).eq('is_published',true),
    db.from('quick_questions').select('id',{count:'exact',head:true}).eq('stage',stage.id).eq('is_published',false)
   ]);
   return {stage:stage.id,total:all.count||0,published:published.count||0,drafts:drafts.count||0,error:all.error||published.error||drafts.error};
  })),
  db.from('quick_questions').select('id,question_text,question_type,options,is_published,created_at,stage').eq('stage',quickAdminSelectedStage).order('created_at',{ascending:false}).limit(200)
 ]);
 const tabs=$('quickAdminStageTabs'),summary=$('quickAdminStageSummary');
 if(tabs)tabs.innerHTML=stages.map(stage=>{
  const c=counts.find(x=>x.stage===stage.id)||{total:0,published:0,drafts:0};
  return '<button type="button" class="outline quick-admin-stage-tab '+(quickAdminSelectedStage===stage.id?'selected':'')+'" data-stage="'+stage.id+'"><b>📁 '+stage.name+'</b><strong>'+c.total+'</strong><small>منشورة '+c.published+' · مسودات '+c.drafts+'</small></button>';
 }).join('');
 if(summary){
  const c=counts.find(x=>x.stage===quickAdminSelectedStage)||{total:0,published:0,drafts:0};
  summary.innerHTML='<span>إجمالي الأسئلة: <b>'+c.total+'</b></span><span>المنشورة: <b>'+c.published+'</b></span><span>المسودات: <b>'+c.drafts+'</b></span>';
 }
 tabs?.querySelectorAll('[data-stage]').forEach(button=>button.addEventListener('click',()=>{
  quickAdminSelectedStage=button.dataset.stage;
  loadAdminQuickQuestions();
 }));
 if(counts.some(x=>x.error)){box.textContent='تعذر حساب أعداد الأسئلة. حاول تحديث القائمة.';return}
 if(rowsResult.error){box.textContent='تعذر تحميل القائمة: '+rowsResult.error.message;return}
 const rows=rowsResult.data||[];
 const pollStates=await Promise.all(rows.filter(q=>q.question_type==='poll'&&q.is_published).map(async q=>{
  const state=await db.rpc('get_quick_question_state',{p_question_id:q.id,p_visitor_token:null});
  return [q.id,state.error?null:state.data];
 }));
 const pollStateMap=new Map(pollStates);
 box.innerHTML=rows.length?rows.map((q,index)=>{
  const state=pollStateMap.get(q.id),options=Array.isArray(q.options)?q.options:[];
  const results=q.question_type==='poll'&&q.is_published&&state
   ? '<small class="quick-admin-poll-results">النتائج: '+options.map((option,i)=>escapeHtml(String(option))+' '+Number((state.counts||[]).find(x=>Number(x.option_index)===i)?.votes||0)).join(' · ')+' | إجمالي الأصوات: '+Number(state.total_votes||0)+'</small>'
   : '';
  return '<div class="quick-admin-row"><div class="quick-admin-number">'+String(index+1).padStart(2,'0')+'</div><div class="quick-admin-question-info"><b>'+escapeHtml(q.question_text)+'</b><small>'+(q.question_type==='poll'?'استفتاء':'سؤال تعليمي')+' · '+(q.is_published?'منشور':'مسودة')+'</small>'+results+'</div><button class="outline quick-delete" data-id="'+q.id+'" type="button">حذف</button></div>';
 }).join(''):'<p class="muted">لا توجد أسئلة لهذه المرحلة حالياً.</p>';
 box.querySelectorAll('.quick-delete').forEach(b=>b.onclick=async()=>{
  if(!confirm('هل تريد حذف السؤال وجميع مشاركاته؟'))return;
  const x=await db.rpc('admin_delete_quick_question',{p_question_id:b.dataset.id});
  if(x.error)toast('تعذر الحذف: '+x.error.message+' — تأكد من تحديث ملف SQL.');
  else{toast('تم حذف السؤال وتحديث النقاط');loadAdminQuickQuestions()}
 });
}
function setupQuickQuestions(){
 $('quickRefresh')?.addEventListener('click',()=>{loadQuickQuestions();loadQuickLeaderboard()});
 $('quickLeaderboardRefresh')?.addEventListener('click',loadQuickLeaderboard);
 $('quickAdminRefresh')?.addEventListener('click',loadAdminQuickQuestions);
 $('quickAdminType')?.addEventListener('change',()=>{const poll=$('quickAdminType').value==='poll';$('quickAdminCorrectWrap').classList.toggle('hidden',poll);$('quickAdminMultipleWrap')?.classList.toggle('hidden',!poll)});
 $('quickAdminCreate')?.addEventListener('click',async()=>{
  const status=$('quickAdminStatus'),type=$('quickAdminType').value,question=$('quickAdminQuestion').value.trim(),options=$('quickAdminOptions').value.split(String.fromCharCode(10)).map(x=>x.trim()).filter(Boolean);
  if(!$('quickAdminStage').value){status.textContent='اختر المرحلة الدراسية أولاً.';return}
  if(!question||options.length<2||options.length>8){status.textContent='اكتب السؤال وأدخل من خيارين إلى ثمانية خيارات.';return}
  const correct=Number($('quickAdminCorrect').value);if(type==='quiz'&&correct>=options.length){status.textContent='حدد إجابة صحيحة موجودة ضمن الخيارات.';return}
  const user=await quickUser(),raw=$('quickAdminClose').value,close=raw?new Date(raw).toISOString():null;
  const publish=$('quickAdminPublished').checked;
  const payload={stage:$('quickAdminStage').value,question_text:question,question_type:type,options:options,allow_multiple:type==='poll'&&$('quickAdminMultiple').checked,points:Math.max(1,Math.min(100,Number($('quickAdminPoints').value)||5)),closes_at:close,is_published:type==='quiz'?false:publish,created_by:user?.id||null};
  const btn=$('quickAdminCreate');btn.disabled=true;status.textContent='جارٍ حفظ السؤال...';
  const result=await db.from('quick_questions').insert(payload).select('id').single();
  if(result.error){btn.disabled=false;status.textContent='تعذر الحفظ: '+result.error.message+' — تأكد من تنفيذ ملف SQL.';return}
  if(type==='quiz'){
   const answer=await db.from('quick_question_answers').insert({question_id:result.data.id,correct_options:[correct]});
   if(answer.error){await db.from('quick_questions').delete().eq('id',result.data.id);btn.disabled=false;status.textContent='تعذر حفظ مفتاح الإجابة: '+answer.error.message;return}
   if(publish){const publishResult=await db.from('quick_questions').update({is_published:true}).eq('id',result.data.id);if(publishResult.error){btn.disabled=false;status.textContent='تم حفظ السؤال لكن تعذر نشره: '+publishResult.error.message;return}}
  }
  if(publish) await window.academySendContentPush?.({type:'quick_question',id:result.data.id,stage:$('quickAdminStage').value,title:'سؤال مباشر جديد',body:'تم نشر سؤال جديد في قسم الأسئلة المباشرة لمرحلتك.'});
  btn.disabled=false;status.textContent='تم إنشاء السؤال بنجاح.';$('quickAdminQuestion').value='';$('quickAdminOptions').value='';$('quickAdminClose').value='';loadAdminQuickQuestions();
 });
}
setupQuickQuestions();


function academyExamDate(v){return v?new Date(v).toLocaleString('ar-IQ',{dateStyle:'full'}):'—';}
function academyExamTime(v){return v?new Date(v).toLocaleTimeString('ar-IQ',{hour:'numeric',minute:'2-digit'}):'—';}
function academyExamStatus(e){const n=Date.now(),s=new Date(e.starts_at).getTime(),z=new Date(e.ends_at).getTime();if(n<s)return{label:'لم يبدأ بعد',kind:'soon',canStart:false};if(n>=z)return{label:'انتهى',kind:'closed',canStart:false};return{label:'متاح الآن',kind:'live',canStart:true};}
function academyExamCountdownText(targetMs,nowMs){
 const seconds=Math.max(0,Math.floor((targetMs-nowMs)/1000));
 const days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;
 const parts=[];
 if(days)parts.push(days+' يوم');
 if(hours||days)parts.push(hours+' ساعة');
 if(minutes||hours||days)parts.push(minutes+' دقيقة');
 parts.push(secs+' ثانية');
 return parts.join(' و ');
}
function updateAcademyExamScheduleTimers(){
 document.querySelectorAll('[data-ae-countdown]').forEach(el=>{
  const start=Number(el.dataset.start),end=Number(el.dataset.end),now=Date.now();
  if(now<start){el.className='academy-exam-countdown-note soon';el.innerHTML='<b>⏳ باقي على بدء الامتحان</b><strong>'+academyExamCountdownText(start,now)+'</strong>';}
  else if(now<end){el.className='academy-exam-countdown-note live';el.innerHTML='<b>🟢 الامتحان متاح الآن</b><strong>باقي على إغلاق الامتحان '+academyExamCountdownText(end,now)+'</strong>';}
  else{el.className='academy-exam-countdown-note closed';el.innerHTML='<b>انتهى موعد الامتحان</b><strong>نشكرك على اهتمامك بالمشاركة.</strong>';}
 });
}
async function loadAcademyExamCatalog(){
 const box=$('academyExamCatalog'),note=$('academyExamLoginNote');if(!box)return;
 box.innerHTML='<p>جارٍ تحميل الامتحانات...</p>';
 const {data:{user}}=await db.auth.getUser();
 if(!user){note?.classList.remove('hidden');box.innerHTML='<p>سجّل الدخول بحساب الطالب لعرض امتحانات مرحلتك.</p>';return;}
 const {data:p,error:pe}=await db.from('profiles').select('role,approval_status,grade_level').eq('id',user.id).maybeSingle();
 if(pe||p?.role!=='student'||p.approval_status!=='approved'||!p.grade_level){note?.classList.remove('hidden');box.innerHTML='<p>هذه الصفحة متاحة للطلاب المقبولين الذين حددوا مرحلتهم الدراسية.</p>';return;}
 note?.classList.add('hidden');
 const {data:exams,error}=await db.from('academy_exams').select('id,title,description,stage,starts_at,ends_at,duration_minutes').eq('is_published',true).eq('stage',p.grade_level).order('starts_at');
 if(error){box.textContent='تعذر تحميل الامتحانات: '+error.message;return;}
 if(!exams?.length){box.innerHTML='<div class="academy-exam-empty"><span>📘</span><b>لا توجد امتحانات منشورة حالياً</b><p>ستظهر هنا الامتحانات المخصصة لمرحلتك.</p></div>';return;}
 const {data:ats}=await db.from('academy_exam_attempts').select('exam_id,status,final_score').eq('student_id',user.id);
 const map=new Map((ats||[]).map(a=>[a.exam_id,a]));
 box.innerHTML=exams.map(e=>{
  const st=academyExamStatus(e),a=map.get(e.id),label=a?(a.status==='pending_review'?'بانتظار التصحيح':a.status==='reviewed'?'تم أداء الامتحان':'محاولة غير مكتملة'):st.label,can=(st.canStart&&!a)||a?.status==='in_progress';
  return '<article class="academy-exam-card"><div class="academy-exam-card-top"><div><small>'+escapeHtml(e.stage)+'</small><h4>'+escapeHtml(e.title)+'</h4></div><span class="academy-exam-state '+(a?'done':st.kind)+'">'+label+'</span></div>'+(e.description?'<p>'+escapeHtml(e.description)+'</p>':'')+'<div class="academy-exam-schedule"><div class="academy-exam-date-line"><span class="academy-exam-schedule-icon">🗓️</span><div><small>تاريخ الامتحان</small><strong>'+academyExamDate(e.starts_at)+'</strong></div></div><div class="academy-exam-schedule-times"><div><small>وقت البداية</small><strong>◷ '+academyExamTime(e.starts_at)+'</strong></div><div><small>وقت الإغلاق</small><strong>◷ '+academyExamTime(e.ends_at)+'</strong></div><div><small>مدة الامتحان</small><strong>⏳ '+e.duration_minutes+' دقيقة</strong></div></div></div><div class="academy-exam-countdown-note" data-ae-countdown data-start="'+new Date(e.starts_at).getTime()+'" data-end="'+new Date(e.ends_at).getTime()+'"></div>'+(a?.status==='reviewed'&&a.final_score!==null?'<p class="academy-exam-score">درجتك: '+Number(a.final_score).toFixed(2)+' / 100</p>':'')+(can?'<button class="gold" type="button" data-ae-start="'+e.id+'">'+(a?'استئناف الامتحان':'ابدأ الامتحان')+'</button>':!a?'<button class="outline" disabled>غير متاح الآن</button>':'')+'</article>';
 }).join('');
 updateAcademyExamScheduleTimers();
 if(window.academyExamScheduleTimer)clearInterval(window.academyExamScheduleTimer);
 window.academyExamScheduleTimer=setInterval(updateAcademyExamScheduleTimers,1000);
 box.querySelectorAll('[data-ae-start]').forEach(b=>b.onclick=()=>startAcademyExam(b.dataset.aeStart));
}
async function startAcademyExam(id){const area=$('academyExamWorkspace');area.innerHTML='<p>جارٍ تجهيز الامتحان...</p>';const {data:meta}=await db.from('academy_exams').select('instructions').eq('id',id).maybeSingle();const {data:s,error:se}=await db.rpc('start_academy_exam',{p_exam_id:id});if(se){area.innerHTML='<p class="warning">'+escapeHtml(se.message)+'</p>';return;}const a=Array.isArray(s)?s[0]:s;const {data:qs,error}=await db.rpc('get_academy_exam_questions',{p_attempt_id:a.attempt_id});if(error||!Array.isArray(qs)||!qs.length){area.textContent='تعذر تحميل الأسئلة: '+(error?.message||'لا توجد أسئلة');return;}const render=(q,i)=>{const head='<fieldset class="academy-exam-question"><legend><b>'+(i+1)+'.</b> '+escapeHtml(q.question_text)+' <small>('+q.points+' درجات)</small></legend>';if(q.question_type==='mcq')return head+(q.options||[]).map((o,k)=>'<label class="academy-exam-choice"><input type="radio" name="aq_'+q.id+'" value="'+k+'" '+(q.saved_answer===String(k)?'checked':'')+'><span>'+escapeHtml(String(o))+'</span></label>').join('')+'</fieldset>';if(q.question_type==='true_false')return head+'<label class="academy-exam-choice"><input type="radio" name="aq_'+q.id+'" value="true" '+(q.saved_answer==='true'?'checked':'')+'><span>صح</span></label><label class="academy-exam-choice"><input type="radio" name="aq_'+q.id+'" value="false" '+(q.saved_answer==='false'?'checked':'')+'><span>خطأ</span></label></fieldset>';if(q.question_type==='short_answer')return head+'<input class="academy-exam-short" name="aq_'+q.id+'" maxlength="1200" value="'+escapeHtml(q.saved_answer||'')+'" placeholder="اكتب إجابتك هنا"></fieldset>';return head+'<textarea class="academy-exam-essay" name="aq_'+q.id+'" rows="7" maxlength="12000" placeholder="اكتب إجابتك بالتفصيل هنا...">'+escapeHtml(q.saved_answer||'')+'</textarea><small class="muted">ستُراجع هذه الإجابة من الأستاذ.</small></fieldset>';};area.innerHTML='<div class="academy-exam-live-head"><span class="eyebrow">LIVE EXAM</span><h3>أنت الآن داخل الامتحان</h3><p>احرص على التسليم قبل انتهاء الوقت.</p><div id="academyExamCountdown" class="academy-exam-countdown">--:--</div></div>'+(meta?.instructions?'<div class="academy-exam-instructions">'+escapeHtml(meta.instructions)+'</div>':'')+'<form id="academyExamAnswerForm">'+qs.map(render).join('')+'<button class="gold academy-exam-submit" type="submit">تسليم الإجابات نهائياً</button></form><p id="academyExamSubmitStatus" class="muted" aria-live="polite"></p>';const form=$('academyExamAnswerForm'),expiry=new Date(a.expires_at).getTime();let done=false,timer=null,saveTimer=null;const collectAnswers=()=>qs.map(q=>{let v='';if(['mcq','true_false'].includes(q.question_type))v=form.querySelector('input[name="aq_'+q.id+'"]:checked')?.value||'';else v=form.querySelector('[name="aq_'+q.id+'"]')?.value?.trim()||'';return{question_id:q.id,answer:v};});const saveDraft=async()=>{const {error}=await db.rpc('save_academy_exam_draft',{p_attempt_id:a.attempt_id,p_answers:collectAnswers()});const status=$('academyExamSubmitStatus');if(status&&!done)status.textContent=error?'تعذر حفظ بعض الإجابات تلقائياً: '+error.message:'تم حفظ إجاباتك تلقائياً.';};form.addEventListener('input',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,650);});form.addEventListener('change',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(saveDraft,300);});const submit=async auto=>{if(done)return;done=true;clearTimeout(saveTimer);if(timer)clearInterval(timer);const answers=collectAnswers();const btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=true;$('academyExamSubmitStatus').textContent=auto?'انتهى الوقت، جارٍ التسليم...':'جارٍ تسليم إجاباتك...';const {data:r,error}=await db.rpc('submit_academy_exam',{p_attempt_id:a.attempt_id,p_answers:answers});if(error){done=false;if(btn)btn.disabled=false;$('academyExamSubmitStatus').textContent='تعذر التسليم: '+error.message;return;}form.querySelectorAll('input,textarea,button').forEach(x=>x.disabled=true);$('academyExamSubmitStatus').innerHTML=r?.needs_manual_review?'<div class="academy-exam-pending"><b>تم تسليم الامتحان بنجاح.</b><p>درجتك الأولية: '+Number(r.auto_score).toFixed(2)+' / 100. الأسئلة المقالية بانتظار تصحيح الأستاذ.</p></div>':'<div class="academy-exam-complete"><b>تم تسليم الامتحان بنجاح.</b><p>درجتك النهائية: '+Number(r.auto_score).toFixed(2)+' / 100</p></div>';$('academyExamSubmitStatus').insertAdjacentHTML('beforeend','<div id="academyExamReviewAfterSubmit" class="academy-exam-review-wrap"><p class="muted">جارٍ تجهيز تصحيح إجاباتك...</p></div>');await showAcademyExamReview(a.attempt_id,'academyExamReviewAfterSubmit');await loadAcademyExamCatalog();await loadAcademyExamHistory();};form.onsubmit=e=>{e.preventDefault();if(confirm('تسليم نهائي؟ لن تستطيع تعديل الإجابات بعد ذلك.'))submit(false);};const tick=()=>{const n=Math.max(0,Math.ceil((expiry-Date.now())/1000)),el=$('academyExamCountdown');if(el)el.textContent=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');if(n===0)submit(true);};tick();timer=setInterval(tick,1000);}
async function showAcademyExamReview(attemptId,targetId){const box=$(targetId);if(!box)return;box.innerHTML='<p class="muted">جارٍ تحميل التصحيح...</p>';const {data,error}=await db.rpc('get_academy_exam_review',{p_attempt_id:attemptId});if(error){box.innerHTML='<p class="warning">تعذر عرض التصحيح: '+escapeHtml(error.message)+'</p>';return;}const pending=data.status==='pending_review';const autoPercent=Number(data.total_points)>0?(Number(data.auto_points||0)/Number(data.total_points))*100:0;const score=data.final_score!==null?Number(data.final_score).toFixed(2)+' / 100':autoPercent.toFixed(2)+' / 100 درجة آلية مؤقتة';const rows=(data.responses||[]).map((r,i)=>{const type=r.question_type;let correct=r.correct_answer||'—';if(type==='mcq'){const opts=r.options||[];correct=opts[Number(r.correct_answer)]??r.correct_answer??'—';}if(type==='true_false')correct=String(r.correct_answer).toLowerCase()==='true'?'صح':'خطأ';let student=r.student_answer||'لم تتم الإجابة';if(type==='mcq'){const opts=r.options||[];student=r.student_answer!==null&&r.student_answer!==''?(opts[Number(r.student_answer)]??r.student_answer):'لم تتم الإجابة';}if(type==='true_false'&&r.student_answer)student=String(r.student_answer).toLowerCase()==='true'?'صح':'خطأ';const waiting=r.awarded_points===null;const mark=waiting?'بانتظار التصحيح':r.is_correct?'إجابة صحيحة':'إجابة غير صحيحة';return '<article class="academy-exam-review-question"><div class="academy-exam-review-question-head"><b>'+(i+1)+'. '+escapeHtml(r.question_text)+'</b><span class="'+(waiting?'pending':r.is_correct?'correct':'incorrect')+'">'+mark+'</span></div><p><b>إجابتك:</b> '+escapeHtml(String(student))+'</p><p><b>الإجابة النموذجية:</b> '+escapeHtml(String(correct))+'</p><p class="academy-exam-review-points">درجتك في السؤال: '+(waiting?'بانتظار التصحيح':Number(r.awarded_points).toFixed(2)+' / '+Number(r.points).toFixed(2))+'</p>'+(r.explanation?'<p><b>التوضيح:</b> '+escapeHtml(r.explanation)+'</p>':'')+(r.teacher_feedback?'<p><b>ملاحظة الأستاذ:</b> '+escapeHtml(r.teacher_feedback)+'</p>':'')+'</article>';}).join('');box.innerHTML='<div class="academy-exam-review-summary"><span class="eyebrow">EXAM RESULT</span><h3>'+(pending?'تم استلام امتحانك':'نتيجة الامتحان')+'</h3><strong>'+(pending?'الدرجة النهائية قيد المراجعة':score)+'</strong><p>'+(pending?'هذه درجتك الآلية المؤقتة: '+score+'، وستظهر الدرجة النهائية بعد تصحيح الإجابات التحريرية.':'تم تصحيح إجاباتك آلياً، ويمكنك مراجعة كل سؤال أدناه.')+'</p></div>'+rows;}
async function loadAcademyExamHistory(){const box=$('academyExamHistory');if(!box)return;const {data:{user}}=await db.auth.getUser();if(!user){box.innerHTML='<p>سجّل الدخول لعرض النتائج.</p>';return;}const {data,error}=await db.from('academy_exam_attempts').select('id,stage,status,submitted_at,final_score,academy_exams(title)').eq('student_id',user.id).order('started_at',{ascending:false}).limit(50);if(error){box.textContent='تعذر تحميل النتائج: '+error.message;return;}if(!data?.length){box.innerHTML='<p class="muted">لم تؤدِّ أي امتحان بعد.</p>';return;}box.innerHTML=data.map(a=>'<article class="academy-exam-history-row"><div><b>'+escapeHtml(a.academy_exams?.title||'امتحان')+'</b><small>'+escapeHtml(a.stage)+' · '+(a.submitted_at?academyExamDate(a.submitted_at):'محاولة غير مكتملة')+'</small></div><strong>'+(a.status==='pending_review'?'بانتظار التصحيح':a.final_score===null?'—':Number(a.final_score).toFixed(2)+' / 100')+'</strong>'+(a.submitted_at?'<button class="outline" type="button" data-ae-review="'+a.id+'">عرض النتيجة والتصحيح</button>':'')+'</article>').join('');box.querySelectorAll('[data-ae-review]').forEach(b=>b.addEventListener('click',async()=>{const id=b.dataset.aeReview;let panel=box.querySelector('[data-ae-review-panel="'+id+'"]');if(!panel){panel=document.createElement('div');panel.className='academy-exam-review-wrap';panel.dataset.aeReviewPanel=id;b.closest('.academy-exam-history-row').insertAdjacentElement('afterend',panel);}await showAcademyExamReview(id,panel.id||(panel.id='ae-review-'+id));}));}
async function loadAcademyExamGradeArchive(){
 const box=$('academyExamGradeArchive');
 if(!box||!window.__isAcademyAdmin)return;
 box.innerHTML='<p class="muted">جارٍ تحميل سجل الدرجات...</p>';
 const {data,error}=await db.from('academy_exam_grade_archive')
  .select('student_name,stage,exam_title,final_score,submitted_at,archived_at')
  .order('archived_at',{ascending:false});
 if(error){box.innerHTML='<p class="muted">تعذر تحميل سجل الدرجات: '+escapeHtml(error.message)+'</p>';return;}
 if(!data?.length){box.innerHTML='<p class="muted">لا توجد درجات مؤرشفة حالياً.</p>';return;}
 box.innerHTML='<div class="academy-exam-history-list">'+data.map(r=>'<article class="academy-exam-history-row"><div><b>'+escapeHtml(r.student_name)+'</b><small>'+escapeHtml(r.stage)+' · '+escapeHtml(r.exam_title)+'</small><small>تاريخ التسليم: '+(r.submitted_at?academyExamDate(r.submitted_at):'—')+'</small></div><strong>'+Number(r.final_score).toFixed(2)+' / 100</strong></article>').join('')+'</div>';
}

async function loadAdminAcademyExams(){const box=$('academyAdminExamList');if(!box||!window.__isAcademyAdmin)return;box.textContent='جارٍ تحميل الامتحانات...';const {data,error}=await db.from('academy_exams').select('*').order('created_at',{ascending:false});if(error){box.textContent='تعذر تحميل الامتحانات: '+error.message;return;}const sel=$('academyQuestionExam');if(sel)sel.innerHTML='<option value="">اختر الامتحان</option>'+(data||[]).map(e=>'<option value="'+e.id+'">'+escapeHtml(e.title)+' — '+escapeHtml(e.stage)+'</option>').join('');if(!data?.length){box.innerHTML='<p>لم تنشئ امتحانات بعد.</p>';await loadAcademyExamGradeArchive();await loadAcademyEssayReviews();return;}const [q,a]=await Promise.all([db.from('academy_exam_questions').select('id,exam_id'),db.from('academy_exam_attempts').select('id,exam_id')]);box.innerHTML=data.map(e=>'<article class="academy-admin-exam-row"><div class="academy-exam-card-top"><div><small>'+escapeHtml(e.stage)+'</small><h4>'+escapeHtml(e.title)+'</h4></div><span class="academy-exam-state '+(e.is_published?'live':'draft')+'">'+(e.is_published?'منشور':'مسودة')+'</span></div><p>الأسئلة: '+(q.data||[]).filter(x=>x.exam_id===e.id).length+' · المحاولات: '+(a.data||[]).filter(x=>x.exam_id===e.id).length+'</p><p>'+academyExamDate(e.starts_at)+' — '+academyExamDate(e.ends_at)+' · '+e.duration_minutes+' دقيقة</p><div class="academy-exam-admin-actions"><button class="outline" data-ae-toggle="'+e.id+'" data-pub="'+e.is_published+'">'+(e.is_published?'إيقاف النشر':'نشر الامتحان')+'</button><button class="outline" data-ae-preview="'+e.id+'">معاينة الامتحان</button><button class="outline" data-ae-attempts="'+e.id+'">عرض النتائج</button><button class="outline academy-exam-delete" type="button" data-ae-delete="'+e.id+'">حذف الامتحان</button></div></article>').join('');box.querySelectorAll('[data-ae-toggle]').forEach(b=>b.onclick=async()=>{const id=b.dataset.aeToggle,pub=b.dataset.pub!=='true',{count}=await db.from('academy_exam_questions').select('id',{count:'exact',head:true}).eq('exam_id',id);if(pub&&(!count||count<1)){alert('أضف سؤالاً واحداً على الأقل قبل النشر.');return;}const {error}=await db.from('academy_exams').update({is_published:pub,updated_at:new Date().toISOString()}).eq('id',id);if(error)alert(error.message);else{if(pub){const exam=(data||[]).find(x=>x.id===id);if(exam)await window.academySendContentPush?.({type:'academy_exam',id,stage:exam.stage,title:'امتحان إلكتروني جديد: '+exam.title,body:'تم نشر امتحان إلكتروني جديد مخصص لمرحلتك.'});}await loadAdminAcademyExams();}});box.querySelectorAll('[data-ae-questions]').forEach(b=>b.onclick=()=>loadAdminAcademyQuestions(b.dataset.aeQuestions));box.querySelectorAll('[data-ae-preview]').forEach(b=>b.onclick=()=>previewAcademyExam(b.dataset.aePreview));box.querySelectorAll('[data-ae-attempts]').forEach(b=>b.onclick=()=>loadAdminAcademyAttempts(b.dataset.aeAttempts));box.querySelectorAll('[data-ae-delete]').forEach(b=>b.onclick=()=>deleteAcademyExam(b.dataset.aeDelete,b));await loadAcademyExamGradeArchive();await loadAcademyEssayReviews();}


async function deleteAcademyExam(examId, button) {
  if (!window.__isAcademyAdmin) return;
  const originalText = button?.textContent || 'حذف الامتحان';
  if (button) { button.disabled = true; button.textContent = 'جارٍ التحقق...'; }
  try {
    const {data:exam,error:examError}=await db.from('academy_exams')
      .select('id,title').eq('id',examId).maybeSingle();
    if (examError || !exam) {
      alert('تعذر التحقق من الامتحان. حدّث القائمة وحاول مجدداً.');
      return;
    }
    const {count:attemptCount,error:attemptError}=await db.from('academy_exam_attempts')
      .select('id',{count:'exact',head:true}).eq('exam_id',examId);
    if(attemptError){
      alert('تعذر التحقق من محاولات الطلاب؛ لم يتم حذف أي شيء.');
      return;
    }
    const warning=Number(attemptCount||0)>0
      ? ' سيتم حفظ درجات جميع المحاولات المكتملة في سجل مستقل، ثم حذف تفاصيل الامتحان. إذا وجدت محاولة غير مكتملة أو تنتظر التصحيح فسيرفض النظام الحذف.'
      : ' لا توجد محاولات طلاب لهذا الامتحان.';
    const confirmed=confirm('هل تريد حذف امتحان "'+exam.title+'"؟'+warning+' لا يمكن التراجع عن حذف الأسئلة والتفاصيل.');
    if(!confirmed)return;
    if(button){button.textContent='جارٍ حفظ الدرجات والحذف...';}
    const {data,error}=await db.rpc('archive_academy_exam_and_delete',{p_exam_id:examId});
    if(error){
      console.error('Academy exam archive/delete failed:',error);
      alert('لم يتم حذف الامتحان. بقيت بياناته كما هي. السبب: '+error.message);
      return;
    }
    await loadAdminAcademyExams();
    const archived=Number(data?.archived_grades||0);
    alert('تم حذف الامتحان بنجاح، وحُفظت '+archived+' درجة في سجل الدرجات.');
  } catch (error) {
    console.error('Academy exam archive/delete error:',error);
    alert('حدث خطأ؛ لم نؤكد نجاح الحذف. حدّث القائمة وتحقق من سجل الدرجات.');
  } finally {
    if (button?.isConnected) { button.disabled = false; button.textContent = originalText; }
  }
}

async function previewAcademyExam(examId){
 const box=$('academyAdminExamList');if(!box||!window.__isAcademyAdmin)return;
 let panel=box.querySelector('[data-ae-preview-panel]');
 if(!panel){panel=document.createElement('section');panel.className='academy-exam-preview-panel';panel.dataset.aePreviewPanel='true';box.prepend(panel);}
 panel.innerHTML='<p class="muted">جارٍ تحميل معاينة الامتحان...</p>';
 const [{data:exam,error:ee},{data:questions,error:qe}]=await Promise.all([
  db.from('academy_exams').select('title,stage,duration_minutes,starts_at,ends_at').eq('id',examId).maybeSingle(),
  db.from('academy_exam_questions').select('question_text,question_type,options,correct_answer,points,explanation').eq('exam_id',examId).order('sort_order').order('created_at')
 ]);
 if(ee||qe||!exam){panel.innerHTML='<p class="warning">تعذرت معاينة الامتحان: '+escapeHtml(ee?.message||qe?.message||'لم يتم العثور على الامتحان')+'</p>';return;}
 const types={mcq:'اختيار من متعدد',true_false:'صح أو خطأ',short_answer:'إجابة قصيرة',essay:'سؤال مقالي'};
 const rows=(questions||[]).map((q,i)=>{
  let answer='لا توجد إجابة نموذجية محددة';
  if(q.question_type==='mcq'){const opts=Array.isArray(q.options)?q.options:[];answer=opts[Number(q.correct_answer)]??String(q.correct_answer??'—');}
  else if(q.question_type==='true_false')answer=String(q.correct_answer).toLowerCase()==='true'?'صح':'خطأ';
  else if(q.question_type==='short_answer')answer=q.correct_answer||'لا توجد إجابة نموذجية محددة';
  else if(q.question_type==='essay')answer=q.correct_answer||'تحتاج إلى تصحيح يدوي من الإدارة';
  const options=q.question_type==='mcq'?(Array.isArray(q.options)?q.options:[]).map((o,k)=>'<li class="'+(String(k)===String(q.correct_answer)?'is-answer':'')+'"><span>'+(k+1)+'. '+escapeHtml(String(o))+'</span>'+(String(k)===String(q.correct_answer)?'<b>الإجابة الصحيحة</b>':'')+'</li>').join(''):q.question_type==='true_false'?'<li class="'+(String(q.correct_answer).toLowerCase()==='true'?'is-answer':'')+'">صح</li><li class="'+(String(q.correct_answer).toLowerCase()==='false'?'is-answer':'')+'">خطأ</li>':'';
  return '<article class="academy-exam-preview-question"><div class="academy-exam-preview-qhead"><b>'+(i+1)+'. '+escapeHtml(q.question_text)+'</b><span>'+escapeHtml(types[q.question_type]||q.question_type)+' · '+Number(q.points)+' درجة</span></div>'+(options?'<ol class="academy-exam-preview-options">'+options+'</ol>':'')+'<p class="academy-exam-preview-answer"><b>الإجابة النموذجية:</b> '+escapeHtml(String(answer))+'</p>'+(q.explanation?'<p class="academy-exam-preview-explanation"><b>التوضيح:</b> '+escapeHtml(q.explanation)+'</p>':'')+'</article>';
 }).join('');
 panel.innerHTML='<div class="academy-exam-preview-heading"><div><small>معاينة المدير — لا تُنشئ محاولة</small><h3>'+escapeHtml(exam.title)+'</h3><p>'+escapeHtml(exam.stage)+' · '+Number(exam.duration_minutes)+' دقيقة · '+(questions||[]).length+' أسئلة</p></div><button class="outline" type="button" data-ae-preview-close>إغلاق المعاينة</button></div>'+(rows||'<p>لا توجد أسئلة مضافة لهذا الامتحان.</p>');
 panel.querySelector('[data-ae-preview-close]')?.addEventListener('click',()=>panel.remove());
}
async function loadAdminAcademyQuestions(examId){const box=$('academyAdminExamList');const {count:attemptCount}=await db.from('academy_exam_attempts').select('id',{count:'exact',head:true}).eq('exam_id',examId);const locked=Number(attemptCount||0)>0;const {data,error}=await db.from('academy_exam_questions').select('id,question_text,question_type,options,correct_answer,points,explanation').eq('exam_id',examId).order('sort_order').order('created_at');if(error){box.textContent='تعذر تحميل الأسئلة: '+error.message;return;}const types={mcq:'اختيار من متعدد',true_false:'صح أو خطأ',short_answer:'إجابة قصيرة',essay:'سؤال مقالي'};box.innerHTML='<button class="outline" id="academyQuestionsBack">← العودة للامتحانات</button>'+(locked?'<p class="warning">بدأ طالب واحد على الأقل هذا الامتحان؛ تم قفل تعديل الأسئلة لحماية عدالة النتائج.</p>':'')+(data||[]).map((q,i)=>'<article class="academy-admin-exam-row"><b>'+(i+1)+'. '+escapeHtml(q.question_text)+'</b><p>'+types[q.question_type]+' · '+Number(q.points)+' درجات</p><div class="academy-exam-admin-actions"><button class="outline" type="button" data-ae-edit="'+q.id+'" '+(locked?'disabled':'')+'>تعديل السؤال</button><button class="outline" type="button" data-ae-delete="'+q.id+'" '+(locked?'disabled':'')+'>حذف السؤال</button></div></article>').join('')||'<p>لا توجد أسئلة لهذا الامتحان.</p>';$('academyQuestionsBack')?.addEventListener('click',loadAdminAcademyExams);box.querySelectorAll('[data-ae-edit]').forEach(b=>b.onclick=async()=>{const {data:q,error}=await db.from('academy_exam_questions').select('*').eq('id',b.dataset.aeEdit).single();if(error){alert(error.message);return;}academyEditingQuestionId=q.id;$('academyQuestionExam').value=examId;$('academyQuestionType').value=q.question_type;$('academyQuestionType').dispatchEvent(new Event('change'));$('academyQuestionText').value=q.question_text;$('academyQuestionOptions').value=(q.options||[]).join('\n');$('academyQuestionAnswer').value=q.correct_answer||'';$('academyQuestionPoints').value=q.points;$('academyQuestionExplanation').value=q.explanation||'';$('academyQuestionSave').textContent='حفظ تعديل السؤال';$('academyQuestionCancelEdit')?.classList.remove('hidden');$('academyQuestionStatus').textContent='أنت تعدّل سؤالاً موجوداً.';document.getElementById('academyQuestionText').scrollIntoView({behavior:'smooth',block:'center'});});box.querySelectorAll('[data-ae-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('حذف هذا السؤال؟ إذا كان له إجابات مسجلة فلن يسمح النظام بحذفه.'))return;const {error}=await db.from('academy_exam_questions').delete().eq('id',b.dataset.aeDelete);if(error){alert('تعذر حذف السؤال: '+error.message);return;}await loadAdminAcademyQuestions(examId);await loadAdminAcademyExams();});}
let academyEditingQuestionId=null;
async function loadAdminAcademyAttempts(id){const box=$('academyAdminExamList'),{data,error}=await db.from('academy_exam_attempts').select('id,student_name,stage,status,submitted_at,final_score').eq('exam_id',id).order('submitted_at',{ascending:false});if(error){box.textContent=error.message;return;}box.innerHTML='<button class="outline" id="academyAttemptsBack">← العودة للامتحانات</button>'+((data||[]).map(a=>'<article class="academy-exam-history-row"><div><b>'+escapeHtml(a.student_name)+'</b><small>'+escapeHtml(a.stage)+' · '+(a.submitted_at?academyExamDate(a.submitted_at):'لم يسلّم')+'</small></div><strong>'+(a.status==='pending_review'?'بانتظار التصحيح':a.final_score===null?'—':Number(a.final_score).toFixed(2)+' / 100')+'</strong></article>').join('')||'<p>لا توجد محاولات بعد.</p>');$('academyAttemptsBack')?.addEventListener('click',loadAdminAcademyExams);}
async function loadAcademyEssayReviews(){const box=$('academyEssayReviewList');if(!box||!window.__isAcademyAdmin)return;const {data,error}=await db.from('academy_exam_responses').select('id,attempt_id,answer_text,academy_exam_questions(question_text,points,question_type),academy_exam_attempts(student_name,stage,academy_exams(title))').is('awarded_points',null);if(error){box.textContent='تعذر تحميل الإجابات: '+error.message;return;}const rows=(data||[]).filter(r=>r.academy_exam_questions?.question_type==='essay');if(!rows.length){box.innerHTML='<p class="muted">لا توجد إجابات مقالية بانتظار التصحيح.</p>';return;}box.innerHTML=rows.map(r=>'<article class="academy-essay-review"><small>'+escapeHtml(r.academy_exam_attempts?.academy_exams?.title||'امتحان')+' · '+escapeHtml(r.academy_exam_attempts?.stage||'')+'</small><h4>'+escapeHtml(r.academy_exam_attempts?.student_name||'طالب')+'</h4><b>'+escapeHtml(r.academy_exam_questions?.question_text||'السؤال')+'</b><div class="academy-essay-answer">'+(r.answer_text?escapeHtml(r.answer_text):'<i>لم يكتب إجابة.</i>')+'</div><label>الدرجة (من '+r.academy_exam_questions.points+')</label><input type="number" min="0" max="'+r.academy_exam_questions.points+'" step="0.25" value="0" id="aeGrade_'+r.id+'"><label>ملاحظات للطالب</label><textarea rows="2" id="aeFeedback_'+r.id+'"></textarea><button class="gold" data-ae-grade="'+r.id+'" data-attempt="'+r.attempt_id+'">اعتماد التصحيح</button></article>').join('');box.querySelectorAll('[data-ae-grade]').forEach(b=>b.onclick=async()=>{const id=b.dataset.aeGrade,pts=Number($('aeGrade_'+id).value),feedback=$('aeFeedback_'+id).value.trim(),row=rows.find(x=>x.id===id),max=Number(row.academy_exam_questions.points);if(!Number.isFinite(pts)||pts<0||pts>max){alert('تحقق من الدرجة.');return;}b.disabled=true;const {data,error}=await db.rpc('grade_academy_exam_essay',{p_response_id:id,p_points:pts,p_feedback:feedback});if(error){b.disabled=false;alert('تعذر اعتماد الدرجة: '+error.message);return;}alert(data?.status==='reviewed'?'تم اعتماد الدرجة النهائية للطالب.':'تم حفظ الدرجة، وما زالت هناك إجابات مقالية أخرى بانتظار التصحيح.');await loadAcademyEssayReviews();});}
function setupAcademyExams(){$('academyQuestionCancelEdit')?.addEventListener('click',()=>{academyEditingQuestionId=null;$('academyQuestionSave').textContent='إضافة السؤال';$('academyQuestionCancelEdit').classList.add('hidden');$('academyQuestionText').value='';$('academyQuestionOptions').value='';$('academyQuestionAnswer').value='';$('academyQuestionExplanation').value='';$('academyQuestionStatus').textContent='تم إلغاء التعديل.';});$('academyExamRefresh')?.addEventListener('click',loadAcademyExamCatalog);$('academyExamHistoryRefresh')?.addEventListener('click',loadAcademyExamHistory);$('academyAdminExamRefresh')?.addEventListener('click',loadAdminAcademyExams);$('academyExamCreate')?.addEventListener('click',async()=>{const st=$('academyExamAdminStatus'),title=$('academyExamTitle').value.trim(),start=$('academyExamStart').value,end=$('academyExamEnd').value,dur=Number($('academyExamDuration').value);if(!window.__isAcademyAdmin)return;if(!title||!start||!end||new Date(end)<=new Date(start)||!Number.isInteger(dur)||dur<1||dur>240){st.textContent='أدخل العنوان وموعدي البداية والإغلاق ومدة صحيحة.';return;}const u=await db.auth.getUser(),{data,error}=await db.from('academy_exams').insert({title,stage:$('academyExamStage').value,description:$('academyExamDescription').value.trim(),instructions:$('academyExamInstructions').value.trim(),starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),duration_minutes:dur,created_by:u.data.user?.id}).select('id').single();if(error){st.textContent='تعذر إنشاء الامتحان: '+error.message;return;}st.textContent='تم إنشاء المسودة. أضف الأسئلة ثم انشرها.';await loadAdminAcademyExams();if($('academyQuestionExam'))$('academyQuestionExam').value=data.id;$('academyExamTitle').value='';$('academyExamDescription').value='';$('academyExamInstructions').value='';});$('academyQuestionType')?.addEventListener('change',()=>{const t=$('academyQuestionType').value;$('academyQuestionOptionsWrap').classList.toggle('hidden',!['mcq','true_false'].includes(t));$('academyQuestionAnswerWrap').classList.toggle('hidden',t==='essay');$('academyQuestionOptions').value=t==='true_false'?'صح\nخطأ':'';$('academyQuestionAnswer').value=t==='true_false'?'true':'';$('academyQuestionAnswer').placeholder=t==='mcq'?'رقم الاختيار الصحيح بدءاً من 0':t==='true_false'?'true أو false':'الإجابة النموذجية';});$('academyQuestionSave')?.addEventListener('click',async()=>{const st=$('academyQuestionStatus'),exam=$('academyQuestionExam').value,type=$('academyQuestionType').value,text=$('academyQuestionText').value.trim(),pts=Number($('academyQuestionPoints').value);if(!window.__isAcademyAdmin)return;if(!exam||!text||!Number.isFinite(pts)||pts<=0||pts>100){st.textContent='اختر امتحاناً واكتب السؤال ودرجة صحيحة.';return;}let options=[],correct=null;if(type==='mcq'){options=$('academyQuestionOptions').value.split('\n').map(x=>x.trim()).filter(Boolean);if(options.length<2||options.length>8){st.textContent='أدخل من خيارين إلى ثمانية خيارات.';return;}correct=$('academyQuestionAnswer').value.trim();if(!/^\d+$/.test(correct)||Number(correct)>=options.length){st.textContent='اكتب رقم الاختيار الصحيح بدءاً من 0.';return;}}if(type==='true_false'){options=['صح','خطأ'];correct=$('academyQuestionAnswer').value.trim().toLowerCase();if(!['true','false'].includes(correct)){st.textContent='حدد true أو false.';return;}}if(type==='short_answer'){correct=$('academyQuestionAnswer').value.trim();if(!correct){st.textContent='أدخل الإجابة النموذجية.';return;}}const {count:existingAttempts}=await db.from('academy_exam_attempts').select('id',{count:'exact',head:true}).eq('exam_id',exam);if(Number(existingAttempts||0)>0){st.textContent='لا يمكن إضافة أو تعديل أسئلة بعد بدء أول محاولة امتحان؛ أنشئ نسخة جديدة إذا احتجت التغيير.';return;}const payload={exam_id:exam,question_text:text,question_type:type,options,correct_answer:correct,points:pts,explanation:$('academyQuestionExplanation').value.trim()||null};const result=academyEditingQuestionId?await db.from('academy_exam_questions').update(payload).eq('id',academyEditingQuestionId):await db.from('academy_exam_questions').insert(payload);if(result.error){st.textContent='تعذر حفظ السؤال: '+result.error.message;return;}academyEditingQuestionId=null;st.textContent='تم حفظ السؤال بنجاح.';$('academyQuestionSave').textContent='إضافة السؤال';$('academyQuestionCancelEdit')?.classList.add('hidden');$('academyQuestionText').value='';$('academyQuestionAnswer').value='';$('academyQuestionExplanation').value='';$('academyQuestionOptions').value='';await loadAdminAcademyExams();});}
setupAcademyExams();

// Add the academy to the phone home screen (PWA)
(function setupAcademyInstall(){
  const button=document.getElementById('installAcademyButton');
  const help=document.getElementById('installHelp');
  const steps=document.getElementById('installHelpSteps');
  const close=document.getElementById('closeInstallHelp');
  const done=document.getElementById('installHelpDone');
  if(!button||!help||!steps)return;
  let installPrompt=null;
  const isIOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const isStandalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const hideButton=()=>{button.classList.add('hidden');};
  if(isStandalone){hideButton();return;}
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    installPrompt=event;
    button.classList.remove('hidden');
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;hideButton();});
  button.addEventListener('click',async()=>{
    if(installPrompt){
      const promptEvent=installPrompt;
      installPrompt=null;
      await promptEvent.prompt();
      const choice=await promptEvent.userChoice;
      if(choice&&choice.outcome==='accepted')hideButton();
      return;
    }
    steps.innerHTML=isIOS
      ? '<li>افتح رابط المنصة في متصفح <b>Safari</b>.</li><li>اضغط زر <b>المشاركة</b> أسفل الشاشة.</li><li>اختر <b>إضافة إلى الشاشة الرئيسية</b>.</li><li>اضغط <b>إضافة</b> للتأكيد.</li>'
      : '<li>افتح المنصة في متصفح <b>Google Chrome</b>.</li><li>اضغط قائمة النقاط الثلاث أعلى المتصفح.</li><li>اختر <b>إضافة إلى الشاشة الرئيسية</b> أو <b>تثبيت التطبيق</b> إذا ظهر الخيار.</li><li>اتبع التعليمات لإضافة الأيقونة إلى هاتفك.</li>';
    help.classList.remove('hidden');
  });
  const closeHelp=()=>help.classList.add('hidden');
  close?.addEventListener('click',closeHelp);
  done?.addEventListener('click',closeHelp);
  help.addEventListener('click',event=>{if(event.target===help)closeHelp();});
  button.classList.remove('hidden');
})();

(async function init(){renderStaticCourses();await loadCourses();await loadResources();const wantsAdminLogin=new URLSearchParams(window.location.search).get('admin')==='1';const ok=await currentAdmin();window.__isAcademyAdmin=ok;if(ok)localStorage.setItem(ADMIN_DEVICE_KEY,'1');syncAdminEntry();if(ok){go('admin');showAdminSection('home');await loadAdminData();await loadAcademyNotifications()}else{await enforceStudentApproval();const {data:{user}}=await db.auth.getUser();if(user){const {data:profile}=await db.from('profiles').select('role,full_name,approval_status,must_change_password').eq('id',user.id).maybeSingle();if(profile?.role==='student'&&profile.must_change_password){window.__mustChangeTempPassword=true;setStudentUI(false);$('studentResetBox').classList.remove('hidden');$('studentStatus').textContent='يجب تغيير كلمة المرور المؤقتة.';go('account')}else if(profile?.role==='student'&&profile.approval_status==='approved'){window.__academyStudentSession=true;setStudentUI(true);$('studentStatus').textContent='أهلاً بعودتك '+(profile.full_name||'');await loadAcademyNotifications()}else{setStudentUI(false)}}else{setStudentUI(false)}go(wantsAdminLogin?'adminLogin':(window.__mustChangeTempPassword?'account':(window.__academyStudentSession?'account':'home')))}
  await loadExamCenter();if('serviceWorker'in navigator)window.addEventListener('load',()=>{
    let updateNotice=null, waitingWorker=null, registration=null, refreshing=false;
    const showUpdateNotice=(worker)=>{
      waitingWorker=worker||registration?.waiting||null;
      if(!waitingWorker)return;
      if(updateNotice)return;
      updateNotice=document.createElement('div');
      updateNotice.className='academy-update-notice';
      updateNotice.setAttribute('role','status');
      updateNotice.setAttribute('aria-live','polite');
      updateNotice.innerHTML='<span><b>يتوفر تحديث جديد للأكاديمية</b><small>التطبيق يعمل بالإصدار الحالي. اضغط لتثبيت التحديث.</small></span><button type="button">تحديث الآن</button>';
      document.body.appendChild(updateNotice);
      updateNotice.querySelector('button').addEventListener('click',()=>{
        if(refreshing||!waitingWorker)return;
        refreshing=true;
        updateNotice.querySelector('small').textContent='جارٍ تثبيت التحديث...';
        waitingWorker.postMessage({type:'SKIP_WAITING'});
      });
    };
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(refreshing)window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
      registration=reg;
      reg.update().catch(()=>{});
      document.addEventListener('visibilitychange',()=>{
        if(document.visibilityState==='visible')reg.update().catch(()=>{});
      });
      window.addEventListener('focus',()=>reg.update().catch(()=>{}));
      setInterval(()=>reg.update().catch(()=>{}),5*60*1000);
      if(reg.waiting&&navigator.serviceWorker.controller)showUpdateNotice(reg.waiting);
      reg.addEventListener('updatefound',()=>{
        const installing=reg.installing;
        if(!installing)return;
        installing.addEventListener('statechange',()=>{
          if(installing.state==='installed'&&navigator.serviceWorker.controller){
            showUpdateNotice(reg.waiting||installing);
          }
        });
      });
    }).catch(()=>{});
  });})();


// Student-first entry: preserve the existing Supabase session and route by verified role.
(async function initializeAcademyEntry() {
  if (window.location.hash.includes('type=recovery')) return;
  try {
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    if (sessionError) throw sessionError;
    const session = sessionData?.session;
    if (!session?.user?.id) {
      go('account');
      return;
    }
    const { data: profile, error: profileError } = await db.from('profiles')
      .select('role,approval_status,must_change_password')
      .eq('id', session.user.id).maybeSingle();
    if (profileError || !profile) {
      await db.auth.signOut({ scope: 'local' });
      go('account');
      return;
    }
    if (profile.role === 'admin' && await currentAdmin()) {
      window.__isAcademyAdmin = true;
      syncAdminEntry();
      go('admin');
      showAdminSection('home');
      await loadAdminData();
      return;
    }
    if (profile.role === 'student' && profile.approval_status === 'approved' && !profile.must_change_password) {
      window.__mustChangeTempPassword = false;
      setStudentUI(true);
      await loadAcademyNotifications();
      return;
    }
    if (profile.role === 'student' && profile.must_change_password) {
      window.__mustChangeTempPassword = true;
      $('studentResetBox')?.classList.remove('hidden');
      $('studentStatus').textContent = 'يجب تغيير كلمة المرور المؤقتة قبل استخدام المنصة.';
    } else if (profile.role === 'student' && profile.approval_status !== 'approved') {
      $('studentStatus').textContent = profile.approval_status === 'rejected'
        ? 'تم رفض طلب حسابك. يرجى التواصل مع الإدارة.'
        : 'حسابك بانتظار موافقة الإدارة.';
    }
    go('account');
  } catch (error) {
    console.error('academy entry initialization failed', error);
    go('account');
  }
})();
