-- Revogar explicitamente EXECUTE da role anon nos helpers SECURITY DEFINER
REVOKE EXECUTE ON FUNCTION public.current_employee_id() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.current_employee_role() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_any_role(TEXT[]) FROM PUBLIC, anon;
