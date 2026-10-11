-- Cardinal Compass schema
-- Run this in the Supabase SQL editor (or `supabase db push`).
-- All access goes through the Next.js server with the service-role key, scoped by
-- the Clerk user id, so RLS is enabled with no public policies (anon key can't read).

create table if not exists courses (
  code          text primary key,          -- "CS 106B"
  subject       text not null,
  number        text not null,
  title         text not null,
  description   text default '',
  units_min     int  default 0,
  units_max     int  default 0,
  ways          text[] default '{}',
  terms         text[] default '{}',       -- Aut / Win / Spr / Sum
  instructors   text[] default '{}',
  prereqs       text[] default '{}',
  prereq_text   text default '',
  hrs_week      numeric default 0,
  hrs_low       numeric,
  hrs_high      numeric,
  difficulty    numeric default 3,
  skills        text[] default '{}',
  hours_source  text default 'formula',    -- reference | estimate | formula
  anchors       text[] default '{}'
);
create index if not exists courses_subject_idx on courses (subject);

create table if not exists profiles (
  user_id             text primary key,    -- Clerk user id
  name                text default '',
  class_year          int  default 1,
  major               text default '',
  track               text,
  industry            text default '',
  career              text default '',
  target_hours        int  default 45,
  five_year           boolean default false,
  include_summer      boolean default false,
  priority_courses    text[] default '{}',
  starred_professors  text[] default '{}',
  onboarded           boolean default false,
  plan_summary        text,
  updated_at          timestamptz default now()
);

create table if not exists plan_items (
  id           text primary key,
  user_id      text not null references profiles(user_id) on delete cascade,
  course_code  text not null,
  year         int  not null,
  quarter      text not null,
  status       text not null default 'planned',  -- taken | planned
  rationale    text,
  units        int
);
create index if not exists plan_items_user_idx on plan_items (user_id);

create table if not exists chat_messages (
  id          text primary key,
  user_id     text not null references profiles(user_id) on delete cascade,
  role        text not null,          -- user | model
  content     text not null,
  created_at  timestamptz default now()
);
create index if not exists chat_messages_user_idx on chat_messages (user_id, created_at);

alter table courses       enable row level security;
alter table profiles      enable row level security;
alter table plan_items    enable row level security;
alter table chat_messages enable row level security;
