-- Each contact's current mortgage (rate, fixed/variable, prime offset, maturity, balance…), searchable in the CRM.
alter table contacts add column if not exists mortgage jsonb;
create index if not exists contacts_mortgage_maturity_idx on contacts ((mortgage->>'maturityDate'));
