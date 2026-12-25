-- Plickify Leads — Supabase schema
-- Supabase Dashboard → SQL Editor → paste this and Run.

create table if not exists public.users (
  id bigint generated always as identity primary key,
  email text unique not null,
  name text not null,
  salt text not null,
  pass text not null,
  niche text,
  approved boolean not null default false,
  role text not null default 'user',
  created_at timestamptz not null default now()
);

create table if not exists public.leads (
  id bigint generated always as identity primary key,
  score text,
  title text not null,
  niche text not null,
  found text,
  "group" text,
  "postLink" text,
  requirement text,
  status text,
  message text
);

-- RLS on, no public policies: only the backend (service role key) can read/write.
alter table public.users enable row level security;
alter table public.leads enable row level security;
