alter table sarisa.projects add column archived boolean not null default false,
 add column updated_at timestamptz not null default now();
alter table sarisa.resources
 add column folder boolean not null default false,
 add column parent uuid,
 add column revision integer not null default 1,
 add column object_key text unique,
 add column bytes integer,
 add column editable boolean not null default true,
 add column updated_at timestamptz not null default now(),
 add unique(owner_id,project,id),
 add foreign key(owner_id,project,parent) references sarisa.resources(owner_id,project,id) on delete cascade,
 add check(not folder or (kind='file' and object_key is null and body='')),
 add check(object_key is null or (kind='file' and bytes>=0));
-- Keep Phase 3 files in the root. A name is unique among siblings only.
create unique index sibling_name on sarisa.resources(owner_id,project,parent,title) nulls not distinct where kind='file';
drop index sarisa.project_filename;
create index resources_parent on sarisa.resources(owner_id,project,parent);
create table sarisa.uploads(
 id uuid primary key,owner_id text not null,project uuid not null,
 parent uuid,target uuid,revision integer,title text not null,
 object_key text not null unique,bytes integer not null check(bytes between 0 and 10000000),
 checksum text not null,reserved integer not null,
 expires timestamptz not null default now()+interval '10 minutes',
 foreign key(owner_id,project) references sarisa.projects(owner_id,id) on delete cascade,
 foreign key(owner_id,project,parent) references sarisa.resources(owner_id,project,id) on delete cascade,
 foreign key(owner_id,project,target) references sarisa.resources(owner_id,project,id) on delete cascade
);
create index pending_by_owner on sarisa.uploads(owner_id,expires);
create table sarisa.object_cleanup(
 object_key text primary key,after_at timestamptz not null default now()
);
alter table sarisa.uploads enable row level security;
alter table sarisa.object_cleanup enable row level security;
revoke all on sarisa.uploads,sarisa.object_cleanup from public,anon,authenticated;

-- Cascades (including account deletion) and replacements enqueue cleanup in
-- the metadata transaction. An uncommitted transaction cannot delete a blob.
create function sarisa.queue_blob() returns trigger language plpgsql set search_path='' as $$
begin
 if old.object_key is not null and (tg_op='DELETE' or old.object_key is distinct from new.object_key) then
   insert into sarisa.object_cleanup(object_key,after_at) values(old.object_key,greatest(now(),old.updated_at+interval '5 minutes')) on conflict do nothing;
 end if;
 return null;
end $$;
create trigger remove_blob after update of object_key or delete on sarisa.resources
 for each row execute function sarisa.queue_blob();
create function sarisa.queue_abandoned() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from sarisa.resources where object_key=old.object_key) then
  insert into sarisa.object_cleanup(object_key,after_at) values(old.object_key,old.expires+interval '5 minutes') on conflict do nothing;
 end if;
 return null;
end $$;
create trigger abandon_blob after delete on sarisa.uploads for each row execute function sarisa.queue_abandoned();
