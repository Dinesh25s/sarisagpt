create table public.profiles (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
grant select, insert(display_name), update(display_name) on public.profiles to authenticated;
create policy read_profile on public.profiles for select to authenticated
  using (owner_id = (select auth.uid()));
create policy create_profile on public.profiles for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy change_profile on public.profiles for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
