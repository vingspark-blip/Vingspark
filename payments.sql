-- Run once in Supabase SQL Editor (after setup.sql).
create table public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null,
  expires_at timestamptz not null
);
create table public.payments (
  order_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan text not null check (plan in ('monthly','yearly')),
  amount int not null,
  payment_id text,
  status text not null default 'created',
  created_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
create policy "read own subscription" on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

-- Activates a paid order exactly once. Only the server can call it.
create function public.grant_plan(p_order text, p_payment text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.payments; span interval;
begin
  update public.payments set status = 'paid', payment_id = p_payment
    where order_id = p_order and status = 'created' returning * into o;
  if not found then return; end if;
  span := case o.plan when 'yearly' then interval '1 year' else interval '1 month' end;
  insert into public.subscriptions as s (user_id, plan, expires_at)
    values (o.user_id, o.plan, now() + span)
    on conflict (user_id) do update
    set plan = excluded.plan, expires_at = greatest(s.expires_at, now()) + span;
end $$;
revoke execute on function public.grant_plan(text, text) from public, anon, authenticated;
grant execute on function public.grant_plan(text, text) to service_role;
