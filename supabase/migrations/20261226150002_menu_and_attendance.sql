-- MessLoop migration 2 of 4: menu and attendance
--
-- Adds meals, dishes, Eat/Skip choices, attendance and forecasts.
-- The old mess_menu table stays exactly as it is.

begin;

create type public.meal_type as enum ('breakfast', 'lunch', 'dinner');
create type public.meal_status as enum ('draft', 'published', 'cancelled');
create type public.meal_choice as enum ('eat', 'skip');

-- Usual times, used to fill in the admin's menu form.
create table public.meal_timings (
  meal_type public.meal_type primary key,
  start_time time not null,
  end_time time not null,
  cutoff_minutes integer not null check (cutoff_minutes between 0 and 2880),
  updated_by uuid references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  check (start_time < end_time)
);

create table public.meals (
  id bigint generated always as identity primary key,
  meal_date date not null,
  meal_type public.meal_type not null,
  choice_deadline timestamptz not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.meal_status not null default 'draft',
  published_at timestamptz,
  published_by uuid references public.profiles (id) on delete restrict,
  updated_by uuid references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  strikes_processed_at timestamptz,
  unique (meal_date, meal_type),
  check (choice_deadline <= starts_at),
  check (starts_at < ends_at),
  check ((starts_at at time zone 'Asia/Kolkata')::date = meal_date),
  constraint meals_end_same_date
    check ((ends_at at time zone 'Asia/Kolkata')::date = meal_date),
  check (status <> 'published' or published_at is not null)
);
create index meals_status_date_idx on public.meals (status, meal_date);
create index meals_awaiting_strikes_idx on public.meals (ends_at)
  where status = 'published' and strikes_processed_at is null;

create table public.dishes (
  id bigint generated always as identity primary key,
  name text not null check (btrim(name) <> '' and name = btrim(name)),
  is_veg boolean not null,
  is_active boolean not null default true
);
create unique index dishes_name_idx on public.dishes (lower(name));

-- The dishes named in the existing mess_menu row.
insert into public.dishes (name, is_veg) values
  ('Aloo Paratha', true), ('Curd', true), ('Dal', true), ('Rice', true),
  ('Roti', true), ('Paneer', true), ('Salad', true);

create table public.meal_dishes (
  id bigint generated always as identity primary key,
  meal_id bigint not null references public.meals (id) on delete cascade,
  dish_id bigint not null references public.dishes (id) on delete restrict,
  sort_order smallint not null default 0,
  unique (meal_id, dish_id)
);
create index meal_dishes_dish_idx on public.meal_dishes (dish_id);

create table public.meal_choices (
  meal_id bigint not null references public.meals (id) on delete restrict,
  student_id bigint not null references public.students (id) on delete restrict,
  choice public.meal_choice not null,
  updated_at timestamptz not null default now(),
  primary key (meal_id, student_id)
);
create index meal_choices_student_idx on public.meal_choices (student_id);
create index meal_choices_meal_choice_idx on public.meal_choices (meal_id, choice);

-- The primary key is what makes attendance single-use.
create table public.attendance (
  meal_id bigint not null references public.meals (id) on delete restrict,
  student_id bigint not null references public.students (id) on delete restrict,
  scanned_at timestamptz not null default now(),
  -- The staff member whose counter screen showed the QR.
  qr_shown_by uuid not null references public.profiles (id) on delete restrict,
  primary key (meal_id, student_id)
);
create index attendance_student_idx on public.attendance (student_id);

create table public.attendance_forecasts (
  id bigint generated always as identity primary key,
  meal_id bigint not null references public.meals (id) on delete cascade,
  predicted_count integer not null check (predicted_count >= 0),
  method text not null,
  generated_at timestamptz not null default now()
);
create index attendance_forecasts_meal_idx
  on public.attendance_forecasts (meal_id, generated_at desc);

-- ---------------------------------------------------------------------------
-- Menu rules
-- ---------------------------------------------------------------------------
create function private.guard_meal() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A new meal must be saved as a draft first';
    end if;
    return new;
  end if;

  if old.strikes_processed_at is not null then
    raise exception 'This meal is finished and can no longer be changed';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'published' then
      -- A cancelled meal can be restored, keeping the students' choices, but only
      -- if it had been published and its cutoff has not passed.
      if old.status = 'cancelled' and old.published_at is null then
        raise exception 'This meal was never published; return it to draft first';
      end if;
      if not exists (select 1 from public.meal_dishes d where d.meal_id = new.id) then
        raise exception 'Add at least one dish before publishing';
      end if;
      if new.choice_deadline <= clock_timestamp() then
        raise exception 'The choice deadline has already passed';
      end if;
      if old.status = 'draft' then
        new.published_at := now();
        new.published_by := auth.uid();
      end if;
    elsif new.status = 'draft' then
      if exists (select 1 from public.meal_choices c where c.meal_id = new.id)
         or exists (select 1 from public.attendance a where a.meal_id = new.id) then
        raise exception 'Students have already responded; cancel the meal instead';
      end if;
      new.published_at := null;
      new.published_by := null;
    end if;
  end if;

  -- These rules also cover cancelled meals and changes made together with a new
  -- status, so cancelling cannot be used to get around the cutoff.
  if old.published_at is not null and new.status <> 'draft' then
    if (new.meal_date, new.meal_type) is distinct from (old.meal_date, old.meal_type) then
      raise exception 'The date and type of a published meal cannot change';
    end if;
    if new.choice_deadline <> old.choice_deadline
       and old.choice_deadline <= clock_timestamp() then
      raise exception 'A deadline that has passed cannot be changed';
    end if;
    if new.choice_deadline < old.choice_deadline then
      raise exception 'The deadline of a published meal can only move later';
    end if;
    -- After the cutoff students can no longer react, so serving may only get longer.
    if old.choice_deadline <= clock_timestamp()
       and (new.starts_at > old.starts_at or new.ends_at < old.ends_at) then
      raise exception 'Serving time cannot be shortened after the cutoff';
    end if;
    if new.ends_at <> old.ends_at and old.ends_at <= clock_timestamp() then
      raise exception 'This meal has already ended';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_meal before insert or update on public.meals
  for each row execute function private.guard_meal();
create trigger stamp_meals before insert or update on public.meals
  for each row execute function private.stamp_updated();
create trigger stamp_meal_timings before insert or update on public.meal_timings
  for each row execute function private.stamp_updated();

-- A published menu can never end up empty.
create function private.guard_meal_dish_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_status public.meal_status;
begin
  select m.status into v_status from public.meals m where m.id = old.meal_id for update;
  if v_status = 'published' and not exists (
    select 1 from public.meal_dishes d where d.meal_id = old.meal_id and d.id <> old.id
  ) then
    raise exception 'A published meal needs at least one dish';
  end if;
  return old;
end;
$$;
create trigger guard_meal_dish_delete before delete on public.meal_dishes
  for each row execute function private.guard_meal_dish_delete();

-- Choices are allowed only for published meals and only before the deadline.
create function private.guard_meal_choice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.meal_id, new.student_id)
     is distinct from (old.meal_id, old.student_id) then
    raise exception 'A choice cannot be moved to another meal or student';
  end if;
  perform 1 from public.meals m
  where m.id = new.meal_id and m.status = 'published'
    and m.choice_deadline > clock_timestamp()
  for share;
  if not found then
    raise exception 'Choices are closed for this meal';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
create trigger guard_meal_choice before insert or update on public.meal_choices
  for each row execute function private.guard_meal_choice();

-- ---------------------------------------------------------------------------
-- Attendance (backend only)
-- ---------------------------------------------------------------------------
-- The backend checks the QR signature and expiry, then calls this with the meal
-- and staff member found inside the QR. Everything else is checked here.
-- result: confirmed | already_marked | no_strikes | not_serving | not_a_student
create function public.record_attendance(p_profile_id uuid, p_meal_id bigint, p_shown_by uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_meal public.meals;
  v_student public.students;
  v_scanned timestamptz;
begin
  perform private.require_role(p_shown_by, 'staff', 'admin');

  select * into v_meal from public.meals where id = p_meal_id for share;
  if not found or v_meal.status <> 'published' or v_meal.strikes_processed_at is not null
     or clock_timestamp() < v_meal.starts_at or clock_timestamp() >= v_meal.ends_at then
    return jsonb_build_object('result', 'not_serving');
  end if;

  select s.* into v_student
  from public.students s join public.profiles p on p.id = s.profile_id
  where s.profile_id = p_profile_id and s.is_active and p.is_active and p.role = 'student'
  for update of s;
  if not found then
    return jsonb_build_object('result', 'not_a_student');
  end if;

  select a.scanned_at into v_scanned from public.attendance a
  where a.meal_id = p_meal_id and a.student_id = v_student.id;
  if found then
    return jsonb_build_object('result', 'already_marked', 'scanned_at', v_scanned);
  end if;

  if v_student.strikes_remaining = 0 then
    return jsonb_build_object('result', 'no_strikes');
  end if;

  insert into public.attendance (meal_id, student_id, qr_shown_by)
  values (p_meal_id, v_student.id, p_shown_by)
  returning scanned_at into v_scanned;

  return jsonb_build_object(
    'result', 'confirmed', 'full_name', v_student.full_name,
    'roll_number', v_student.roll_number, 'meal_type', v_meal.meal_type,
    'meal_date', v_meal.meal_date, 'scanned_at', v_scanned);
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.meal_timings enable row level security;
alter table public.meals enable row level security;
alter table public.dishes enable row level security;
alter table public.meal_dishes enable row level security;
alter table public.meal_choices enable row level security;
alter table public.attendance enable row level security;
alter table public.attendance_forecasts enable row level security;

revoke all on public.meal_timings, public.meals, public.dishes, public.meal_dishes,
  public.meal_choices, public.attendance, public.attendance_forecasts
  from public, anon, authenticated, service_role;

grant select on public.meal_timings, public.meals, public.dishes, public.meal_dishes,
  public.meal_choices, public.attendance, public.attendance_forecasts
  to authenticated, service_role;
grant insert (meal_type, start_time, end_time, cutoff_minutes),
      update (meal_type, start_time, end_time, cutoff_minutes)
  on public.meal_timings to authenticated;
grant insert (meal_date, meal_type, choice_deadline, starts_at, ends_at),
      update (meal_date, meal_type, choice_deadline, starts_at, ends_at, status), delete
  on public.meals to authenticated;
grant insert (name, is_veg, is_active), update (name, is_veg, is_active)
  on public.dishes to authenticated;
grant insert (meal_id, dish_id, sort_order), update (sort_order), delete
  on public.meal_dishes to authenticated;
grant insert (meal_id, student_id, choice), update (meal_id, student_id, choice)
  on public.meal_choices to authenticated;
grant insert on public.attendance_forecasts to service_role;

-- Can the logged-in user see this meal? Drafts are hidden from students.
create function private.can_see_meal(p_meal_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff_or_admin() or (
    coalesce(private.my_role() = 'student', false) and exists (
      select 1 from public.meals m where m.id = p_meal_id and m.published_at is not null));
$$;

create policy "Students, staff and admin read timings" on public.meal_timings
  for select to authenticated
  using ((select private.my_role()) in ('student', 'staff', 'admin'));
create policy "Admin adds timings" on public.meal_timings
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin edits timings" on public.meal_timings
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- published_at is kept when a published meal is cancelled, so students see that too.
create policy "Students read published meals, staff and admin read all" on public.meals
  for select to authenticated
  using ((select private.is_staff_or_admin())
         or (published_at is not null and (select private.my_role()) = 'student'));
create policy "Admin creates meals" on public.meals
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin edits meals" on public.meals
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin deletes drafts" on public.meals
  for delete to authenticated using (status = 'draft' and (select private.is_admin()));

create policy "Students, staff and admin read dishes" on public.dishes
  for select to authenticated
  using ((select private.my_role()) in ('student', 'staff', 'admin'));
create policy "Admin adds dishes" on public.dishes
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin edits dishes" on public.dishes
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Read dishes of visible meals" on public.meal_dishes
  for select to authenticated using (private.can_see_meal(meal_id));
create policy "Admin adds dishes to meals" on public.meal_dishes
  for insert to authenticated with check ((select private.is_admin()));
create policy "Admin reorders dishes" on public.meal_dishes
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin removes dishes from meals" on public.meal_dishes
  for delete to authenticated using ((select private.is_admin()));

create policy "Student reads own choices, staff and admin read all" on public.meal_choices
  for select to authenticated
  using (student_id = (select private.my_student_id()) or (select private.is_staff_or_admin()));
create policy "Student makes own choice" on public.meal_choices
  for insert to authenticated with check (student_id = (select private.my_student_id()));
create policy "Student changes own choice" on public.meal_choices
  for update to authenticated
  using (student_id = (select private.my_student_id()))
  with check (student_id = (select private.my_student_id()));

create policy "Student reads own attendance, staff and admin read all" on public.attendance
  for select to authenticated
  using (student_id = (select private.my_student_id()) or (select private.is_staff_or_admin()));

create policy "Staff and admin read forecasts" on public.attendance_forecasts
  for select to authenticated using ((select private.is_staff_or_admin()));

revoke all on all functions in schema private from public;
grant execute on function private.can_see_meal(bigint) to authenticated;

revoke all on function public.record_attendance(uuid, bigint, uuid)
  from public, anon, authenticated;
grant execute on function public.record_attendance(uuid, bigint, uuid) to service_role;

commit;
