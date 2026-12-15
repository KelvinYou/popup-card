-- Pop-up card backend. RLS is on for every table and there are NO policies:
-- anon reaches data only through the security-definer RPCs below; edge functions use the service role.

create table public.cards (
  slug           text primary key check (slug ~ '^[A-Za-z0-9]{10}$'),
  draft          jsonb not null check (pg_column_size(draft) <= 32768),
  occasion       text not null,
  edit_hash      text not null,
  status         text not null default 'draft' check (status in ('draft', 'published', 'removed')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  opened_at      timestamptz,
  last_viewed_at timestamptz
);

create table public.reports (
  id         bigint generated always as identity primary key,
  slug       text not null references public.cards (slug) on delete cascade,
  reason     text check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  ip           text not null,
  bucket       text not null check (bucket in ('create', 'upload', 'report')),
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (ip, bucket, window_start)
);

alter table public.cards enable row level security;
alter table public.reports enable row level security;
alter table public.rate_limits enable row level security;
revoke all on public.cards, public.reports, public.rate_limits from anon, authenticated;

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger cards_touch before update on public.cards for each row execute function public.touch_updated_at();

-- Count one hit for (ip, bucket) in the current hour; false once over `max_per_hour`.
create function public.rate_limit_hit(p_ip text, p_bucket text, p_max int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.rate_limits as r (ip, bucket, window_start, count)
  values (p_ip, p_bucket, date_trunc('hour', now()), 1)
  on conflict (ip, bucket, window_start) do update set count = r.count + 1
  returning r.count into n;
  return n <= p_max;
end $$;
revoke all on function public.rate_limit_hit(text, text, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, text, int) to service_role;

-- Read one published card by slug (never a list).
create function public.get_card(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('slug', slug, 'draft', draft, 'occasion', occasion)
  from public.cards where slug = p_slug and status = 'published'
$$;

-- First open sets opened_at once; last_viewed_at at most once per day.
create function public.mark_opened(p_slug text) returns void
language sql security definer set search_path = '' as $$
  update public.cards
     set opened_at = coalesce(opened_at, now()),
         last_viewed_at = case when last_viewed_at is null or last_viewed_at < now() - interval '1 day' then now() else last_viewed_at end
   where slug = p_slug and status = 'published'
     and (opened_at is null or last_viewed_at is null or last_viewed_at < now() - interval '1 day')
$$;

create function public.report_card(p_slug text, p_reason text, p_ip text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not public.rate_limit_hit(coalesce(p_ip, 'unknown'), 'report', 10) then return false; end if;
  insert into public.reports (slug, reason)
  select slug, left(p_reason, 500) from public.cards where slug = p_slug and status = 'published';
  return true;
end $$;

revoke all on function public.get_card(text), public.mark_opened(text), public.report_card(text, text, text) from public;
grant execute on function public.get_card(text), public.mark_opened(text) to anon;
-- report_card takes the caller IP, which anon could forge; only the edge function (service role) may call it.
grant execute on function public.report_card(text, text, text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('card-photos', 'card-photos', true, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;
