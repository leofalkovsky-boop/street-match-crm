-- Drip campaigns: steps that send themselves, and campaigns that start for new leads of a given kind.
alter table tasks add column if not exists auto boolean not null default false;
alter table campaigns add column if not exists lead_types text[];
