create schema sarisa;
revoke all on schema sarisa from public, anon, authenticated;
create table sarisa.limits(
 singleton boolean primary key default true check(singleton),
 budget integer not null default 5000000 check(budget between 0 and 5000000),
 daily integer not null default 20 check(daily between 1 and 1000),
 storage integer not null default 100 check(storage between 1 and 10000),
 rpm integer not null default 10 check(rpm between 1 and 120),
 signup boolean not null default true, premium boolean not null default false
);
insert into sarisa.limits default values;
create table sarisa.members(
 owner_id text primary key references auth."user"(id) on delete cascade,
 disabled boolean not null default false
);
insert into sarisa.members(owner_id) select id from auth."user";
create table sarisa.providers(
 id uuid primary key default gen_random_uuid(), kind text not null, endpoint text unique not null,
 personal boolean not null default false
);
create table sarisa.keys(
 id uuid primary key, provider uuid not null references sarisa.providers,
 sealed text not null, suffix text not null, enabled boolean not null default true,
 health text not null default 'untested', reason text, until_at timestamptz,
 revision integer not null default 1, catalog jsonb not null default '[]'
);
create table sarisa.models(
 id uuid primary key default gen_random_uuid(), kid uuid not null references sarisa.keys on delete cascade,
 model text not null, tier integer not null check(tier in (1,2,3)), priority integer not null,
 context_size integer not null, tools boolean not null, images boolean not null,
 input_price numeric(12,6) not null, output_price numeric(12,6) not null,
 enabled boolean not null default false, tested boolean not null default false,
 revision integer not null default 1, unique(kid,model),
 check((tier=1 and input_price=0 and output_price=0) or (tier>1 and input_price>0 and output_price>0)),
 check(not enabled or tested)
);
create table sarisa.replies(
 id uuid primary key, owner_id text not null references auth."user"(id) on delete cascade,
 prompt text not null, answer text not null default '', created_at timestamptz not null default now()
);
create index replies_owner on sarisa.replies(owner_id,created_at);
-- Preserve spend when an account, model or key is removed.
create table sarisa.usage_events(
 id uuid primary key default gen_random_uuid(), owner_id text references auth."user"(id) on delete set null,
 reply uuid not null, kid uuid not null, model text not null,
 input_tokens integer,output_tokens integer,estimated_micros bigint,
 micros integer not null check(micros between 0 and 5000000), outcome text not null default 'reserved',
 created_at timestamptz not null default clock_timestamp()
);
create index events_month on sarisa.usage_events(created_at);
create index events_owner on sarisa.usage_events(owner_id,created_at);
create table sarisa.audit(
 id bigint generated always as identity primary key, actor text, action text not null, target text not null,
 created_at timestamptz not null default now()
);
alter table sarisa.members enable row level security;
alter table sarisa.replies enable row level security;
alter table sarisa.usage_events enable row level security;
alter table sarisa.keys enable row level security;
alter table sarisa.audit enable row level security;
revoke all on all tables in schema sarisa from public,anon,authenticated;
-- The router owns stable step numbers. Provider call IDs can change on failover.
create table sarisa.tool_steps(
 reply uuid not null references sarisa.replies(id) on delete cascade,
 step integer not null check(step between 1 and 5),
 tool text not null, result jsonb, primary key(reply,step)
);
alter table sarisa.tool_steps enable row level security;
revoke all on sarisa.tool_steps from public,anon,authenticated;
