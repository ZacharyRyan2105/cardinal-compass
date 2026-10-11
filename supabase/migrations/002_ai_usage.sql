-- Gemini usage log: one row per API call, used to enforce per-user daily limits and
-- the global daily / total $ budget (see lib/aiBudget.ts).
create table if not exists ai_usage (
  id             text primary key,
  user_id        text not null,
  kind           text not null,            -- plan | chat | upload
  day            date not null,            -- UTC day, for daily limits
  input_tokens   int  default 0,
  output_tokens  int  default 0,           -- includes thinking tokens
  cost_usd       numeric default 0,
  created_at     timestamptz default now()
);
create index if not exists ai_usage_user_day_idx on ai_usage (user_id, day);
create index if not exists ai_usage_day_idx on ai_usage (day);
alter table ai_usage enable row level security;
