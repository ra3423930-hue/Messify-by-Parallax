-- MessLoop migration 4 of 4: food quantities and donations
--
-- Only untouched surplus can be donated. Plate waste is recorded in its own
-- column, and nothing in the donation rules reads it.

begin;

create type public.donation_source as enum ('auto', 'manual');
create type public.donation_status as enum
  ('open', 'accepted', 'collected', 'unfulfilled', 'cancelled');
create type public.offer_status as enum
  ('pending', 'accepted', 'declined', 'expired', 'withdrawn');

create table public.dish_production (
  meal_dish_id bigint primary key references public.meal_dishes (id) on delete restrict,
  cooked_kg numeric(8, 2) not null check (cooked_kg >= 0),
  -- Empty means "not measured yet", which is different from 0.
  untouched_surplus_kg numeric(8, 2) check (untouched_surplus_kg >= 0),
  plate_waste_kg numeric(8, 2) check (plate_waste_kg >= 0),
  recorded_by uuid references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  check (coalesce(untouched_surplus_kg, 0) + coalesce(plate_waste_kg, 0) <= cooked_kg)
);

create table public.surplus_estimates (
  meal_id bigint primary key references public.meals (id) on delete cascade,
  estimated_kg numeric(8, 2) not null check (estimated_kg >= 0),
  updated_at timestamptz not null default now()
);

create table public.donation_requests (
  id bigint generated always as identity primary key,
  meal_id bigint not null references public.meals (id) on delete restrict,
  source public.donation_source not null,
  status public.donation_status not null default 'open',
  pickup_by timestamptz not null,
  created_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  collected_at timestamptz,
  check ((status = 'collected') = (collected_at is not null)),
  check (source = 'auto' or created_by is not null)
);
create unique index donation_requests_one_active_idx on public.donation_requests (meal_id)
  where status in ('open', 'accepted');
create index donation_requests_status_idx on public.donation_requests (status, pickup_by);

create table public.donation_items (
  request_id bigint not null references public.donation_requests (id) on delete restrict,
  meal_dish_id bigint not null references public.dish_production (meal_dish_id) on delete restrict,
  quantity_kg numeric(8, 2) not null check (quantity_kg > 0),
  primary key (request_id, meal_dish_id)
);
create index donation_items_meal_dish_idx on public.donation_items (meal_dish_id);

create table public.donation_offers (
  request_id bigint not null references public.donation_requests (id) on delete restrict,
  ngo_id uuid not null references public.ngos (id) on delete restrict,
  status public.offer_status not null default 'pending',
  offered_at timestamptz not null default now(),
  respond_by timestamptz not null,
  responded_at timestamptz,
  notified_at timestamptz,            -- set by the backend after emailing the NGO
  primary key (request_id, ngo_id)    -- an NGO is offered a request only once
);
-- At most one NGO can hold a request at any moment.
create unique index donation_offers_one_live_idx on public.donation_offers (request_id)
  where status in ('pending', 'accepted');
create index donation_offers_deadline_idx on public.donation_offers (status, respond_by);
create index donation_offers_ngo_idx on public.donation_offers (ngo_id, offered_at desc);

-- ---------------------------------------------------------------------------
-- Donated food can never exceed the untouched surplus
-- ---------------------------------------------------------------------------
create function private.donated_kg(p_meal_dish_id bigint) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.quantity_kg), 0)
  from public.donation_items i join public.donation_requests r on r.id = i.request_id
  where i.meal_dish_id = p_meal_dish_id and r.status in ('open', 'accepted', 'collected');
$$;

create function private.guard_donation_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_surplus numeric;
begin
  select p.untouched_surplus_kg into v_surplus
  from public.dish_production p
  join public.meal_dishes d on d.id = p.meal_dish_id
  join public.donation_requests r on r.meal_id = d.meal_id
  where p.meal_dish_id = new.meal_dish_id and r.id = new.request_id
  for update of p;
  if not found then
    raise exception 'This dish does not belong to the meal being donated';
  end if;
  if private.donated_kg(new.meal_dish_id) > coalesce(v_surplus, 0) then
    raise exception 'Only untouched surplus can be donated';
  end if;
  return null;
end;
$$;
create trigger guard_donation_item after insert or update on public.donation_items
  for each row execute function private.guard_donation_item();

-- Leftovers exist only once serving is over, or if the meal was cancelled.
create function private.serving_is_over(p_meal_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.meals m
    where m.id = p_meal_id and (m.status = 'cancelled'
      or (m.status = 'published' and m.ends_at <= clock_timestamp())));
$$;

create function private.guard_dish_production() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  if new.untouched_surplus_kg is not null
     and (tg_op = 'INSERT' or new.untouched_surplus_kg is distinct from old.untouched_surplus_kg) then
    -- Lock the meal first, so it cannot be restored while its surplus is being saved.
    perform 1 from public.meals m join public.meal_dishes d on d.meal_id = m.id
    where d.id = new.meal_dish_id for no key update of m;
    if not private.serving_is_over(
      (select d.meal_id from public.meal_dishes d where d.id = new.meal_dish_id)) then
      raise exception 'Surplus can only be entered after the meal has ended';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.meal_dish_id <> old.meal_dish_id then
      raise exception 'Quantities cannot be moved to another dish';
    end if;
    if coalesce(new.untouched_surplus_kg, 0) < private.donated_kg(new.meal_dish_id) then
      raise exception 'This surplus has already been offered for donation';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_dish_production before insert or update on public.dish_production
  for each row execute function private.guard_dish_production();

-- A cancelled meal cannot come back once its food is recorded as surplus. Donated
-- food always has a recorded surplus, so this covers donations too. After a mistake,
-- staff cancel any request and clear the surplus; the meal can then be restored.
create function private.guard_meal_restore() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.dish_production p
    join public.meal_dishes d on d.id = p.meal_dish_id
    where d.meal_id = new.id and p.untouched_surplus_kg is not null) then
    raise exception 'This meal cannot be restored: its food is already recorded as surplus';
  end if;
  return new;
end;
$$;
create trigger guard_meal_restore before update of status on public.meals
  for each row when (old.status = 'cancelled' and new.status <> 'cancelled')
  execute function private.guard_meal_restore();

-- ---------------------------------------------------------------------------
-- Offering a request to one NGO at a time
-- ---------------------------------------------------------------------------
create function private.offer_to_next_ngo(p_request_id bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.donation_requests;
  v_ngo uuid;
begin
  select * into v_request from public.donation_requests where id = p_request_id for update;
  if v_request.status is distinct from 'open' or exists (
    select 1 from public.donation_offers o
    where o.request_id = p_request_id and o.status in ('pending', 'accepted')) then
    return null;
  end if;

  if v_request.pickup_by > clock_timestamp() then
    -- The NGO that has waited longest since its last offer goes first.
    select n.id into v_ngo
    from public.ngos n
    join public.profiles p on p.id = n.id and p.is_active
    where n.status = 'approved'
      and not exists (select 1 from public.donation_offers o
                      where o.request_id = p_request_id and o.ngo_id = n.id)
    order by (select max(o.offered_at) from public.donation_offers o where o.ngo_id = n.id)
               nulls first, n.reviewed_at, n.id
    limit 1;
  end if;

  if v_ngo is null then
    update public.donation_requests set status = 'unfulfilled' where id = p_request_id;
    return null;
  end if;

  insert into public.donation_offers (request_id, ngo_id, offered_at, respond_by)
  select p_request_id, v_ngo, clock_timestamp(),
         least(clock_timestamp() + make_interval(mins => s.ngo_response_minutes),
               v_request.pickup_by)
  from public.mess_settings s;
  return v_ngo;
end;
$$;

-- Latest safe pickup: the admin's pickup window, counted from the end of serving
-- (or from now, if the meal was cancelled before it would have ended).
create function private.latest_pickup(p_meal_id bigint) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select least(m.ends_at, clock_timestamp()) + make_interval(mins => s.pickup_window_minutes)
  from public.meals m cross join public.mess_settings s where m.id = p_meal_id;
$$;

-- p_items: [{"meal_dish_id": 1, "quantity_kg": 2.5}, ...]
create function private.create_request(
  p_meal_id bigint, p_source public.donation_source, p_created_by uuid,
  p_pickup_by timestamptz, p_items jsonb
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_latest timestamptz := private.latest_pickup(p_meal_id);
begin
  if not private.serving_is_over(p_meal_id) then
    raise exception 'Food can only be offered after the meal has ended';
  end if;
  if v_latest is null then
    raise exception 'The admin must set the pickup window first';
  end if;
  if p_pickup_by is null or p_pickup_by <= clock_timestamp() then
    raise exception 'The pickup time must be in the future';
  end if;
  if p_pickup_by > v_latest then
    raise exception 'The pickup time is later than the safe pickup window allows';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Choose at least one dish to donate';
  end if;
  insert into public.donation_requests (meal_id, source, created_by, pickup_by)
  values (p_meal_id, p_source, p_created_by, p_pickup_by) returning id into v_id;
  insert into public.donation_items (request_id, meal_dish_id, quantity_kg)
  select v_id, i.meal_dish_id, i.quantity_kg
  from jsonb_to_recordset(p_items) as i (meal_dish_id bigint, quantity_kg numeric);
  perform private.offer_to_next_ngo(v_id);
  return v_id;
end;
$$;

-- Creates a request automatically once every dish of the meal has its surplus
-- recorded and the total is above the admin's threshold.
create function private.auto_donation_request() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meal public.meals;
  v_settings public.mess_settings;
  v_total numeric;
  v_pickup timestamptz;
begin
  select m.* into v_meal from public.meals m
  join public.meal_dishes d on d.meal_id = m.id
  where d.id = new.meal_dish_id for no key update of m;
  select * into v_settings from public.mess_settings;

  if v_settings.donation_threshold_kg is null or v_settings.pickup_window_minutes is null
     or v_meal.status = 'draft'
     or exists (select 1 from public.donation_requests r where r.meal_id = v_meal.id)
     or exists (select 1 from public.meal_dishes d
                left join public.dish_production p on p.meal_dish_id = d.id
                where d.meal_id = v_meal.id and p.untouched_surplus_kg is null) then
    return null;
  end if;

  select sum(p.untouched_surplus_kg) into v_total
  from public.dish_production p join public.meal_dishes d on d.id = p.meal_dish_id
  where d.meal_id = v_meal.id;
  v_pickup := private.latest_pickup(v_meal.id);
  if v_total <= v_settings.donation_threshold_kg or v_pickup <= clock_timestamp() then
    return null;
  end if;

  perform private.create_request(v_meal.id, 'auto', null, v_pickup, (
    select jsonb_agg(jsonb_build_object(
      'meal_dish_id', p.meal_dish_id, 'quantity_kg', p.untouched_surplus_kg))
    from public.dish_production p join public.meal_dishes d on d.id = p.meal_dish_id
    where d.meal_id = v_meal.id and p.untouched_surplus_kg > 0));
  return null;
end;
$$;
create trigger auto_donation_request
  after insert or update of untouched_surplus_kg on public.dish_production
  for each row execute function private.auto_donation_request();

-- Runs every minute: expires unanswered offers and moves each request on.
create function private.process_donation_deadlines() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_count integer := 0;
begin
  for v_id in
    select r.id from public.donation_requests r
    where r.status = 'open' and (r.pickup_by <= clock_timestamp() or not exists (
      select 1 from public.donation_offers o
      where o.request_id = r.id and o.status = 'pending' and o.respond_by > clock_timestamp()))
    order by r.id
    for update of r skip locked
  loop
    update public.donation_offers set status = 'expired'
    where request_id = v_id and status = 'pending' and respond_by <= clock_timestamp();
    perform private.offer_to_next_ngo(v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- If an NGO is suspended, rejected or deactivated, anything it holds moves on.
create function private.release_ngo_offers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
begin
  for v_id in
    select r.id from public.donation_requests r
    join public.donation_offers o on o.request_id = r.id
    where o.ngo_id = new.id and o.status in ('pending', 'accepted')
      and r.status in ('open', 'accepted')
    order by r.id for update of r
  loop
    update public.donation_offers set status = 'withdrawn'
    where request_id = v_id and ngo_id = new.id and status in ('pending', 'accepted');
    update public.donation_requests set status = 'open' where id = v_id;
    perform private.offer_to_next_ngo(v_id);
  end loop;
  return null;
end;
$$;
create trigger release_ngo_offers after update of status on public.ngos
  for each row when (new.status <> 'approved')
  execute function private.release_ngo_offers();
create trigger release_deactivated_ngo_offers after update of is_active on public.profiles
  for each row when (new.role = 'ngo' and not new.is_active)
  execute function private.release_ngo_offers();

-- ---------------------------------------------------------------------------
-- Backend-only operations
-- ---------------------------------------------------------------------------
create function public.create_donation_request(
  p_staff_id uuid, p_meal_id bigint, p_pickup_by timestamptz, p_items jsonb
) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_staff_id, 'staff', 'admin');
  return private.create_request(p_meal_id, 'manual', p_staff_id, p_pickup_by, p_items);
end;
$$;

-- Returns: accepted | declined | expired | not_available
create function public.respond_to_offer(p_ngo_id uuid, p_request_id bigint, p_accept boolean)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.donation_requests;
  v_offer public.donation_offers;
begin
  if p_accept is null then
    raise exception 'Choose accept or decline';
  end if;
  perform private.require_role(p_ngo_id, 'ngo');
  if not exists (select 1 from public.ngos n where n.id = p_ngo_id and n.status = 'approved') then
    raise exception 'This NGO is not approved' using errcode = '42501';
  end if;

  select * into v_request from public.donation_requests where id = p_request_id for update;
  select * into v_offer from public.donation_offers
  where request_id = p_request_id and ngo_id = p_ngo_id for update;
  if v_request.status is distinct from 'open' or v_offer.status is distinct from 'pending' then
    return 'not_available';
  end if;

  -- Checked here too, so a late answer fails even before the timer has run.
  if v_offer.respond_by <= clock_timestamp() then
    update public.donation_offers set status = 'expired'
    where request_id = p_request_id and ngo_id = p_ngo_id;
    perform private.offer_to_next_ngo(p_request_id);
    return 'expired';
  end if;

  update public.donation_offers
  set status = case when p_accept then 'accepted' else 'declined' end::public.offer_status,
      responded_at = clock_timestamp()
  where request_id = p_request_id and ngo_id = p_ngo_id;
  if p_accept then
    update public.donation_requests set status = 'accepted' where id = p_request_id;
    return 'accepted';
  end if;
  perform private.offer_to_next_ngo(p_request_id);
  return 'declined';
end;
$$;

-- For an NGO that cannot come after all: the request moves to the next one.
create function public.withdraw_offer(p_staff_id uuid, p_request_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_staff_id, 'staff', 'admin');
  perform 1 from public.donation_requests
  where id = p_request_id and status in ('open', 'accepted') for update;
  if not found then
    raise exception 'This request is no longer active';
  end if;
  update public.donation_offers set status = 'withdrawn'
  where request_id = p_request_id and status in ('pending', 'accepted');
  update public.donation_requests set status = 'open' where id = p_request_id;
  perform private.offer_to_next_ngo(p_request_id);
end;
$$;

create function public.mark_donation_collected(p_staff_id uuid, p_request_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_staff_id, 'staff', 'admin');
  update public.donation_requests set status = 'collected', collected_at = now()
  where id = p_request_id and status = 'accepted';
  if not found then
    raise exception 'Only an accepted request can be marked as collected';
  end if;
end;
$$;

create function public.cancel_donation_request(p_staff_id uuid, p_request_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_role(p_staff_id, 'staff', 'admin');
  update public.donation_requests set status = 'cancelled'
  where id = p_request_id and status in ('open', 'accepted');
  if not found then
    raise exception 'This request is no longer active';
  end if;
  update public.donation_offers set status = 'withdrawn'
  where request_id = p_request_id and status in ('pending', 'accepted');
end;
$$;

-- ---------------------------------------------------------------------------
-- What an approved NGO sees (these add meal and dish names)
-- ---------------------------------------------------------------------------
create function public.get_ngo_surplus_estimates()
returns table (meal_date date, meal_type public.meal_type, estimated_kg numeric)
language sql stable security definer set search_path = '' as $$
  select m.meal_date, m.meal_type, e.estimated_kg
  from public.surplus_estimates e join public.meals m on m.id = e.meal_id
  where private.is_approved_ngo() and m.status = 'published' and m.ends_at > now()
  order by m.starts_at;
$$;

create function public.get_ngo_offers()
returns table (request_id bigint, meal_date date, meal_type public.meal_type,
               offer_status public.offer_status, request_status public.donation_status,
               respond_by timestamptz, pickup_by timestamptz, collected_at timestamptz,
               items jsonb)
language sql stable security definer set search_path = '' as $$
  select r.id, m.meal_date, m.meal_type, o.status, r.status, o.respond_by, r.pickup_by,
         case when o.status = 'accepted' then r.collected_at end,
         (select jsonb_agg(jsonb_build_object('dish', di.name, 'is_veg', di.is_veg,
                                              'quantity_kg', i.quantity_kg) order by di.name)
          from public.donation_items i
          join public.meal_dishes d on d.id = i.meal_dish_id
          join public.dishes di on di.id = d.dish_id
          where i.request_id = r.id)
  from public.donation_offers o
  join public.donation_requests r on r.id = o.request_id
  join public.meals m on m.id = r.meal_id
  where o.ngo_id = (select auth.uid()) and private.is_approved_ngo()
  order by o.offered_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.dish_production enable row level security;
alter table public.surplus_estimates enable row level security;
alter table public.donation_requests enable row level security;
alter table public.donation_items enable row level security;
alter table public.donation_offers enable row level security;

revoke all on public.dish_production, public.surplus_estimates, public.donation_requests,
  public.donation_items, public.donation_offers
  from public, anon, authenticated, service_role;
grant select on public.dish_production, public.surplus_estimates, public.donation_requests,
  public.donation_items, public.donation_offers
  to authenticated, service_role;
grant insert (meal_dish_id, cooked_kg, untouched_surplus_kg, plate_waste_kg),
      update (meal_dish_id, cooked_kg, untouched_surplus_kg, plate_waste_kg)
  on public.dish_production to authenticated;
grant insert, update on public.surplus_estimates to service_role;
grant update (notified_at) on public.donation_offers to service_role;

create function private.offered_to_me(p_request_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_approved_ngo() and exists (
    select 1 from public.donation_offers o
    where o.request_id = p_request_id and o.ngo_id = (select auth.uid()));
$$;

create policy "Staff and admin read quantities" on public.dish_production
  for select to authenticated using ((select private.is_staff_or_admin()));
create policy "Staff and admin enter quantities" on public.dish_production
  for insert to authenticated with check ((select private.is_staff_or_admin()));
create policy "Staff and admin edit quantities" on public.dish_production
  for update to authenticated
  using ((select private.is_staff_or_admin())) with check ((select private.is_staff_or_admin()));

create policy "Staff, admin and approved NGOs read estimates" on public.surplus_estimates
  for select to authenticated
  using ((select private.is_staff_or_admin()) or (select private.is_approved_ngo()));

create policy "Staff, admin and the offered NGO read requests" on public.donation_requests
  for select to authenticated
  using ((select private.is_staff_or_admin()) or private.offered_to_me(id));
create policy "Staff, admin and the offered NGO read items" on public.donation_items
  for select to authenticated
  using ((select private.is_staff_or_admin()) or private.offered_to_me(request_id));
create policy "Staff, admin and the offered NGO read offers" on public.donation_offers
  for select to authenticated
  using ((select private.is_staff_or_admin())
         or (ngo_id = (select auth.uid()) and (select private.is_approved_ngo())));

revoke all on all functions in schema private from public;
grant execute on function private.offered_to_me(bigint) to authenticated;

revoke all on function
  public.create_donation_request(uuid, bigint, timestamptz, jsonb),
  public.respond_to_offer(uuid, bigint, boolean),
  public.withdraw_offer(uuid, bigint),
  public.mark_donation_collected(uuid, bigint),
  public.cancel_donation_request(uuid, bigint),
  public.get_ngo_surplus_estimates(),
  public.get_ngo_offers()
  from public, anon, authenticated, service_role;
grant execute on function
  public.create_donation_request(uuid, bigint, timestamptz, jsonb),
  public.respond_to_offer(uuid, bigint, boolean),
  public.withdraw_offer(uuid, bigint),
  public.mark_donation_collected(uuid, bigint),
  public.cancel_donation_request(uuid, bigint)
  to service_role;
grant execute on function public.get_ngo_surplus_estimates(), public.get_ngo_offers()
  to authenticated;

select cron.schedule('messloop-donation-deadlines', '* * * * *',
  'select private.process_donation_deadlines()');

commit;
