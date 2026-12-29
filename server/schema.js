export const SCHEMA = `
create table if not exists settings (key text primary key, value jsonb not null);

create table if not exists departments (
  id serial primary key,
  code text not null unique,
  name text not null,
  headcount integer not null check (headcount >= 0),
  active boolean not null default true
);

create table if not exists employees (
  id serial primary key,
  nik text not null unique,
  full_name text not null,
  department_id integer not null references departments(id),
  employment_status text not null default 'active',
  identity_provider_id text
);

create table if not exists accounts (
  id serial primary key,
  username text not null unique,
  password_hash text not null,
  display_name text not null,
  roles text[] not null,
  employee_id integer references employees(id),
  active boolean not null default true
);

create table if not exists sessions (
  token_hash text primary key,
  account_id integer not null references accounts(id),
  expires_at timestamptz not null
);

create table if not exists courts (
  id serial primary key,
  name text not null,
  short_name text not null,
  sports text not null default '',
  active boolean not null default true
);

create table if not exists community_schedules (
  id serial primary key,
  court_id integer not null references courts(id),
  label text not null,
  weekday integer not null check (weekday between 1 and 7),
  start_hour integer not null,
  end_hour integer not null check (end_hour > start_hour),
  effective_from date not null,
  effective_to date
);

create table if not exists admin_blocks (
  id serial primary key,
  court_id integer references courts(id),
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  start_hour integer not null,
  end_hour integer not null check (end_hour > start_hour),
  reason text not null,
  created_by text not null,
  created_at timestamptz not null,
  lifted_at timestamptz,
  lift_reason text
);

create table if not exists quota_months (
  month text primary key,
  capacity integer not null,
  base_percent integer not null,
  locked_at timestamptz not null
);

create table if not exists department_quotas (
  month text not null references quota_months(month),
  department_id integer not null references departments(id),
  allocated integer not null,
  consumed integer not null default 0,
  primary key (month, department_id),
  check (consumed >= 0 and consumed <= allocated)
);

create table if not exists bookings (
  id serial primary key,
  code text not null unique,
  employee_id integer not null references employees(id),
  department_id integer not null references departments(id),
  court_id integer not null references courts(id),
  month text not null,
  usage_date date not null,
  start_hour integer not null,
  end_hour integer not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  cancel_until timestamptz not null,
  checkin_from timestamptz not null,
  checkin_to timestamptz not null,
  status text not null check (status in
    ('confirmed','checked_in','cancelled_user','cancelled_admin','review','no_show','excused')),
  uses_entitlement boolean not null default true,
  created_at timestamptz not null,
  closed_at timestamptz,
  close_reason text,
  replaced_by integer references bookings(id),
  flag_note text,
  flagged_by text,
  reviewed_by text,
  reviewed_at timestamptz,
  review_reason text
);
-- Satu jatah per pegawai per bulan, dijaga database.
create unique index if not exists one_entitlement_per_month
  on bookings (employee_id, month) where uses_entitlement;
alter table bookings add column if not exists sport text not null default '';
create index if not exists bookings_by_date on bookings (usage_date);

create table if not exists booking_slots (
  booking_id integer not null references bookings(id),
  court_id integer not null references courts(id),
  usage_date date not null,
  hour integer not null,
  active boolean not null default true,
  primary key (booking_id, hour)
);
-- Satu slot satu pemenang, dijaga database.
create unique index if not exists one_active_booking_per_slot
  on booking_slots (court_id, usage_date, hour) where active;

create table if not exists checkins (
  booking_id integer primary key references bookings(id),
  attendee_type text not null check (attendee_type in ('booker','other')),
  attendee_employee_id integer references employees(id),
  attendee_name text not null,
  verified_by text not null,
  verified_at timestamptz not null,
  late boolean not null default false
);

create table if not exists restrictions (
  id serial primary key,
  employee_id integer not null references employees(id),
  booking_id integer not null references bookings(id),
  month text not null,
  reason text not null,
  status text not null default 'active' check (status in ('active','revoked')),
  created_by text not null,
  created_at timestamptz not null,
  revoked_by text,
  revoked_at timestamptz,
  revoke_reason text
);
create unique index if not exists one_active_restriction_per_month
  on restrictions (employee_id, month) where status = 'active';

create table if not exists audit_log (
  id serial primary key,
  at timestamptz not null,
  actor text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  before jsonb,
  after jsonb
);
create or replace function audit_is_append_only() returns trigger language plpgsql as $$
begin raise exception 'audit_log hanya bisa ditambah'; end $$;
drop trigger if exists audit_guard on audit_log;
create trigger audit_guard before update or delete on audit_log
  for each row execute function audit_is_append_only();
`
