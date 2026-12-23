-- Run once, after admin.sql.

-- Only ONE owner can ever exist.
create unique index only_one_owner on public.admins ((true));

-- Lets the page ask "is this the owner?" without revealing anything else.
create function public.is_owner() returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- Every admin action now needs the owner AND a verified authenticator code.
create or replace function public.check_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Admins only';
  end if;
end $$;
