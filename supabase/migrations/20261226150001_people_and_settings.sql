-- MessLoop migration 1 of 4: people and settings
--
-- Extends the existing (empty) profiles table and adds students, NGOs and
-- mess settings. mess_menu and feedback are not touched here.

begin;

-- Helper functions live in "private", which the Supabase API does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.app_role as enum ('student', 'staff', 'admin', 'ngo');
create type public.ngo_status as enum ('pending', 'approved', 'rejected', 'suspended');

-- ---------------------------------------------------------------------------
-- profiles: extend the existing table
-- ---------------------------------------------------------------------------
-- role has no default on purpose, so nobody receives a role by accident.
alter table public.profiles
  add column phone text,
  add column role public.app_role not null,
  add column is_active boolean not null default true;

-- ---------------------------------------------------------------------------
-- students: the admin adds a row first; the student registers later
-- ---------------------------------------------------------------------------
create table public.students (
  id bigint generated always as identity primary key,
  profile_id uuid unique references public.profiles (id) on delete restrict,
  roll_number text not null unique
    check (roll_number <> '' and roll_number = upper(btrim(roll_number))),
  pec_email text not null unique
    check (pec_email = lower(pec_email)
           and pec_email ~ '^[a-z0-9._%+-]+@pec\.edu\.in$'),
  full_name text not null check (btrim(full_name) <> ''),
  strikes_remaining smallint not null default 5
    check (strikes_remaining between 0 and 5),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- ngos
-- ---------------------------------------------------------------------------
create table public.ngos (
  id uuid primary key references public.profiles (id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  registration_no text not null unique check (btrim(registration_no) <> ''),
  address text not null check (btrim(address) <> ''),
  status public.ngo_status not null default 'pending',
  reviewed_by uuid references public.profiles (id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (status = 'pending' or (reviewed_by is not null and reviewed_at is not null))
);
create index ngos_status_idx on public.ngos (status);

-- ---------------------------------------------------------------------------
-- mess_settings: exactly one row
-- ---------------------------------------------------------------------------
create table public.mess_settings (
  id boolean primary key default true check (id),
  -- 5000 paise = Rs 50. Fixed by the project rules.
  fine_amount_paise integer not null default 5000 check (fine_amount_paise = 5000),
  -- Automatic donation requests stay off until both of these are set.
  donation_threshold_kg numeric(8, 2) check (donation_threshold_kg > 0),
  pickup_window_minutes integer check (pickup_window_minutes > 0),
  ngo_response_minutes integer not null default 15
    check (ngo_response_minutes between 1 and 240),
  -- First day of the first two-week cycle. Resets stay off until it is set.
  cycle_start_date date,
  -- Start of the most recent cycle that was reset. Maintained by the system.
  last_reset_cycle date,
  updated_by uuid references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now()
);
insert into public.mess_settings default values;

-- ---------------------------------------------------------------------------
-- Helper functions used by access rules
-- ---------------------------------------------------------------------------
create function private.local_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

-- Role of the logged-in user; null when logged out or deactivated, including a
-- student the admin has deactivated on the student list.
create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.is_active
    and not exists (select 1 from public.students s
                    where s.profile_id = p.id and not s.is_active);
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'admin', false);
$$;

create function private.is_staff_or_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() in ('staff', 'admin'), false);
$$;

create function private.my_student_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select s.id from public.students s
  where s.profile_id = (select auth.uid())
    and s.is_active
    and private.my_role() = 'student';
$$;

create function private.is_approved_ngo() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() = 'ngo', false) and exists (
    select 1 from public.ngos n
    where n.id = (select auth.uid()) and n.status = 'approved');
$$;

-- Used by backend-only functions to check who is asking.
create function private.require_role(p_user uuid, variadic p_roles public.app_role[])
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_user and p.is_active and p.role = any (p_roles)
  ) then
    raise exception 'This user is not allowed to do this' using errcode = '42501';
  end if;
end;
$$;

-- Records who changed a row and when.
create function private.stamp_updated() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rules that need more than a simple check
-- ---------------------------------------------------------------------------
create function private.guard_mess_settings() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Moving a cycle that has already begun would cause unfair resets.
  if new.cycle_start_date is distinct from old.cycle_start_date
     and old.cycle_start_date <= private.local_today() then
    raise exception 'The strike cycle has already started and cannot be moved';
  end if;
  if new.cycle_start_date is distinct from old.cycle_start_date
     and new.cycle_start_date < private.local_today() then
    raise exception 'The strike cycle cannot start in the past';
  end if;
  return new;
end;
$$;
create trigger guard_mess_settings before update on public.mess_settings
  for each row execute function private.guard_mess_settings();
create trigger stamp_mess_settings before update on public.mess_settings
  for each row execute function private.stamp_updated();

create function private.guard_student() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.profile_id is not null and new.pec_email <> old.pec_email then
    raise exception 'The email cannot change after the student has registered';
  end if;
  return new;
end;
$$;
create trigger guard_student before update on public.students
  for each row execute function private.guard_student();

-- ---------------------------------------------------------------------------
-- Backend-only operations
-- ---------------------------------------------------------------------------

-- Links a verified login to the student record the admin added.
create function public.register_student(p_user_id uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_student public.students;
begin
  select lower(u.email) into v_email from auth.users u
  where u.id = p_user_id and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'The email has not been verified';
  end if;

  select * into v_student from public.students s
  where s.pec_email = v_email and s.is_active for update;
  if not found then
    raise exception 'This email is not on the student list';
  end if;
  if v_student.profile_id is not null then
    raise exception 'This student is already registered';
  end if;

  insert into public.profiles (id, full_name, role)
  values (p_user_id, v_student.full_name, 'student');
  update public.students set profile_id = p_user_id where id = v_student.id;
  return v_student.id;
end;
$$;

-- Creates an NGO account that waits for admin approval.
create function public.register_ngo(
  p_user_id uuid, p_contact_name text, p_phone text,
  p_name text, p_registration_no text, p_address text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users u
                 where u.id = p_user_id and u.email_confirmed_at is not null) then
    raise exception 'The email has not been verified';
  end if;
  insert into public.profiles (id, full_name, phone, role)
  values (p_user_id, p_contact_name, p_phone, 'ngo');
  insert into public.ngos (id, name, registration_no, address)
  values (p_user_id, p_name, p_registration_no, p_address);
end;
$$;

create function public.review_ngo(p_admin_id uuid, p_ngo_id uuid, p_status public.ngo_status)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_admin_id, 'admin');
  if p_status = 'pending' then
    raise exception 'Choose approved, rejected or suspended';
  end if;
  update public.ngos
  set status = p_status, reviewed_by = p_admin_id, reviewed_at = now()
  where id = p_ngo_id;
  if not found then
    raise exception 'NGO not found';
  end if;
end;
$$;

create function public.add_staff_account(
  p_admin_id uuid, p_user_id uuid, p_role public.app_role, p_full_name text, p_phone text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_admin_id, 'admin');
  if p_role not in ('staff', 'admin') then
    raise exception 'Only staff or admin accounts can be added here';
  end if;
  insert into public.profiles (id, full_name, phone, role)
  values (p_user_id, p_full_name, p_phone, p_role);
end;
$$;

create function public.set_account_active(p_admin_id uuid, p_profile_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_admin_id, 'admin');
  if p_admin_id = p_profile_id then
    raise exception 'You cannot change your own account status';
  end if;
  update public.profiles set is_active = p_active where id = p_profile_id;
  if not found then
    raise exception 'Account not found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access: remove everything first, then allow only what is needed
-- ---------------------------------------------------------------------------
alter table public.students enable row level security;
alter table public.ngos enable row level security;
alter table public.mess_settings enable row level security;

revoke all on public.profiles, public.students, public.ngos, public.mess_settings
  from public, anon, authenticated, service_role;

grant select on public.profiles, public.students, public.ngos, public.mess_settings
  to authenticated, service_role;
grant update (phone) on public.profiles to authenticated;
-- strikes_remaining and profile_id are deliberately not listed.
grant insert (roll_number, pec_email, full_name),
      update (roll_number, pec_email, full_name, is_active)
  on public.students to authenticated;
grant update (donation_threshold_kg, pickup_window_minutes, ngo_response_minutes, cycle_start_date)
  on public.mess_settings to authenticated;

create policy "Read own profile, admin reads all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "Update own phone" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and is_active)
  with check (id = (select auth.uid()));

create policy "Student reads own record, staff and admin read all" on public.students
  for select to authenticated
  using (profile_id = (select auth.uid()) or (select private.is_staff_or_admin()));
create policy "Admin adds students" on public.students
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin edits students" on public.students
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "NGO reads own record, admin reads all" on public.ngos
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy "Staff and admin read settings" on public.mess_settings
  for select to authenticated using ((select private.is_staff_or_admin()));
create policy "Admin edits settings" on public.mess_settings
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on all functions in schema private from public;
grant execute on function
  private.local_today(), private.my_role(), private.is_admin(),
  private.is_staff_or_admin(), private.my_student_id(), private.is_approved_ngo()
  to authenticated;

revoke all on function
  public.register_student(uuid),
  public.register_ngo(uuid, text, text, text, text, text),
  public.review_ngo(uuid, uuid, public.ngo_status),
  public.add_staff_account(uuid, uuid, public.app_role, text, text),
  public.set_account_active(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.register_student(uuid),
  public.register_ngo(uuid, text, text, text, text, text),
  public.review_ngo(uuid, uuid, public.ngo_status),
  public.add_staff_account(uuid, uuid, public.app_role, text, text),
  public.set_account_active(uuid, uuid, boolean)
  to service_role;

commit;
