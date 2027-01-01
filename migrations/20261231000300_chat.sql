create table sarisa.projects(
 id uuid primary key default gen_random_uuid(),
 owner_id text not null references auth."user"(id) on delete cascade,
 title text not null check(length(title) between 1 and 100),
 kind text not null default 'research' check(kind in ('research','coding')),
 unique(owner_id,id),unique(owner_id,title)
);
create table sarisa.conversations(
 id uuid primary key default gen_random_uuid(),
 owner_id text not null references auth."user"(id) on delete cascade,
 title text not null check(length(title) between 1 and 100),
 project uuid, updated_at timestamptz not null default now(),
 unique(owner_id,id),
 foreign key(owner_id,project) references sarisa.projects(owner_id,id) on delete set null (project)
);
create index conversations_owner on sarisa.conversations(owner_id,updated_at desc);
alter table sarisa.replies
 add column conversation uuid,
 add column attachments jsonb not null default '[]',
 add column status text not null default 'complete',
 add column problem text,
 add column retry_of uuid references sarisa.replies(id) on delete set null,
 add constraint conversation_owner foreign key(owner_id,conversation) references sarisa.conversations(owner_id,id) on delete cascade;
insert into sarisa.conversations(id,owner_id,title,updated_at)
 select id,owner_id,coalesce(nullif(left(prompt,100),''),'Chat'),created_at from sarisa.replies;
update sarisa.replies set conversation=id;
alter table sarisa.replies alter column conversation set not null;
create index reply_thread on sarisa.replies(conversation,created_at);
create table sarisa.resources(
 id uuid primary key default gen_random_uuid(),
 owner_id text not null references auth."user"(id) on delete cascade,
 kind text not null check(kind in ('note','memory','file')),
 project uuid, title text not null, body text not null,
 created_at timestamptz not null default now(),
 foreign key(owner_id,project) references sarisa.projects(owner_id,id) on delete cascade,
 check((kind='file')=(project is not null))
);
create index resource_owner on sarisa.resources(owner_id,kind,project);
create unique index project_filename on sarisa.resources(owner_id,project,title) where kind='file';
alter table sarisa.projects enable row level security;
alter table sarisa.conversations enable row level security;
alter table sarisa.resources enable row level security;
revoke all on sarisa.projects,sarisa.conversations,sarisa.resources from public,anon,authenticated;
