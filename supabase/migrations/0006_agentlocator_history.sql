-- Full AgentLocator history: every note, text, email, website visit and property view keeps its own time,
-- and re-running the import never duplicates (external_id).
alter table activities
  add column if not exists at timestamptz,
  add column if not exists source text,
  add column if not exists external_id text,
  add column if not exists meta jsonb;
create unique index if not exists activities_external_id_idx on activities (external_id) where external_id is not null;

alter table contacts
  add column if not exists property_views jsonb,
  add column if not exists last_active_at timestamptz;
