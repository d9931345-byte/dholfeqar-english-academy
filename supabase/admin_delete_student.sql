-- Run once in Supabase SQL Editor.
CREATE OR REPLACE FUNCTION public.admin_delete_student(p_student_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_student_name text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'غير مصرح: هذه العملية للمدير فقط';
  END IF;

  SELECT p.full_name INTO v_student_name
  FROM public.profiles AS p
  WHERE p.id = p_student_id AND p.role = 'student'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطالب غير موجود أو أن الحساب ليس حساب طالب';
  END IF;

  DELETE FROM public.exam_center_payment_requests WHERE student_id = p_student_id;
  DELETE FROM public.exam_center_purchases WHERE student_id = p_student_id;
  DELETE FROM public.exam_center_subscriptions WHERE student_id = p_student_id;
  DELETE FROM public.payment_requests WHERE student_id = p_student_id;

  -- Clear any reviewer reference that would otherwise block profile deletion.
  UPDATE public.exam_center_payment_requests
  SET reviewed_by = NULL
  WHERE reviewed_by = p_student_id;

  -- Cascades remove the profile, enrollments, exam attempts and exam sessions.
  DELETE FROM auth.users WHERE id = p_student_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'تعذر حذف حساب المصادقة للطالب';
  END IF;

  RETURN jsonb_build_object('success', true, 'student_name', v_student_name);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_student(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_student(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_student(uuid) TO authenticated;
