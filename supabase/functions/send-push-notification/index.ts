import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.50.0";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://dholfeqaracademy.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin"
};

Deno.serve(async (req: Request) => {
  let claimedEventKey: string | null = null;
  let deliverySucceeded = false;
  const origin = req.headers.get("origin") || "";
  const allowedOrigins = ["https://dholfeqaracademy.com", "https://www.dholfeqaracademy.com", "https://d9931345-byte.github.io"];
  const headers = { ...corsHeaders, "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : "https://dholfeqaracademy.com" };
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });

  try {
    if (!allowedOrigins.includes(origin)) return Response.json({ error: "Origin not allowed" }, { status: 403, headers });
    const authorization = req.headers.get("authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return Response.json({ error: "Authentication required" }, { status: 401, headers });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY")!;
    const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY")!;
    if (!vapidPublic || !vapidPrivate) return Response.json({ error: "Push service is not configured" }, { status: 503, headers });

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return Response.json({ error: "Invalid session" }, { status: 401, headers });
    const { data: adminProfile, error: profileError } = await userClient.from("profiles").select("role").eq("id", userData.user.id).maybeSingle();
    if (profileError || adminProfile?.role !== "admin") return Response.json({ error: "Administrator access required" }, { status: 403, headers });

    const input = await req.json();
    const title = String(input.title || "").trim().slice(0, 80);
    const body = String(input.body || "").trim().slice(0, 220);
    const target = input.target === "grade" ? "grade" : input.target === "all" ? "all" : "";
    const gradeLevel = String(input.grade_level || "").trim();
    const validGrades = ["السادس الإعدادي", "الخامس الإعدادي", "الثالث المتوسط"];
    if (!title || !body || !target || (target === "grade" && !validGrades.includes(gradeLevel))) {
      return Response.json({ error: "Invalid notification data" }, { status: 400, headers });
    }

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // Content events are claimed once in the database so duplicate client requests
    // cannot send the same publication notification twice. Manual announcements
    // remain unchanged because they do not include content_type/content_id.
    const contentType = input.content_type == null ? "" : String(input.content_type);
    const contentId = input.content_id == null ? "" : String(input.content_id);
    if (contentType || contentId) {
      const allowedTypes = ["lesson", "material", "quick_question", "academy_exam", "course_exam"];
      if (!allowedTypes.includes(contentType) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(contentId)) {
        return Response.json({ error: "Invalid content event" }, { status: 400, headers });
      }
      const eventKey = `${contentType}:${contentId}`;
      const { error: claimError } = await admin.from("academy_content_push_events").insert({
        event_key: eventKey,
        content_type: contentType,
        entity_id: contentId,
        target_grade: gradeLevel,
        created_by: userData.user.id
      });
      if (claimError?.code === "23505") {
        return Response.json({ success: true, duplicate: true, sent: 0, failed: 0, message: "This publication notification was already processed." }, { headers });
      }
      if (claimError) throw claimError;
      claimedEventKey = eventKey;
    }

    let profilesQuery = admin.from("profiles").select("id").eq("role", "student").eq("approval_status", "approved");
    if (target === "grade") profilesQuery = profilesQuery.eq("grade_level", gradeLevel);
    const { data: profiles, error: profilesError } = await profilesQuery;
    if (profilesError) throw profilesError;
    // Include the authenticated administrator's own device so the sender can verify delivery.
    const userIds = [...new Set([...(profiles || []).map((p: { id: string }) => p.id), userData.user.id])];
    if (!userIds.length) return Response.json({ success: true, sent: 0, failed: 0, message: "No eligible students" }, { headers });

    const { data: subscriptions, error: subsError } = await admin.from("academy_push_subscriptions")
      .select("id,user_id,endpoint,p256dh,auth").in("user_id", userIds);
    if (subsError) throw subsError;
    webpush.setVapidDetails("https://dholfeqaracademy.com", vapidPublic, vapidPrivate);
    let sent = 0, failed = 0;
    for (const sub of subscriptions || []) {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ title, body, url: "/" }), { TTL: 60 * 60 * 24 });
        sent++;
        deliverySucceeded = true;
      } catch (error) {
        failed++;
        const statusCode = (error as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("academy_push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Push delivery failed", statusCode || error);
        }
      }
    }
    // Keep the idempotency claim if at least one device received the push.
    // If zero devices received it (including no active subscriptions), release the claim
    // so the administrator can safely retry the same publication later.
    if (claimedEventKey && !deliverySucceeded) {
      const { error: releaseError } = await admin.from("academy_content_push_events").delete().eq("event_key", claimedEventKey);
      if (releaseError) console.error("Could not release undelivered push claim", releaseError);
      claimedEventKey = null;
    }
    return Response.json({ success: true, sent, failed, recipients: userIds.length, devices: (subscriptions || []).length }, { headers });
  } catch (error) {
    console.error("send-push-notification error", error);
    if (claimedEventKey && !deliverySucceeded) {
      try {
        const cleanupClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
        const { error: releaseError } = await cleanupClient.from("academy_content_push_events").delete().eq("event_key", claimedEventKey);
        if (releaseError) console.error("Could not release failed push claim", releaseError);
      } catch (cleanupError) {
        console.error("Push claim cleanup failed", cleanupError);
      }
    }
    return Response.json({ error: "Unexpected push service error" }, { status: 500, headers });
  }
});
