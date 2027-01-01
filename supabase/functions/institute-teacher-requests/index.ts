import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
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
const subjects = ["اللغة الإنكليزية","الرياضيات","الفيزياء","الكيمياء","الأحياء","اللغة العربية","التربية الإسلامية"];
const stages = ["sixth_preparatory","third_intermediate"];
const digits = (v: unknown) => String(v ?? "").replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) >= 0x6f0 ? d.charCodeAt(0)-0x6f0 : d.charCodeAt(0)-0x660)).replace(/\D/g,"");
const hash = async (s: string) => {
  const b = new TextEncoder().encode(s), d = await crypto.subtle.digest("SHA-256",b);
  return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,"0")).join("");
};
const limited = async (req: Request) => {
  const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const cutoff = new Date(Date.now()-10*60*1000).toISOString();
  const ipHash = await hash(ip);
  const {count,error}=await admin.from("student_auth_rate_limits").select("id",{count:"exact",head:true}).eq("ip_hash",ipHash).eq("action","teacher_application").gte("created_at",cutoff);
  if(error || (count||0)>=4) return true;
  const {error:insertError}=await admin.from("student_auth_rate_limits").insert({ip_hash:ipHash,action:"teacher_application"});
  return !!insertError;
};
const temporaryPassword = () => {
  const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes=crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes,b=>alphabet[b%alphabet.length]).join("");
};
async function requireManager(req: Request) {
  const token=req.headers.get("Authorization")?.replace(/^Bearer\s+/i,"")||"";
  if(!token) return null;
  const {data,error}=await admin.auth.getUser(token);
  if(error||!data.user) return null;
  const {data:row,error:managerError}=await admin.from("institute_admins").select("user_id").eq("user_id",data.user.id).maybeSingle();
  if(managerError||!row) return null;
  return data.user;
}

Deno.serve(async req => {
  const origin=req.headers.get("Origin");
  if(req.method==="OPTIONS") return new Response("ok",{headers:headers(origin)});
  if(req.method!=="POST") return reply(405,{error:"Method not allowed"},origin);
  if(origin&&!allowedOrigins.has(origin)) return reply(403,{error:"Origin not allowed"},origin);
  try {
    const body=await req.json();
    const action=String(body?.action||"");

    if(action==="submit") {
      if(await limited(req)) return reply(429,{error:"محاولات الإرسال كثيرة. حاول بعد عشر دقائق."},origin);
      const fullName=String(body.full_name||"").trim();
      const phone=digits(body.phone);
      const selected=Array.isArray(body.subjects)?[...new Set(body.subjects.map(String))]:[];
      const selectedStages=Array.isArray(body.stages)?[...new Set(body.stages.map(String))]:[];
      const experience=Number(body.experience_years);
      const note=String(body.note||"").trim();
      if(fullName.length<3||fullName.length>120||!/^07\d{9}$/.test(phone)||
        selected.length!==1||selected.some(s=>!subjects.includes(s))||
        !selectedStages.length||selectedStages.some(s=>!stages.includes(s))||
        !Number.isInteger(experience)||experience<0||experience>60||note.length>1000)
        return reply(400,{error:"يرجى التحقق من الاسم والهاتف والمواد والمراحل وسنوات الخبرة."},origin);
      const {data,error}=await admin.from("institute_teacher_applications").insert({
        full_name:fullName,phone,subjects:selected,stages:selectedStages,experience_years:experience,note:note||null
      }).select("id,status,created_at").single();
      if(error) { console.error("teacher application insert failed",error); return reply(503,{error:"خدمة طلبات المدرسين غير مهيأة بعد."},origin); }
      return reply(200,{success:true,application:{id:data.id,status:data.status,created_at:data.created_at}},origin);
    }

    if(action==="change_own_password") {
      const token=req.headers.get("Authorization")?.replace(/^Bearer\s+/i,"")||"";
      if(!token) return reply(401,{error:"سجّل الدخول أولاً."},origin);
      const {data:auth,error:authError}=await admin.auth.getUser(token);
      if(authError||!auth.user||auth.user.app_metadata?.account_type!=="institute_teacher")
        return reply(403,{error:"هذه العملية متاحة لحساب مدرس معتمد فقط."},origin);
      const mapped=await admin.from("institute_teacher_accounts").select("id").eq("user_id",auth.user.id).eq("is_active",true).limit(1).maybeSingle();
      if(mapped.error||!mapped.data) return reply(403,{error:"حساب المدرس غير مرتبط حالياً بالمعهد."},origin);
      const password=String(body.new_password||"");
      if(password.length<10||password.length>128) return reply(400,{error:"يجب أن تتكون كلمة المرور الجديدة من 10 أحرف على الأقل."},origin);
      const {error:updateError}=await admin.auth.admin.updateUserById(auth.user.id,{password,app_metadata:{...auth.user.app_metadata,must_change_password:false}});
      if(updateError) return reply(400,{error:"تعذر تحديث كلمة المرور. حاول مجدداً."},origin);
      return reply(200,{success:true,message:"تم تغيير كلمة المرور بنجاح."},origin);
    }

    const manager=await requireManager(req);
    if(!manager) return reply(403,{error:"هذه العملية متاحة لمدير المعهد فقط."},origin);

    if(action==="list") {
      const {data,error}=await admin.from("institute_teacher_applications")
        .select("id,full_name,phone,subjects,stages,experience_years,note,status,manager_note,created_at,reviewed_at,teacher_id,auth_user_id")
        .order("created_at",{ascending:false}).limit(300);
      if(error) throw error;
      return reply(200,{applications:data||[]},origin);
    }

    if(action==="reject") {
      const id=String(body.application_id||"");
      const note=String(body.manager_note||"").trim();
      if(!id||note.length>1000) return reply(400,{error:"بيانات الطلب غير صحيحة."},origin);
      const {data,error}=await admin.from("institute_teacher_applications").update({
        status:"rejected",manager_note:note||null,reviewed_by:manager.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()
      }).eq("id",id).eq("status","pending").select("id").maybeSingle();
      if(error) throw error;
      if(!data) return reply(409,{error:"الطلب لم يعد بانتظار المراجعة."},origin);
      return reply(200,{success:true},origin);
    }

    if(action==="approve") {
      const id=String(body.application_id||"");
      const username=String(body.username||"").trim().toLowerCase();
      if(!id||!/^[a-z0-9_]{4,24}$/.test(username)) return reply(400,{error:"أدخل اسم مستخدم إنجليزياً من 4 إلى 24 رمزاً."},origin);
      const {data:application,error:loadError}=await admin.from("institute_teacher_applications").select("*").eq("id",id).eq("status","pending").maybeSingle();
      if(loadError||!application) return reply(409,{error:"الطلب غير موجود أو تمت مراجعته مسبقاً."},origin);
      if(!Array.isArray(application.subjects)||application.subjects.length!==1||!subjects.includes(application.subjects[0]))
        return reply(409,{error:"بيانات الطلب لا تطابق قاعدة مادة واحدة لكل مدرس. أوقفنا إنشاء الحساب للمراجعة."},origin);
      const {data:existing}=await admin.from("institute_teacher_logins").select("user_id").eq("username",username).maybeSingle();
      if(existing) return reply(409,{error:"اسم المستخدم مستخدم. اختر اسماً آخر."},origin);
      const {data:claim,error:claimError}=await admin.from("institute_teacher_applications").update({status:"provisioning",reviewed_by:manager.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("status","pending").select("id").maybeSingle();
      if(claimError||!claim) return reply(409,{error:"تعذر حجز الطلب للموافقة؛ حدّث القائمة وحاول مجدداً."},origin);

      const temp=temporaryPassword();
      const email=username+"@teachers.dholfeqar.invalid";
      let authId:string|null=null, teacherId:string|null=null;
      let finalizationUncertain=false;
      try {
        const {data:authData,error:authError}=await admin.auth.admin.createUser({
          email,password:temp,email_confirm:true,
          app_metadata:{account_type:"institute_teacher",must_change_password:true},
          user_metadata:{full_name:application.full_name,phone:application.phone}
        });
        if(authError||!authData.user) throw authError||new Error("Auth user creation failed");
        authId=authData.user.id;
        const {data:teacher,error:teacherError}=await admin.from("institute_teachers").insert({full_name:application.full_name,subject:application.subjects[0],is_active:true}).select("id").single();
        if(teacherError||!teacher) throw teacherError||new Error("Teacher record creation failed");
        teacherId=teacher.id;
        const {error:accountError}=await admin.from("institute_teacher_accounts").insert({teacher_id:teacherId,user_id:authId,is_active:true,created_by:manager.id});
        if(accountError) throw accountError;
        const {error:loginError}=await admin.from("institute_teacher_logins").insert({user_id:authId,username,created_by:manager.id});
        if(loginError) throw loginError;

        // The membership RPC is an idempotent, service-role-only operation.
        // Preserve all provisioned records if its outcome is uncertain.
        finalizationUncertain=true;
        const {data:membershipId,error:membershipError}=await admin.rpc("institute_ensure_teacher_membership",{
          p_teacher_id:teacherId,p_user_id:authId,p_manager_id:manager.id
        });
        if(membershipError||!membershipId) throw membershipError||new Error("Teacher membership creation returned no id");
        // Keep the provisioned records until the application row is confirmed
        // approved. A failed/ambiguous final update must never trigger cleanup
        // that would orphan or conflict with the newly created membership.

        const {data:approved,error:updateError}=await admin.from("institute_teacher_applications").update({
          status:"approved",teacher_id:teacherId,auth_user_id:authId,updated_at:new Date().toISOString()
        }).eq("id",id).eq("status","provisioning").select("id").maybeSingle();
        if(updateError) { finalizationUncertain=true; throw updateError; }
        if(!approved) throw new Error("Application approval finalization did not update the claimed provisioning row");
        finalizationUncertain=false;
        return reply(200,{success:true,teacher:{id:teacherId,username,temporary_password:temp},message:"تم إنشاء حساب المدرس. سلّم بيانات الدخول له عبر قناة خاصة، واطلب منه تغيير كلمة المرور فور الدخول."},origin);
      } catch(provisionError) {
        console.error("teacher provisioning failed",provisionError);
        const cleanupErrors: string[] = [];
        if(finalizationUncertain) {
          console.error("teacher approval finalization outcome is uncertain; preserving provisioned records for manager reconciliation");
          return reply(503,{error:"تعذر تأكيد نتيجة اعتماد الطلب. أبقينا الحساب والسجلات كما هي لتجنب حذف حساب قد يكون اعتُمد؛ يلزم فحص المدير قبل أي إعادة محاولة."},origin);
        }
        if(authId) {
          const {error:e}=await admin.from("institute_teacher_logins").delete().eq("user_id",authId);
          if(e) cleanupErrors.push("login mapping: "+e.message);
          const {error:a}=await admin.from("institute_teacher_accounts").delete().eq("user_id",authId);
          if(a) cleanupErrors.push("teacher account mapping: "+a.message);
        }
        if(teacherId) {
          const {error:t}=await admin.from("institute_teachers").delete().eq("id",teacherId);
          if(t) cleanupErrors.push("teacher record: "+t.message);
        }
        if(authId) {
          const {error:u}=await admin.auth.admin.deleteUser(authId);
          if(u) cleanupErrors.push("Auth user: "+u.message);
        }
        const {error:resetError}=await admin.from("institute_teacher_applications").update({
          status:cleanupErrors.length?"provisioning":"pending",
          manager_note:cleanupErrors.length
            ?"تعذر إكمال الإنشاء والتنظيف الآلي. يلزم تدخل المدير قبل إعادة المحاولة."
            :"تعذر إكمال إنشاء الحساب؛ يمكن إعادة المحاولة.",
          updated_at:new Date().toISOString()
        }).eq("id",id).eq("status","provisioning");
        if(resetError) cleanupErrors.push("application state: "+resetError.message);
        if(cleanupErrors.length) console.error("teacher provisioning cleanup requires manager review",cleanupErrors);
        return reply(503,{error:cleanupErrors.length
          ?"تعذر إكمال إنشاء الحساب والتنظيف التلقائي. بقي الطلب محجوزاً للمراجعة الإدارية؛ لا تعاود الموافقة قبل فحص السجلات."
          :"تعذر إنشاء حساب المدرس بالكامل. أُعيد الطلب إلى قائمة الانتظار ولم تُعرض بيانات دخول."},origin);
      }
    }
    return reply(400,{error:"Unsupported action"},origin);
  } catch(error) {
    console.error("institute-teacher-requests error",error);
    return reply(500,{error:"حدث خطأ غير متوقع أثناء معالجة طلب المدرس."},origin);
  }
});
