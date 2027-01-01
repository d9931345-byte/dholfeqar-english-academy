import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const adminDb = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const publicDb = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
const allowedOrigins = new Set([
  "https://dholfeqaracademy.com",
  "https://www.dholfeqaracademy.com",
  "https://d9931345-byte.github.io"
]);
const headers = (origin: string | null) => ({
  "Content-Type": "application/json",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  ...(origin && allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {})
});
const reply = (status: number, body: Record<string, unknown>, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: headers(origin) });
const normalizeUsername = (v: unknown) => String(v ?? "").trim().toLowerCase();
const validUsername = (v: string) => /^[a-z0-9_]{4,24}$/.test(v);
const validPassword = (v: unknown) => typeof v === "string" && v.length >= 8 && v.length <= 128;
const normalizePhoneDigits = (v: unknown) => String(v ?? "").replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) >= 0x6f0 ? digit.charCodeAt(0) - 0x6f0 : digit.charCodeAt(0) - 0x660)).replace(/[^0-9]/g, "");
const getBearer = (req: Request) => req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || "";
const sessionIdFromJwt = (token: string): string | null => {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch { return null; }
};
const hasActiveInstituteTeacherMapping = async (userId: string): Promise<boolean> => {
  const { data, error } = await adminDb.from("institute_teacher_accounts")
    .select("id,teacher_id,institute_teachers!inner(is_active)")
    .eq("user_id", userId)
    .eq("is_active", true)
    .eq("institute_teachers.is_active", true)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
};

const syncStudentActiveSession = async (userId: string, accessToken: string) => {
  const { data: profile, error: profileError } = await adminDb.from("profiles")
    .select("role,approval_status").eq("id", userId).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.role !== "student" || profile.approval_status !== "approved") {
    const { error } = await adminDb.from("student_active_sessions").delete().eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const now = new Date().toISOString();
  const { data: enrollment, error: enrollmentError } = await adminDb.from("enrollments")
    .select("id").eq("student_id", userId).eq("status", "active")
    .or("starts_at.is.null,starts_at.lte." + now)
    .or("ends_at.is.null,ends_at.gt." + now)
    .limit(1).maybeSingle();
  if (enrollmentError) throw enrollmentError;
  if (!enrollment) {
    const { error } = await adminDb.from("student_active_sessions").delete().eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const sessionId = sessionIdFromJwt(accessToken);
  if (!sessionId) throw new Error("Unable to identify the newly created auth session.");
  const { error } = await adminDb.from("student_active_sessions").upsert({
    user_id: userId, session_id: sessionId, updated_at: now
  }, { onConflict: "user_id" });
  if (error) throw error;
};
const hashText = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
};
const rateLimited = async (req: Request, action: string, limit: number) => {
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const ipHash = await hashText(ip);
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { count, error } = await adminDb.from("student_auth_rate_limits").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).eq("action", action).gte("created_at", cutoff);
  if (error) { console.error("rate limit lookup failed", error); return true; }
  if ((count || 0) >= limit) return true;
  const { error: insertError } = await adminDb.from("student_auth_rate_limits").insert({ ip_hash: ipHash, action });
  if (insertError) { console.error("rate limit record failed", insertError); return true; }
  return false;
};

const makeTempPassword = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
};

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" }, origin);
  if (origin && !allowedOrigins.has(origin)) return reply(403, { error: "Origin not allowed" }, origin);
  try {
    const body = await req.json();
    await adminDb.from("student_auth_rate_limits").delete().lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    const action = String(body?.action || "");
    if (action === "register") {
      if (await rateLimited(req, "register", 5)) return reply(429, { error: "محاولات التسجيل كثيرة من هذا الاتصال. حاول بعد عشر دقائق." }, origin);
      const username = normalizeUsername(body.username);
      const fullName = String(body.full_name || "").trim();
      const phone = normalizePhoneDigits(body.phone);
      const city = String(body.city || "").trim();
      const school = String(body.school_name || "").trim();
      const grade = String(body.grade_level || "");
      const password = body.password;
      const phoneDigits = phone.replace(/\D/g, "");
      const nameParts = fullName.split(/\s+/).filter(Boolean).length;
      if (nameParts < 4) return reply(400, { error: "يجب أن يتكون الاسم من أربعة أسماء على الأقل." }, origin);
      if (phoneDigits.length !== 11) return reply(400, { error: "رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط." }, origin);
      if (!city || !school || !["السادس الإعدادي", "الخامس الإعدادي", "الثالث المتوسط"].includes(grade)) return reply(400, { error: "يرجى إكمال المدينة والمدرسة والمرحلة الدراسية." }, origin);
      if (!validUsername(username)) return reply(400, { error: "اسم المستخدم يجب أن يكون 4–24 حرفاً إنجليزياً أو رقماً أو _." }, origin);
      if (!fullName || !phone || !city || !school || !["السادس الإعدادي", "الخامس الإعدادي", "الثالث المتوسط"].includes(grade) || !validPassword(password))
        return reply(400, { error: "يرجى التأكد من اكتمال البيانات وكلمة المرور (8 أحرف على الأقل)." }, origin);
      const { data: exists } = await adminDb.from("profiles").select("id").eq("username", username).maybeSingle();
      if (exists) return reply(409, { error: "اسم المستخدم مستخدم مسبقاً. اختر اسماً آخر." }, origin);
      const email = username + "@users.dholfeqar.invalid";
      const { data, error } = await adminDb.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name: fullName, phone, city, school_name: school, grade_level: grade }
      });
      if (error || !data.user) {
        const message = String(error?.message || "");
        if (/duplicate_student_profile/i.test(message)) return reply(409, { error: "توجد بيانات طالب مسجلة مسبقاً. تواصل مع الإدارة لاستعادة حسابك." }, origin);
        if (/already|duplicate/i.test(message)) return reply(409, { error: "اسم المستخدم مستخدم مسبقاً. اختر اسماً آخر." }, origin);
        console.error("registration createUser failed", error);
        return reply(400, { error: "تعذر إنشاء الحساب. تحقق من البيانات وحاول مجدداً." }, origin);
      }
      const { error: profileError } = await adminDb.from("profiles").update({ username, approval_status: "approved" }).eq("id", data.user.id);
      if (profileError) {
        await adminDb.auth.admin.deleteUser(data.user.id);
        console.error("registration profile update failed", profileError);
        return reply(500, { error: "تعذر إكمال ملف الحساب. لم يتم إنشاء حساب جزئي." }, origin);
      }
      const { data: signedIn, error: signInError } = await publicDb.auth.signInWithPassword({ email, password });
      if (signInError || !signedIn.session) {
        console.error("new username account auto sign-in failed", signInError);
        return reply(200, { success: true, auto_login: false, message: "تم إنشاء الحساب. سجّل الدخول باستخدام بياناتك." }, origin);
      }
      return reply(200, { success: true, auto_login: true, session: signedIn.session, user: signedIn.user, message: "تم إنشاء الحساب وتسجيل الدخول." }, origin);
    }

    if (action === "register_email") {
      if (await rateLimited(req, "register", 5)) return reply(429, { error: "محاولات التسجيل كثيرة من هذا الاتصال. حاول بعد عشر دقائق." }, origin);
      const email = String(body.email || "").trim().toLowerCase();
      const fullName = String(body.full_name || "").trim();
      const phone = normalizePhoneDigits(body.phone);
      const city = String(body.city || "").trim();
      const school = String(body.school_name || "").trim();
      const grade = String(body.grade_level || "");
      const password = body.password;
      const phoneDigits = phone.replace(/\D/g, "");
      const nameParts = fullName.split(/\s+/).filter(Boolean).length;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: "أدخل بريداً إلكترونياً صحيحاً." }, origin);
      if (nameParts < 4) return reply(400, { error: "يجب أن يتكون الاسم من أربعة أسماء على الأقل." }, origin);
      if (phoneDigits.length !== 11) return reply(400, { error: "رقم الهاتف يجب أن يتكون من 11 رقماً بالضبط." }, origin);
      if (!city || !school || !["السادس الإعدادي", "الخامس الإعدادي", "الثالث المتوسط"].includes(grade) || !validPassword(password))
        return reply(400, { error: "يرجى إكمال البيانات وكلمة المرور (8 أحرف على الأقل)." }, origin);
      const { data, error } = await adminDb.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name: fullName, phone, city, school_name: school, grade_level: grade }
      });
      if (error || !data.user) {
        const message = String(error?.message || "");
        if (/already|duplicate/i.test(message)) return reply(409, { error: "هذا البريد الإلكتروني مسجل مسبقاً. سجّل الدخول أو استخدم استعادة كلمة المرور." }, origin);
        console.error("email registration createUser failed", error);
        return reply(400, { error: "تعذر إنشاء الحساب بالبريد الإلكتروني. تحقق من البيانات وحاول مجدداً." }, origin);
      }
      const { error: profileError } = await adminDb.from("profiles")
        .update({ approval_status: "approved" }).eq("id", data.user.id);
      if (profileError) {
        await adminDb.auth.admin.deleteUser(data.user.id);
        console.error("email registration profile activation failed", profileError);
        return reply(500, { error: "تعذر تفعيل الحساب تلقائياً. لم يتم إنشاء حساب جزئي." }, origin);
      }
      const { data: signedIn, error: signInError } = await publicDb.auth.signInWithPassword({ email, password });
      if (signInError || !signedIn.session) {
        console.error("new email account auto sign-in failed", signInError);
        return reply(200, { success: true, auto_login: false, message: "تم إنشاء الحساب. سجّل الدخول باستخدام بريدك وكلمة المرور." }, origin);
      }
      return reply(200, { success: true, auto_login: true, session: signedIn.session, user: signedIn.user, message: "تم إنشاء الحساب وتسجيل الدخول." }, origin);
    }

    if (action === "teacher_login") {
      if (await rateLimited(req, "teacher_login", 15)) {
        return reply(429, { error: "محاولات الدخول كثيرة. حاول بعد عشر دقائق." }, origin);
      }
      const username = normalizeUsername(body.identifier || body.username);
      const password = body.password;
      if (!validUsername(username) || !validPassword(password)) {
        return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
      }
      const { data: teacherAccount, error: accountError } = await adminDb.from("institute_teacher_accounts")
        .select("user_id,institute_teachers!inner(is_active)")
        .eq("username", username)
        .eq("is_active", true)
        .eq("institute_teachers.is_active", true)
        .maybeSingle();
      if (accountError) {
        console.error("teacher identity lookup failed", accountError);
        return reply(503, { error: "خدمة دخول المدرسين غير مهيأة بعد. راجع الإدارة." }, origin);
      }
      if (!teacherAccount?.user_id) {
        return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
      }
      const teacherUserId = teacherAccount.user_id;
      let mapped = false;
      try {
        mapped = await hasActiveInstituteTeacherMapping(teacherUserId);
      } catch (mappingError) {
        console.error("teacher account mapping check failed", mappingError);
        return reply(503, { error: "خدمة دخول المدرسين غير مهيأة بعد. راجع الإدارة." }, origin);
      }
      if (!mapped) {
        return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
      }
      const { data: authData, error: userError } = await adminDb.auth.admin.getUserById(teacherUserId);
      const email = authData?.user?.email || "";
      if (userError || !email || authData?.user?.app_metadata?.account_type !== "institute_teacher") {
        return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
      }
      const { data, error } = await publicDb.auth.signInWithPassword({ email, password });
      if (error || !data.session || data.user.id !== teacherUserId) {
        return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
      }
      return reply(200, { session: data.session, user: data.user }, origin);
    }

    if (action === "login") {
      if (await rateLimited(req, "login", 15)) return reply(429, { error: "محاولات الدخول كثيرة. حاول بعد عشر دقائق." }, origin);
      const identifier = String(body.identifier || body.username || "").trim();
      const password = body.password;
      if (!identifier || !validPassword(password)) return reply(400, { error: "اسم المستخدم أو البريد الإلكتروني أو كلمة المرور غير صحيحة." }, origin);
      let email = identifier.toLowerCase();
      if (!identifier.includes("@")) {
        const username = normalizeUsername(identifier);
        if (!validUsername(username)) return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
        const { data: profile } = await adminDb.from("profiles").select("id")
          .eq("username", username).eq("role", "student").maybeSingle();
        if (!profile) return reply(401, { error: "اسم المستخدم أو كلمة المرور غير صحيحة." }, origin);
        const { data: authData, error: userError } = await adminDb.auth.admin.getUserById(profile.id);
        email = authData?.user?.email || "";
        if (userError || !email) return reply(401, { error: "تعذر تسجيل الدخول بهذا الحساب. تواصل مع الإدارة." }, origin);
      }
      const { data, error } = await publicDb.auth.signInWithPassword({ email, password });
      if (error || !data.session) return reply(401, { error: "اسم المستخدم/البريد أو كلمة المرور غير صحيحة." }, origin);
      try {
        await syncStudentActiveSession(data.user.id, data.session.access_token);
      } catch (sessionError) {
        console.error("active student session registration failed", sessionError);
        return reply(503, { error: "تعذر تأمين جلسة الدخول حالياً. حاول مجدداً بعد قليل." }, origin);
      }
      return reply(200, { session: data.session, user: data.user }, origin);
    }

    const token = getBearer(req);
    if (!token) return reply(401, { error: "يلزم تسجيل الدخول." }, origin);
    const { data: callerData, error: callerError } = await adminDb.auth.getUser(token);
    if (callerError || !callerData.user) return reply(401, { error: "جلسة الدخول غير صالحة." }, origin);
    const callerId = callerData.user.id;

    if (action === "logout") {
      const sessionId = sessionIdFromJwt(token);
      if (sessionId) {
        const { error } = await adminDb.from("student_active_sessions")
          .delete().eq("user_id", callerId).eq("session_id", sessionId);
        if (error) return reply(500, { error: "تعذر إنهاء جلسة الجهاز بأمان." }, origin);
      }
      return reply(200, { success: true }, origin);
    }
    const { data: callerProfile } = await adminDb.from("profiles").select("role").eq("id", callerId).maybeSingle();

    if (action === "change_temp_password") {
      const password = body.password;
      if (!validPassword(password)) return reply(400, { error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل." }, origin);
      const { data: profile } = await adminDb.from("profiles").select("role,must_change_password").eq("id", callerId).maybeSingle();
      if (profile?.role !== "student" || profile.must_change_password !== true) return reply(403, { error: "لا توجد مطالبة بتغيير كلمة المرور لهذا الحساب." }, origin);
      const { error } = await adminDb.auth.admin.updateUserById(callerId, { password });
      if (error) return reply(400, { error: "تعذر تحديث كلمة المرور. حاول مجدداً." }, origin);
      const { error: flagError } = await adminDb.from("profiles").update({ must_change_password: false }).eq("id", callerId);
      if (flagError) return reply(500, { error: "تم تحديث كلمة المرور لكن تعذر إكمال حالة الحساب. تواصل مع الإدارة." }, origin);
      return reply(200, { success: true }, origin);
    }

    if (action === "admin_reset_password") {
      if (callerProfile?.role !== "admin") return reply(403, { error: "هذه العملية متاحة للمدير فقط." }, origin);
      const studentId = String(body.student_id || "");
      const { data: student } = await adminDb.from("profiles").select("id,role,username").eq("id", studentId).maybeSingle();
      if (!student || student.role !== "student" || !student.username) return reply(404, { error: "إعادة التعيين من المدير متاحة لحسابات اسم المستخدم فقط." }, origin);
      const tempPassword = makeTempPassword();
      const { error } = await adminDb.auth.admin.updateUserById(studentId, { password: tempPassword });
      if (error) return reply(400, { error: "تعذر إعادة تعيين كلمة المرور." }, origin);
      const { error: flagError } = await adminDb.from("profiles").update({ must_change_password: true }).eq("id", studentId);
      if (flagError) return reply(500, { error: "تم تحديث كلمة المرور لكن تعذر تفعيل التغيير الإجباري. راجع الإدارة فوراً." }, origin);
      return reply(200, { success: true, temporary_password: tempPassword }, origin);
    }

    return reply(400, { error: "طلب غير معروف." }, origin);
  } catch (error) {
    console.error("student-auth unexpected error", error);
    return reply(500, { error: "حدث خطأ غير متوقع. حاول لاحقاً." }, origin);
  }
});