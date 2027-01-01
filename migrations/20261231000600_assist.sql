-- Source labels belong to the same private reply. Do not copy retrieved text.
alter table sarisa.replies add column sources jsonb not null default '[]';
create index memory_owner on sarisa.resources(owner_id,updated_at desc) where kind='memory';
