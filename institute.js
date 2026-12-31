(() => {
  const SUPABASE_URL = 'https://zgaedqrrbneesvlsuylp.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_vR4pbY04Kn-g6FFtZJOL2g_Qi4BXFAV';
  const message = document.getElementById('accessMessage');
  const app = document.getElementById('instituteApp');
  const gate = document.getElementById('accessCheck');
  function deny(text) { message.textContent = text; gate.classList.remove('hidden'); app.classList.add('hidden'); app.setAttribute('aria-hidden', 'true'); }
  async function init() {
    if (!window.supabase?.createClient) { deny('تعذر تحميل خدمة التحقق. أعد تحميل الصفحة وحاول مجدداً.'); return; }
    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const {data:sessionData,error:sessionError}=await db.auth.getSession();
    if(sessionError||!sessionData?.session?.user?.id){deny('هذا القسم خاص بإدارة المعهد. سجّل الدخول بحساب المدير من المنصة أولاً.');return;}
    const {data:profile,error:profileError}=await db.from('profiles').select('role').eq('id',sessionData.session.user.id).maybeSingle();
    if(profileError||profile?.role!=='admin'){deny('ليس لديك صلاحية الدخول إلى إدارة معهد جيل المستقبل.');return;}
    gate.classList.add('hidden');app.classList.remove('hidden');app.setAttribute('aria-hidden','false');
  }
  init().catch(()=>deny('تعذر التحقق من الصلاحية حالياً. حاول مجدداً.'));
})();