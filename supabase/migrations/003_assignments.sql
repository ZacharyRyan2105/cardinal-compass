-- Manual requirement assignments from the Requirements page:
-- { "<course code>": { "req": "<requirement id> | elective | none", "ways": ["way-si", ...] } }
alter table profiles add column if not exists assignments jsonb default '{}'::jsonb;
