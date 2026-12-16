-- 011: admin panel, account settings and stricter sign-up.
--
-- Additive and safe to run more than once. Run it on the live database
-- BEFORE deploying the code that needs it: sign-in reads users.disabled_at.
--   psql "$DATABASE_URL" -f db/migrations/011_admin_account_signup.sql
-- (or paste it into the Neon SQL editor). db/schema.sql already includes it.

-- Accounts an admin has switched off, and an email change waiting on its link.
alter table public.users add column if not exists disabled_at timestamptz;
alter table public.users add column if not exists pending_email text;

-- Sign-up now asks for first name, last name and phone.
-- full_name stays and is kept as "first last" for existing code.
alter table public.profiles add column if not exists first_name text;
alter table public.profiles add column if not exists last_name text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists phone_verified_at timestamptz;
create index if not exists profiles_role_created_idx on public.profiles (role, created_at desc);

-- Existing accounts: split full_name into first and last once.
update public.profiles
   set first_name = split_part(btrim(full_name), ' ', 1),
       last_name = nullif(btrim(substr(btrim(full_name), length(split_part(btrim(full_name), ' ', 1)) + 1)), '')
 where first_name is null and full_name is not null and btrim(full_name) <> '';

-- One-time links can now also confirm a new email address.
alter table public.auth_tokens drop constraint if exists auth_tokens_kind_check;
alter table public.auth_tokens
  add constraint auth_tokens_kind_check check (kind in ('confirm', 'reset', 'email_change'));

-- Texted sign-up codes sent, for rate limiting (kept for one day).
create table if not exists public.sms_sends (
  phone text not null,
  ip text,
  at timestamptz not null default now()
);
create index if not exists sms_sends_phone_idx on public.sms_sends (phone, at);
create index if not exists sms_sends_ip_idx on public.sms_sends (ip, at);

-- Site settings an admin edits (announcement, support contact, sign-ups open).
create table if not exists public.site_settings (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

-- Every admin change, for the activity log.
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.users(id) on delete set null,
  admin_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on public.admin_audit_log (target_type, target_id);
