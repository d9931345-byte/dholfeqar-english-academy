(() => {
  const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
  const message = document.getElementById('accessMessage');
  const app = document.getElementById('instituteApp');
  const gate = document.getElementById('accessCheck');
  let db = null;
  const loginForm = document.getElementById('managerLoginForm');
  const loginStatus = document.getElementById('managerLoginStatus');
  const loginButton = document.getElementById('managerLoginButton');

  function deny(text) {
    message.textContent = text; gate.classList.remove('hidden');
    app.classList.add('hidden'); app.setAttribute('aria-hidden', 'true');
  }
  function allow() {
    gate.classList.add('hidden'); app.classList.remove('hidden');
    app.setAttribute('aria-hidden', 'false');
  }
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  async function loadApplications() {
    const target = document.getElementById('instituteApplicationsList');
    if (!target || !db) return;
    target.innerHTML = '<b>جارٍ تحميل الطلبات...</b>';
    const { data, error } = await db.from('institute_applications')
      .select('id,student_name,school_name,stage,gender,branch,student_phone,home_address,guardian_name,guardian_phone,subject_choices,status,created_at')
      .order('created_at', { ascending: false }).limit(100);
    if (error) {
      console.error('Institute applications load failed', error);
      target.innerHTML = '<b>تعذر تحميل الطلبات</b><p>تأكد من تطبيق ترحيل قاعدة بيانات التسجيل.</p>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<b>لا توجد طلبات تسجيل حتى الآن</b><p>ستظهر هنا الطلبات الجديدة بعد إرسالها من الاستمارة.</p>';
      return;
    }
    target.className = 'manager-applications-list';
    target.innerHTML = data.map(row => {
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      const subjects = Array.isArray(row.subject_choices) ? row.subject_choices.map(x => escapeHtml(x.subject) + (Array.isArray(x.preferred_teachers) && x.preferred_teachers.length ? ' — ' + x.preferred_teachers.map(t => escapeHtml(t.name)).join('، ') : '')).join(' | ') : '';
      const status = row.status === 'pending' ? 'بانتظار المراجعة' : row.status === 'approved' ? 'مقبول' : 'مرفوض';
      const actions = row.status === 'pending' ? `
        <div class="application-review-actions">
          <button type="button" data-review="approved" data-id="${escapeHtml(row.id)}">قبول الطلب</button>
          <button type="button" data-review="rejected" data-id="${escapeHtml(row.id)}">رفض الطلب</button>
        </div>` : '';
      return `<article class="manager-application-card">
        <div class="manager-panel-heading"><div><h3>${escapeHtml(row.student_name)}</h3><p>${stage} · ${gender} · ${row.branch === 'scientific' ? 'علمي' : row.branch === 'literary' ? 'أدبي' : ''}</p></div><span class="manager-tag">${status}</span></div>
        <p><b>المدرسة:</b> ${escapeHtml(row.school_name)} · <b>هاتف الطالب:</b> ${escapeHtml(row.student_phone)}</p>
        <p><b>العنوان:</b> ${escapeHtml(row.home_address)}</p>
        <p><b>ولي الأمر:</b> ${escapeHtml(row.guardian_name)} · ${escapeHtml(row.guardian_phone)}</p>
        <p><b>المواد:</b> ${subjects}</p>
        <small>${new Date(row.created_at).toLocaleString('ar-IQ')}</small>${actions}
      </article>`;
    }).join('');
    target.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', async () => {
      const nextStatus = button.dataset.review;
      const id = button.dataset.id;
      if (!confirm(nextStatus === 'approved' ? 'تأكيد قبول طلب التسجيل؟' : 'تأكيد رفض طلب التسجيل؟')) return;
      button.disabled = true;
      const { error: updateError } = await db.from('institute_applications').update({
        status: nextStatus, reviewed_by: (await db.auth.getUser()).data.user.id,
        reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }).eq('id', id);
      if (updateError) {
        console.error('Application review failed', updateError);
        alert('تعذر تحديث حالة الطلب. تأكد من تطبيق ترحيل قاعدة البيانات.');
        button.disabled = false;
        return;
      }
      await loadApplications();
    }));
  }

  const TEACHERS_STORAGE_KEY = 'geel_al mustaqbal_teacher_preview_v1'.replaceAll(' ', '');
  const allowedSubjects = ['اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء','اللغة العربية','التربية الإسلامية'];

  function readPreviewTeachers() {
    try {
      const value = JSON.parse(localStorage.getItem(TEACHERS_STORAGE_KEY) || '[]');
      return Array.isArray(value) ? value : [];
    } catch { return []; }
  }
  function savePreviewTeachers(rows) {
    localStorage.setItem(TEACHERS_STORAGE_KEY, JSON.stringify(rows));
  }

  async function loadTeachers() {
    const target = document.getElementById('teacherDirectoryList');
    if (!target) return;
    const data = readPreviewTeachers().sort((a,b) => a.subject.localeCompare(b.subject, 'ar') || a.full_name.localeCompare(b.full_name, 'ar'));
    if (!data.length) {
      target.innerHTML = '<div class="manager-empty"><b>لم تتم إضافة مدرسين بعد</b><p>أضف أول مدرس من النموذج أعلاه، وستظهر المواد وأسماء مدرسيها هنا.</p></div>';
      return;
    }
    target.innerHTML = data.map(t => `<article class="manager-application-card">
      <div class="manager-panel-heading"><div><h3>${escapeHtml(t.subject)}</h3><p>${escapeHtml(t.full_name)}</p></div><span class="manager-tag">${t.is_active ? 'نشط' : 'متوقف'}</span></div>
      <div class="application-review-actions">
        <button type="button" data-edit-teacher="${escapeHtml(t.id)}">تعديل</button>
        <button type="button" data-toggle-teacher="${escapeHtml(t.id)}">${t.is_active ? 'إيقاف مؤقت' : 'إعادة تفعيل'}</button>
        <button type="button" data-delete-teacher="${escapeHtml(t.id)}">حذف</button>
      </div>
    </article>`).join('');

    target.querySelectorAll('[data-edit-teacher]').forEach(button => button.addEventListener('click', () => {
      const rows = readPreviewTeachers();
      const teacher = rows.find(x => x.id === button.dataset.editTeacher);
      if (!teacher) return;
      const name = prompt('اسم المدرس:', teacher.full_name);
      if (name === null) return;
      const subject = prompt('المادة:\n' + allowedSubjects.join('، '), teacher.subject);
      if (subject === null) return;
      if (!name.trim() || !allowedSubjects.includes(subject.trim())) { alert('تحقق من الاسم واختر مادة من القائمة المعتمدة.'); return; }
      teacher.full_name = name.trim();
      teacher.subject = subject.trim();
      savePreviewTeachers(rows);
      loadTeachers();
    }));
    target.querySelectorAll('[data-toggle-teacher]').forEach(button => button.addEventListener('click', () => {
      const rows = readPreviewTeachers();
      const teacher = rows.find(x => x.id === button.dataset.toggleTeacher);
      if (!teacher) return;
      teacher.is_active = !teacher.is_active;
      savePreviewTeachers(rows);
      loadTeachers();
    }));
    target.querySelectorAll('[data-delete-teacher]').forEach(button => button.addEventListener('click', () => {
      if (!confirm('حذف هذا المدرس من قائمة المعاينة؟')) return;
      savePreviewTeachers(readPreviewTeachers().filter(x => x.id !== button.dataset.deleteTeacher));
      loadTeachers();
    }));
  }

  document.getElementById('teacherEditor')?.addEventListener('submit', event => {
    event.preventDefault();
    const name = document.getElementById('teacherName').value.trim();
    const subject = document.getElementById('teacherSubject').value;
    if (!name || !allowedSubjects.includes(subject)) return;
    const rows = readPreviewTeachers();
    if (rows.some(x => x.full_name.toLocaleLowerCase() === name.toLocaleLowerCase() && x.subject === subject)) {
      alert('هذا المدرس مضاف مسبقاً لهذه المادة.');
      return;
    }
    rows.push({ id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), full_name: name, subject, is_active: true });
    try {
      savePreviewTeachers(rows);
    } catch {
      alert('تعذر حفظ بيانات المعاينة على هذا الجهاز.');
      return;
    }
    event.target.reset();
    loadTeachers();
  });

  async function init() {
    if (!window.supabase?.createClient) { deny('تعذر تحميل خدمة التحقق. أعد تحميل الصفحة.'); return; }
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data, error } = await db.auth.getSession();
    if (error) { deny('تعذر قراءة جلسة الدخول. أعد تحميل الصفحة.'); return; }
    if (!data?.session?.user?.id) {
      deny('سجّل الدخول بحساب المنصة الذي مُنح صلاحية مدير المعهد.');
      loginForm?.classList.remove('hidden');
      return;
    }
    const { data: isManager, error: roleError } = await db.rpc('is_institute_admin');
    if (roleError) {
      console.error('Institute manager authorization check failed', roleError);
      deny('تم تسجيل الدخول، لكن تعذر التحقق من صلاحية مدير المعهد.'); return;
    }
    if (isManager !== true) { deny('حسابك لا يملك صلاحية مدير المعهد.'); return; }
    allow();
    await loadApplications();
    await loadTeachers();
  }

  document.querySelectorAll('[data-panel], [data-open-panel]').forEach(button => {
    button.addEventListener('click', () => {
      const panel = button.dataset.panel || button.dataset.openPanel;
      document.querySelectorAll('.manager-panel').forEach(item => item.classList.toggle('hidden', item.id !== 'panel-' + panel));
      document.querySelectorAll('.manager-nav-item').forEach(item => item.classList.toggle('active', item.dataset.panel === panel));
      if (panel === 'applications') loadApplications();
      if (panel === 'teachers') loadTeachers();
    });
  });
  loginForm?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const email = document.getElementById('managerLoginEmail').value.trim();
    const password = document.getElementById('managerLoginPassword').value;
    loginStatus.textContent = 'جارٍ تسجيل الدخول والتحقق من صلاحية المدير...';
    loginButton.disabled = true;
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) {
      loginStatus.textContent = 'تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.';
      loginButton.disabled = false;
      return;
    }
    const { data: isManager, error: roleError } = await db.rpc('is_institute_admin');
    if (roleError || isManager !== true) {
      await db.auth.signOut({ scope: 'local' });
      loginStatus.textContent = roleError
        ? 'تم الدخول لكن تعذر التحقق من صلاحية مدير المعهد.'
        : 'هذا الحساب لا يملك صلاحية مدير المعهد.';
      loginButton.disabled = false;
      return;
    }
    loginForm.classList.add('hidden');
    loginButton.disabled = false;
    loginStatus.textContent = '';
    allow();
    await loadApplications();
    await loadTeachers();
  });

  init().catch(error => { console.error('Institute access initialization failed', error); deny('تعذر التحقق من صلاحية الدخول حالياً.'); });
})();
