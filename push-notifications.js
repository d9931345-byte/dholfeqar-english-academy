/* Isolated Web Push layer for DHOLFEQAR ACADEMY.
   Existing in-app notifications remain unchanged. */
(() => {
  'use strict';
  const db = window.academyDb;
  const VAPID_PUBLIC_KEY = 'BEbg7Zm5d7fXuOXfwj7Gojgbp-hIERtRdyVmA2Yi_0z7HTxFRjrZEcjIR-99h-3hCOP_6RuIfcO-KbDMFzmQ_UI';
  const FUNCTION_NAME = 'send-push-notification';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const b64ToBytes = value => {
    const padded = value + '='.repeat((4 - value.length % 4) % 4);
    const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  const bytesToB64 = value => btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const style = document.createElement('style');
  style.textContent = `
    .academy-push-card{margin:14px 0 20px;padding:20px;border:2px solid #c9a85e;border-radius:17px;background:linear-gradient(135deg,#fff8e8,#fffdf8);color:#17304d;box-shadow:0 7px 20px rgba(23,48,77,.09)}
    .academy-push-card h3{font-size:19px;color:#17304d}.academy-push-card .academy-push-primary{min-height:48px;padding:12px 20px;font-size:16px;font-weight:800;background:#173b60;color:#fff;border:1px solid #173b60;border-radius:11px}
    .academy-push-card .academy-push-primary:focus-visible{outline:3px solid #c9a85e;outline-offset:3px}
    .academy-push-card h3{margin:0 0 8px}.academy-push-card p{margin:6px 0 12px;line-height:1.7}
    .academy-push-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
    .academy-push-card button{cursor:pointer}.academy-push-status{display:block;margin-top:10px;font-size:.92rem}
    .academy-push-form{display:grid;gap:10px;margin-top:12px}.academy-push-form input,.academy-push-form textarea,.academy-push-form select{width:100%;padding:11px;border:1px solid #cbd4df;border-radius:9px;font:inherit;background:#fff;color:#17304d}
    .academy-push-form textarea{min-height:86px;resize:vertical}.academy-push-muted{font-size:.86rem;color:#64748b}
    .quick-admin-row .quick-push-retry{margin-top:8px}.quick-push-retry-status{display:block;margin-top:5px;font-size:.85rem}
  `;
  document.head.appendChild(style);

  function ensureStudentCard() {
    const dashboard = $('studentDashboard');
    if (!dashboard || $('academyPushStudentCard')) return;
    const card = document.createElement('section');
    card.id = 'academyPushStudentCard';
    card.className = 'academy-push-card';
    card.innerHTML = '<h3>🔔 لا تفوّت إعلانات الأكاديمية</h3><p>فعّل إشعارات الهاتف لتصلك المحاضرات والأسئلة والإعلانات الجديدة فور نشرها، حتى عندما لا تكون المنصة مفتوحة.</p><div class="academy-push-actions"><button class="academy-push-primary" id="academyPushEnable" type="button">🔔 تفعيل إشعارات الهاتف</button><button class="outline hidden" id="academyPushDisable" type="button">إيقاف الإشعارات على هذا الجهاز</button></div><small id="academyPushStudentStatus" class="academy-push-status" role="status" aria-live="polite"></small><p class="academy-push-muted">إذا كان الهاتف مطفأً تماماً، يظهر التنبيه بعد تشغيله واتصاله بالإنترنت، بحسب نظام الهاتف.</p>';
    const welcome = dashboard.querySelector('.student-welcome');
    if (welcome) welcome.insertAdjacentElement('afterend', card);
    else dashboard.prepend(card);
    $('academyPushEnable').addEventListener('click', enablePush);
    $('academyPushDisable').addEventListener('click', disablePush);
  }

  function ensureAdminPanel() {
    const home = $('adminHome');
    if (!home || $('academyPushAdminPanel')) return;
    const panel = document.createElement('section');
    panel.id = 'academyPushAdminPanel';
    panel.className = 'academy-push-card';
    panel.innerHTML = '<h3>🔔 إشعارات هاتف المدير</h3><p>فعّل هذا الجهاز حتى تصلك نسخة من الإشعارات التي ترسلها للطلاب.</p><div class="academy-push-actions"><button class="gold" id="academyPushAdminEnable" type="button">تفعيل إشعارات هاتفي</button><button class="outline hidden" id="academyPushAdminDisable" type="button">إيقاف الإشعارات على هذا الجهاز</button></div><small id="academyPushAdminDeviceStatus" class="academy-push-status" role="status" aria-live="polite"></small><hr style="border:0;border-top:1px solid rgba(190,153,83,.3);margin:16px 0"><h3>📣 إرسال إشعار إلى هواتف الطلاب</h3><p>أرسل إعلاناً فورياً للطلاب الذين فعّلوا إشعارات الهاتف.</p><div class="academy-push-form"><label>المستلمون<select id="academyPushTarget"><option value="all">جميع الطلاب المقبولين</option><option value="grade">مرحلة دراسية محددة</option></select></label><label id="academyPushGradeWrap" class="hidden">المرحلة<select id="academyPushGrade"><option value="السادس الإعدادي">السادس الإعدادي</option><option value="الخامس الإعدادي">الخامس الإعدادي</option><option value="الثالث المتوسط">الثالث المتوسط</option></select></label><label>عنوان الإشعار<input id="academyPushTitle" maxlength="80" value="إعلان من الأكاديمية"></label><label>نص الإشعار<textarea id="academyPushBody" maxlength="220" placeholder="اكتب الإعلان الذي سيظهر على هاتف الطالب"></textarea></label><div class="academy-push-actions"><button class="gold" id="academyPushSend" type="button">إرسال الإشعار</button></div><small class="academy-push-muted">سيصل الإشعار إلى الأجهزة التي وافق أصحابها على التفعيل فقط.</small><small id="academyPushAdminStatus" class="academy-push-status" role="status" aria-live="polite"></small></div>';
    const overview = home.querySelector('.admin-overview');
    if (overview) overview.insertAdjacentElement('afterend', panel); else home.prepend(panel);
    $('academyPushTarget').addEventListener('change', () => $('academyPushGradeWrap').classList.toggle('hidden', $('academyPushTarget').value !== 'grade'));
    $('academyPushSend').addEventListener('click', sendPush);
    $('academyPushAdminEnable').addEventListener('click', enablePush);
    $('academyPushAdminDisable').addEventListener('click', disablePush);
  }

  const withTimeout = (promise, ms, message) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))
  ]);

  async function getRegistration(status) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('هذا المتصفح لا يدعم إشعارات الهاتف.');
    if (!window.isSecureContext) throw new Error('يلزم فتح المنصة عبر اتصال HTTPS لتفعيل الإشعارات.');
    if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone && !matchMedia('(display-mode: standalone)').matches) {
      throw new Error('على iPhone أضف المنصة إلى الشاشة الرئيسية أولاً، ثم افتحها من الأيقونة وفعّل الإشعارات.');
    }
    if (Notification.permission === 'denied') throw new Error('إذن الإشعارات مرفوض من إعدادات الهاتف. فعّله من إعدادات التطبيق.');
    status.textContent = 'جارٍ التحقق من إذن الإشعارات...';
    const permission = Notification.permission === 'granted' ? 'granted' : await withTimeout(Notification.requestPermission(), 20000, 'انتهت مهلة طلب إذن الإشعارات. أعد فتح المنصة وحاول مجدداً.');
    if (permission !== 'granted') throw new Error('لم تتم الموافقة على إذن الإشعارات.');
    status.textContent = 'جارٍ تجهيز خدمة الإشعارات...';
    let registration = await navigator.serviceWorker.getRegistration('./');
    if (!registration) registration = await withTimeout(navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }), 15000, 'تعذر تسجيل خدمة الهاتف. أغلق المنصة وافتحها مجدداً.');
    if (!registration.active) {
      registration = await withTimeout(navigator.serviceWorker.ready, 15000, 'خدمة الهاتف لم تبدأ. حدّث المنصة ثم حاول مجدداً.');
    }
    if (!registration?.pushManager) throw new Error('خدمة الإشعارات غير جاهزة على هذا الجهاز. حدّث المنصة ثم أعد المحاولة.');
    status.textContent = 'جارٍ إنشاء اشتراك هذا الهاتف...';
    let subscription = await withTimeout(registration.pushManager.getSubscription(), 10000, 'تعذر فحص اشتراك الهاتف. أعد المحاولة.');
    if (!subscription) subscription = await withTimeout(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) }), 20000, 'تعذر إنشاء اشتراك الإشعارات. تأكد من تثبيت المنصة وتحديثها.');
    return subscription;
  }

  async function enablePush() {
    const status = $('academyPushStudentStatus') || $('academyPushAdminDeviceStatus');
    const button = $('academyPushEnable') || $('academyPushAdminEnable');
    if (!db || !status || !button) return;
    button.disabled = true; status.textContent = 'جارٍ تفعيل الإشعارات...';
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) throw new Error('سجّل الدخول أولاً.');
      const { data: profile, error: profileError } = await db.from('profiles').select('role,approval_status').eq('id', user.id).maybeSingle();
      if (profileError || !(profile?.role === 'admin' || (profile?.role === 'student' && profile?.approval_status === 'approved'))) throw new Error('هذه الخدمة متاحة للمدير والطلاب المقبولين فقط.');
      const sub = await getRegistration(status);
      const json = sub.toJSON();
      const { error } = await db.from('academy_push_subscriptions').upsert({
        user_id: user.id, endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth,
        platform: /iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : /android/i.test(navigator.userAgent) ? 'android' : 'web',
        updated_at: new Date().toISOString()
      }, { onConflict: 'endpoint' });
      if (error) throw error;
      status.textContent = 'تم تفعيل إشعارات الهاتف على هذا الجهاز بنجاح. 🔔';
      const disableButton = $('academyPushDisable') || $('academyPushAdminDisable');
      disableButton?.classList.remove('hidden');
      button.classList.add('hidden');
    } catch (error) {
      console.error('Push subscription failed', error);
      status.textContent = error.message || 'تعذر تفعيل الإشعارات. حاول مرة أخرى.';
    } finally { button.disabled = false; }
  }

  async function disablePush() {
    const status = $('academyPushStudentStatus') || $('academyPushAdminDeviceStatus');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await db.from('academy_push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }
      $('academyPushDisable')?.classList.add('hidden');
      $('academyPushEnable')?.classList.remove('hidden');
      $('academyPushAdminDisable')?.classList.add('hidden');
      $('academyPushAdminEnable')?.classList.remove('hidden');
      if (status) status.textContent = 'تم إيقاف الإشعارات على هذا الجهاز.';
    } catch (error) { status.textContent = error.message || 'تعذر إيقاف الإشعارات.'; }
  }

  async function refreshPushUI() {
    if (!db) return;
    const { data: { user } } = await db.auth.getUser();
    if (!user) return;
    const { data: profile } = await db.from('profiles').select('role,approval_status').eq('id', user.id).maybeSingle();
    if (profile?.role === 'admin') {
      ensureAdminPanel();
      installQuickQuestionRetry();
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          $('academyPushAdminEnable')?.classList.add('hidden');
          $('academyPushAdminDisable')?.classList.remove('hidden');
          const status = $('academyPushAdminDeviceStatus');
          if (status) status.textContent = 'إشعارات الهاتف مفعّلة على جهاز المدير.';
        }
      } catch (_) {}
    }
    if (profile?.role === 'student' && profile.approval_status === 'approved') {
      ensureStudentCard();
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          $('academyPushEnable')?.classList.add('hidden');
          $('academyPushDisable')?.classList.remove('hidden');
          $('academyPushStudentStatus').textContent = 'إشعارات الهاتف مفعّلة على هذا الجهاز.';
        }
      } catch (_) {}
    }
  }

  async function sendPush() {
    const button = $('academyPushSend'), status = $('academyPushAdminStatus');
    const title = $('academyPushTitle').value.trim(), body = $('academyPushBody').value.trim();
    const target = $('academyPushTarget').value, grade_level = $('academyPushGrade').value;
    if (!title || !body) { status.textContent = 'اكتب عنوان الإشعار ونصه أولاً.'; return; }
    if (target === 'grade' && !grade_level) { status.textContent = 'اختر المرحلة الدراسية.'; return; }
    if (!confirm('هل تريد إرسال هذا الإشعار الآن؟')) return;
    button.disabled = true; status.textContent = 'جارٍ إرسال الإشعار...';
    try {
      const { data, error } = await db.functions.invoke(FUNCTION_NAME, { body: { title, body, target, grade_level } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'تعذر إرسال الإشعار.');
      status.textContent = 'تم الإرسال. وصل إلى ' + data.sent + ' جهازاً، وتعذر الوصول إلى ' + data.failed + ' جهاز.';
      $('academyPushBody').value = '';
    } catch (error) {
      console.error('Push send failed', error);
      status.textContent = error.message || 'تعذر إرسال الإشعار. تحقق من إعداد الخدمة.';
    } finally { button.disabled = false; }
  }

  window.academySendContentPush = async function ({type,id,stage,title,body} = {}) {
    if (!db || !window.__isAcademyAdmin || !id || !stage) return {sent:false,reason:'missing_context'};
    const gradeMap = {
      'السادس الإعدادي':'السادس الإعدادي',
      'الخامس الإعدادي':'الخامس الإعدادي',
      'الثالث المتوسط':'الثالث المتوسط',
      sixth:'السادس الإعدادي', fifth:'الخامس الإعدادي', third:'الثالث المتوسط'
    };
    const grade_level = gradeMap[String(stage).trim()];
    const allowedTypes = ['lesson','material','quick_question','academy_exam','course_exam'];
    if (!grade_level || !allowedTypes.includes(type)) {
      console.warn('Automatic push skipped: unsupported stage or content type.', {type,stage});
      return {sent:false,reason:'unsupported_target'};
    }
    try {
      const {data,error} = await db.functions.invoke(FUNCTION_NAME, {
        body:{title:String(title||'محتوى جديد').slice(0,80),body:String(body||'تم نشر محتوى جديد في الأكاديمية.').slice(0,220),target:'grade',grade_level,content_type:type,content_id:id}
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Push notification failed');
      if (data?.duplicate) return {sent:false,reason:'duplicate',data};
      return {sent:true,data};
    } catch (error) {
      console.warn('Automatic content push failed; publication remains successful:', error);
      return {sent:false,reason:'delivery_failed'};
    }
  };

  // Adds a one-time recovery action only to already-published quick questions.
  // It uses the normal authenticated content-push path and never republishes or edits a question.
  function installQuickQuestionRetry() {
    const box = $('quickAdminList');
    if (!box || box.dataset.pushRetryObserver === '1') return;
    box.dataset.pushRetryObserver = '1';
    const decorate = () => {
      if (!window.__isAcademyAdmin) return;
      box.querySelectorAll('.quick-admin-row').forEach(row => {
        const deleteButton = row.querySelector('.quick-delete[data-id]');
        if (!deleteButton || row.querySelector('.quick-push-retry')) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'outline quick-push-retry';
        button.textContent = 'إرسال إشعار لهذا السؤال';
        const status = document.createElement('small');
        status.className = 'quick-push-retry-status';
        status.setAttribute('role','status');
        button.addEventListener('click', async () => {
          if (!confirm('إرسال إشعار نشر السؤال إلى طلاب المرحلة المرتبط بها؟')) return;
          button.disabled = true;
          status.textContent = 'جارٍ إرسال الإشعار...';
          try {
            const id = deleteButton.dataset.id;
            const {data:question,error} = await db.from('quick_questions').select('id,stage,is_published,question_type').eq('id',id).maybeSingle();
            if (error || !question) throw new Error('تعذر قراءة السؤال.');
            if (!question.is_published || question.question_type !== 'quiz') throw new Error('هذا الإجراء متاح للأسئلة التعليمية المنشورة فقط.');
            const stageNames = {sixth:'السادس الإعدادي',fifth:'الخامس الإعدادي',third:'الثالث المتوسط'};
            const stageName = stageNames[question.stage];
            if (!stageName) throw new Error('مرحلة السؤال غير معروفة.');
            const result = await window.academySendContentPush({type:'quick_question',id:question.id,stage:question.stage,title:'سؤال مباشر جديد',body:'تم نشر سؤال جديد في قسم الأسئلة المباشرة لمرحلتك.'});
            if (!result?.sent) {
              if (result?.reason === 'duplicate') {
                status.textContent = 'سبق تسجيل معالجة إشعار هذا السؤال؛ لم تُجرَ محاولة إرسال جديدة.';
                button.textContent = 'سبق معالجة الإشعار';
                return;
              }
              throw new Error('تعذر إرسال الإشعار. تحقق من سجل الخدمة.');
            }
            const delivered = Number(result.data?.sent || 0);
            const failed = Number(result.data?.failed || 0);
            status.textContent = delivered > 0
              ? 'تم الإرسال إلى ' + delivered + ' جهاز، وتعذر الوصول إلى ' + failed + ' جهاز.'
              : 'لم يصل الإشعار إلى أي جهاز؛ يمكنك المحاولة مجدداً بعد التأكد من تفعيل الأجهزة.';
            button.textContent = delivered > 0 ? 'تم إرسال الإشعار' : 'إعادة محاولة الإرسال';
          } catch (error) {
            status.textContent = error.message || 'تعذر إرسال الإشعار.';
            button.disabled = false;
          }
        });
        deleteButton.insertAdjacentElement('beforebegin',button);
        button.insertAdjacentElement('afterend',status);
      });
    };
    new MutationObserver(decorate).observe(box,{childList:true,subtree:true});
    decorate();
  }

  function init() {
    if (!db) return;
    db.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) return;
      setTimeout(refreshPushUI, 0);
    });
    refreshPushUI().catch(console.error);
    setTimeout(refreshPushUI, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();