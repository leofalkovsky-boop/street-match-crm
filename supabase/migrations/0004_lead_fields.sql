-- AgentLocator lead fields
alter table contacts
  add column if not exists ref_source text,
  add column if not exists owns_or_rents text,
  add column if not exists house_to_sell text,
  add column if not exists home_phone text,
  add column if not exists work_phone text;
