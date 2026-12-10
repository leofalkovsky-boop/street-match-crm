-- Features carried over from AgentLocator: tags, priorities, buyer/seller info, files, saved filters.

alter table contacts
  add column if not exists tags text[],
  add column if not exists priority smallint check (priority in (1, 2, 3)),
  add column if not exists lead_type text,
  add column if not exists city text,
  add column if not exists price_min numeric,
  add column if not exists price_max numeric,
  add column if not exists timeline text,
  add column if not exists additional_contacts jsonb,
  add column if not exists wedding_anniversary date,
  add column if not exists buyer_info jsonb,
  add column if not exists seller_info jsonb,
  add column if not exists custom_fields jsonb,
  add column if not exists external_id text;
create index if not exists contacts_tags_idx on contacts using gin (tags);
create unique index if not exists contacts_external_id_idx on contacts (external_id) where external_id is not null;

alter table activities
  add column if not exists pinned boolean,
  add column if not exists outcome text;

create table if not exists contact_files (
  id text primary key,
  owner_id uuid,
  contact_id text not null references contacts (id) on delete cascade,
  name text not null,
  size bigint not null,
  mime text not null,
  path text not null,
  created_at timestamptz not null default now()
);
create index if not exists contact_files_contact_idx on contact_files (contact_id);

create table if not exists saved_filters (
  id text primary key,
  owner_id uuid,
  name text not null,
  query text not null,
  created_at timestamptz not null default now()
);

alter table contact_files enable row level security;
alter table saved_filters enable row level security;
