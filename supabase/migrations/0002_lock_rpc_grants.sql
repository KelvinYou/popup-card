-- Supabase's default privileges grant EXECUTE to anon/authenticated directly, so `revoke ... from public` in 0001 is not enough.
revoke execute on function public.report_card(text, text, text) from anon, authenticated;
revoke execute on function public.get_card(text), public.mark_opened(text) from authenticated;
revoke execute on function public.touch_updated_at() from anon, authenticated;
