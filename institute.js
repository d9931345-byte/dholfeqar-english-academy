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
      .select('id,student_name,school_name,stage,gender,branch,student_phone,home_address,guardian_name,guardian_phone,subject_choices,status,manager_note,created_at')
      .order('created_at', { ascending: false }).limit(300);
    if (error) {
      console.error('Institute applications load failed', error);
      target.innerHTML = '<b>تعذر تحميل الطلبات</b><p>تحقق من الاتصال والصلاحيات.</p>';
      return;
    }
    const search = (document.getElementById('applicationSearch')?.value || '').trim().toLocaleLowerCase();
    const statusFilter = document.getElementById('applicationStatus')?.value || 'all';
    const filtered = (data || []).filter(row =>
      (statusFilter === 'all' || row.status === statusFilter) &&
      (!search || [row.student_name,row.student_phone,row.school_name].some(v => String(v || '').toLocaleLowerCase().includes(search)))
    );
    if (!filtered.length) {
      target.innerHTML = '<b>لا توجد طلبات مطابقة</b><p>جرّب تغيير البحث أو الحالة.</p>';
      return;
    }
    target.className = 'manager-applications-list';
    target.innerHTML = filtered.map(row => {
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
        ${row.manager_note ? `<p><b>ملاحظة الإدارة:</b> ${escapeHtml(row.manager_note)}</p>` : ''}
        <small>${new Date(row.created_at).toLocaleString('ar-IQ')}</small>${actions}
      </article>`;
    }).join('');
    target.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', async () => {
      const nextStatus = button.dataset.review;
      const id = button.dataset.id;
      const note = nextStatus === 'rejected' ? (prompt('سبب الرفض (اختياري):') || '').trim() : '';
      if (!confirm(nextStatus === 'approved' ? 'تأكيد قبول طلب التسجيل؟' : 'تأكيد رفض طلب التسجيل؟')) return;
      button.disabled = true;
      let reviewError = null;
      if (nextStatus === 'approved') {
        // Approval must create the institute membership transactionally.
        // This RPC is intentionally paired with the review-only SQL workflow.
        const { error } = await db.rpc('institute_approve_application', {
          p_application_id: id,
          p_manager_note: null
        });
        reviewError = error;
      } else {
        const { data: authData, error: userError } = await db.auth.getUser();
        if (userError || !authData?.user?.id) {
          reviewError = userError || new Error('No authenticated manager session');
        } else {
          const { error } = await db.from('institute_applications').update({
            status: 'rejected', manager_note: note || null,
            reviewed_by: authData.user.id,
            reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString()
          }).eq('id', id).eq('status', 'pending');
          reviewError = error;
        }
      }
      if (reviewError) {
        console.error('Application review failed', reviewError);
        alert(nextStatus === 'approved'
          ? 'تعذر قبول الطلب وإنشاء عضوية المعهد. تأكد من تجهيز إجراء الموافقة في قاعدة البيانات.'
          : 'تعذر رفض الطلب. حاول مرة أخرى.');
        button.disabled = false;
        return;
      }
      await loadApplications();
      await loadManagerMetrics();
      await loadStudents();
    }));
  }

  async function loadStudents() {
    const target = document.getElementById('instituteStudentsList');
    const allocationTarget = document.getElementById('studentAllocationList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty"><b>جارٍ تحميل الطلبات المقبولة...</b></div>';
    const result = await db.from('institute_applications').select('id,student_name,school_name,stage,gender,branch,student_phone,home_address,guardian_name,guardian_phone,subject_choices,created_at,reviewed_at').eq('status','approved').order('reviewed_at',{ascending:false}).limit(300);
    if (result.error) {
      console.error(result.error);
      target.innerHTML = '<div class="manager-empty"><b>تعذر تحميل القائمة</b></div>';
      if (allocationTarget) allocationTarget.innerHTML = '<div class="manager-empty"><b>تعذر تحميل بيانات التوزيع.</b></div>';
      return;
    }
    const search = (document.getElementById('studentSearch')?.value || '').trim().toLocaleLowerCase();
    const stageFilter = document.getElementById('studentStage')?.value || 'all';
    const filtered = (result.data || []).filter(row => (stageFilter === 'all' || row.stage === stageFilter) && (!search || [row.student_name,row.student_phone,row.school_name].some(v => String(v || '').toLocaleLowerCase().includes(search))));
    if (!filtered.length) {
      target.innerHTML = '<div class="manager-empty"><b>لا توجد طلبات مقبولة مطابقة</b></div>';
      if (allocationTarget) allocationTarget.innerHTML = '';
      return;
    }
    target.innerHTML = filtered.map(row => {
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      const subjects = Array.isArray(row.subject_choices) ? row.subject_choices.map(x => escapeHtml(x.subject)).join('، ') : '—';
      return '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>' + escapeHtml(row.student_name) + '</h3><p>' + stage + ' · ' + gender + '</p></div><span class="manager-tag">مقبول</span></div><p><b>المدرسة:</b> ' + escapeHtml(row.school_name) + ' · <b>الهاتف:</b> ' + escapeHtml(row.student_phone) + '</p><p><b>المواد المطلوبة:</b> ' + subjects + '</p></article>';
    }).join('');
    if (!allocationTarget) return;
    const ids = filtered.map(row => row.id);
    const mr = await db.from('institute_memberships').select('id,application_id,academic_year,status').in('application_id',ids);
    if (mr.error) {
      console.error(mr.error);
      allocationTarget.innerHTML = '<div class="manager-empty"><b>جداول العضويات والتنظيم الأكاديمي غير مفعّلة بعد.</b><p>لم يتم إجراء أي توزيع.</p></div>';
      return;
    }
    const membershipMap = new Map((mr.data || []).map(m => [m.application_id,m]));
    const ready = filtered.filter(row => membershipMap.has(row.id));
    if (!ready.length) {
      allocationTarget.innerHTML = '<div class="manager-empty"><b>لا توجد عضويات جاهزة للتوزيع</b><p>تظهر خيارات التوزيع بعد إنشاء عضوية المعهد للطالب المقبول.</p></div>';
      return;
    }
    const [cl, tr, su] = await Promise.all([
      db.from('institute_classes').select('id,academic_year,stage,gender,class_name,capacity,status'),
      db.from('institute_teachers').select('id,full_name,subject,is_active').order('full_name'),
      db.from('institute_subjects').select('id,subject_name,stage,is_active').eq('is_active',true)
    ]);
    if (cl.error || tr.error || su.error) {
      allocationTarget.innerHTML = '<div class="manager-empty"><b>بيانات الشعب أو المدرسين أو المواد غير متاحة.</b><p>لم يتم حفظ أي توزيع.</p></div>';
      return;
    }
    const existing = await Promise.all(ready.map(async row => {
      const m = membershipMap.get(row.id);
      const [ca, sa, ch, sh] = await Promise.all([
        db.from('institute_class_assignments').select('class_id').eq('membership_id',m.id).is('valid_to',null).limit(1),
        db.from('institute_student_subjects').select('subject_id,teacher_id').eq('membership_id',m.id).is('valid_to',null).eq('status','active'),
        db.from('institute_class_assignments').select('class_id,valid_from,valid_to').eq('membership_id',m.id).order('valid_from',{ascending:false}),
        db.from('institute_student_subjects').select('subject_id,teacher_id,valid_from,valid_to,status').eq('membership_id',m.id).order('valid_from',{ascending:false})
      ]);
      return [row.id,{classId:ca.data?.[0]?.class_id || '',subjectRows:sa.data || [],classHistory:ch.data || [],subjectHistory:sh.data || [],historyError:!!(ch.error || sh.error),currentError:!!(ca.error || sa.error)}];
    }));
    const currentMap = new Map(existing);
    allocationTarget.innerHTML = ready.map(row => {
      const m = membershipMap.get(row.id), cur = currentMap.get(row.id);
      const choices = Array.isArray(row.subject_choices) ? row.subject_choices : [];
      const matching = (cl.data || []).filter(c => c.status === 'active' && c.academic_year === m.academic_year && c.stage === row.stage && c.gender === row.gender);
      const classOpts = matching.map(c => '<option value="' + escapeHtml(c.id) + '" ' + (cur.classId === c.id ? 'selected' : '') + '>' + escapeHtml(c.class_name) + ' — ' + c.capacity + '</option>').join('');
      const subjectHtml = choices.map(choice => {
        const subject = (su.data || []).find(s => s.stage === row.stage && s.subject_name === choice.subject);
        const selected = subject ? cur.subjectRows.find(x => x.subject_id === subject.id)?.teacher_id : '';
        const teacherOpts = (tr.data || []).filter(t => t.is_active && t.subject === choice.subject).map(t => '<option value="' + escapeHtml(t.id) + '" ' + (selected === t.id ? 'selected' : '') + '>' + escapeHtml(t.full_name) + '</option>').join('');
        return '<label class="allocation-subject"><span>' + escapeHtml(choice.subject) + '</span><select data-subject-id="' + escapeHtml(subject?.id || '') + '" required><option value="">اختر المدرس</option>' + teacherOpts + '</select></label>';
      }).join('');
      const historyHtml = cur.historyError
        ? '<div class="manager-empty"><b>تعذر تحميل سجل الانتقالات.</b></div>'
        : '<details class="student-history"><summary>سجل انتقالات الطالب (' + (cur.classHistory.length + cur.subjectHistory.length) + ' سجل)</summary>' +
          '<h4>الشُعب السابقة والحالية</h4>' +
          (cur.classHistory.length ? cur.classHistory.map(h => { const c=(cl.data||[]).find(x=>x.id===h.class_id); return '<p>شعبة ' + escapeHtml(c?.class_name || 'غير متاحة') + ' · من ' + escapeHtml(new Date(h.valid_from).toLocaleString('ar-IQ')) + (h.valid_to ? ' · إلى ' + escapeHtml(new Date(h.valid_to).toLocaleString('ar-IQ')) : ' · حالياً') + '</p>'; }).join('') : '<p>لا يوجد سجل شعب بعد.</p>') +
          '<h4>المدرسون حسب المادة</h4>' +
          (cur.subjectHistory.length ? cur.subjectHistory.map(h => { const s=(su.data||[]).find(x=>x.id===h.subject_id), t=(tr.data||[]).find(x=>x.id===h.teacher_id); return '<p>' + escapeHtml(s?.subject_name || 'مادة غير متاحة') + ' — ' + escapeHtml(t?.full_name || 'مدرس غير متاح') + ' · من ' + escapeHtml(new Date(h.valid_from).toLocaleString('ar-IQ')) + (h.valid_to ? ' · إلى ' + escapeHtml(new Date(h.valid_to).toLocaleString('ar-IQ')) : ' · حالياً') + '</p>'; }).join('') : '<p>لا يوجد سجل مدرسين بعد.</p>') + '</details>';
      const allocationWarning = cur.currentError ? '<div class="manager-empty"><b>تعذر التحقق من التوزيع الحالي.</b><p>تم تعطيل الحفظ حتى لا يتم استبدال بيانات غير مقروءة.</p></div>' : '';
      return '<article class="manager-application-card allocation-card"><div class="manager-panel-heading"><div><h3>' + escapeHtml(row.student_name) + '</h3><p>' + (row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط') + ' · ' + (row.gender === 'boys' ? 'بنين' : 'بنات') + ' · ' + escapeHtml(m.academic_year) + '</p></div><span class="manager-tag">' + (cur.classId ? 'موزع' : 'بانتظار التوزيع') + '</span></div><label class="allocation-class-label">الشعبة<select data-class-id required><option value="">اختر الشعبة</option>' + classOpts + '</select></label>' + (matching.length ? '' : '<p class="small-help">لا توجد شعبة نشطة مطابقة؛ أنشئها في قسم المواد والشُعب.</p>') + '<h4>المدرس لكل مادة</h4><div class="allocation-subject-grid">' + subjectHtml + '</div>' + '<button type="button" class="allocation-save" data-save-allocation="' + escapeHtml(m.id) + '"' + (cur.currentError ? ' disabled' : '') + '>' + (cur.classId ? 'حفظ التعديل ونقل الطالب' : 'حفظ التوزيع') + '</button>' + '<p class="allocation-status" aria-live="polite"></p>' + allocationWarning + historyHtml + '</article>';
    }).join('');
    allocationTarget.querySelectorAll('[data-save-allocation]').forEach(button => button.addEventListener('click', async () => {
      const card = button.closest('.allocation-card'), classId = card.querySelector('[data-class-id]')?.value;
      const selects = [...card.querySelectorAll('[data-subject-id]')], status = card.querySelector('.allocation-status');
      if (!classId || !selects.length || selects.some(s => !s.dataset.subjectId || !s.value)) {
        status.textContent = 'اختر الشعبة ومدرساً لكل مادة قبل الحفظ.'; return;
      }
      if (currentMap.get(button.closest('.allocation-card')?.querySelector('[data-save-allocation]')?.dataset.saveAllocation)?.currentError) { status.textContent = 'تعذر قراءة التوزيع الحالي؛ لم يتم الحفظ.'; return; }
      button.disabled = true; status.textContent = 'جارٍ حفظ التوزيع...';
      const payload = selects.map(s => ({subject_id:s.dataset.subjectId,teacher_id:s.value}));
      const saved = await db.rpc('institute_transfer_student',{p_membership_id:button.dataset.saveAllocation,p_class_id:classId,p_subject_assignments:payload});
      if (saved.error) {
        console.error(saved.error);
        status.textContent = 'تعذر الحفظ: ' + (saved.error.message || 'تحقق من إعداد قاعدة البيانات.');
        button.disabled = false; return;
      }
      status.textContent = 'تم حفظ التوزيع الجديد مع الاحتفاظ بسجل الانتقالات السابقة.';
      await loadStudents();
    }));
  }

  document.getElementById('applicationSearch')?.addEventListener('input', loadApplications);
  document.getElementById('applicationStatus')?.addEventListener('change', loadApplications);
  document.getElementById('refreshApplications')?.addEventListener('click', loadApplications);
  document.getElementById('studentSearch')?.addEventListener('input', loadStudents);
  document.getElementById('studentStage')?.addEventListener('change', loadStudents);
  document.getElementById('refreshStudents')?.addEventListener('click', loadStudents);

  const allowedSubjects = ['اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء','اللغة العربية','التربية الإسلامية'];

  async function loadTeachers() {
    const target = document.getElementById('teacherDirectoryList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty"><b>جارٍ تحميل المدرسين من قاعدة البيانات...</b></div>';
    const { data, error } = await db.from('institute_teachers')
      .select('id,full_name,subject,is_active,created_at,updated_at')
      .order('subject', { ascending: true }).order('full_name', { ascending: true });
    if (error) {
      console.error('Institute teachers load failed', error);
      target.innerHTML = '<div class="manager-empty"><b>تعذر تحميل المدرسين</b><p>تحقق من الاتصال والصلاحيات ثم أعد المحاولة.</p></div>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<div class="manager-empty"><b>لا يوجد مدرسون مضافون بعد</b><p>استخدم النموذج أعلاه لإضافة أول مدرس.</p></div>';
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

    target.querySelectorAll('[data-edit-teacher]').forEach(button => button.addEventListener('click', async () => {
      const teacher = data.find(x => x.id === button.dataset.editTeacher);
      if (!teacher) return;
      const name = prompt('اسم المدرس:', teacher.full_name);
      if (name === null) return;
      const subject = prompt('اكتب المادة كما تظهر بالقائمة:\\n' + allowedSubjects.join('، '), teacher.subject);
      if (subject === null) return;
      if (name.trim().length < 3 || !allowedSubjects.includes(subject.trim())) {
        alert('تحقق من الاسم واختر مادة من القائمة المعتمدة.');
        return;
      }
      button.disabled = true;
      const { error: updateError } = await db.from('institute_teachers')
        .update({ full_name: name.trim(), subject: subject.trim(), updated_at: new Date().toISOString() })
        .eq('id', teacher.id);
      if (updateError) {
        console.error('Teacher update failed', updateError);
        alert('تعذر حفظ التعديل.');
        button.disabled = false;
        return;
      }
      await loadTeachers();
      await loadManagerMetrics();
    }));

    target.querySelectorAll('[data-toggle-teacher]').forEach(button => button.addEventListener('click', async () => {
      const teacher = data.find(x => x.id === button.dataset.toggleTeacher);
      if (!teacher) return;
      button.disabled = true;
      const { error: updateError } = await db.from('institute_teachers')
        .update({ is_active: !teacher.is_active, updated_at: new Date().toISOString() })
        .eq('id', teacher.id);
      if (updateError) {
        console.error('Teacher status update failed', updateError);
        alert('تعذر تغيير حالة المدرس.');
        button.disabled = false;
        return;
      }
      await loadTeachers();
      await loadManagerMetrics();
    }));

    target.querySelectorAll('[data-delete-teacher]').forEach(button => button.addEventListener('click', async () => {
      const teacher = data.find(x => x.id === button.dataset.deleteTeacher);
      if (!teacher || !confirm('حذف المدرس من قائمة المعهد؟ سيؤدي ذلك إلى إزالة سجله من هذه القائمة.')) return;
      button.disabled = true;
      const { error: deleteError } = await db.from('institute_teachers').delete().eq('id', teacher.id);
      if (deleteError) {
        console.error('Teacher delete failed', deleteError);
        alert('تعذر حذف المدرس.');
        button.disabled = false;
        return;
      }
      await loadTeachers();
      await loadManagerMetrics();
    }));
  }

  async function loadClasses() {
    const target = document.getElementById('instituteClassesList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty"><b>جارٍ تحميل الشعب الفعلية...</b></div>';
    const { data, error } = await db.from('institute_classes')
      .select('id,academic_year,stage,gender,class_name,capacity,status,created_at')
      .order('academic_year', { ascending: false }).order('stage').order('gender').order('class_name');
    if (error) {
      console.error('Institute classes load failed', error);
      target.innerHTML = '<div class="manager-empty"><b>جداول تنظيم الشعب غير مفعّلة في قاعدة البيانات بعد</b><p>لم يتم إنشاء أي بيانات تجريبية. يلزم اعتماد وتجهيز SQL التنظيم الأكاديمي أولاً.</p></div>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<div class="manager-empty"><b>لا توجد شعب مسجلة بعد</b><p>أنشئ أول شعبة من النموذج أعلاه.</p></div>';
      return;
    }
    const counts = await Promise.all(data.map(async row => {
      const result = await db.from('institute_class_assignments')
        .select('id', { count: 'exact', head: true }).eq('class_id', row.id).is('valid_to', null);
      return [row.id, result.error ? null : (result.count ?? 0)];
    }));
    const countMap = new Map(counts);
    target.innerHTML = data.map(row => {
      const count = countMap.get(row.id);
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      return `<article class="manager-application-card">
        <div class="manager-panel-heading"><div><h3>شعبة ${escapeHtml(row.class_name)}</h3><p>${stage} · ${gender} · ${escapeHtml(row.academic_year)}</p></div><span class="manager-tag">${row.status === 'active' ? 'نشطة' : row.status === 'inactive' ? 'متوقفة' : 'مؤرشفة'}</span></div>
        <p><b>الطلاب الحاليون:</b> ${count === null ? 'تعذر تحميل العدد' : count + ' / ' + row.capacity}</p>
        <div class="application-review-actions">
          <button type="button" data-class-capacity="${escapeHtml(row.id)}">تعديل السعة</button>
          <button type="button" data-class-toggle="${escapeHtml(row.id)}">${row.status === 'active' ? 'إيقاف الشعبة' : 'تفعيل الشعبة'}</button>
        </div>
      </article>`;
    }).join('');
    target.querySelectorAll('[data-class-capacity]').forEach(button => button.addEventListener('click', async () => {
      const row = data.find(item => item.id === button.dataset.classCapacity);
      const current = countMap.get(row.id);
      if (current === null) { alert('تعذر التحقق من عدد الطلاب؛ لم يتم تعديل السعة.'); return; }
      const value = prompt(`السعة الجديدة (عدد الطلاب الحالي: ${current}):`, String(row.capacity));
      if (value === null) return;
      const capacity = Number(value);
      if (!Number.isInteger(capacity) || capacity < Math.max(1, current) || capacity > 60) {
        alert('أدخل سعة صحيحة من عدد الطلاب الحالي إلى 60.');
        return;
      }
      button.disabled = true;
      const { error: updateError } = await db.from('institute_classes')
        .update({ capacity, updated_at: new Date().toISOString() }).eq('id', row.id);
      if (updateError) { console.error(updateError); alert('تعذر تحديث السعة.'); button.disabled = false; return; }
      await loadClasses();
    }));
    target.querySelectorAll('[data-class-toggle]').forEach(button => button.addEventListener('click', async () => {
      const row = data.find(item => item.id === button.dataset.classToggle);
      const next = row.status === 'active' ? 'inactive' : 'active';
      if (!confirm(next === 'inactive' ? 'إيقاف هذه الشعبة؟ لن تُحذف سجلاتها.' : 'إعادة تفعيل هذه الشعبة؟')) return;
      button.disabled = true;
      const { error: updateError } = await db.from('institute_classes')
        .update({ status: next, updated_at: new Date().toISOString() }).eq('id', row.id);
      if (updateError) { console.error(updateError); alert('تعذر تغيير حالة الشعبة.'); button.disabled = false; return; }
      await loadClasses();
    }));
  }

  document.getElementById('classEditor')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const academic_year = document.getElementById('classYear').value.trim();
    const stage = document.getElementById('classStage').value;
    const gender = document.getElementById('classGender').value;
    const class_name = document.getElementById('className').value.trim();
    const capacity = Number(document.getElementById('classCapacity').value);
    const button = document.getElementById('saveClass');
    if (!academic_year || !class_name || !Number.isInteger(capacity) || capacity < 1 || capacity > 60) {
      alert('تحقق من السنة الدراسية واسم الشعبة والسعة (1–60).'); return;
    }
    button.disabled = true;
    const { error } = await db.from('institute_classes').insert({ academic_year, stage, gender, class_name, capacity, status: 'active' });
    if (error) {
      console.error('Institute class creation failed', error);
      alert(error.code === '23505' ? 'اسم هذه الشعبة موجود مسبقاً لهذه السنة والمرحلة والجنس.' : 'تعذر إنشاء الشعبة. تأكد من تفعيل جداول التنظيم الأكاديمي.');
      button.disabled = false; return;
    }
    event.target.reset();
    document.getElementById('classCapacity').value = '25';
    button.disabled = false;
    await loadClasses();
  });

  async function loadManagerMetrics() {
    if (!db) return;
    const [pending, approved, teachers, rejected] = await Promise.all([
      db.from('institute_applications').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      db.from('institute_applications').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
      db.from('institute_teachers').select('id', { count: 'exact', head: true }).eq('is_active', true),
      db.from('institute_applications').select('id', { count: 'exact', head: true }).eq('status', 'rejected')
    ]);
    const cards = document.querySelectorAll('.manager-metrics article');
    const values = [
      [pending, 'طلبات بانتظار المراجعة'],
      [approved, 'طلبات مقبولة'],
      [teachers, 'مدرسون نشطون'],
      [rejected, 'طلبات مرفوضة']
    ];
    values.forEach(([result, label], index) => {
      if (!cards[index]) return;
      cards[index].querySelector('b').textContent = result.error ? '—' : String(result.count ?? 0);
      cards[index].querySelector('small').textContent = result.error ? 'تعذر تحميل العدد' : label;
    });
  }

  document.getElementById('teacherEditor')?.addEventListener('submit', async event => {
    event.preventDefault();
    const name = document.getElementById('teacherName').value.trim();
    const subject = document.getElementById('teacherSubject').value;
    const saveButton = document.getElementById('saveTeacher');
    if (!name || !allowedSubjects.includes(subject) || !db) return;
    saveButton.disabled = true;
    const { error } = await db.from('institute_teachers').insert({
      full_name: name, subject, is_active: true
    });
    if (error) {
      console.error('Teacher insert failed', error);
      alert(error.code === '23505' ? 'هذا المدرس مضاف مسبقاً لهذه المادة.' : 'تعذرت إضافة المدرس. حاول مرة أخرى.');
      saveButton.disabled = false;
      return;
    }
    event.target.reset();
    saveButton.disabled = false;
    await loadTeachers();
    await loadClasses();
    await loadManagerMetrics();
  });


  const formatIQD = value => new Intl.NumberFormat('ar-IQ', { maximumFractionDigits: 0 }).format(Number(value || 0)) + ' د.ع';

  async function loadFinanceDashboard() {
    const status = document.getElementById('financeReportStatus');
    const cards = document.getElementById('financeDashboardCards');
    if (!db || !status || !cards) return;
    status.textContent = 'جارٍ تحميل الملخص المالي من قاعدة البيانات...';
    cards.innerHTML = '';
    const { data, error } = await db.from('institute_finance_dashboard_v').select('*').single();
    if (error || !data) {
      console.error('Institute finance dashboard load failed', error);
      status.innerHTML = '<b>التقارير المالية غير متاحة حالياً.</b><p>قد تكون جداول المالية أو Views التقارير لم تُفعّل بعد. لم نعرض أرقاماً تجريبية.</p>';
      return;
    }
    const items = [
      ['إجمالي المقبوضات', data.receipts_iqd],
      ['المبالغ الموزعة على المستحقات', data.allocated_iqd],
      ['رصيد الدفعات غير المخصص', data.receipt_credit_unapplied_iqd],
      ['ديون الطلاب المتبقية', data.student_unpaid_iqd],
      ['إجمالي حقوق المدرسين', data.teacher_earned_iqd],
      ['المتبقي للمدرسين', data.teacher_unpaid_iqd],
      ['حصة المعهد 40%', data.institute_share_iqd],
      ['المصروفات التشغيلية', data.expenses_iqd],
      ['الرواتب المدفوعة', data.payroll_paid_iqd],
      ['صافي حصة المعهد', data.institute_net_share_iqd],
      ['رصيد النقد', data.cash_balance_iqd],
      ['رصيد Mastercard', data.mastercard_balance_iqd],
      ['مجموع رصيد النقد والبطاقة', data.total_cash_and_card_balance_iqd]
    ];
    cards.innerHTML = items.map(([label, value]) => '<article><b>' + escapeHtml(label) + '</b><p>' + escapeHtml(formatIQD(value)) + '</p></article>').join('');
    status.textContent = 'تم تحميل ملخص الحركات المسجلة. عدد وصولات القبض: ' + formatIQD(data.receipt_count).replace(' د.ع','') + '.';
  }

  async function loadMonthlyFinanceReport() {
    const status = document.getElementById('monthlyFinanceStatus');
    const target = document.getElementById('monthlyFinanceTable');
    if (!db || !status || !target) return;
    status.textContent = 'جارٍ تحميل التقارير الشهرية...';
    target.innerHTML = '';
    const { data, error } = await db.from('institute_finance_monthly_v')
      .select('month,receipts_iqd,receipt_count,allocated_iqd,teacher_share_iqd,institute_share_iqd,expenses_iqd,payroll_paid_iqd,institute_net_share_iqd,ledger_in_iqd,ledger_out_iqd')
      .order('month', { ascending: false }).limit(24);
    if (error) {
      console.error('Institute monthly finance report load failed', error);
      status.innerHTML = '<b>التقرير الشهري غير متاح حالياً.</b><p>تأكد من تفعيل Views التقارير وصلاحيات المدير. لم نستخدم بيانات افتراضية.</p>';
      return;
    }
    if (!data?.length) {
      status.textContent = 'لا توجد حركات مالية مسجلة لعرضها حالياً.';
      return;
    }
    status.textContent = 'آخر ' + data.length + ' شهراً تتوفر عنها حركات مالية.';
    target.innerHTML = '<div class="table-wrap"><table><thead><tr><th>الشهر</th><th>المقبوضات</th><th>حصة المدرسين</th><th>حصة المعهد</th><th>المصروفات</th><th>الرواتب</th><th>صافي حصة المعهد</th></tr></thead><tbody>' +
      data.map(row => '<tr><td>' + escapeHtml(String(row.month).slice(0,7)) + '</td><td>' + escapeHtml(formatIQD(row.receipts_iqd)) + '</td><td>' + escapeHtml(formatIQD(row.teacher_share_iqd)) + '</td><td>' + escapeHtml(formatIQD(row.institute_share_iqd)) + '</td><td>' + escapeHtml(formatIQD(row.expenses_iqd)) + '</td><td>' + escapeHtml(formatIQD(row.payroll_paid_iqd)) + '</td><td>' + escapeHtml(formatIQD(row.institute_net_share_iqd)) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }

  document.getElementById('refreshFinance')?.addEventListener('click', loadFinanceDashboard);
  document.getElementById('refreshMonthlyFinance')?.addEventListener('click', loadMonthlyFinanceReport);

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
    await loadClasses();
    await loadManagerMetrics();
  }

  document.querySelectorAll('[data-panel], [data-open-panel]').forEach(button => {
    button.addEventListener('click', () => {
      const panel = button.dataset.panel || button.dataset.openPanel;
      document.querySelectorAll('.manager-panel').forEach(item => item.classList.toggle('hidden', item.id !== 'panel-' + panel));
      document.querySelectorAll('.manager-nav-item').forEach(item => item.classList.toggle('active', item.dataset.panel === panel));
      if (panel === 'applications') loadApplications();
      if (panel === 'students') loadStudents();
      if (panel === 'teachers') loadTeachers();
      if (panel === 'academic') loadClasses();
      if (panel === 'overview') loadManagerMetrics();
      if (panel === 'finance') loadFinanceDashboard();
      if (panel === 'reports') loadMonthlyFinanceReport();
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
    await loadManagerMetrics();
  });

  document.getElementById('managerLogoutButton')?.addEventListener('click', async () => {
    if (!confirm('تسجيل الخروج من لوحة مدير المعهد؟')) return;
    await db.auth.signOut();
    window.location.reload();
  });

  init().catch(error => { console.error('Institute access initialization failed', error); deny('تعذر التحقق من صلاحية الدخول حالياً.'); });
})();
