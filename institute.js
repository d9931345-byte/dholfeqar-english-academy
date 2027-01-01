(() => {
  const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
  const message = document.getElementById('accessMessage');
  const app = document.getElementById('instituteApp');
  const gate = document.getElementById('accessCheck');
  let db = null;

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
      const subjects = Array.isArray(row.subject_choices) ? row.subject_choices.map(x => escapeHtml(x.subject)).join('، ') : '';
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

  async function init() {
    if (!window.supabase?.createClient) { deny('تعذر تحميل خدمة التحقق. أعد تحميل الصفحة.'); return; }
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data, error } = await db.auth.getSession();
    if (error || !data?.session?.user?.id) { deny('هذه لوحة إدارة خاصة. سجّل الدخول بحساب المنصة أولاً.'); return; }
    const { data: isManager, error: roleError } = await db.rpc('is_institute_admin');
    if (roleError) {
      console.error('Institute manager authorization check failed', roleError);
      deny('تم تسجيل الدخول، لكن تعذر التحقق من صلاحية مدير المعهد.'); return;
    }
    if (isManager !== true) { deny('حسابك لا يملك صلاحية مدير المعهد.'); return; }
    allow();
    await loadApplications();
  }

  document.querySelectorAll('[data-panel], [data-open-panel]').forEach(button => {
    button.addEventListener('click', () => {
      const panel = button.dataset.panel || button.dataset.openPanel;
      document.querySelectorAll('.manager-panel').forEach(item => item.classList.toggle('hidden', item.id !== 'panel-' + panel));
      document.querySelectorAll('.manager-nav-item').forEach(item => item.classList.toggle('active', item.dataset.panel === panel));
      if (panel === 'applications') loadApplications();
    });
  });
  init().catch(error => { console.error('Institute access initialization failed', error); deny('تعذر التحقق من صلاحية الدخول حالياً.'); });
})();
