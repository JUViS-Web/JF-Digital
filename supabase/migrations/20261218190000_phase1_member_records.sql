-- Phase 1: extend the existing JF Digital membership status model.
-- The live schema already has members.membership_status and jf_member_history.
-- Reuse those structures; do not create a second status column or history table.

alter table public.members
  drop constraint if exists members_membership_status_check;
alter table public.members
  add constraint members_membership_status_check
  check (membership_status in ('active','on_leave','left','transferred'));

-- Leave reasons and exact leave periods are restricted to the leadership team.
create table if not exists public.member_leaves (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default private.current_organization_id()
    references public.jf_platform_organizations(id) on delete cascade,
  member_id uuid not null,
  start_date date not null,
  end_date date,
  reason text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint member_leaves_member_tenant_fk foreign key (member_id, organization_id) references public.members(id, organization_id) on delete cascade,
  check (end_date is null or end_date >= start_date),
  check (length(trim(reason)) between 2 and 1000)
);
create index if not exists member_leaves_tenant_member_date_idx
  on public.member_leaves(organization_id, member_id, start_date desc);

create table if not exists public.member_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default private.current_organization_id()
    references public.jf_platform_organizations(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  consent_type text not null,
  status text not null check (status in ('granted','denied','revoked')),
  consented_by text not null,
  consent_method text not null default 'paper' check (consent_method in ('paper','digital','other')),
  recorded_on date not null default current_date,
  valid_until date,
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint member_consents_member_tenant_fk foreign key (member_id, organization_id) references public.members(id, organization_id) on delete cascade,
  check (length(trim(consent_type)) between 2 and 120),
  check (valid_until is null or valid_until >= recorded_on)
);
create index if not exists member_consents_tenant_member_date_idx
  on public.member_consents(organization_id, member_id, recorded_on desc);

alter table public.member_leaves enable row level security;
alter table public.member_consents enable row level security;

-- A restrictive tenant guard applies to every policy, including future ones.
drop policy if exists member_leaves_tenant_guard on public.member_leaves;
create policy member_leaves_tenant_guard on public.member_leaves
  as restrictive for all to authenticated
  using (organization_id = (select private.current_organization_id()))
  with check (organization_id = (select private.current_organization_id()));

drop policy if exists member_leaves_leadership_read on public.member_leaves;
create policy member_leaves_leadership_read on public.member_leaves
  for select to authenticated
  using (current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter'));

drop policy if exists member_leaves_leadership_insert on public.member_leaves;
create policy member_leaves_leadership_insert on public.member_leaves
  for insert to authenticated
  with check (
    current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter')
    and created_by = auth.uid()
  );

drop policy if exists member_leaves_leadership_update on public.member_leaves;
create policy member_leaves_leadership_update on public.member_leaves
  for update to authenticated
  using (current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter'))
  with check (current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter'));

drop policy if exists member_consents_tenant_guard on public.member_consents;
create policy member_consents_tenant_guard on public.member_consents
  as restrictive for all to authenticated
  using (organization_id = (select private.current_organization_id()))
  with check (organization_id = (select private.current_organization_id()));

drop policy if exists member_consents_leadership_read on public.member_consents;
create policy member_consents_leadership_read on public.member_consents
  for select to authenticated
  using (current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter'));

drop policy if exists member_consents_leadership_insert on public.member_consents;
create policy member_consents_leadership_insert on public.member_consents
  for insert to authenticated
  with check (
    current_juvis_role() in ('admin','leader','jf_wart','jf_stellvertreter')
    and recorded_by = auth.uid()
  );

-- Explicit Data API grants; RLS above remains the authorization boundary.
revoke all on table public.member_leaves from anon, authenticated, public;
revoke all on table public.member_consents from anon, authenticated, public;
grant select, insert on public.member_leaves to authenticated;
grant update (end_date) on table public.member_leaves to authenticated;
grant select, insert on public.member_consents to authenticated;

-- Atomically append a leave record and change the existing membership_status.
create or replace function public.juvis_record_member_leave(
  p_member_id uuid,
  p_start_date date,
  p_end_date date,
  p_reason text
)
returns void
language plpgsql
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_org_id uuid := private.current_organization_id();
begin
  if current_juvis_role() not in ('admin','leader','jf_wart','jf_stellvertreter') then
    raise exception 'Keine Berechtigung zur Verwaltung von Beurlaubungen.';
  end if;
  if p_start_date is null or (p_end_date is not null and p_end_date < p_start_date)
     or p_reason is null or length(trim(p_reason)) < 2 or length(trim(p_reason)) > 1000 then
    raise exception 'Ungültige Angaben zur Beurlaubung.';
  end if;
  if not exists (
    select 1 from public.members
    where id = p_member_id and organization_id = v_org_id
  ) then
    raise exception 'Mitglied wurde nicht gefunden.';
  end if;

  insert into public.member_leaves(organization_id,member_id,start_date,end_date,reason,created_by)
  values(v_org_id,p_member_id,p_start_date,p_end_date,trim(p_reason),auth.uid());

  update public.members
  set membership_status = 'on_leave'
  where id = p_member_id and organization_id = v_org_id;
end;
$$;

revoke all on function public.juvis_record_member_leave(uuid,date,date,text) from public;
grant execute on function public.juvis_record_member_leave(uuid,date,date,text) to authenticated;

-- Change status with consistent exit/transfer dates and existing member-history entries.
create or replace function public.juvis_set_member_status(
  p_member_id uuid,
  p_status text
)
returns void
language plpgsql
security invoker
set search_path = public, private, pg_temp
as $$
declare
  v_org_id uuid := private.current_organization_id();
  v_old_status text;
  v_event_type text;
  v_description text;
  v_today date := (now() at time zone 'Europe/Berlin')::date;
begin
  if current_juvis_role() not in ('admin','leader','jf_wart','jf_stellvertreter') then
    raise exception 'Keine Berechtigung zur Statusverwaltung.';
  end if;
  if p_status not in ('active','left','transferred') then
    raise exception 'Dieser Status muss über die passende Funktion erfasst werden.';
  end if;

  select membership_status into v_old_status
  from public.members
  where id = p_member_id and organization_id = v_org_id
  for update;
  if not found then
    raise exception 'Mitglied wurde nicht gefunden.';
  end if;

  if v_old_status = 'on_leave' then
    update public.member_leaves
    set end_date = v_today
    where id = (
      select id from public.member_leaves
      where member_id = p_member_id
        and organization_id = v_org_id
        and end_date is null
      order by start_date desc, created_at desc
      limit 1
    );
  end if;

  update public.members
  set membership_status = p_status,
      leave_date = case
        when p_status = 'left' then coalesce(leave_date, v_today)
        when p_status = 'transferred' then coalesce(transfer_date, leave_date, v_today)
        else null
      end,
      transfer_date = case
        when p_status = 'transferred' then coalesce(transfer_date, v_today)
        else transfer_date
      end,
      archived_at = case
        when p_status in ('left','transferred') then coalesce(archived_at, now())
        else null
      end
  where id = p_member_id and organization_id = v_org_id;

  if p_status <> v_old_status then
    if p_status = 'left' then
      v_event_type := 'austritt';
      v_description := 'Mitglied wurde als ausgetreten geführt.';
    elsif p_status = 'transferred' then
      v_event_type := 'uebertritt_einsatzabteilung';
      v_description := 'Übergang in die Einsatzabteilung.';
    elsif p_status = 'active' and v_old_status in ('left','transferred') then
      v_event_type := 'aufnahme';
      v_description := 'Mitglied wurde wieder aufgenommen.';
    end if;

    if v_event_type is not null then
      insert into public.jf_member_history(
        organization_id,member_id,event_type,event_date,description,created_by
      ) values (
        v_org_id,p_member_id,v_event_type,v_today,v_description,auth.uid()
      );
    end if;
  end if;
end;
$$;

revoke all on function public.juvis_set_member_status(uuid,text) from public;
grant execute on function public.juvis_set_member_status(uuid,text) to authenticated;
