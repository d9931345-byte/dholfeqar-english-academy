(() => {
  const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
  const message = document.getElementById('accessMessage');
  const app = document.getElementById('instituteApp');
  const gate = document.getElementById('accessCheck');

  function deny(text) {
    message.textContent = text;
    gate.classList.remove('hidden');
    app.classList.add('hidden');
    app.setAttribute('aria-hidden', 'true');
  }

  function allow() {
    gate.classList.add('hidden');
    app.classList.remove('hidden');
    app.setAttribute('aria-hidden', 'false');
  }

  async function init() {
    if (!window.supabase?.createClient) {
      deny('تعذر تحميل خدمة التحقق. أعد تحميل الصفحة وحاول مجدداً.');
      return;
    }

    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    const { data, error } = await db.auth.getSession();
    if (error || !data?.session?.user?.id) {
      deny('هذه لوحة إدارة خاصة. سجّل الدخول بحساب المنصة أولاً.');
      return;
    }

    // Authorization is independent from academy profiles.role.
    // The RPC reads trusted app_metadata and is defined in the review-only SQL design.
    const { data: isManager, error: roleError } = await db.rpc('is_institute_admin');

    if (roleError) {
      console.error('Institute manager authorization check failed', roleError);
      deny('تم تسجيل الدخول، لكن صلاحية مدير المعهد غير مهيأة بعد. لم نستخدم صلاحية مدير الأكاديمية بديلاً عنها.');
      return;
    }

    if (isManager !== true) {
      deny('حسابك مسجل الدخول، لكن لا توجد له صلاحية مدير معهد. يجب أن تمنحها الإدارة بصورة مستقلة.');
      return;
    }

    allow();
  }

  document.querySelectorAll('[data-panel], [data-open-panel]').forEach(button => {
    button.addEventListener('click', () => {
      const panel = button.dataset.panel || button.dataset.openPanel;
      document.querySelectorAll('.manager-panel').forEach(item => item.classList.toggle('hidden', item.id !== 'panel-' + panel));
      document.querySelectorAll('.manager-nav-item').forEach(item => item.classList.toggle('active', item.dataset.panel === panel));
    });
  });

  init().catch(error => {
    console.error('Institute access initialization failed', error);
    deny('تعذر التحقق من صلاحية الدخول حالياً. حاول مجدداً.');
  });
})();
