-- Phase 1: member status, leave history and privacy consent records.
-- Existing members are migrated without changing their current identity or attendance links.

alter table public.members
  add column if not exists member_status text not null default 'active',
  add column if not exists leave_start_date date,
  add column if not exists leave_end_date date,
  add column if not exists status_changed_at timestamptz,
  add column if not exists status_changed_by uuid references auth.users(id);

update public.members
set member_status = 'former'
where leave_date is not null and member_status = 'active';

alter table public.members drop constraint if exists members_member_status_check;
alter table public.members add constraint members_member_status_check
  check (member_status in ('active','on_leave','transition','former'));

create table if not exists public.member_leaves (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  start_date date not null,
  end_date date,
  reason text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (length(trim(reason)) between 2 and 1000)
);
create index if not exists member_leaves_member_date_idx
  on public.member_leaves(member_id, start_date desc);

create table if not exists public.member_consents (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  consent_type text not null,
  status text not null check (status in ('granted','denied','revoked')),
  recorded_on date not null default current_date,
  valid_until date,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (length(trim(consent_type)) between 2 and 120),
  check (valid_until is null or valid_until >= recorded_on)
);
create index if not exists member_consents_member_date_idx
  on public.member_consents(member_id, recorded_on desc);

alter table public.member_leaves enable row level security;
alter table public.member_consents enable row level security;

-- Leave history is visible only to authorized leadership and administrators.
drop policy if exists "member leaves staff read" on public.member_leaves;
create policy "member leaves staff read" on public.member_leaves
  for select to authenticated
  using (public.current_juvis_role() in ('admin','jf_wart','jf_stellvertreter','betreuer'));

drop policy if exists "member leaves leadership insert" on public.member_leaves;
create policy "member leaves leadership insert" on public.member_leaves
  for insert to authenticated
  with check (public.current_juvis_role() in ('admin','jf_wart','jf_stellvertreter') and created_by = auth.uid());

-- No deletion of leave history: corrections are recorded as a new entry.
drop policy if exists "member consents leadership read" on public.member_consents;
create policy "member consents leadership read" on public.member_consents
  for select to authenticated
  using (public.current_juvis_role() in ('admin','jf_wart','jf_stellvertreter'));

drop policy if exists "member consents leadership insert" on public.member_consents;
create policy "member consents leadership insert" on public.member_consents
  for insert to authenticated
  with check (public.current_juvis_role() in ('admin','jf_wart','jf_stellvertreter') and recorded_by = auth.uid());

-- Consent history is append-only. A new row documents a changed or withdrawn consent.
grant select, insert on public.member_leaves to authenticated;
grant select, insert on public.member_consents to authenticated;

-- Record a leave and update the member status in one transaction.
create or replace function public.juvis_record_member_leave(
  p_member_id uuid,
  p_start_date date,
  p_end_date date,
  p_reason text
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if public.current_juvis_role() not in ('admin','jf_wart','jf_stellvertreter') then
    raise exception 'Keine Berechtigung zur Verwaltung von Beurlaubungen.';
  end if;
  if p_start_date is null or (p_end_date is not null and p_end_date < p_start_date)
     or p_reason is null or length(trim(p_reason)) < 2 or length(trim(p_reason)) > 1000 then
    raise exception 'Ungültige Angaben zur Beurlaubung.';
  end if;

  insert into public.member_leaves(member_id,start_date,end_date,reason,created_by)
  values(p_member_id,p_start_date,p_end_date,trim(p_reason),auth.uid());

  update public.members
  set member_status = 'on_leave',
      leave_start_date = p_start_date,
      leave_end_date = p_end_date,
      status_changed_at = now(),
      status_changed_by = auth.uid()
  where id = p_member_id;

  if not found then
    raise exception 'Mitglied wurde nicht gefunden.';
  end if;
end;
$$;

revoke all on function public.juvis_record_member_leave(uuid,date,date,text) from public;
grant execute on function public.juvis_record_member_leave(uuid,date,date,text) to authenticated;
