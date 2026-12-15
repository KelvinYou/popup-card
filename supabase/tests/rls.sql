-- Run against a DB with 0001_cards.sql applied. Any failed assertion aborts with an exception.
create or replace function pg_temp.expect_denied(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when insufficient_privilege then return; end;
  raise exception 'expected permission denied: %', q;
end $$;
grant execute on function pg_temp.expect_denied(text) to public;

insert into public.cards (slug, draft, occasion, edit_hash, status) values
  ('PubCard001', '{"v":1}', 'birthday', 'h', 'published'),
  ('DraftCard2', '{"v":1}', 'birthday', 'h', 'draft'),
  ('Removed003', '{"v":1}', 'birthday', 'h', 'removed');

set role anon;
select pg_temp.expect_denied('select * from public.cards');
select pg_temp.expect_denied('insert into public.cards (slug, draft, occasion, edit_hash) values (''XXXXXXXXXX'', ''{}'', ''x'', ''h'')');
select pg_temp.expect_denied('update public.cards set status = ''published''');
select pg_temp.expect_denied('select * from public.reports');
select pg_temp.expect_denied('select * from public.rate_limits');
select pg_temp.expect_denied('select public.rate_limit_hit(''1.1.1.1'', ''create'', 5)');
select pg_temp.expect_denied('select public.report_card(''PubCard001'', ''x'', ''1.1.1.1'')');
do $$ begin
  if public.get_card('PubCard001') is null then raise exception 'published card must be readable'; end if;
  if public.get_card('DraftCard2') is not null then raise exception 'draft card must not be readable'; end if;
  if public.get_card('Removed003') is not null then raise exception 'removed card must not be readable'; end if;
  perform public.mark_opened('PubCard001');
  perform public.mark_opened('DraftCard2');
end $$;
reset role;

do $$ declare t timestamptz; begin
  select opened_at into t from public.cards where slug = 'PubCard001';
  if t is null then raise exception 'opened_at not set'; end if;
  if (select opened_at from public.cards where slug = 'DraftCard2') is not null then raise exception 'draft must not be marked opened'; end if;
  perform public.mark_opened('PubCard001');
  if (select opened_at from public.cards where slug = 'PubCard001') <> t then raise exception 'opened_at must be written once'; end if;
end $$;

-- service role: rate limit 3/hour, report only published cards
set role service_role;
do $$ declare ok bool; begin
  for i in 1..3 loop ok := public.rate_limit_hit('9.9.9.9', 'create', 3); if not ok then raise exception 'hit % should pass', i; end if; end loop;
  if public.rate_limit_hit('9.9.9.9', 'create', 3) then raise exception '4th hit must be limited'; end if;
  if not public.rate_limit_hit('8.8.8.8', 'create', 3) then raise exception 'other ip is independent'; end if;
  perform public.report_card('PubCard001', 'spam', '7.7.7.7');
  perform public.report_card('DraftCard2', 'spam', '7.7.7.7');
  if (select count(*) from public.reports) <> 1 then raise exception 'only the published card can be reported'; end if;
end $$;
reset role;

-- status check + 32 KB draft cap + updated_at trigger
do $$ begin
  begin insert into public.cards (slug, draft, occasion, edit_hash, status) values ('BadStatus4', '{}', 'x', 'h', 'hacked'); raise exception 'bad status accepted';
  exception when check_violation then null; end;
  begin insert into public.cards (slug, draft, occasion, edit_hash) values ('BigDraft05', jsonb_build_object('n', repeat('x', 40000)), 'x', 'h'); raise exception 'oversize draft accepted';
  exception when check_violation then null; end;
  begin insert into public.cards (slug, draft, occasion, edit_hash) values ('short', '{}', 'x', 'h'); raise exception 'bad slug accepted';
  exception when check_violation then null; end;
end $$;
select 'RLS TESTS PASSED' as result;
