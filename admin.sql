-- Run once, after setup.sql and payments.sql.
create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.settings (
  id boolean primary key default true check (id),
  free_limit int not null default 5 check (free_limit between 0 and 100),
  monthly_price int not null default 99 check (monthly_price between 1 and 100000),
  yearly_price int not null default 799 check (yearly_price between 1 and 100000),
  notice text not null default '' check (length(notice) <= 200)
);
insert into public.settings default values;
alter table public.admins enable row level security;
alter table public.settings enable row level security;
create policy "everyone reads settings" on public.settings for select to anon, authenticated using (true);

create function public.check_admin() returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where user_id = auth.uid()) then
    raise exception 'Admins only';
  end if;
end $$;

create function public.admin_data(p_search text default '') returns json
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_admin();
  return json_build_object(
    'users', (select count(*) from auth.users),
    'pro', (select count(*) from public.subscriptions where expires_at > now()),
    'revenue', (select coalesce(sum(amount), 0) from public.payments where status = 'paid'),
    'month', (select coalesce(sum(amount), 0) from public.payments where status = 'paid' and created_at >= date_trunc('month', now())),
    'people', (select coalesce(json_agg(x), '[]') from (
      select u.email, s.expires_at from auth.users u left join public.subscriptions s on s.user_id = u.id
      where strpos(lower(u.email), lower(p_search)) > 0 order by u.created_at desc limit 50) x),
    'payments', (select coalesce(json_agg(x), '[]') from (
      select u.email, p.plan, p.amount, p.payment_id, p.created_at from public.payments p join auth.users u on u.id = p.user_id
      where p.status = 'paid' order by p.created_at desc limit 50) x),
    'settings', (select row_to_json(t) from public.settings t));
end $$;

-- p_days = 0 removes Pro
create function public.admin_set_pro(p_email text, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  perform public.check_admin();
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'No such user'; end if;
  if p_days <= 0 then delete from public.subscriptions where user_id = uid; return; end if;
  insert into public.subscriptions as s (user_id, plan, expires_at)
    values (uid, 'admin', now() + make_interval(days => p_days))
    on conflict (user_id) do update set expires_at = greatest(s.expires_at, now()) + make_interval(days => p_days);
end $$;

create function public.admin_save(p_limit int, p_monthly int, p_yearly int, p_notice text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.check_admin();
  update public.settings set free_limit = p_limit, monthly_price = p_monthly, yearly_price = p_yearly, notice = p_notice where id;
end $$;

revoke execute on function public.check_admin(), public.admin_data(text), public.admin_set_pro(text, int), public.admin_save(int, int, int, text) from public, anon;
grant execute on function public.admin_data(text), public.admin_set_pro(text, int), public.admin_save(int, int, int, text) to authenticated;

-- LAST STEP: sign up in the app first, then run this line alone with your Gmail:
-- insert into public.admins select id from auth.users where email = 'YOUR@gmail.com';
