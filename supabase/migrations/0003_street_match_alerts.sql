-- Street Match alerts per contact, and the listing changes they report.
alter table contacts add column if not exists home_alerts jsonb;
alter table listings
  add column if not exists sold_at timestamptz,
  add column if not exists sold_price numeric,
  add column if not exists previous_price numeric,
  add column if not exists price_changed_at timestamptz;
