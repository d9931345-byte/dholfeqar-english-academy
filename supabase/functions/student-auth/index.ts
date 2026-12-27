import { createClient } from "npm:@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("SUPABASE_URL")!;
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const PUBLISHABLE_KEY = publishableKeys.default;
const SECRET_KEY = secretKeys.default;

if (!PROJECT_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
  throw new Error("Missing required Supabase runtime configuration");
}

const admin = createClient(PROJECT_URL, SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const authClient = createClient(PROJECT_URL, PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const allowedOrigins = new Set([
  "https://dholfeqaracademy.com",
  "https://www.dholfeqaracademy.com",
  "https://d9931345-byte.github.io",
]);

const headersFor = (origin: string | null) => ({
  "Content-Type": "application/json",
  "Vary": "Origin",
  ...(origin && allowedOrigins.has(origin) ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  } : {}),
});

const reply = (body: Record<string, unknown>, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), { status, headers: headersFor(origin) });

const normalizedUsername = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const internalEmail = (username: string) => `${username}@users.dholfeqar.invalid`;

async function rateLimit(action: string, identifier: string, max: number) {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count, error } = await admin
    .from("registration_test_attempts")
    .select("id", { count: "exact", head: true })
    .eq("action", action)
    .eq("identifier", identifier)
    .gte("created_at", cutoff);
  if (error) throw new Error("Rate limit service unavailable");
  if ((count ?? 0) >= max) return false;
  const { error: insertError } = await admin
    .from("registration_test_attempts")
    .insert({ action, identifier });
  if (insertError) throw new Error("Rate limit service unavailable");
  return true;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: headersFor(origin) });
  }
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return reply({ error: "Origin not allowed" }, 403, origin);
  if (req.headers.get("apikey") !== PUBLISHABLE_KEY) return reply({ error: "Unauthorized" }, 401, origin);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "Invalid request" }, 400, origin);
  }

  const action = typeof body.action === "string" ? body.action : "";
  const username = normalizedUsername(body.username);
  if (!/^[a-z0-9_]{4,24}$/.test(username)) {
    return reply({ error: "اسم المستخدم يجب أن يكون 4 إلى 24 حرفاً أو رقماً أو _" }, 400, origin);
  }

  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ipKey = forwarded.slice(0, 64);

  try {
    if (action === "check_username") {
      if (!(await rateLimit("check_username", ipKey, 40))) {
        return reply({ error: "محاولات كثيرة، حاول بعد قليل" }, 429, origin);
      }
      const { data, error } = await admin
        .from("registration_test_profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();
      if (error) throw error;
      return reply({ available: !data }, 200, origin);
    }

    if (action === "register") {
      if (!(await rateLimit("register", ipKey, 5))) {
        return reply({ error: "تجاوزت عدد محاولات التسجيل، حاول لاحقاً" }, 429, origin);
      }
      const fullName = typeof body.full_name === "string" ? body.full_name.trim().replace(/\s+/g, " ") : "";
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      const city = typeof body.city === "string" ? body.city.trim() : "";
      const school = typeof body.school_name === "string" ? body.school_name.trim() : "";
      const grade = typeof body.grade_level === "string" ? body.grade_level : "";
      const password = typeof body.password === "string" ? body.password : "";
      const grades = ["السادس الإعدادي", "الخامس الإعدادي", "الثالث المتوسط"];
      if (fullName.length < 5 || fullName.length > 120 || phone.length < 7 || phone.length > 24 ||
          city.length < 2 || city.length > 80 || school.length < 2 || school.length > 120 ||
          !grades.includes(grade) || password.length < 8 || password.length > 72) {
        return reply({ error: "تحقق من الحقول المطلوبة؛ كلمة المرور 8 أحرف على الأقل" }, 400, origin);
      }

      const { data: existing, error: lookupError } = await admin
        .from("registration_test_profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) return reply({ error: "اسم المستخدم محجوز، اختر اسماً آخر" }, 409, origin);

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: internalEmail(username),
        password,
        email_confirm: true,
      });
      if (createError || !created.user) {
        return reply({ error: "تعذر إنشاء الحساب بهذه البيانات" }, 400, origin);
      }

      const { error: profileError } = await admin
        .from("registration_test_profiles")
        .insert({
          id: created.user.id,
          full_name: fullName,
          username,
          phone,
          city,
          school_name: school,
          grade_level: grade,
          approval_status: "pending",
        });

      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id);
        if (profileError.code === "23505") {
          return reply({ error: "اسم المستخدم محجوز، اختر اسماً آخر" }, 409, origin);
        }
        throw profileError;
      }
      return reply({ ok: true, approval_status: "pending", message: "تم إنشاء الطلب، الحساب بانتظار موافقة الإدارة" }, 201, origin);
    }

    if (action === "login") {
      if (!(await rateLimit("login", ipKey, 12)) ||
          !(await rateLimit("login", username, 8))) {
        return reply({ error: "محاولات دخول كثيرة، حاول بعد 15 دقيقة" }, 429, origin);
      }

      const { data: profile, error: profileError } = await admin
        .from("registration_test_profiles")
        .select("id, approval_status")
        .eq("username", username)
        .maybeSingle();

      if (profileError) throw profileError;
      if (!profile) return reply({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, 401, origin);
      if (profile.approval_status !== "approved") {
        return reply({ error: "حسابك بانتظار موافقة الإدارة" }, 403, origin);
      }

      const { data: sessionData, error: signInError } = await authClient.auth.signInWithPassword({
        email: internalEmail(username),
        password: typeof body.password === "string" ? body.password : "",
      });
      if (signInError || !sessionData.session) {
        return reply({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, 401, origin);
      }
      return reply({
        ok: true,
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
        expires_at: sessionData.session.expires_at,
        token_type: sessionData.session.token_type,
      }, 200, origin);
    }

    return reply({ error: "Unknown action" }, 400, origin);
  } catch (_error) {
    return reply({ error: "حدث خطأ مؤقت، حاول لاحقاً" }, 500, origin);
  }
});
