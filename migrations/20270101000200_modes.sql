alter table sarisa.models add column modes jsonb not null default '{"Instant":1}', add column max_output integer not null default 1500 check(max_output between 256 and 128000);
update sarisa.models set modes=jsonb_build_object('Instant',priority);
