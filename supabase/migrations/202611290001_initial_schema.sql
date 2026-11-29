create extension if not exists pg_cron with schema pg_catalog;

create type public.profile_role as enum ('host', 'attendee');
create type public.slot_state as enum ('free', 'held', 'booked', 'blocked');
create type public.booking_state as enum (
  'PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'
);
create type public.payment_state as enum ('SUBMITTED', 'CONFIRMED', 'REJECTED');
create type public.outbox_state as enum ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.profile_role not null default 'attendee',
  name text not null default '',
  email text not null,
  phone text,
  dob date,
  medical_info text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.host_settings (
  singleton boolean primary key default true check (singleton),
  timezone text not null default 'Asia/Kolkata',
  vpa text not null default '',
  display_name text not null default '',
  host_phone text not null default '',
  fee_paise integer not null default 0 check (fee_paise >= 0),
  cancellation_cutoff_minutes integer not null default 60 check (cancellation_cutoff_minutes >= 0),
  updated_at timestamptz not null default now()
);

create table public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  weekday smallint not null check (weekday between 0 and 6),
  start_local time not null,
  end_local time not null check (end_local > start_local),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.availability_overrides (
  id uuid primary key default gen_random_uuid(),
  override_date date not null,
  start_local time,
  end_local time,
  blocked boolean not null default false,
  check (blocked or (start_local is not null and end_local > start_local)),
  created_at timestamptz not null default now()
);

create table public.slots (
  id uuid primary key default gen_random_uuid(),
  start_utc timestamptz not null unique,
  end_utc timestamptz not null,
  state public.slot_state not null default 'free',
  created_at timestamptz not null default now(),
  check (end_utc = start_utc + interval '10 minutes')
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.slots(id),
  attendee_id uuid not null references public.profiles(id),
  status public.booking_state not null default 'PENDING_PAYMENT',
  fee_paise integer not null check (fee_paise >= 0),
  hold_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index bookings_one_active_per_slot
  on public.bookings(slot_id)
  where status not in ('CANCELLED', 'NO_SHOW');
create index bookings_attendee_history on public.bookings(attendee_id, created_at desc);
create index bookings_host_schedule on public.bookings(status, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  amount_paise integer not null check (amount_paise >= 0),
  upi_ref text,
  utr text unique,
  status public.payment_state not null default 'SUBMITTED',
  submitted_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.consultation_records (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  attendee_id uuid not null references public.profiles(id),
  notes_text text not null default '',
  follow_up_days integer check (follow_up_days between 1 and 3650),
  version integer not null check (version > 0),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (booking_id, version)
);

create table public.record_files (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.consultation_records(id) on delete cascade,
  storage_key text not null unique,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete set null,
  channel text not null check (channel in ('email', 'whatsapp')),
  template text not null,
  payload jsonb not null default '{}'::jsonb,
  status public.outbox_state not null default 'PENDING',
  attempts integer not null default 0 check (attempts >= 0),
  next_retry_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_outbox_due on public.notification_outbox(next_retry_at)
  where status in ('PENDING', 'FAILED');

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  resource text not null,
  resource_id text,
  ip_address inet,
  created_at timestamptz not null default now()
);

create or replace function public.is_host()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'host'
  );
$$;

revoke all on function public.is_host() from public;
grant execute on function public.is_host() to authenticated;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
    and current_user not in ('postgres', 'supabase_admin')
    and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Profile roles can only be changed by an administrator';
  end if;
  return new;
end;
$$;
create trigger profiles_role_immutable
  before update of role on public.profiles
  for each row execute function public.prevent_profile_role_change();

create or replace function public.create_attendee_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(id, role, name, email)
  values (
    new.id,
    'attendee',
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    new.email
  );
  return new;
end;
$$;
create trigger auth_user_profile
  after insert on auth.users
  for each row execute function public.create_attendee_profile();

create or replace function public.audit_clinical_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_id text;
begin
  affected_id := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id');
  insert into public.audit_log(actor_id, action, resource, resource_id)
  values ((select auth.uid()), lower(tg_op), tg_table_name, affected_id);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger audit_record_changes after insert or update or delete
  on public.consultation_records for each row execute function public.audit_clinical_write();
create trigger audit_file_changes after insert or update or delete
  on public.record_files for each row execute function public.audit_clinical_write();
create trigger audit_payment_changes after insert or update or delete
  on public.payments for each row execute function public.audit_clinical_write();

create or replace function public.book_slot(p_slot_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_booking_id uuid;
  fee integer;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'attendee'
  ) then
    raise exception 'An attendee account is required';
  end if;

  select fee_paise into fee from public.host_settings where singleton = true;
  if fee is null then raise exception 'Host settings are not configured'; end if;

  update public.slots set state = 'held'
  where id = p_slot_id and state = 'free' and start_utc > now();
  if not found then raise exception 'This slot is no longer available'; end if;

  insert into public.bookings(slot_id, attendee_id, status, fee_paise, hold_expires_at)
  values (p_slot_id, (select auth.uid()), 'PENDING_PAYMENT', fee, now() + interval '10 minutes')
  returning id into new_booking_id;

  return new_booking_id;
end;
$$;
grant execute on function public.book_slot(uuid) to authenticated;

create or replace function public.submit_payment(p_booking_id uuid, p_utr text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings%rowtype;
begin
  if p_utr is null or length(trim(p_utr)) < 6 or length(trim(p_utr)) > 64 then
    raise exception 'Enter a valid UPI transaction reference';
  end if;
  select * into booking from public.bookings
  where id = p_booking_id and attendee_id = (select auth.uid())
    and status = 'PENDING_PAYMENT' and hold_expires_at > now()
  for update;
  if not found then raise exception 'Booking is unavailable for payment submission'; end if;

  insert into public.payments(booking_id, amount_paise, utr, status, submitted_at)
  values (booking.id, booking.fee_paise, trim(p_utr), 'SUBMITTED', now())
  on conflict (booking_id) do update
    set utr = excluded.utr, status = 'SUBMITTED', submitted_at = now();
  update public.bookings set status = 'PAYMENT_SUBMITTED', hold_expires_at = null, updated_at = now()
  where id = booking.id;
end;
$$;
grant execute on function public.submit_payment(uuid, text) to authenticated;

create or replace function public.confirm_payment(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_host() then raise exception 'Host access required'; end if;
  update public.payments set status = 'CONFIRMED', confirmed_at = now()
  where booking_id = p_booking_id and status = 'SUBMITTED';
  if not found then raise exception 'No submitted payment was found'; end if;
  update public.bookings set status = 'CONFIRMED', updated_at = now()
  where id = p_booking_id and status = 'PAYMENT_SUBMITTED';
end;
$$;
grant execute on function public.confirm_payment(uuid) to authenticated;

create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  booking public.bookings%rowtype;
  slot_start timestamptz;
  cutoff integer;
begin
  select * into booking from public.bookings
  where id = p_booking_id and (attendee_id = (select auth.uid()) or public.is_host())
  for update;
  if not found then raise exception 'Booking not found'; end if;
  if booking.status not in ('PENDING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED') then
    raise exception 'Booking cannot be cancelled';
  end if;

  select s.start_utc into slot_start from public.slots s where s.id = booking.slot_id for update;
  select cancellation_cutoff_minutes into cutoff from public.host_settings where singleton = true;
  if slot_start <= now() + make_interval(mins => coalesce(cutoff, 60)) then
    raise exception 'The cancellation cutoff has passed';
  end if;

  update public.bookings set status = 'CANCELLED', hold_expires_at = null, updated_at = now()
  where id = booking.id;
  update public.slots set state = 'free' where id = booking.slot_id;
end;
$$;
grant execute on function public.cancel_booking(uuid) to authenticated;

create or replace function public.create_consultation_record(
  p_booking_id uuid,
  p_notes_text text,
  p_follow_up_days integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  attendee uuid;
  next_version integer;
  record_id uuid;
begin
  if not public.is_host() then raise exception 'Host access required'; end if;
  if length(p_notes_text) > 50000 then raise exception 'Notes are too long'; end if;
  select attendee_id into attendee from public.bookings
  where id = p_booking_id and status = 'COMPLETED'
  for update;
  if not found then raise exception 'A completed appointment is required'; end if;

  select coalesce(max(version), 0) + 1 into next_version
  from public.consultation_records where booking_id = p_booking_id;
  insert into public.consultation_records(
    booking_id, attendee_id, notes_text, follow_up_days, version, created_by
  )
  values (
    p_booking_id, attendee, p_notes_text, p_follow_up_days, next_version, (select auth.uid())
  )
  returning id into record_id;
  return record_id;
end;
$$;
grant execute on function public.create_consultation_record(uuid, text, integer) to authenticated;

create or replace function public.audit_clinical_access(
  p_action text,
  p_resource text,
  p_resource_id text,
  p_ip inet default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_action not in ('read', 'download') then raise exception 'Unsupported audit action'; end if;
  if not public.is_host() and not (
    (p_resource = 'booking_records' and exists (
      select 1 from public.bookings b
      where b.id::text = p_resource_id and b.attendee_id = (select auth.uid())
    ))
    or exists (
      select 1 from public.consultation_records r
      where r.id::text = p_resource_id and r.attendee_id = (select auth.uid())
    )
  ) then
    raise exception 'Record access denied';
  end if;
  insert into public.audit_log(actor_id, action, resource, resource_id, ip_address)
  values ((select auth.uid()), p_action, p_resource, p_resource_id, p_ip);
end;
$$;
grant execute on function public.audit_clinical_access(text, text, text, inet) to authenticated;

create or replace function public.expire_pending_bookings()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare expired_count integer;
begin
  with expired as (
    update public.bookings
    set status = 'CANCELLED', hold_expires_at = null, updated_at = now()
    where status = 'PENDING_PAYMENT' and hold_expires_at <= now()
    returning slot_id
  ), released as (
    update public.slots s set state = 'free'
    from expired e where s.id = e.slot_id
  )
  select count(*) into expired_count from expired;
  return expired_count;
end;
$$;
revoke all on function public.expire_pending_bookings() from public, anon, authenticated;

alter table public.profiles enable row level security;
alter table public.host_settings enable row level security;
alter table public.availability_rules enable row level security;
alter table public.availability_overrides enable row level security;
alter table public.slots enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.consultation_records enable row level security;
alter table public.record_files enable row level security;
alter table public.notification_outbox enable row level security;
alter table public.audit_log enable row level security;

create policy "Profiles readable by owner or host" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_host()));
create policy "Attendees create their own profile" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()) and role = 'attendee');
create policy "Users update their own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid()) or (select public.is_host()))
  with check (id = (select auth.uid()) or (select public.is_host()));
create policy "Host manages settings" on public.host_settings
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Attendees read public booking settings" on public.host_settings
  for select to authenticated using (true);
create policy "Host manages availability rules" on public.availability_rules
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Host manages availability overrides" on public.availability_overrides
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Host manages slots" on public.slots
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Attendees see free future slots" on public.slots
  for select to authenticated using (state = 'free' and start_utc > now());
create policy "Host manages bookings" on public.bookings
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Attendees read own bookings" on public.bookings
  for select to authenticated using (attendee_id = (select auth.uid()));
create policy "Host reads payments" on public.payments
  for select to authenticated using ((select public.is_host()));
create policy "Attendees read own payments" on public.payments
  for select to authenticated using (exists (
    select 1 from public.bookings b where b.id = booking_id and b.attendee_id = (select auth.uid())
  ));
create policy "Host manages consultation records" on public.consultation_records
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Attendees read own consultation records" on public.consultation_records
  for select to authenticated using (attendee_id = (select auth.uid()));
create policy "Host manages record files" on public.record_files
  for all to authenticated using ((select public.is_host())) with check ((select public.is_host()));
create policy "Attendees read own record file metadata" on public.record_files
  for select to authenticated using (exists (
    select 1 from public.consultation_records r
    where r.id = record_id and r.attendee_id = (select auth.uid())
  ));
create policy "Host reads notification outbox" on public.notification_outbox
  for select to authenticated using ((select public.is_host()));
create policy "Host reads audit log" on public.audit_log
  for select to authenticated using ((select public.is_host()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('clinical-records', 'clinical-records', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

create policy "Host uploads clinical files" on storage.objects
  for insert to authenticated with check (bucket_id = 'clinical-records' and (select public.is_host()));
create policy "Host deletes clinical files" on storage.objects
  for delete to authenticated using (bucket_id = 'clinical-records' and (select public.is_host()));
create policy "Host or owner reads clinical files" on storage.objects
  for select to authenticated using (
    bucket_id = 'clinical-records' and (
      (select public.is_host()) or exists (
        select 1
        from public.record_files f
        join public.consultation_records r on r.id = f.record_id
        where f.storage_key = name and r.attendee_id = (select auth.uid())
      )
    )
  );

select cron.schedule(
  'expire-pending-appointment-holds',
  '* * * * *',
  'select public.expire_pending_bookings()'
);
