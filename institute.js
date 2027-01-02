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
    const { data, error } = await db.rpc('institute_list_manager_applications_v2', {
      p_status: null,
      p_limit: 300
    });
    if (error) {
      // Legacy applications are independent from public registration intake.
      // Do not stop here: the new registration queue must still load.
      console.error('Legacy institute applications load failed; continuing to public intake', error);
      target.innerHTML = '<b>تعذر تحميل الطلبات السابقة.</b><p>جارٍ تحميل طلبات التسجيل الأولية بشكل مستقل.</p>';
    }
    const search = (document.getElementById('applicationSearch')?.value || '').trim().toLocaleLowerCase();
    const statusFilter = document.getElementById('applicationStatus')?.value || 'all';
    const filtered = (data || []).filter(row =>
      (statusFilter === 'all' || row.status === statusFilter) &&
      (!search || [row.student_name,row.student_phone,row.school_name].some(v => String(v || '').toLocaleLowerCase().includes(search)))
    );
    target.className = 'manager-applications-list';
    if (!filtered.length) {
      target.innerHTML = '<b>لا توجد طلبات تسجيل سابقة مطابقة.</b><p>سيتم عرض طلبات التسجيل الأولية أدناه إن وجدت.</p>';
    } else {
    target.innerHTML = filtered.map(row => {
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      const subjects = Array.isArray(row.subject_choices) ? row.subject_choices.map(x => escapeHtml(x.subject) + (x.preferred_teacher?.name ? ' — المدرس المفضل: ' + escapeHtml(x.preferred_teacher.name) : Array.isArray(x.preferred_teachers) && x.preferred_teachers.length ? ' — ' + x.preferred_teachers.map(t => escapeHtml(t.name)).join('، ') : '')).join(' | ') : '';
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
    }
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
        const { error } = await db.rpc('institute_approve_student_application', {
          p_application_id: id,
          p_manager_note: null
        });
        reviewError = error;
      } else {
        const { error } = await db.rpc('institute_reject_student_application', {
          p_application_id: id,
          p_manager_note: note || null
        });
        reviewError = error;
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
    const intake = await db.rpc('institute_list_registration_requests_v1', { p_status: null, p_limit: 300 });
    if (intake.error) {
      target.insertAdjacentHTML('beforeend', '<div class="manager-empty"><b>تعذر تحميل طلبات التسجيل الأولية.</b></div>');
      console.error('Registration intake load failed', intake.error);
      return;
    }
    const intakeRows = (intake.data || []).filter(row =>
      (statusFilter === 'all' || (statusFilter === 'pending' ? row.status === 'pending' : statusFilter === 'approved' ? row.status === 'accepted_pending_account' : row.status === 'rejected')) &&
      (!search || [row.student_name,row.student_phone,row.school_name].some(v => String(v || '').toLocaleLowerCase().includes(search)))
    );
    const intakeHtml = intakeRows.length ? intakeRows.map(row => {
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      const status = row.status === 'pending' ? 'بانتظار المراجعة' : row.status === 'accepted_pending_account' ? 'مقبول مبدئياً — بانتظار إنشاء الحساب' : 'مرفوض';
      const actions = '<div class="application-review-actions">' + (row.status === 'pending' ? '<button type="button" data-intake-review="accepted_pending_account" data-id="' + escapeHtml(row.id) + '">قبول مبدئي</button><button type="button" data-intake-review="rejected" data-id="' + escapeHtml(row.id) + '">رفض الطلب</button>' : row.status === 'accepted_pending_account' ? '<button type="button" data-intake-link="' + escapeHtml(row.id) + '">ربط بحساب طالب موجود</button>' : '') + '<button type="button" class="danger-button" data-intake-delete="' + escapeHtml(row.id) + '">حذف الطلب</button></div>';
      const subjects = Array.isArray(row.subject_choices) ? row.subject_choices.map(x => escapeHtml(x.subject) + (x.teacher_name ? ' — المدرس: ' + escapeHtml(x.teacher_name) : '')).join('، ') : '';
      const subjectRows = Array.isArray(row.subject_choices) ? row.subject_choices.map((x, i) => '<div class="intake-subject-row"><span class="intake-subject-number">' + (i + 1) + '</span><div class="intake-subject-cell"><small>المادة الدراسية</small><b>' + escapeHtml(x.subject) + '</b></div><div class="intake-teacher-cell"><small>المدرس المختار</small><b>' + escapeHtml(x.teacher_name || 'لم يحدد مدرس') + (x.test_teacher ? ' <em>تجريبي</em>' : '') + '</b></div></div>').join('') : '';
      return '<article class="manager-application-card intake-card">' +
        '<header class="intake-card-header"><div><span class="intake-kicker">طلب تسجيل جديد</span><h3>' + escapeHtml(row.student_name) + '</h3><p>' + stage + ' · ' + gender + (row.branch ? ' · ' + (row.branch === 'scientific' ? 'علمي' : 'أدبي') : '') + '</p></div><span class="intake-status">' + status + '</span></header>' +
        '<section class="intake-info-grid"><div class="intake-info-item"><small>المدرسة</small><b>' + escapeHtml(row.school_name) + '</b></div><div class="intake-info-item"><small>هاتف الطالب</small><b dir="ltr">' + escapeHtml(row.student_phone) + '</b></div><div class="intake-info-item"><small>العنوان</small><b>' + escapeHtml(row.home_address) + '</b></div><div class="intake-info-item"><small>ولي الأمر</small><b>' + escapeHtml(row.guardian_name) + '</b></div><div class="intake-info-item"><small>هاتف ولي الأمر</small><b dir="ltr">' + escapeHtml(row.guardian_phone) + '</b></div></section>' +
        '<section class="intake-payment"><h4>مقدمة التسجيل</h4><p><b>المبلغ:</b> ' + escapeHtml(row.deposit_amount_iqd || 100000) + ' دينار · <b>طريقة الدفع:</b> ' + (row.payment_method === 'mastercard' ? 'ماستر كارد' : row.payment_method === 'cash' ? 'نقداً' : 'غير محددة') + '</p>' + (row.transfer_reference ? '<p><b>مرجع التحويل:</b> ' + escapeHtml(row.transfer_reference) + '</p>' : '') + '<p><b>حالة الدفع:</b> ' + (row.deposit_payment_status === 'confirmed' ? 'تم تأكيد استلام المقدمة' : row.deposit_payment_status === 'submitted' ? 'بانتظار تأكيد المدير' : 'بانتظار الدفع') + '</p>' + (row.deposit_payment_status === 'submitted' ? '<button type="button" data-intake-confirm-payment="' + escapeHtml(row.id) + '">تأكيد استلام المقدمة</button>' : '') + '</section>' +
        '<section class="intake-subjects"><div class="intake-section-title"><h4>المواد والمدرسون المختارون</h4><span>' + (row.subject_choices?.length || 0) + ' مواد</span></div>' + subjectRows + '</section>' +
        (row.manager_note ? '<div class="intake-note"><b>ملاحظة الإدارة:</b> ' + escapeHtml(row.manager_note) + '</div>' : '') +
        '<footer class="intake-card-footer"><small>تاريخ الطلب: ' + new Date(row.created_at).toLocaleString('ar-IQ') + '</small></footer>' + actions + '</article>';
    }).join('') : '<div class="manager-empty">لا توجد طلبات تسجيل أولية مطابقة.</div>';
    target.insertAdjacentHTML('beforeend', '<section class="registration-intake"><h3>طلبات التسجيل الأولية — دون حساب دخول</h3><p class="small-help">القبول هنا مبدئي فقط؛ لا ينشئ حساباً ولا يمنح الطالب صلاحية الدخول.</p>' + intakeHtml + '</section>');
    target.insertAdjacentHTML('afterbegin', '<section class="manager-application-card"><h3>إعداد مقدمة التسجيل</h3><p>المبلغ الحالي بالدينار العراقي (القيمة الافتراضية 100,000).</p><div class="grid"><input id="registrationDepositAmount" type="number" min="0" max="10000000" step="1000" value="100000" aria-label="مبلغ مقدمة التسجيل"><button type="button" id="saveRegistrationDeposit">حفظ مبلغ المقدمة</button></div><small id="registrationDepositStatus"></small></section>');
    const depositRead = await db.rpc('institute_get_registration_deposit_v1');
    if (!depositRead.error && depositRead.data !== null) document.getElementById('registrationDepositAmount').value = depositRead.data;
    document.getElementById('saveRegistrationDeposit')?.addEventListener('click', async () => {
      const input = document.getElementById('registrationDepositAmount');
      const amount = Number(input.value);
      const status = document.getElementById('registrationDepositStatus');
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > 10000000) { status.textContent = 'أدخل مبلغاً صحيحاً من صفر إلى 10,000,000 دينار.'; return; }
      const button = document.getElementById('saveRegistrationDeposit');
      button.disabled = true; status.textContent = 'جارٍ حفظ المبلغ...';
      const { data, error } = await db.rpc('institute_manager_set_registration_deposit_v1', { p_amount_iqd: amount });
      if (error) { console.error(error); status.textContent = 'تعذر حفظ مبلغ المقدمة.'; }
      else status.textContent = 'تم حفظ مقدمة التسجيل: ' + Number(data).toLocaleString('en-US') + ' دينار.';
      button.disabled = false;
    });
    target.querySelectorAll('[data-intake-link]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('سيتم ربط الطلب بحساب طالب موجود مطابق للاسم ورقم الهاتف، وإنشاء عضوية المعهد للسنة 2026-2027. لن يتم إنشاء حساب جديد. متابعة؟')) return;
      button.disabled = true;
      const { data, error } = await db.rpc('institute_link_accepted_registration_to_existing_student_v1', { p_request_id: button.dataset.intakeLink });
      if (error) {
        console.error('Link accepted registration to existing student failed', error);
        alert('تعذر الربط: ' + (error.message || 'تحقق من الحساب والطلب.'));
        button.disabled = false;
        return;
      }
      alert('تم ربط الطلب بحساب الطالب وإنشاء عضوية المعهد بنجاح.');
      await loadApplications();
      await loadManagerMetrics();
      await loadStudents();
    }));
    target.querySelectorAll('[data-intake-delete]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('تحذير: هل تريد حذف طلب التسجيل نهائياً؟ لا يمكن التراجع عن الحذف.')) return;
      button.disabled = true;
      const { error } = await db.rpc('institute_delete_registration_request_v1', { p_request_id: button.dataset.intakeDelete });
      if (error) { console.error(error); alert('تعذر حذف الطلب.'); button.disabled = false; return; }
      await loadApplications();
      await loadManagerMetrics();
    }));
    target.querySelectorAll('[data-intake-confirm-payment]').forEach(button => button.addEventListener('click', async () => {
      if (!confirm('هل تأكدت من استلام مقدمة التسجيل البالغة 100,000 دينار؟')) return;
      button.disabled = true;
      const { error } = await db.rpc('institute_confirm_registration_deposit_v1', { p_request_id: button.dataset.intakeConfirmPayment });
      if (error) { console.error(error); alert('تعذر تأكيد المقدمة. تحقق من الدفع أولاً.'); button.disabled = false; return; }
      await loadApplications();
      await loadManagerMetrics();
    }));
    target.querySelectorAll('[data-intake-review]').forEach(button => button.addEventListener('click', async () => {
      const decision = button.dataset.intakeReview;
      const note = decision === 'rejected' ? (prompt('سبب الرفض (اختياري):') || '').trim() : '';
      if (!confirm(decision === 'rejected' ? 'تأكيد رفض طلب التسجيل؟' : 'تأكيد القبول المبدئي؟ لن يتم إنشاء حساب دخول الآن.')) return;
      button.disabled = true;
      const { error } = await db.rpc('institute_review_registration_request_v1', { p_request_id: button.dataset.id, p_decision: decision, p_note: note || null });
      if (error) { console.error(error); alert('تعذر تحديث الطلب.'); button.disabled = false; return; }
      await loadApplications();
      await loadManagerMetrics();
    }));
  }

  async function loadStudents() {
    const target = document.getElementById('instituteStudentsList');
    const allocationTarget = document.getElementById('studentAllocationList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty"><b>جارٍ تحميل الطلبات المقبولة...</b></div>';
    const result = await db.rpc('institute_list_manager_applications_v2', {
      p_status: 'approved',
      p_limit: 300
    });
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
      const matching = (cl.data || []).filter(c => c.status === 'active' && c.academic_year === m.academic_year && c.stage === row.stage && c.gender === row.gender && c.branch === (row.branch || null));
      const classOpts = matching.map(c => '<option value="' + escapeHtml(c.id) + '" ' + (cur.classId === c.id ? 'selected' : '') + '>' + escapeHtml(c.class_name) + ' — ' + c.capacity + '</option>').join('');
      const subjectHtml = choices.map(choice => {
        const subject = (su.data || []).find(s => s.stage === row.stage && s.subject_name === choice.subject);
        const currentTeacher = subject ? cur.subjectRows.find(x => x.subject_id === subject.id)?.teacher_id : '';
        const preferredTeacher = choice.preferred_teacher?.id || choice.preferred_teachers?.[0]?.id || '';
        const selected = currentTeacher || preferredTeacher;
        const teacherOpts = (tr.data || []).filter(t => t.is_active && t.subject === choice.subject).map(t => '<option value="' + escapeHtml(t.id) + '" ' + (selected === t.id ? 'selected' : '') + '>' + escapeHtml(t.full_name) + (preferredTeacher === t.id && !currentTeacher ? ' — اختيار الطالب' : '') + '</option>').join('');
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
  document.getElementById('refreshTeacherApplications')?.addEventListener('click', loadTeacherApplications);

  const allowedSubjects = ['اللغة الإنكليزية','الرياضيات','الفيزياء','الكيمياء','الأحياء','اللغة العربية','التربية الإسلامية'];

  async function callTeacherRequests(action, payload = {}) {
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    if (sessionError || !sessionData?.session?.access_token) throw new Error('انتهت جلسة المدير. سجّل الدخول مجدداً.');
    const response = await fetch(SUPABASE_URL + '/functions/v1/institute-teacher-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_PUBLISHABLE_KEY,
        'Authorization': 'Bearer ' + sessionData.session.access_token
      },
      body: JSON.stringify({ action, ...payload })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'تعذر تنفيذ طلب المدرسين.');
    return result;
  }

  async function loadTeacherApplications() {
    const target = document.getElementById('teacherApplicationsList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty">جارٍ تحميل طلبات المدرسين...</div>';
    try {
      const result = await callTeacherRequests('list');
      const rows = result.applications || [];
      if (!rows.length) { target.innerHTML = '<div class="manager-empty">لا توجد طلبات تسجيل مدرسين حالياً.</div>'; return; }
      target.innerHTML = rows.map(row => {
        const status = row.status === 'pending' ? 'بانتظار الموافقة' : row.status === 'provisioning' ? 'جارٍ تجهيز الحساب' : row.status === 'approved' ? 'تمت الموافقة' : 'مرفوض';
        const actions = row.status === 'pending' ? '<div class="application-review-actions"><button type="button" data-teacher-approve="' + escapeHtml(row.id) + '">موافقة وإنشاء الحساب</button><button type="button" data-teacher-reject="' + escapeHtml(row.id) + '">رفض الطلب</button></div>' : '';
        return '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>' + escapeHtml(row.full_name) + '</h3><p>' + escapeHtml(row.phone) + '</p></div><span class="manager-tag">' + status + '</span></div><p><b>المادة:</b> ' + escapeHtml((row.subjects || [])[0] || 'غير محددة') + '</p><p><b>المراحل:</b> ' + (row.stages || []).map(x => x === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط').join('، ') + ' · <b>الخبرة:</b> ' + Number(row.experience_years || 0) + ' سنة</p>' + (row.note ? '<p><b>ملاحظات:</b> ' + escapeHtml(row.note) + '</p>' : '') + (row.manager_note ? '<p><b>ملاحظة الإدارة:</b> ' + escapeHtml(row.manager_note) + '</p>' : '') + '<small>' + escapeHtml(new Date(row.created_at).toLocaleString('ar-IQ')) + '</small>' + actions + '</article>';
      }).join('');
      target.querySelectorAll('[data-teacher-approve]').forEach(button => button.addEventListener('click', async () => {
        const username = (prompt('اختر اسم مستخدم إنجليزياً للمدرس (4–24 رمزاً):') || '').trim().toLowerCase();
        if (!/^[a-z0-9_]{4,24}$/.test(username)) { alert('اسم المستخدم غير صالح.'); return; }
        if (!confirm('تأكيد الموافقة وإنشاء حساب المدرس المستقل؟')) return;
        button.disabled = true;
        try {
          const result = await callTeacherRequests('approve', { application_id: button.dataset.teacherApprove, username });
          alert('تم إنشاء الحساب. اسم المستخدم: ' + result.teacher.username + '\\nكلمة المرور المؤقتة: ' + result.teacher.temporary_password + '\\nسلّمها للمدرس عبر قناة خاصة واطلب منه تغييرها فور الدخول. لن تظهر مرة أخرى.');
          await loadTeacherApplications(); await loadTeacherAccounts(); await loadTeachers();
        } catch (error) { alert(error.message || 'تعذر إنشاء الحساب.'); button.disabled = false; }
      }));
      target.querySelectorAll('[data-teacher-reject]').forEach(button => button.addEventListener('click', async () => {
        if (!confirm('تأكيد رفض طلب المدرس؟')) return;
        const note = (prompt('سبب الرفض (اختياري):') || '').trim();
        button.disabled = true;
        try { await callTeacherRequests('reject', { application_id: button.dataset.teacherReject, manager_note: note }); await loadTeacherApplications(); }
        catch (error) { alert(error.message || 'تعذر رفض الطلب.'); button.disabled = false; }
      }));
    } catch (error) {
      console.error('Teacher applications unavailable', error);
      target.innerHTML = '<div class="manager-empty"><b>خدمة طلبات المدرسين غير مفعّلة بعد.</b><p>' + escapeHtml(error.message) + '</p><p>لم يتم تغيير أي طلب.</p></div>';
    }
  }

  async function loadTeacherAccounts() {
    const list = document.getElementById('teacherAccountList');
    const teacherSelect = document.getElementById('teacherAccountTeacher');
    if (!db || !list || !teacherSelect) return;
    list.innerHTML = '<div class="manager-empty">جارٍ تحميل روابط حسابات المدرسين...</div>';
    const [teachersResult, linksResult] = await Promise.all([
      db.from('institute_teachers').select('id,full_name,subject,is_active').order('full_name'),
      db.rpc('institute_list_manager_teacher_accounts_v2')
    ]);
    if (teachersResult.error) {
      list.innerHTML = '<div class="manager-empty">تعذر تحميل قائمة المدرسين.</div>'; return;
    }
    if (linksResult.error) {
      console.error('Teacher account mapping is not available', linksResult.error);
      list.innerHTML = '<div class="manager-empty"><b>جدول ربط حسابات المدرسين غير مفعّل بعد.</b><p>لم يتم إنشاء أي ربط. يلزم اعتماد SQL الخاص به أولاً.</p></div>';
      teacherSelect.innerHTML = '<option value="">ربط الحسابات غير متاح حالياً</option>';
      return;
    }
    const teachers = teachersResult.data || [], links = linksResult.data || [];
    teacherSelect.innerHTML = '<option value="">اختر المدرس</option>' + teachers.filter(t=>t.is_active).map(t=>'<option value="'+escapeHtml(t.id)+'">'+escapeHtml(t.full_name+' — '+t.subject)+'</option>').join('');
    if (!links.length) {
      list.innerHTML = '<div class="manager-empty">لا توجد حسابات مرتبطة بالمدرسين حالياً.</div>'; return;
    }
    list.innerHTML = links.map(link => {
      const teacher = {full_name:link.teacher_name,subject:link.subject};
      return '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>'+escapeHtml(teacher?.full_name || 'مدرس غير موجود')+'</h3><p>'+escapeHtml(teacher?.subject || '')+'</p></div><span class="manager-tag">'+(link.is_active?'مرتبط':'غير فعال')+'</span></div><p><b>Auth UID:</b> <code>'+escapeHtml(link.user_id)+'</code></p><button type="button" data-toggle-teacher-account="'+escapeHtml(link.mapping_id)+'" data-next-active="'+(!link.is_active)+'">'+(link.is_active?'إلغاء الربط':'إعادة الربط')+'</button></article>';
    }).join('');

    list.querySelectorAll('[data-reset-teacher-password]').forEach(button=>button.addEventListener('click',async()=>{
      const password=makeTeacherPassword();
      if(!confirm('سيتم اعتماد كلمة مرور جديدة لهذا المدرس. هل تريد المتابعة؟')) return;
      button.disabled=true;
      try {
        await callTeacherRequests('reset_password',{teacher_id:button.dataset.resetTeacherPassword,password});
        alert('كلمة المرور الجديدة (احفظها الآن):\\n\\n'+password+'\\n\\nأرسلها للمدرس بنفسك.');
      } catch(error) { alert(error.message || 'تعذر إعادة تعيين كلمة المرور.'); }
      finally { button.disabled=false; }
    }));
    list.querySelectorAll('[data-toggle-teacher-account]').forEach(button=>button.addEventListener('click',async()=>{
      const next=button.dataset.nextActive==='true';
      const mapping=links.find(item=>item.mapping_id===button.dataset.toggleTeacherAccount);
      const teacher=mapping && teachers.find(item=>item.id===mapping.teacher_id);
      if(next && (!teacher || !teacher.is_active)){
        alert('لا يمكن إعادة ربط حساب مدرس غير نشط. فعّل سجل المدرس أولاً.');
        return;
      }
      if(!confirm(next?'إعادة تفعيل هذا الربط؟':'إلغاء ربط هذا الحساب بالمدرس؟')) return;
      button.disabled=true;
      const {error}=await db.rpc('institute_set_teacher_account_active',{p_mapping_id:button.dataset.toggleTeacherAccount,p_is_active:next});
      if(error){
        console.error(error);
        const conflict = error.code === '23505' || /duplicate|already belongs|unique/i.test(error.message || '');
        alert(conflict
          ? 'لا يمكن إعادة تفعيل الربط: هذا الحساب مرتبط حالياً بمدرس آخر. لم يتم تغيير أي بيانات.'
          : 'تعذر تحديث الربط. تأكد من تفعيل إجراء إدارة ربط المدرسين في قاعدة البيانات.');
        button.disabled=false;return;
      }
      await loadTeacherAccounts();
    }));
  }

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
        <button type="button" data-edit-teacher="${escapeHtml(t.id)}">تعديل الاسم</button>
        <button type="button" data-toggle-teacher="${escapeHtml(t.id)}">${t.is_active ? 'إيقاف مؤقت' : 'إعادة تفعيل'}</button>
      </div>
    </article>`).join('');

    target.querySelectorAll('[data-edit-teacher]').forEach(button => button.addEventListener('click', async () => {
      const teacher = data.find(x => x.id === button.dataset.editTeacher);
      if (!teacher) return;
      const name = prompt('اسم المدرس الجديد:', teacher.full_name);
      if (name === null) return;
      if (name.trim().length < 3) {
        alert('اسم المدرس يجب أن يتكون من ثلاثة أحرف على الأقل.');
        return;
      }
      button.disabled = true;
      const { error: updateError } = await db.from('institute_teachers')
        .update({ full_name: name.trim(), updated_at: new Date().toISOString() })
        .eq('id', teacher.id);
      if (updateError) {
        console.error('Teacher rename failed', updateError);
        alert('تعذر حفظ الاسم. لم تتغير مادة المدرس.');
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


  }

  async function loadClasses() {
    const target = document.getElementById('instituteClassesList');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty"><b>جارٍ تحميل الشعب الفعلية...</b></div>';
    const { data, error } = await db.rpc('institute_list_manager_classes_v2');
    if (error) {
      console.error('Institute classes load failed', error);
      target.innerHTML = '<div class="manager-empty"><b>تعذر تحميل الشعب</b><p>تأكد من تجهيز إجراء إدارة الشعب في قاعدة البيانات.</p></div>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<div class="manager-empty"><b>لا توجد شعب مسجلة بعد</b><p>أنشئ أول شعبة من النموذج أعلاه.</p></div>';
      return;
    }
    target.innerHTML = data.map(row => {
      const stage = row.stage === 'sixth_preparatory' ? 'السادس الإعدادي' : 'الثالث المتوسط';
      const gender = row.gender === 'boys' ? 'بنين' : 'بنات';
      const branch = row.branch === 'scientific' ? 'علمي' : row.branch === 'literary' ? 'أدبي' : 'بلا فرع';
      return `<article class="manager-application-card">
        <div class="manager-panel-heading"><div><h3>شعبة ${escapeHtml(row.class_name)}</h3><p>${stage} · ${gender} · ${branch} · ${escapeHtml(row.academic_year)}</p></div><span class="manager-tag">${row.status === 'active' ? 'نشطة' : row.status === 'inactive' ? 'متوقفة' : 'مؤرشفة'}</span></div>
        <p><b>الطلاب الحاليون:</b> ${row.current_students} / ${row.capacity}</p>
        <div class="application-review-actions">
          <button type="button" data-class-capacity="${escapeHtml(row.id)}">تعديل السعة</button>
          <button type="button" data-class-toggle="${escapeHtml(row.id)}">${row.status === 'active' ? 'إيقاف الشعبة' : 'تفعيل الشعبة'}</button>
          <button type="button" data-class-delete="${escapeHtml(row.id)}" style="background:#8b3030;color:#fff">حذف الشعبة وبيانات توزيعها</button>
        </div>
      </article>`;
    }).join('');
    target.querySelectorAll('[data-class-capacity]').forEach(button => button.addEventListener('click', async () => {
      const row = data.find(item => item.id === button.dataset.classCapacity);
      const value = prompt(`السعة الجديدة (عدد الطلاب الحالي: ${row.current_students}):`, String(row.capacity));
      if (value === null) return;
      const capacity = Number(value);
      if (!Number.isInteger(capacity) || capacity < Math.max(1, Number(row.current_students)) || capacity > 60) {
        alert('أدخل سعة صحيحة من عدد الطلاب الحالي إلى 60.');
        return;
      }
      button.disabled = true;
      const { error: updateError } = await db.rpc('institute_set_class_capacity_v2', {
        p_class_id: row.id, p_capacity: capacity
      });
      if (updateError) { console.error(updateError); alert('تعذر تحديث السعة.'); button.disabled = false; return; }
      await loadClasses();
    }));
    target.querySelectorAll('[data-class-delete]').forEach(button => button.addEventListener('click', async () => {
      const row = data.find(item => item.id === button.dataset.classDelete);
      if (!confirm(`تأكيد حذف شعبة "${row.class_name}"؟ سيتم حذف سجل الشعبة وتوزيعات الطلاب المرتبطة بها نهائياً. لا يمكن التراجع عن هذا الإجراء.`)) return;
      button.disabled = true;
      const { error: deleteError } = await db.rpc('institute_delete_class_v2', { p_class_id: row.id });
      if (deleteError) { console.error(deleteError); alert('تعذر حذف الشعبة.'); button.disabled = false; return; }
      await loadClasses();
      alert('تم حذف الشعبة وتوزيعاتها المرتبطة.');
    }));
    target.querySelectorAll('[data-class-toggle]').forEach(button => button.addEventListener('click', async () => {
      const row = data.find(item => item.id === button.dataset.classToggle);
      const next = row.status === 'active' ? 'inactive' : 'active';
      if (!confirm(next === 'inactive' ? 'إيقاف هذه الشعبة؟ لن تُحذف سجلاتها.' : 'إعادة تفعيل هذه الشعبة؟')) return;
      button.disabled = true;
      const { error: updateError } = await db.rpc('institute_set_class_status_v2', {
        p_class_id: row.id, p_status: next
      });
      if (updateError) { console.error(updateError); alert('تعذر تغيير حالة الشعبة.'); button.disabled = false; return; }
      await loadClasses();
    }));
  }

  const classStageControl = document.getElementById('classStage');
  const classBranchControl = document.getElementById('classBranch');
  function syncClassBranchControl() {
    if (!classStageControl || !classBranchControl) return;
    const sixth = classStageControl.value === 'sixth_preparatory';
    classBranchControl.disabled = !sixth;
    classBranchControl.required = sixth;
    if (!sixth) classBranchControl.value = '';
  }
  classStageControl?.addEventListener('change', syncClassBranchControl);
  syncClassBranchControl();

  document.getElementById('classEditor')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const academic_year = document.getElementById('classYear').value.trim();
    const stage = document.getElementById('classStage').value;
    const gender = document.getElementById('classGender').value;
    const branchValue = document.getElementById('classBranch').value;
    const branch = stage === 'sixth_preparatory' ? branchValue : null;
    const class_name = document.getElementById('className').value.trim();
    const capacity = Number(document.getElementById('classCapacity').value);
    const button = document.getElementById('saveClass');
    if (!academic_year || !class_name || (stage === 'sixth_preparatory' && !branch) || !Number.isInteger(capacity) || capacity < 1 || capacity > 60) {
      alert('تحقق من السنة الدراسية واسم الشعبة والسعة (1–60).'); return;
    }
    button.disabled = true;
    const { error } = await db.rpc('institute_create_class_v2', {
      p_academic_year: academic_year, p_stage: stage, p_gender: gender,
      p_branch: branch, p_class_name: class_name, p_capacity: capacity
    });
    if (error) {
      console.error('Institute class creation failed', error);
      alert(error.code === '23505' ? 'اسم هذه الشعبة موجود مسبقاً لهذه السنة والمرحلة والجنس والفرع.' : 'تعذر إنشاء الشعبة. تأكد من تفعيل جداول التنظيم الأكاديمي.');
      button.disabled = false; return;
    }
    event.target.reset();
    document.getElementById('classCapacity').value = '25';
    button.disabled = false;
    await loadClasses();
  });

  async function loadManagerMetrics() {
    if (!db) return;
    const { data, error } = await db.rpc('institute_get_manager_dashboard_metrics_v2');
    const cards = document.querySelectorAll('.manager-metrics article');
    const values = error || !data?.[0]
      ? null
      : [
          [data[0].pending_applications, 'طلبات بانتظار المراجعة'],
          [data[0].approved_applications, 'طلبات مقبولة'],
          [data[0].active_teachers, 'مدرسون نشطون'],
          [data[0].rejected_applications, 'طلبات مرفوضة']
        ];
    cards.forEach((card, index) => {
      if (!card) return;
      card.querySelector('b').textContent = values ? String(values[index][0] ?? 0) : '—';
      card.querySelector('small').textContent = values ? values[index][1] : 'تعذر تحميل العدد';
    });
  }

  async function loadGuardianLinks() {
    const target = document.getElementById('guardianLinkList');
    const status = document.getElementById('guardianLinkStatus')?.value || 'pending';
    if (!db || !target) return;
    target.innerHTML = '<div class="manager-empty">جارٍ تحميل طلبات الربط...</div>';
    const { data, error } = await db.rpc('institute_list_manager_guardian_links_v2', { p_status: status, p_limit: 200 });
    if (error) { console.error('Guardian link queue load failed', error); target.innerHTML = '<div class="manager-empty"><b>تعذر تحميل طلبات الربط.</b><p>تأكد من تجهيز إجراء قراءة طلبات أولياء الأمور.</p></div>'; return; }
    if (!data?.length) { target.innerHTML = '<div class="manager-empty">لا توجد طلبات ضمن هذه الحالة.</div>'; return; }
    target.innerHTML = data.map(row => {
      const state = row.status === 'pending' ? 'بانتظار المراجعة' : row.status === 'verified' ? 'موثق' : row.status === 'rejected' ? 'مرفوض' : 'ملغى';
      const actions = row.status === 'pending' ? '<div class="application-review-actions"><button type="button" data-guardian-decision="verified" data-link-id="' + escapeHtml(row.link_id) + '">توثيق الربط</button><button type="button" data-guardian-decision="rejected" data-link-id="' + escapeHtml(row.link_id) + '">رفض الطلب</button></div>' : row.status === 'verified' ? '<div class="application-review-actions"><button type="button" data-guardian-revoke="' + escapeHtml(row.link_id) + '">إلغاء الربط</button></div>' : '';
      return '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>' + escapeHtml(row.guardian_name) + '</h3><p>ولي الأمر · ' + escapeHtml(row.relationship) + '</p></div><span class="manager-tag">' + state + '</span></div><p><b>الطالب:</b> ' + escapeHtml(row.student_name || 'طالب غير متاح') + '</p><small>' + new Date(row.created_at).toLocaleString('ar-IQ') + '</small>' + (row.review_note ? '<p><b>ملاحظة:</b> ' + escapeHtml(row.review_note) + '</p>' : '') + actions + '</article>';
    }).join('');
    target.querySelectorAll('[data-guardian-decision]').forEach(button => button.addEventListener('click', async () => {
      const decision = button.dataset.guardianDecision;
      const note = decision === 'rejected' ? (prompt('سبب الرفض (اختياري):') || '').trim() : '';
      if (!confirm(decision === 'verified' ? 'تأكيد توثيق ولي الأمر لهذا الطالب؟' : 'تأكيد رفض طلب الربط؟')) return;
      button.disabled = true;
      const { error: reviewError } = await db.rpc('institute_review_guardian_link', { p_link_id: button.dataset.linkId, p_decision: decision, p_review_note: note || null });
      if (reviewError) { console.error(reviewError); alert('تعذر تحديث حالة طلب الربط.'); button.disabled = false; return; }
      await loadGuardianLinks();
    }));
    target.querySelectorAll('[data-guardian-revoke]').forEach(button => button.addEventListener('click', async () => {
      const reason = (prompt('سبب إلغاء الربط (إلزامي):') || '').trim();
      if (!reason || !confirm('تأكيد إلغاء الربط؟ سيتوقف وصول ولي الأمر إلى بيانات هذا الطالب.')) return;
      button.disabled = true;
      const { error: revokeError } = await db.rpc('institute_revoke_guardian_link', { p_link_id: button.dataset.guardianRevoke, p_reason: reason });
      if (revokeError) { console.error(revokeError); alert('تعذر إلغاء الربط.'); button.disabled = false; return; }
      await loadGuardianLinks();
    }));
  }
  document.getElementById('teacherAccountEditor')?.addEventListener('submit', async event => {
    event.preventDefault();
    const teacherId=document.getElementById('teacherAccountTeacher').value;
    const userId=document.getElementById('teacherAccountUserId').value.trim().toLowerCase();
    const status=document.getElementById('teacherAccountStatus');
    const button=document.getElementById('saveTeacherAccount');
    const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if(!db || !teacherId || !uuidPattern.test(userId)){status.textContent='اختر المدرس وأدخل Auth UUID صحيحاً.';return;}
    button.disabled=true;status.textContent='جارٍ التحقق من الربط وحفظه...';
    const {data:managerData,error:managerError}=await db.auth.getUser();
    if(managerError || !managerData?.user?.id){
      status.textContent='انتهت جلسة المدير أو تعذر التحقق منها. سجّل الدخول مجدداً.';
      button.disabled=false;return;
    }
    const {data:selectedTeacher,error:teacherError}=await db.from('institute_teachers')
      .select('id,is_active').eq('id',teacherId).maybeSingle();
    if(teacherError || !selectedTeacher){
      status.textContent='تعذر التحقق من سجل المدرس المختار.';
      button.disabled=false;return;
    }
    if(!selectedTeacher.is_active){
      status.textContent='لا يمكن ربط حساب بمدرس غير نشط. فعّل سجل المدرس أولاً.';
      button.disabled=false;return;
    }
    const {data:existing,error:readError}=await db.from('institute_teacher_accounts').select('id').eq('teacher_id',teacherId).eq('is_active',true).maybeSingle();
    if(readError){status.textContent='جدول الربط غير متاح أو تعذرت قراءة البيانات.';button.disabled=false;return;}
    if(existing){status.textContent='هذا المدرس لديه حساب نشط مرتبط. ألغِ الربط السابق أولاً إذا كان التغيير مقصوداً.';button.disabled=false;return;}
    const {error}=await db.rpc('institute_link_teacher_account',{
      p_teacher_id:teacherId,p_user_id:userId
    });
    if(error){
      console.error('Teacher account link failed',error);
      status.textContent=error.code==='23505'?'هذا الحساب أو المدرس مرتبط مسبقاً بحساب نشط.':'تعذر الربط؛ تأكد من صحة Auth UUID وأن المستخدم موجود وأن SQL مفعّل.';
      button.disabled=false;return;
    }
    status.textContent='تم حفظ ربط الحساب.';
    event.target.reset();button.disabled=false;
    await loadTeacherAccounts();
  });


  function makeTeacherPassword() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
  }
  document.getElementById('manualTeacherAccountForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const full_name = document.getElementById('manualTeacherName').value.trim();
    const subject = document.getElementById('manualTeacherSubject').value;
    const username = document.getElementById('manualTeacherUsername').value.trim().toLowerCase();
    const password = document.getElementById('manualTeacherPassword').value;
    const status = document.getElementById('manualTeacherStatus');
    const button = document.getElementById('createManualTeacher');
    if (!/^[a-z0-9_]{4,24}$/.test(username) || password.length < 10) {
      status.textContent = 'اسم المستخدم 4–24 رمزاً إنجليزياً، وكلمة المرور 10 أحرف على الأقل.'; return;
    }
    if (!confirm('إنشاء حساب مستقل لهذا المدرس وربطه بالمادة المحددة؟')) return;
    button.disabled = true; status.textContent = 'جارٍ إنشاء الحساب وربطه...';
    try {
      await callTeacherRequests('create_manual', {full_name, subject, username, password});
      status.textContent = 'تم إنشاء حساب المدرس وربطه بنجاح. سلّمه بيانات الدخول.';
      event.target.reset();
      await loadTeachers(); await loadTeacherAccounts(); await loadClasses(); await loadManagerMetrics();
    } catch (error) { status.textContent = error.message || 'تعذر إنشاء حساب المدرس.'; }
    finally { button.disabled = false; }
  });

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
    await loadTeacherAccounts();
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
    const { data, error } = await db.rpc('institute_get_manager_finance_dashboard_v2').maybeSingle();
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

  async function loadFinanceTestDashboard() {
    const status = document.getElementById('financeTestStatus');
    const cards = document.getElementById('financeTestCards');
    const students = document.getElementById('financeTestStudents');
    if (!db || !status || !cards || !students) return;
    status.textContent = 'جارٍ تحميل المحاكاة المالية التجريبية...';
    cards.innerHTML = ''; students.innerHTML = '';
    const { data, error } = await db.rpc('institute_get_finance_test_dashboard_v1');
    if (error || !data?.length) {
      console.error('Finance test dashboard unavailable', error);
      status.textContent = 'تعذر تحميل المحاكاة التجريبية. لم تُخلط أي بيانات مع الصندوق الحقيقي.';
      return;
    }
    const money = value => formatIQD(value);
    cards.innerHTML = data.map(run => '<article class="finance-test-summary">' +
      '<b>' + escapeHtml(run.teacher_name) + ' — ' + escapeHtml(run.run_label) + '</b>' +
      '<p>عدد الطلاب: ' + escapeHtml(String(run.student_count)) + '</p>' +
      '<p>إجمالي المبالغ: ' + escapeHtml(money(run.receipts_iqd)) + '</p>' +
      '<p>حصة المدرس 60%: ' + escapeHtml(money(run.teacher_share_iqd)) + '</p>' +
      '<p>حصة المعهد 40%: ' + escapeHtml(money(run.institute_share_iqd)) + '</p>' +
      '</article>').join('');
    students.innerHTML = data.map(run => {
      const rows = Array.isArray(run.students) ? run.students : [];
      return '<section class="finance-test-teacher-group"><h3>' + escapeHtml(run.teacher_name) +
        ' · ' + escapeHtml(run.run_label) + '</h3><div class="finance-test-list">' +
        rows.map((row, index) => '<article class="finance-test-row">' +
          '<div class="finance-test-row-title"><span>' + escapeHtml(row.student_name || 'طالب تجريبي') + '</span><b>' + escapeHtml(String(index + 1)) + '</b></div>' +
          '<div class="finance-test-values">' +
            '<div><span>المادة</span><b>' + escapeHtml(run.teacher_name === 'بسام يحيى' ? 'الفيزياء' : 'اللغة الإنكليزية') + '</b></div>' +
            '<div><span>المبلغ</span><b>' + escapeHtml(money(row.amount_iqd)) + '</b></div>' +
            '<div><span>حصة المدرس 60%</span><b>' + escapeHtml(money(row.teacher_share_iqd)) + '</b></div>' +
            '<div><span>حصة المعهد 40%</span><b>' + escapeHtml(money(row.institute_share_iqd)) + '</b></div>' +
            '<div><span>طريقة الدفع</span><b>' + (row.payment_method === 'cash' ? 'نقداً' : 'Mastercard') + '<small>تجريبي</small></b></div>' +
          '</div></article>').join('') + '</div></section>';
    }).join('');
    status.textContent = 'محاكاة مستقلة لمدرسين اثنين. القيود افتراضية ولا تمثل قبضاً فعلياً.';
  }

  async function loadMonthlyFinanceReport() {
    const status = document.getElementById('monthlyFinanceStatus');
    const target = document.getElementById('monthlyFinanceTable');
    if (!db || !status || !target) return;
    status.textContent = 'جارٍ تحميل التقارير الشهرية...';
    target.innerHTML = '';
    const { data, error } = await db.rpc('institute_list_manager_monthly_finance_v2');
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

  async function loadFinanceActionOptions() {
    const membershipSelect = document.getElementById('monthlyFeeMembership');
    const receiptSelect = document.getElementById('receiptMembership');
    const teacherSelect = document.getElementById('payoutTeacher');
    if (!db) return;
    const { data, error } = await db.rpc('institute_list_manager_finance_options_v2');
    if (error) {
      console.error('Finance option lists unavailable', error);
      [membershipSelect, receiptSelect, teacherSelect].forEach(select => {
        if (select) select.innerHTML = '<option value="">تعذر تحميل القائمة</option>';
      });
      return;
    }
    const students = (data || []).filter(row => row.option_type === 'student');
    const teachers = (data || []).filter(row => row.option_type === 'teacher');
    const employees = (data || []).filter(row => row.option_type === 'employee');
    const payrollEmployee = document.getElementById('payrollEmployee');
    if (payrollEmployee) payrollEmployee.innerHTML = '<option value="">اختر الموظف</option>' + employees.map(row =>
      '<option value="' + escapeHtml(row.record_id) + '">' + escapeHtml(row.display_name + ' — ' + row.detail) + '</option>'
    ).join('');
    const studentOptions = '<option value="">اختر الطالب</option>' + students.map(row =>
      '<option value="' + escapeHtml(row.record_id) + '">' + escapeHtml(row.display_name + ' — ' + row.detail) + '</option>'
    ).join('');
    if (membershipSelect) membershipSelect.innerHTML = studentOptions;
    if (receiptSelect) receiptSelect.innerHTML = studentOptions;
    if (teacherSelect) teacherSelect.innerHTML = '<option value="">اختر المدرس</option>' + teachers.map(row =>
      '<option value="' + escapeHtml(row.record_id) + '">' + escapeHtml(row.display_name + ' — ' + row.detail) + '</option>'
    ).join('');
  }

  function bindFinancePaymentMethod(methodId, referenceWrapId, verifyWrapId, referenceId, verifyId) {
    const method = document.getElementById(methodId);
    const sync = () => {
      const card = method?.value === 'mastercard';
      document.getElementById(referenceWrapId)?.classList.toggle('hidden', !card);
      document.getElementById(verifyWrapId)?.classList.toggle('hidden', !card);
      const reference = document.getElementById(referenceId);
      const verify = document.getElementById(verifyId);
      if (reference) reference.required = card;
      if (verify && !card) verify.checked = false;
    };
    method?.addEventListener('change', sync);
    sync();
  }
  bindFinancePaymentMethod('payoutMethod','payoutReferenceWrap','payoutVerifyWrap','payoutReference','payoutVerified');
  bindFinancePaymentMethod('expenseMethod','expenseReferenceWrap','expenseVerifyWrap','expenseReference','expenseVerified');

  document.getElementById('monthlyFeeForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const membershipId = document.getElementById('monthlyFeeMembership').value;
    const monthValue = document.getElementById('monthlyFeeMonth').value;
    const status = document.getElementById('monthlyFeeStatus');
    const button = document.getElementById('generateMonthlyFeeButton');
    if (!membershipId || !/^\d{4}-\d{2}$/.test(monthValue)) {
      status.textContent = 'اختر الطالب والشهر بصورة صحيحة.';
      return;
    }
    if (!confirm('تأكيد إصدار الاشتراك الشهري لهذا الطالب؟ لا يمكن إصدار الشهر نفسه مرتين.')) return;
    button.disabled = true;
    status.textContent = 'جارٍ إصدار الكشف وتطبيق رصيد الطالب المتاح...';
    const { data, error } = await db.rpc('institute_generate_monthly_fee', {
      p_membership_id: membershipId, p_fee_month: monthValue + '-01'
    });
    if (error || !data?.length) {
      console.error('Monthly fee generation failed', error);
      status.textContent = 'تعذر إصدار الكشف. تحقق من تفعيل إجراءات المالية ووجود تسعيرة ومدرس نشط لكل مادة.';
    } else {
      const result = data[0];
      status.textContent = 'صدر الكشف: ' + formatIQD(result.total_due_iqd) +
        '؛ رصيد مطبق: ' + formatIQD(result.credit_applied_iqd) +
        '؛ المتبقي: ' + formatIQD(result.remaining_due_iqd) + '.';
      await loadFinanceDashboard();
    }
    button.disabled = false;
  });

  document.getElementById('teacherPayoutForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const teacherId = document.getElementById('payoutTeacher').value;
    const amount = Number(document.getElementById('payoutAmount').value);
    const method = document.getElementById('payoutMethod').value;
    const reference = document.getElementById('payoutReference').value.trim();
    const verified = document.getElementById('payoutVerified').checked;
    const notes = document.getElementById('payoutNotes').value.trim();
    const status = document.getElementById('teacherPayoutStatus');
    const button = document.getElementById('postTeacherPayoutButton');
    if (!teacherId || !Number.isSafeInteger(amount) || amount <= 0 || (method === 'mastercard' && (!reference || !verified))) {
      status.textContent = 'تحقق من المدرس والمبلغ ومرجع Mastercard وتأكيد التحقق عند الدفع بالبطاقة.';
      return;
    }
    if (!confirm('تأكيد صرف ' + formatIQD(amount) + ' للمدرس المحدد؟')) return;
    button.disabled = true;
    const { data, error } = await db.rpc('institute_pay_teacher', {
      p_teacher_id: teacherId, p_amount_iqd: amount, p_payment_method: method,
      p_external_reference: method === 'mastercard' ? reference : null,
      p_notes: notes || null, p_mastercard_verified: method === 'mastercard' ? verified : false
    });
    if (error || !data?.length) {
      console.error('Teacher payout failed', error);
      status.textContent = 'تعذر تسجيل الصرف. قد يتجاوز المبلغ مستحقات المدرس أو رصيد الصندوق المتاح.';
    } else {
      status.textContent = 'تم تسجيل الصرف وتخصيص ' + formatIQD(data[0].allocated_iqd) + ' من مستحقات المدرس.';
      const teacherName = document.getElementById('payoutTeacher').selectedOptions[0]?.textContent || '—';
      printFinanceVoucher({title:'وصل صرف مستحقات مدرس',reference:String(data[0].payout_id || '').slice(0,8),personLabel:'اسم المدرس',person:teacherName,amount,method,date:new Date().toLocaleString('ar-IQ'),details:[{label:'المبلغ المخصص من المستحقات',value:formatIQD(data[0].allocated_iqd)}],notes});
      event.target.reset();
      bindFinancePaymentMethod('payoutMethod','payoutReferenceWrap','payoutVerifyWrap','payoutReference','payoutVerified');
      await loadFinanceDashboard();
    }
    button.disabled = false;
  });

  document.getElementById('expenseForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const category = document.getElementById('expenseCategory').value;
    const description = document.getElementById('expenseDescription').value.trim();
    const amount = Number(document.getElementById('expenseAmount').value);
    const method = document.getElementById('expenseMethod').value;
    const reference = document.getElementById('expenseReference').value.trim();
    const verified = document.getElementById('expenseVerified').checked;
    const status = document.getElementById('expenseStatus');
    const button = document.getElementById('postExpenseButton');
    if (!description || !Number.isSafeInteger(amount) || amount <= 0 || (method === 'mastercard' && (!reference || !verified))) {
      status.textContent = 'أدخل وصفاً ومبلغاً صحيحاً، وأكمل مرجع Mastercard وتأكيد التحقق عند الحاجة.';
      return;
    }
    if (!confirm('تأكيد تسجيل مصروف تشغيلي بمبلغ ' + formatIQD(amount) + '؟')) return;
    button.disabled = true;
    const { data, error } = await db.rpc('institute_post_expense', {
      p_category: category, p_description: description, p_amount_iqd: amount,
      p_payment_method: method, p_external_reference: method === 'mastercard' ? reference : null,
      p_attachment_path: null, p_mastercard_verified: method === 'mastercard' ? verified : false
    });
    if (error || !data?.length) {
      console.error('Institute expense posting failed', error);
      status.textContent = 'تعذر تسجيل المصروف. قد يتجاوز حصة المعهد المتاحة أو رصيد حساب الدفع.';
    } else {
      status.textContent = 'تم تسجيل المصروف. المتاح من حصة المعهد: ' + formatIQD(data[0].institute_share_available_iqd) + '.';
      printFinanceVoucher({title:'وصل صرف مصروف تشغيلي',reference:String(data[0].expense_id || '').slice(0,8),personLabel:'التصنيف',person:document.getElementById('expenseCategory').selectedOptions[0]?.textContent || category,amount,method,date:new Date().toLocaleString('ar-IQ'),details:[{label:'التفاصيل',value:description}],notes:''});
      event.target.reset();
      bindFinancePaymentMethod('expenseMethod','expenseReferenceWrap','expenseVerifyWrap','expenseReference','expenseVerified');
      await loadFinanceDashboard();
    }
    button.disabled = false;
  });

  async function loadPayrollData() {
    if (!db) return;
    const employeeSelect = document.getElementById('payrollEmployee');
    const periodSelect = document.getElementById('payrollPeriod');
    const list = document.getElementById('payrollPeriodsList');
    const { data, error } = await db.rpc('institute_list_manager_payroll_v2', { p_limit: 300 });
    if (error) {
      console.error('Payroll periods load failed', error);
      if (employeeSelect) employeeSelect.innerHTML = '<option value="">تعذر تحميل سجل الرواتب</option>';
      if (periodSelect) periodSelect.innerHTML = '<option value="">تعذر تحميل الاستحقاقات</option>';
      if (list) list.textContent = 'تعذر تحميل سجل استحقاقات الرواتب.';
      return;
    }
    const rows = data || [];
    // Employee selector is populated by the manager-scoped finance options RPC, including employees with no payroll history yet.
    if (periodSelect) periodSelect.innerHTML = '<option value="">اختر استحقاق الراتب</option>' + rows.filter(row => Number(row.remaining_iqd) > 0).map(row =>
      '<option value="' + escapeHtml(row.period_id) + '">' + escapeHtml(row.employee_name + ' — ' + String(row.pay_month).slice(0,7) + ' — متبقي ' + formatIQD(row.remaining_iqd)) + '</option>'
    ).join('');
    if (list) list.innerHTML = rows.length ? rows.map(row =>
      '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>' + escapeHtml(row.employee_name) + '</h3><p>' + escapeHtml(String(row.pay_month).slice(0,7)) + '</p></div><span class="manager-tag">استحقاق راتب</span></div><p><b>المستحق:</b> ' + escapeHtml(formatIQD(row.salary_due_iqd)) + ' · <b>المدفوع:</b> ' + escapeHtml(formatIQD(row.paid_iqd)) + ' · <b>المتبقي:</b> ' + escapeHtml(formatIQD(row.remaining_iqd)) + '</p></article>'
    ).join('') : '<div class="manager-empty">لا توجد استحقاقات رواتب مسجلة.</div>';
  }

  document.getElementById('employeeForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const name = document.getElementById('employeeName').value.trim();
    const job = document.getElementById('employeeJob').value.trim();
    const salary = Number(document.getElementById('employeeSalary').value);
    const status = document.getElementById('employeeStatus');
    const button = document.getElementById('saveEmployeeButton');
    if (name.length<2 || job.length<2 || !Number.isSafeInteger(salary) || salary<0) {
      status.textContent = 'تحقق من الاسم والوظيفة والراتب.';
      return;
    }
    button.disabled = true;
    const { error } = await db.rpc('institute_create_employee_v2', {
      p_full_name:name, p_job_title:job, p_default_salary_iqd:salary
    });
    if (error) {
      console.error('Employee create failed',error);
      status.textContent = 'تعذر حفظ الموظف. تحقق من تفعيل جدول الموظفين وصلاحيات المدير.';
    } else {
      status.textContent = 'تم حفظ الموظف.';
      event.target.reset();
      document.getElementById('employeeSalary').value = '250000';
      await loadPayrollData();
    }
    button.disabled = false;
  });

  document.getElementById('payrollPeriodForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const employeeId = document.getElementById('payrollEmployee').value;
    const month = document.getElementById('payrollMonth').value;
    const override = document.getElementById('payrollDue').value.trim();
    const status = document.getElementById('payrollPeriodStatus');
    const button = document.getElementById('createPayrollPeriodButton');
    if (!employeeId || !/^\\d{4}-\\d{2}$/.test(month) || (override && (!Number.isSafeInteger(Number(override)) || Number(override) < 0))) {
      status.textContent = 'اختر الموظف والشهر وأدخل استحقاقاً صحيحاً إن أردت تعديله.';
      return;
    }
    if (!confirm('تثبيت استحقاق راتب هذا الموظف لهذا الشهر؟ لا يمكن تكرار الشهر نفسه.')) return;
    button.disabled = true;
    try {
      const { error } = await db.rpc('institute_create_payroll_period_v2', {
        p_employee_id: employeeId, p_pay_month: month + '-01',
        p_salary_due_iqd: override ? Number(override) : null
      });
      if (error) throw error;
      status.textContent = 'تم تثبيت استحقاق الراتب لهذا الشهر.';
      event.target.reset();
      await loadPayrollData();
    } catch (error) {
      console.error('Payroll period creation failed', error);
      status.textContent = 'تعذر تثبيت الاستحقاق؛ قد يكون الشهر مسجلاً مسبقاً أو الموظف غير نشط.';
    } finally {
      button.disabled = false;
    }
  });

  bindFinancePaymentMethod('payrollMethod','payrollReferenceWrap','payrollVerifyWrap','payrollReference','payrollVerified');
  document.getElementById('payrollPaymentForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const periodId = document.getElementById('payrollPeriod').value;
    const amount = Number(document.getElementById('payrollAmount').value);
    const method = document.getElementById('payrollMethod').value;
    const reference = document.getElementById('payrollReference').value.trim();
    const verified = document.getElementById('payrollVerified').checked;
    const notes = document.getElementById('payrollNotes').value.trim();
    const status = document.getElementById('payrollPaymentStatus');
    const button = document.getElementById('payPayrollButton');
    if (!periodId || !Number.isSafeInteger(amount) || amount<=0 || (method==='mastercard' && (!reference || !verified))) {
      status.textContent = 'اختر الاستحقاق وأدخل مبلغاً صحيحاً، وأكمل بيانات Mastercard عند الدفع بالبطاقة.';
      return;
    }
    if (!confirm('تأكيد تسجيل دفعة الراتب بمبلغ '+formatIQD(amount)+'؟')) return;
    button.disabled = true;
    const { data,error } = await db.rpc('institute_payroll_employee',{
      p_payroll_period_id:periodId,p_amount_iqd:amount,p_payment_method:method,
      p_external_reference:method==='mastercard'?reference:null,p_notes:notes||null,
      p_mastercard_verified:method==='mastercard'?verified:false
    });
    if (error || !data?.length) {
      console.error('Payroll payment failed',error);
      status.textContent = 'تعذر تسجيل دفعة الراتب؛ قد تتجاوز المتبقي أو رصيد حصة المعهد/الصندوق.';
    } else {
      status.textContent = 'تم تسجيل دفعة الراتب. المتبقي لهذا الشهر: '+formatIQD(data[0].remaining_salary_iqd)+'.';
      const periodLabel = document.getElementById('payrollPeriod').selectedOptions[0]?.textContent || '—';
      printFinanceVoucher({title:'وصل صرف راتب موظف',reference:String(data[0].payroll_payment_id || '').slice(0,8),personLabel:'استحقاق الموظف',person:periodLabel,amount,method,date:new Date().toLocaleString('ar-IQ'),details:[{label:'المتبقي من استحقاق الراتب',value:formatIQD(data[0].remaining_salary_iqd)}],notes});
      event.target.reset();
      bindFinancePaymentMethod('payrollMethod','payrollReferenceWrap','payrollVerifyWrap','payrollReference','payrollVerified');
      await loadPayrollData();
      await loadFinanceDashboard();
    }
    button.disabled = false;
  });
  document.getElementById('refreshPayroll')?.addEventListener('click',loadPayrollData);

  document.getElementById('refreshFinance')?.addEventListener('click', () => { loadFinanceDashboard(); loadFinanceTestDashboard(); });
  document.getElementById('refreshMonthlyFinance')?.addEventListener('click', loadMonthlyFinanceReport);


  async function loadReceiptStudents() {
    const select = document.getElementById('receiptMembership');
    if (!db || !select) return;
    select.innerHTML = '<option value="">جارٍ تحميل الطلاب...</option>';
    const { data, error } = await db.from('institute_memberships')
      .select('id,application:institute_applications(student_name,student_phone)')
      .eq('membership_type', 'student').eq('status', 'approved').order('created_at', { ascending: false }).limit(1000);
    if (error) {
      console.error('Receipt membership list failed', error);
      select.innerHTML = '<option value="">تعذر تحميل الطلاب — تحقق من تفعيل جداول العضويات</option>';
      return;
    }
    select.innerHTML = '<option value="">اختر الطالب</option>' + (data || []).map(row => {
      const app = Array.isArray(row.application) ? row.application[0] : row.application;
      const name = app?.student_name || 'طالب دون اسم ظاهر';
      const phone = app?.student_phone ? ' — ' + app.student_phone : '';
      return '<option value="' + escapeHtml(row.id) + '">' + escapeHtml(name + phone) + '</option>';
    }).join('');
  }

  async function loadReceipts() {
    const target = document.getElementById('instituteReceiptsList');
    if (!db || !target) return;
    target.innerHTML = '<b>جارٍ تحميل الوصولات...</b>';
    const { data, error } = await db.rpc('institute_list_manager_receipts_v2', { p_limit: 200 });
    if (error) {
      console.error('Receipt list load failed', error);
      target.innerHTML = '<b>سجل الوصولات غير متاح حالياً.</b><p>تأكد من تجهيز إجراء القراءة المالي للمدير.</p>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<b>لا توجد وصولات مسجلة حتى الآن.</b>';
      return;
    }
    const printable = data.map(row => ({
      id: row.receipt_id, receipt_number: row.receipt_number,
      student_name: row.student_name, amount_iqd: row.amount_iqd,
      payment_method: row.payment_method, received_at: row.received_at,
      payer_name: row.payer_name, notes: row.notes
    }));
    target.innerHTML = printable.map(row => {
      const method = row.payment_method === 'cash' ? 'نقداً' : 'Mastercard';
      const date = new Date(row.received_at).toLocaleString('ar-IQ');
      return '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>وصل رقم ' + escapeHtml(row.receipt_number) + '</h3><p>' + escapeHtml(row.student_name || 'طالب') + '</p></div><span class="manager-tag">' + method + '</span></div><p><b>المبلغ:</b> ' + escapeHtml(formatIQD(row.amount_iqd)) + ' · <b>التاريخ:</b> ' + escapeHtml(date) + '</p><button type="button" data-print-receipt="' + escapeHtml(row.id) + '">طباعة نسخة الوصل</button></article>';
    }).join('');
    target.querySelectorAll('[data-print-receipt]').forEach(button => button.addEventListener('click', () => {
      const row = printable.find(item => item.id === button.dataset.printReceipt);
      if (row) printReceipt({...row, application: { application: { student_name: row.student_name } }});
    }));
  }


  function printFinanceVoucher({ title, reference, personLabel, person, amount, method, date, details = [], notes = '' }) {
    const area = document.getElementById('financePrintArea');
    if (!area) return;
    const rows = details.filter(item => item && item.value !== undefined && item.value !== null && item.value !== '')
      .map(item => '<p><b>' + escapeHtml(item.label) + ':</b> ' + escapeHtml(item.value) + '</p>').join('');
    area.innerHTML = '<article class="finance-voucher-paper"><header><h2>معهد جيل المستقبل</h2><p>GEEL AL-MUSTAQBAL INSTITUTE</p></header><h3>' + escapeHtml(title) + '</h3><div class="receipt-number">مرجع القيد: ' + escapeHtml(reference || '—') + '</div><p><b>' + escapeHtml(personLabel) + ':</b> ' + escapeHtml(person || '—') + '</p><p><b>المبلغ المصروف:</b> ' + escapeHtml(formatIQD(amount)) + '</p><p><b>طريقة الدفع:</b> ' + (method === 'cash' ? 'نقداً' : 'Mastercard') + '</p><p><b>التاريخ:</b> ' + escapeHtml(date || new Date().toLocaleString('ar-IQ')) + '</p>' + rows + (notes ? '<p><b>ملاحظات:</b> ' + escapeHtml(notes) + '</p>' : '') + '<div class="receipt-signatures"><span>توقيع المستلم</span><span>توقيع الإدارة وختم المعهد</span></div><small>وصل صرف داخلي — يحتفظ به ضمن سجلات المعهد.</small></article>';
    area.classList.remove('hidden');
    document.body.classList.add('finance-voucher-printing');
    window.print();
    document.body.classList.remove('finance-voucher-printing');
    area.classList.add('hidden');
  }

  function printReceipt(row, extra = {}) {
    const area = document.getElementById('receiptPrintArea');
    if (!area) return;
    const membership = Array.isArray(row.application) ? row.application[0] : row.application;
    const application = Array.isArray(membership?.application) ? membership.application[0] : membership?.application;
    const student = application?.student_name || document.getElementById('receiptMembership')?.selectedOptions?.[0]?.textContent || '—';
    const date = new Date(row.received_at || new Date().toISOString()).toLocaleString('ar-IQ');
    const method = row.payment_method === 'cash' ? 'نقداً' : 'Mastercard';
    area.innerHTML = '<div class="receipt-paper"><h2>معهد جيل المستقبل</h2><p>GEEL AL-MUSTAQBAL INSTITUTE</p><h3>وصل قبض</h3><div class="receipt-number">رقم الوصل: ' + escapeHtml(row.receipt_number) + '</div><p><b>اسم الطالب:</b> ' + escapeHtml(student) + '</p><p><b>المبلغ المقبوض:</b> ' + escapeHtml(formatIQD(row.amount_iqd)) + '</p><p><b>طريقة الدفع:</b> ' + method + '</p><p><b>التاريخ:</b> ' + escapeHtml(date) + '</p>' + (row.external_reference ? '<p><b>مرجع العملية:</b> ' + escapeHtml(row.external_reference) + '</p>' : '') + (extra.allocated_iqd !== undefined ? '<p><b>المخصص للمستحقات:</b> ' + escapeHtml(formatIQD(extra.allocated_iqd)) + '</p><p><b>رصيد الطالب المضاف:</b> ' + escapeHtml(formatIQD(extra.credit_added_iqd)) + '</p>' : '') + '<p><b>ملاحظات:</b> ' + escapeHtml(row.notes || '—') + '</p><div class="receipt-signatures"><span>توقيع المستلم</span><span>ختم المعهد</span></div><small>يرجى الاحتفاظ بهذا الوصل.</small></div>';
    area.classList.remove('hidden');
    window.print();
    area.classList.add('hidden');
  }

  const receiptMethod = document.getElementById('receiptMethod');
  function syncReceiptMethod() {
    const isCard = receiptMethod?.value === 'mastercard';
    document.getElementById('receiptReferenceWrap')?.classList.toggle('hidden', !isCard);
    document.getElementById('receiptVerifyWrap')?.classList.toggle('hidden', !isCard);
    const reference = document.getElementById('receiptReference');
    const verified = document.getElementById('receiptMastercardVerified');
    if (reference) reference.required = isCard;
    if (verified && !isCard) verified.checked = false;
  }
  receiptMethod?.addEventListener('change', syncReceiptMethod);

  let pendingReceiptRequestKey = null;
  const receiptRetryStorageKey = 'geelInstitutePendingReceiptV1';
  document.getElementById('receiptForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!db) return;
    const membershipId = document.getElementById('receiptMembership').value;
    const amount = Number(document.getElementById('receiptAmount').value);
    const method = document.getElementById('receiptMethod').value;
    const reference = document.getElementById('receiptReference').value.trim();
    const verified = document.getElementById('receiptMastercardVerified').checked;
    const payer = document.getElementById('receiptPayer').value.trim();
    const notes = document.getElementById('receiptNotes').value.trim();
    const status = document.getElementById('receiptFormStatus');
    const button = document.getElementById('postReceiptButton');
    if (!membershipId || !Number.isSafeInteger(amount) || amount <= 0) {
      status.textContent = 'اختر الطالب وأدخل مبلغاً صحيحاً موجباً بالدينار.';
      return;
    }
    if (method === 'mastercard' && (!reference || !verified)) {
      status.textContent = 'يتطلب دفع Mastercard رقم مرجع وتأكيد التحقق من العملية.';
      return;
    }
    if (!confirm('تأكيد تسجيل قبض فعلي بمبلغ ' + formatIQD(amount) + '؟ لا يمكن حذف الوصل بعد تسجيله.')) return;
    button.disabled = true;
    status.textContent = 'جارٍ تسجيل الدفعة وإصدار رقم الوصل...';
    // Persist the request key across reloads as well as retries. A changed
    // payload gets a fresh key; an uncertain retry with the same payload
    // reuses its original key and cannot create a second receipt.
    const receiptFingerprint = JSON.stringify([
      membershipId, amount, method, method === 'mastercard' ? reference : '',
      payer, notes, method === 'mastercard' ? verified : false
    ]);
    try {
      const savedRaw = localStorage.getItem(receiptRetryStorageKey);
      const saved = savedRaw ? JSON.parse(savedRaw) : null;
      if (saved?.fingerprint === receiptFingerprint && saved?.key) {
        pendingReceiptRequestKey = saved.key;
      } else {
        pendingReceiptRequestKey = crypto.randomUUID();
        localStorage.setItem(receiptRetryStorageKey, JSON.stringify({
          fingerprint: receiptFingerprint, key: pendingReceiptRequestKey
        }));
      }
    } catch (storageError) {
      console.warn('Receipt retry persistence unavailable; using in-page request key.', storageError);
      pendingReceiptRequestKey ||= crypto.randomUUID();
    }
    const { data, error } = await db.rpc('institute_post_student_receipt', {
      p_membership_id: membershipId,
      p_amount_iqd: amount,
      p_payment_method: method,
      p_external_reference: method === 'mastercard' ? reference : null,
      p_payer_name: payer || null,
      p_notes: notes || null,
      p_mastercard_verified: method === 'mastercard' ? verified : false,
      p_idempotency_key: pendingReceiptRequestKey
    });
    if (error || !data?.length) {
      console.error('Student receipt posting failed', error);
      status.textContent = error?.message?.includes('Could not find the function')
        ? 'إجراء تسجيل القبض غير منشور في قاعدة البيانات بعد. لم يتم تسجيل أي دفعة.'
        : 'تعذر تسجيل القبض. لم يتم تأكيد إصدار وصل؛ تحقق من البيانات وتفعيل الإجراءات المالية.';
      button.disabled = false;
      return;
    }
    const result = data[0];
    const selected = document.getElementById('receiptMembership').selectedOptions[0]?.textContent || '—';
    const { data: postedReceipt, error: postedReceiptError } = await db.from('institute_receipts')
      .select('id,receipt_number,membership_id,amount_iqd,payment_method,received_at,payer_name,external_reference,notes')
      .eq('id', result.receipt_id).single();
    const receipt = {
      ...(postedReceiptError || !postedReceipt ? {
        id: result.receipt_id, receipt_number: result.receipt_number,
        membership_id: membershipId, amount_iqd: amount, payment_method: method,
        received_at: new Date().toISOString(), payer_name: payer,
        external_reference: method === 'mastercard' ? reference : null, notes
      } : postedReceipt),
      application: { application: { student_name: selected } }
    };
    status.textContent = 'تم تسجيل القبض بنجاح. رقم الوصل: ' + result.receipt_number + '.';
    pendingReceiptRequestKey = null;
    try { localStorage.removeItem(receiptRetryStorageKey); } catch (_) {}
    printReceipt(receipt, { allocated_iqd: result.allocated_iqd, credit_added_iqd: result.credit_added_iqd });
    event.target.reset();
    syncReceiptMethod();
    await loadReceipts();
    await loadFinanceDashboard();
    button.disabled = false;
  });

  document.getElementById('refreshReceipts')?.addEventListener('click', async () => {
    await loadReceiptStudents();
    await loadReceipts();
  });


  async function loadManagerAssessments() {
    const list = document.getElementById('managerAssessmentList');
    const results = document.getElementById('managerAssessmentResults');
    const audit = document.getElementById('managerAssessmentAudit');
    if (!list || !db) return;
    list.innerHTML = '<div class="manager-empty">جارٍ تحميل الامتحانات...</div>';
    results.innerHTML = '<div class="manager-empty">اختر امتحاناً لعرض النتائج.</div>';
    audit.innerHTML = '';
    const { data, error } = await db.rpc('institute_list_manager_assessments_v2');
    if (error) {
      console.error('Manager assessment list failed', error);
      list.innerHTML = '<div class="manager-empty"><b>تعذر تحميل الامتحانات.</b><p>قد لا تكون إجراءات قاعدة البيانات الخاصة بهذه الميزة قد جُهزت بعد.</p></div>';
      return;
    }
    if (!data?.length) {
      list.innerHTML = '<div class="manager-empty">لا توجد امتحانات منشورة أو مغلقة حالياً.</div>';
      return;
    }
    list.innerHTML = data.map(row => '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>'+escapeHtml(row.title)+'</h3><p>'+escapeHtml(row.class_name)+' · '+escapeHtml(row.subject_name)+' · '+escapeHtml(row.teacher_name)+'</p></div><span class="manager-tag">'+(row.assessment_status==='closed'?'مغلق':'منشور')+'</span></div><p>'+escapeHtml(row.assessment_date)+' · '+(row.assessment_mode==='online'?'إلكتروني':'حضوري ورقي')+' · الدرجة من '+escapeHtml(row.max_score)+'</p><button type="button" data-manager-assessment="'+escapeHtml(row.assessment_id)+'">عرض سجل الطلبة والدرجات</button></article>').join('');
    list.querySelectorAll('[data-manager-assessment]').forEach(button => button.addEventListener('click', () => loadManagerAssessmentResults(button.dataset.managerAssessment)));
  }

  async function loadManagerAssessmentResults(assessmentId) {
    const target = document.getElementById('managerAssessmentResults');
    const audit = document.getElementById('managerAssessmentAudit');
    if (!target || !db) return;
    target.innerHTML = '<div class="manager-empty">جارٍ تحميل سجل النتائج...</div>';
    audit.innerHTML = '';
    const { data, error } = await db.rpc('institute_list_manager_group_results_v2', { p_assessment_id: assessmentId });
    if (error) {
      console.error('Manager assessment results failed', error);
      target.innerHTML = '<div class="manager-empty">تعذر تحميل نتائج هذا الامتحان.</div>';
      return;
    }
    if (!data?.length) {
      target.innerHTML = '<div class="manager-empty">لا توجد سجلات لهذا الامتحان.</div>';
      return;
    }
    const first = data[0];
    target.innerHTML = '<article class="manager-application-card"><div class="manager-panel-heading"><div><h3>'+escapeHtml(first.assessment_title)+'</h3><p>'+escapeHtml(first.class_name)+' · '+escapeHtml(first.subject_name)+' · '+escapeHtml(first.teacher_name)+'</p></div><span class="manager-tag">'+(first.assessment_status==='closed'?'مغلق':'منشور')+'</span></div><p><b>التاريخ:</b> '+escapeHtml(first.assessment_date)+' · <b>الدرجة الكاملة:</b> '+escapeHtml(first.max_score)+'</p><div class="table-scroll"><table><thead><tr><th>الطالب</th><th>حضور الامتحان</th><th>حالة النتيجة</th><th>الدرجة</th><th>ظهور الملاحظة</th><th>ملاحظة المدرس</th></tr></thead><tbody>'+data.map(row=>'<tr><td>'+escapeHtml(row.student_name)+'</td><td>'+escapeHtml(row.exam_attendance||'غير محدد')+'</td><td>'+escapeHtml(row.result_status)+'</td><td>'+escapeHtml(row.score??'—')+'</td><td>'+escapeHtml(row.feedback_visibility)+'</td><td>'+escapeHtml(row.teacher_feedback||'—')+'</td></tr>').join('')+'</tbody></table></div><button type="button" id="loadAssessmentAudit">عرض سجل تدقيق الدرجات</button></article>';
    document.getElementById('loadAssessmentAudit')?.addEventListener('click', async () => {
      audit.innerHTML = '<div class="manager-empty">جارٍ تحميل سجل التدقيق...</div>';
      const { data: events, error: auditError } = await db.rpc('institute_list_group_result_audit_v2', { p_assessment_id: assessmentId });
      if (auditError) {
        console.error('Manager result audit failed', auditError);
        audit.innerHTML = '<div class="manager-empty">تعذر تحميل سجل التدقيق.</div>';
        return;
      }
      audit.innerHTML = '<article class="manager-application-card"><h3>سجل تدقيق تغييرات الدرجات</h3>'+(events?.length ? '<div class="table-scroll"><table><thead><tr><th>الطالب</th><th>الحالة السابقة</th><th>الحالة الجديدة</th><th>الدرجة السابقة</th><th>الدرجة الجديدة</th><th>السبب</th><th>التاريخ</th></tr></thead><tbody>'+events.map(event=>'<tr><td>'+escapeHtml(data.find(row=>row.student_membership_id===event.student_membership_id)?.student_name||'—')+'</td><td>'+escapeHtml(event.old_status||'—')+'</td><td>'+escapeHtml(event.new_status||'—')+'</td><td>'+escapeHtml(event.old_score??'—')+'</td><td>'+escapeHtml(event.new_score??'—')+'</td><td>'+escapeHtml(event.reason||'—')+'</td><td>'+escapeHtml(new Date(event.changed_at).toLocaleString('ar-IQ'))+'</td></tr>').join('')+'</tbody></table></div>' : '<p>لا توجد تغييرات مسجلة.</p>')+'</article>';
    });
  }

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
    await loadTeacherAccounts();
    await loadTeacherApplications();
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
      if (panel === 'teachers') { loadTeachers(); loadTeacherAccounts(); }
      if (panel === 'academic') loadClasses();
      if (panel === 'assessments') loadManagerAssessments();
      if (panel === 'overview') loadManagerMetrics();
      if (panel === 'alerts') loadGuardianLinks();
      if (panel === 'finance') { loadFinanceDashboard(); loadFinanceTestDashboard(); loadFinanceActionOptions(); }
      if (panel === 'expenses') loadPayrollData();
      if (panel === 'reports') loadMonthlyFinanceReport();
      if (panel === 'receipts') { loadReceiptStudents(); loadReceipts(); }
    });
  });
  document.getElementById('refreshManagerAssessments')?.addEventListener('click', loadManagerAssessments);
  document.getElementById('refreshGuardianLinks')?.addEventListener('click', loadGuardianLinks);
  document.getElementById('guardianLinkStatus')?.addEventListener('change', loadGuardianLinks);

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
    await loadTeacherAccounts();
    await loadTeacherApplications();
    await loadManagerMetrics();
  });

  document.getElementById('managerLogoutButton')?.addEventListener('click', async () => {
    if (!confirm('تسجيل الخروج من لوحة مدير المعهد؟')) return;
    await db.auth.signOut();
    window.location.reload();
  });

  init().catch(error => { console.error('Institute access initialization failed', error); deny('تعذر التحقق من صلاحية الدخول حالياً.'); });
})();
