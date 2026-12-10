-- Street Match CRM: initial schema.
-- Column names are the snake_case versions of the app's TypeScript fields (lib/types.ts).

create extension if not exists postgis;

create table contacts (
  id text primary key,
  owner_id uuid,
  name text not null,
  email text,
  phone text,
  address text,
  postal text,
  lat double precision,
  lng double precision,
  location geography(Point, 4326) generated always as (
    case when lat is not null and lng is not null
      then st_setsrid(st_makepoint(lng, lat), 4326)::geography end
  ) stored,
  geo_quality text check (geo_quality in ('exact', 'approximate')),
  stage text not null default 'New lead',
  source text not null default 'Other',
  source_page text,
  score text not null default 'unknown' check (score in ('hot', 'warm', 'nurture', 'unknown')),
  qualification jsonb not null default '{}'::jsonb,
  match_radius_mi double precision,
  consent_email text check (consent_email in ('express', 'implied', 'none')),
  consent_sms text check (consent_sms in ('express', 'implied', 'none')),
  consent_source text,
  consent_date timestamptz,
  unsubscribed_at timestamptz,
  notes text,
  company text,
  birthday date,
  address_type text check (address_type in ('home', 'other', 'work')),
  value_history jsonb,
  purchase_price numeric,
  purchase_date date,
  mortgage_balance numeric,
  mortgage_renewal date,
  last_value_update_sent timestamptz,
  campaign_id text,
  campaign_start date,
  created_at timestamptz not null default now(),
  last_contacted_at timestamptz,
  sample boolean not null default false
);
create index contacts_location_idx on contacts using gist (location);
create index contacts_email_idx on contacts (lower(email));
create index contacts_phone_idx on contacts (phone);

create table listings (
  id text primary key,
  owner_id uuid,
  mls text unique,
  address text not null,
  postal text,
  city text,
  lat double precision,
  lng double precision,
  location geography(Point, 4326) generated always as (
    case when lat is not null and lng is not null
      then st_setsrid(st_makepoint(lng, lat), 4326)::geography end
  ) stored,
  price numeric,
  beds numeric,
  baths numeric,
  url text,
  status text not null default 'active',
  listed_at timestamptz not null default now(),
  source text not null default 'manual'
);
create index listings_location_idx on listings using gist (location);

create table street_matches (
  id text primary key,
  owner_id uuid,
  listing_id text not null references listings (id) on delete cascade,
  contact_id text not null references contacts (id) on delete cascade,
  distance_mi double precision not null,
  created_at timestamptz not null default now(),
  contacted_at timestamptz,
  dismissed_at timestamptz,
  unique (listing_id, contact_id)
);

create table conversations (
  id text primary key,
  owner_id uuid,
  contact_id text not null references contacts (id) on delete cascade,
  channel text not null check (channel in ('sms', 'email', 'chat')),
  ai_status text not null default 'active' check (ai_status in ('active', 'paused', 'handed_off', 'off')),
  handoff_reason text,
  handoff_at timestamptz,
  follow_ups_sent int not null default 0,
  next_follow_up_at timestamptz,
  chat_session_id text unique,
  last_asked text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_contact_idx on conversations (contact_id);

create table messages (
  id text primary key,
  owner_id uuid,
  conversation_id text not null references conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('lead', 'ai', 'leo', 'system')),
  channel text not null,
  body text not null,
  status text not null,
  status_note text,
  scheduled_for timestamptz,
  model text,
  tools_used text[],
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on messages (conversation_id, created_at);

create table tasks (
  id text primary key,
  owner_id uuid,
  contact_id text references contacts (id) on delete cascade,
  deal_id text,
  title text not null,
  kind text not null default 'Follow-up',
  due date,
  time text,
  notes text,
  campaign_id text,
  subject text,
  body text,
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index tasks_due_idx on tasks (done, due);

create table deals (
  id text primary key,
  owner_id uuid,
  contact_id text not null references contacts (id) on delete cascade,
  side text not null check (side in ('Buyer', 'Seller')),
  address text,
  price numeric,
  commission_pct numeric not null default 2.5,
  stage text not null default 'Lead',
  close_date date,
  docs jsonb not null default '{}'::jsonb,
  mortgage text not null default 'Not discussed',
  notes text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table activities (
  id text primary key,
  owner_id uuid,
  contact_id text not null references contacts (id) on delete cascade,
  kind text not null,
  note text not null,
  date date not null,
  created_at timestamptz not null default now()
);
create index activities_contact_idx on activities (contact_id, date);

create table campaigns (
  id text primary key,
  owner_id uuid,
  name text not null,
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table email_designs (
  id text primary key,
  owner_id uuid,
  name text not null,
  subject text not null default '',
  preheader text not null default '',
  blocks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb
);

-- Contacts within a radius (miles) of a point, nearest first.
create or replace function contacts_within(p_lat double precision, p_lng double precision, p_miles double precision)
returns table (id text, distance_mi double precision)
language sql stable as $$
  select c.id, st_distance(c.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) / 1609.344
  from contacts c
  where c.location is not null
    and c.unsubscribed_at is null
    and coalesce(c.address_type, 'home') <> 'work'
    and st_dwithin(c.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_miles * 1609.344)
  order by 2;
$$;

-- Row-level security: the app's server uses the service-role key (which bypasses RLS).
-- No browser access is allowed until per-user policies are added for team members.
alter table contacts enable row level security;
alter table listings enable row level security;
alter table street_matches enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table tasks enable row level security;
alter table deals enable row level security;
alter table activities enable row level security;
alter table campaigns enable row level security;
alter table email_designs enable row level security;
alter table settings enable row level security;
