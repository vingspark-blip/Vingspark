-- Run once in Supabase SQL Editor. Allows Gmail only, one account per inbox.
create function public.one_gmail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare e text := lower(coalesce(new.email, '')); name text := split_part(lower(coalesce(new.email, '')), '@', 1);
begin
  if e !~ '^[a-z0-9.]+@(gmail|googlemail)\.com$' then
    raise exception 'Use a Gmail address without +';
  end if;
  -- Gmail ignores dots, so a.b@gmail.com and ab@gmail.com are the same inbox
  if exists (select 1 from auth.users u
    where u.id <> new.id and lower(u.email) ~ '@(gmail|googlemail)\.com$'
      and replace(split_part(lower(u.email), '@', 1), '.', '') = replace(name, '.', '')) then
    raise exception 'This Gmail already has an account';
  end if;
  return new;
end $$;
create trigger one_gmail before insert or update of email on auth.users
  for each row execute function public.one_gmail();
