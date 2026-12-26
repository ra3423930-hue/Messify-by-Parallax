-- MessLoop migration 3 of 4: strikes, payments, feedback and notices
--
-- Strike rules (every mismatch costs exactly 1):
--   Eat + attended        0      Eat + not attended        -1
--   Skip + attended      -1      Skip + not attended        0
--   No choice + attended -1      No choice + not attended   0

begin;

create extension if not exists pg_cron with schema pg_catalog;

-- "replaced" is an order the student no longer uses. If Razorpay still confirms a
-- payment for it, that payment counts.
create type public.payment_status as enum ('created', 'replaced', 'paid');
create type public.strike_event_type as enum
  ('penalty', 'cycle_reset', 'payment_restore', 'admin_correction');

-- ---------------------------------------------------------------------------
-- Payments: Razorpay only
-- ---------------------------------------------------------------------------
create table public.fine_payments (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students (id) on delete restrict,
  amount_paise integer not null check (amount_paise = 5000),
  currency text not null default 'INR' check (currency = 'INR'),
  razorpay_order_id text not null unique check (btrim(razorpay_order_id) <> ''),
  razorpay_payment_id text unique check (btrim(razorpay_payment_id) <> ''),
  status public.payment_status not null default 'created',
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  -- True when the student had already been restored, so this money must go back.
  needs_refund boolean not null default false check (not needs_refund or status = 'paid'),
  check ((status = 'paid' and razorpay_payment_id is not null and paid_at is not null)
      or (status <> 'paid' and razorpay_payment_id is null and paid_at is null))
);
create index fine_payments_student_idx on public.fine_payments (student_id);
create unique index fine_payments_one_open_idx on public.fine_payments (student_id)
  where status = 'created';

-- ---------------------------------------------------------------------------
-- Strike history: every change to a balance, never edited or deleted
-- ---------------------------------------------------------------------------
create table public.strike_events (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students (id) on delete restrict,
  type public.strike_event_type not null,
  meal_id bigint references public.meals (id) on delete restrict,
  choice public.meal_choice,          -- empty means no choice was made
  attended boolean,
  change smallint not null,
  balance_before smallint not null check (balance_before between 0 and 5),
  balance_after smallint not null check (balance_after between 0 and 5),
  payment_id bigint references public.fine_payments (id) on delete restrict,
  cycle_start date,
  note text,
  created_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),

  check (change = balance_after - balance_before),
  constraint strike_event_rules check (case type
    when 'penalty' then
      change = -1 and meal_id is not null and attended is not null
      and ((choice is not distinct from 'eat' and not attended)
           or (choice is distinct from 'eat' and attended))
      and num_nonnulls(payment_id, cycle_start, note, created_by) = 0
    when 'cycle_reset' then
      balance_before > 0 and balance_after = 5 and cycle_start is not null
      and num_nonnulls(meal_id, choice, attended, payment_id, note, created_by) = 0
    when 'payment_restore' then
      balance_before = 0 and balance_after = 5 and payment_id is not null
      and num_nonnulls(meal_id, choice, attended, cycle_start, note, created_by) = 0
    when 'admin_correction' then
      balance_before > 0 and change > 0 and created_by is not null
      and note is not null and btrim(note) <> ''
      and num_nonnulls(choice, attended, payment_id, cycle_start) = 0
    else false
  end)
);
create index strike_events_student_idx on public.strike_events (student_id, created_at desc);
create unique index strike_events_one_penalty_idx on public.strike_events (student_id, meal_id)
  where type = 'penalty';
create unique index strike_events_one_correction_idx on public.strike_events (student_id, meal_id)
  where type = 'admin_correction' and meal_id is not null;
create unique index strike_events_one_restore_idx on public.strike_events (payment_id)
  where payment_id is not null;
create unique index strike_events_one_reset_idx on public.strike_events (student_id, cycle_start)
  where type = 'cycle_reset';

create function private.block_history_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Strike history cannot be changed or deleted';
end;
$$;
create trigger strike_events_append_only
  before update or delete or truncate on public.strike_events
  for each statement execute function private.block_history_change();

-- ---------------------------------------------------------------------------
-- Strike processing
-- ---------------------------------------------------------------------------
-- Applies the table at the top of this file once, after a meal has ended.
create function private.process_meal_strikes(p_meal_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_meal public.meals;
  v_row record;
  v_balance smallint;
  v_count integer := 0;
begin
  select * into v_meal from public.meals where id = p_meal_id for update;
  if not found or v_meal.status <> 'published' or v_meal.strikes_processed_at is not null
     or v_meal.ends_at > now() then
    return 0;
  end if;

  for v_row in
    select coalesce(c.student_id, a.student_id) as student_id,
           c.choice, a.student_id is not null as attended
    from (select * from public.meal_choices where meal_id = p_meal_id) c
    full join (select * from public.attendance where meal_id = p_meal_id) a
      on a.student_id = c.student_id
    where (c.choice = 'eat' and a.student_id is null)
       or (a.student_id is not null and c.choice is distinct from 'eat')
    order by 1
  loop
    select s.strikes_remaining into v_balance from public.students s
    where s.id = v_row.student_id for update;

    -- Already blocked: nothing left to deduct.
    continue when v_balance = 0;

    -- Absent only because they were blocked during the meal: no penalty.
    continue when not v_row.attended and exists (
      select 1 from public.strike_events e
      where e.student_id = v_row.student_id and e.type = 'payment_restore'
        and e.created_at >= v_meal.starts_at);

    -- Deactivated students are not penalised for being absent.
    continue when not v_row.attended and not exists (
      select 1 from public.students s where s.id = v_row.student_id and s.is_active);

    insert into public.strike_events
      (student_id, type, meal_id, choice, attended, change, balance_before, balance_after)
    values (v_row.student_id, 'penalty', p_meal_id, v_row.choice, v_row.attended,
            -1, v_balance, v_balance - 1);
    update public.students set strikes_remaining = v_balance - 1 where id = v_row.student_id;
    v_count := v_count + 1;
  end loop;

  update public.meals set strikes_processed_at = now() where id = p_meal_id;
  return v_count;
end;
$$;

-- Processes finished meals dated before p_before, oldest first (null = all).
create function private.process_meals_before(p_before date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_count integer := 0;
begin
  for v_id in
    select m.id from public.meals m
    where m.status = 'published' and m.strikes_processed_at is null and m.ends_at <= now()
      and (p_before is null or m.meal_date < p_before)
    order by m.ends_at
  loop
    v_count := v_count + private.process_meal_strikes(v_id);
  end loop;
  return v_count;
end;
$$;

-- Two-week reset. Students at 0 are skipped and stay blocked until they pay.
-- Safe to run often. If resets were missed, each one is done in date order after
-- the meals of its own cycle, so a late run gives the same result as an on-time one.
create function private.reset_strike_cycle() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.mess_settings;
  v_cycle date;
  v_student record;
  v_count integer := 0;
begin
  select * into v_settings from public.mess_settings for update;
  if v_settings.cycle_start_date is null then
    return 0;
  end if;
  v_cycle := coalesce(v_settings.last_reset_cycle, v_settings.cycle_start_date) + 14;

  while v_cycle <= private.local_today() loop
    -- Only meals from before this reset are counted before the balances go back to 5.
    perform private.process_meals_before(v_cycle);

    for v_student in
      select s.id, s.strikes_remaining from public.students s
      where s.strikes_remaining between 1 and 4 order by s.id for update
    loop
      insert into public.strike_events
        (student_id, type, change, balance_before, balance_after, cycle_start)
      values (v_student.id, 'cycle_reset', 5 - v_student.strikes_remaining,
              v_student.strikes_remaining, 5, v_cycle);
      update public.students set strikes_remaining = 5 where id = v_student.id;
      v_count := v_count + 1;
    end loop;

    update public.mess_settings set last_reset_cycle = v_cycle;
    v_cycle := v_cycle + 14;
  end loop;
  return v_count;
end;
$$;

-- Run by the 5-minute job. Any reset that is due happens first.
create function private.process_finished_meals() returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform private.reset_strike_cycle();
  return private.process_meals_before(null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Payment and correction (backend only)
-- ---------------------------------------------------------------------------
-- Saves a Razorpay order the backend has just created. Only for students at 0.
-- p_replace = true retires an unfinished order that can no longer be used.
create function public.record_fine_order(
  p_profile_id uuid, p_razorpay_order_id text, p_replace boolean default false
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_student public.students;
  v_id bigint;
begin
  select * into v_student from public.students s where s.profile_id = p_profile_id for update;
  if not found then
    raise exception 'Student not found';
  end if;
  if v_student.strikes_remaining > 0 then
    raise exception 'Payment is only needed when no strikes are left';
  end if;
  if p_replace then
    update public.fine_payments set status = 'replaced'
    where student_id = v_student.id and status = 'created';
  end if;
  insert into public.fine_payments (student_id, amount_paise, razorpay_order_id)
  select v_student.id, m.fine_amount_paise, p_razorpay_order_id from public.mess_settings m
  returning id into v_id;
  return v_id;
end;
$$;

-- Call ONLY after the backend has verified Razorpay's signature.
-- Marks the payment as paid and restores the strikes in one step.
-- Returns true when the strikes were restored. Returns false when this payment was
-- already handled, or when it is a second payment (saved with needs_refund = true).
create function public.confirm_fine_payment(
  p_razorpay_order_id text, p_razorpay_payment_id text, p_amount_paise integer, p_currency text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_payment public.fine_payments;
  v_balance smallint;
begin
  -- The student is locked first, in the same order as record_fine_order.
  select s.strikes_remaining into v_balance from public.students s
  where s.id = (select f.student_id from public.fine_payments f
                where f.razorpay_order_id = p_razorpay_order_id) for update;
  if not found then
    raise exception 'Unknown order';
  end if;
  select * into v_payment from public.fine_payments
  where razorpay_order_id = p_razorpay_order_id for update;
  if v_payment.amount_paise is distinct from p_amount_paise
     or v_payment.currency is distinct from p_currency then
    raise exception 'The amount or currency does not match the order';
  end if;
  if v_payment.status = 'paid' then
    if v_payment.razorpay_payment_id is distinct from p_razorpay_payment_id then
      raise exception 'This order was already paid with a different payment';
    end if;
    return false;
  end if;

  update public.fine_payments
  set status = 'paid', razorpay_payment_id = p_razorpay_payment_id, paid_at = now(),
      needs_refund = v_balance > 0
  where id = v_payment.id;
  if v_balance > 0 then
    return false;
  end if;

  insert into public.strike_events
    (student_id, type, change, balance_before, balance_after, payment_id)
  values (v_payment.student_id, 'payment_restore', 5 - v_balance, v_balance, 5, v_payment.id);
  update public.students set strikes_remaining = 5 where id = v_payment.student_id;
  return true;
end;
$$;

-- Gives back strikes that were deducted by mistake. Never works at 0.
-- If a meal is named, it must have a real penalty, which can be given back once.
create function public.correct_strikes(
  p_admin_id uuid, p_student_id bigint, p_give_back integer, p_reason text,
  p_meal_id bigint default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_balance integer;
begin
  perform private.require_role(p_admin_id, 'admin');
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'A written reason is required';
  end if;
  select s.strikes_remaining into v_balance from public.students s
  where s.id = p_student_id for update;
  if not found then
    raise exception 'Student not found';
  end if;
  if v_balance = 0 then
    raise exception 'A student at 0 strikes can only be restored by payment';
  end if;
  if p_give_back is null or p_give_back < 1 or v_balance + p_give_back > 5 then
    raise exception 'The balance can only go up, to a maximum of 5';
  end if;
  if p_meal_id is not null then
    if not exists (select 1 from public.strike_events e
                   where e.student_id = p_student_id and e.meal_id = p_meal_id
                     and e.type = 'penalty') then
      raise exception 'This student has no penalty for that meal';
    end if;
    if p_give_back <> 1 then
      raise exception 'A meal penalty is exactly 1 strike';
    end if;
  end if;
  insert into public.strike_events
    (student_id, type, meal_id, change, balance_before, balance_after, note, created_by)
  values (p_student_id, 'admin_correction', p_meal_id, p_give_back, v_balance,
          v_balance + p_give_back, btrim(p_reason), p_admin_id);
  update public.students set strikes_remaining = v_balance + p_give_back where id = p_student_id;
  return v_balance + p_give_back;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ratings, feedback, summaries and notices
-- ---------------------------------------------------------------------------
create table public.dish_ratings (
  student_id bigint not null references public.students (id) on delete restrict,
  meal_dish_id bigint not null references public.meal_dishes (id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  comment text check (length(comment) <= 1000),
  created_at timestamptz not null default now(),
  primary key (student_id, meal_dish_id)
);
create index dish_ratings_meal_dish_idx on public.dish_ratings (meal_dish_id);

-- AI-written text only. Nothing else in the database reads this table.
create table public.feedback_summaries (
  id bigint generated always as identity primary key,
  period_start date not null,
  period_end date not null,
  summary text not null,
  model text not null,
  comment_count integer not null check (comment_count > 0),
  created_at timestamptz not null default now(),
  check (period_start <= period_end)
);

create table public.notices (
  id bigint generated always as identity primary key,
  title text not null check (btrim(title) <> ''),
  body text not null check (btrim(body) <> ''),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  check (expires_at > published_at)
);
create index notices_published_idx on public.notices (published_at desc);

create index feedback_user_idx on public.feedback (user_id);

create function private.attended_dish(p_meal_dish_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meal_dishes d join public.attendance a on a.meal_id = d.meal_id
    where d.id = p_meal_dish_id and a.student_id = private.my_student_id());
$$;

-- Staff and admins read ratings and feedback through these, without names.
create function public.get_dish_ratings(p_from date, p_to date)
returns table (meal_date date, meal_type public.meal_type, dish_name text,
               rating smallint, comment text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff_or_admin() then
    raise exception 'Staff or admin only' using errcode = '42501';
  end if;
  return query
    select m.meal_date, m.meal_type, di.name, r.rating, r.comment
    from public.dish_ratings r
    join public.meal_dishes d on d.id = r.meal_dish_id
    join public.meals m on m.id = d.meal_id
    join public.dishes di on di.id = d.dish_id
    where m.meal_date between p_from and p_to
    order by m.meal_date desc, m.meal_type, di.name, r.rating;
end;
$$;

create function public.get_general_feedback(p_from date, p_to date)
returns table (received_on date, message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff_or_admin() then
    raise exception 'Staff or admin only' using errcode = '42501';
  end if;
  return query
    select (f.created_at at time zone 'Asia/Kolkata')::date, f.message
    from public.feedback f
    where (f.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    order by 1 desc, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.fine_payments enable row level security;
alter table public.strike_events enable row level security;
alter table public.dish_ratings enable row level security;
alter table public.feedback_summaries enable row level security;
alter table public.notices enable row level security;

revoke all on public.fine_payments, public.strike_events, public.dish_ratings,
  public.feedback_summaries, public.notices, public.feedback
  from public, anon, authenticated, service_role;

-- Payments and strike history are read-only for everyone, including the
-- backend. They change only through the functions above.
grant select on public.fine_payments, public.strike_events to authenticated, service_role;
grant select on public.feedback_summaries to authenticated, service_role;
grant insert on public.feedback_summaries to service_role;

grant select, insert (student_id, meal_dish_id, rating, comment),
      update (student_id, meal_dish_id, rating, comment)
  on public.dish_ratings to authenticated;
grant select, insert (user_id, message) on public.feedback to authenticated;
-- The backend prepares AI summaries, so it gets the text but not who wrote it.
grant select (meal_dish_id, rating, comment, created_at) on public.dish_ratings to service_role;
grant select (id, message, created_at) on public.feedback to service_role;

grant select on public.notices to service_role;
grant select, insert (title, body, published_at, expires_at),
      update (title, body, published_at, expires_at), delete
  on public.notices to authenticated;

create policy "Student reads own payments, admin reads all" on public.fine_payments
  for select to authenticated
  using (student_id = (select private.my_student_id()) or (select private.is_admin()));
create policy "Student reads own strikes, staff and admin read all" on public.strike_events
  for select to authenticated
  using (student_id = (select private.my_student_id()) or (select private.is_staff_or_admin()));

create policy "Student reads own ratings" on public.dish_ratings
  for select to authenticated using (student_id = (select private.my_student_id()));
create policy "Student rates dishes from attended meals" on public.dish_ratings
  for insert to authenticated
  with check (student_id = (select private.my_student_id())
              and private.attended_dish(meal_dish_id));
create policy "Student changes own rating" on public.dish_ratings
  for update to authenticated
  using (student_id = (select private.my_student_id()))
  with check (student_id = (select private.my_student_id())
              and private.attended_dish(meal_dish_id));

create policy "Student reads own feedback" on public.feedback
  for select to authenticated
  using (user_id = (select auth.uid()) and (select private.my_role()) = 'student');
create policy "Student sends feedback" on public.feedback
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.my_student_id()) is not null
              and length(btrim(message)) between 1 and 2000);

create policy "Staff and admin read summaries" on public.feedback_summaries
  for select to authenticated using ((select private.is_staff_or_admin()));

create policy "Students read current notices, staff and admin read all" on public.notices
  for select to authenticated
  using ((select private.is_staff_or_admin())
         or ((select private.my_role()) = 'student'
             and published_at <= now() and (expires_at is null or expires_at > now())));
create policy "Staff and admin post notices" on public.notices
  for insert to authenticated
  with check ((select private.is_staff_or_admin()) and created_by = (select auth.uid()));
create policy "Staff and admin edit notices" on public.notices
  for update to authenticated
  using ((select private.is_staff_or_admin())) with check ((select private.is_staff_or_admin()));
create policy "Staff and admin delete notices" on public.notices
  for delete to authenticated using ((select private.is_staff_or_admin()));

revoke all on all functions in schema private from public;
grant execute on function private.attended_dish(bigint) to authenticated;

revoke all on function
  public.record_fine_order(uuid, text, boolean),
  public.confirm_fine_payment(text, text, integer, text),
  public.correct_strikes(uuid, bigint, integer, text, bigint),
  public.get_dish_ratings(date, date),
  public.get_general_feedback(date, date)
  from public, anon, authenticated, service_role;
grant execute on function
  public.record_fine_order(uuid, text, boolean),
  public.confirm_fine_payment(text, text, integer, text),
  public.correct_strikes(uuid, bigint, integer, text, bigint)
  to service_role;
grant execute on function
  public.get_dish_ratings(date, date), public.get_general_feedback(date, date)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Scheduled jobs
-- ---------------------------------------------------------------------------
select cron.schedule('messloop-meal-strikes', '*/5 * * * *',
  'select private.process_finished_meals()');
-- Hourly rather than fortnightly, so a missed run is caught up automatically.
select cron.schedule('messloop-strike-reset', '35 * * * *',
  'select private.reset_strike_cycle()');

commit;
