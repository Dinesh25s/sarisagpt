alter table sarisa.members add column save_chats boolean not null default true;
alter table sarisa.resources
 add column notebook text not null default '',
 add column origin uuid references sarisa.replies(id) on delete cascade,
 add column filename text,
 add column extraction_error text,
 add column tags text[] not null default '{}',
 add unique(owner_id,id);
-- Extend the object constraint without relying on generated constraint names.
do $$
declare item record;
begin
 for item in select conname from pg_constraint where conrelid='sarisa.resources'::regclass and contype='c' and pg_get_constraintdef(oid) like '%object_key%' and pg_get_constraintdef(oid) like '%bytes%' loop
 execute format('alter table sarisa.resources drop constraint %I',item.conname);
 end loop;
end $$;
alter table sarisa.resources add check(object_key is null or (kind in ('file','note') and bytes is not null and bytes>=0));
alter table sarisa.uploads alter column project drop not null,
 add foreign key(owner_id) references auth."user"(id) on delete cascade,
 add check(project is not null or (parent is null and target is null and revision is null));
create table sarisa.chunks(
 owner_id text not null, note uuid not null, ordinal integer not null,
 content text not null, terms tsvector not null, embedding bytea,
 primary key(owner_id,note,ordinal),
 foreign key(owner_id,note) references sarisa.resources(owner_id,id) on delete cascade
);
create index chunk_words on sarisa.chunks using gin(terms);
create index chunk_pending on sarisa.chunks(owner_id) where embedding is null;
create table sarisa.note_links(
 owner_id text not null, source uuid not null, target text not null,
 primary key(owner_id,source,target),
 foreign key(owner_id,source) references sarisa.resources(owner_id,id) on delete cascade
);
alter table sarisa.chunks enable row level security;
alter table sarisa.note_links enable row level security;
revoke all on sarisa.chunks,sarisa.note_links from public,anon,authenticated;
create function sarisa.note_tags() returns trigger language plpgsql set search_path='' as $$
begin
 new.tags:=array(select distinct lower(m[1]) from regexp_matches(new.body,'(?:^|[[:space:]])#([[:alnum:]_-]{1,64})','g') m limit 100);
 return new;
end $$;
create trigger parse_tags before insert or update of body on sarisa.resources for each row when(new.kind='note') execute function sarisa.note_tags();
create function sarisa.index_note() returns trigger language plpgsql set search_path='' as $$
begin
 delete from sarisa.note_links where owner_id=new.owner_id and source=new.id;
 insert into sarisa.note_links select distinct new.owner_id,new.id,lower(trim(m[1]))
 from regexp_matches(new.body,'\[\[([^]|#]{1,150})(?:[^]]*)\]\]','g') m limit 500;
 delete from sarisa.chunks where owner_id=new.owner_id and note=new.id;
 insert into sarisa.chunks(owner_id,note,ordinal,content,terms)
 select new.owner_id,new.id,n,part,setweight(to_tsvector('simple',new.title||' '||new.notebook||' '||array_to_string(new.tags,' ')),'A')||to_tsvector('simple',part)
 from generate_series(0,greatest(0,(length(new.body)-81)/520)) n
 cross join lateral (select substring(new.body from 1+n*520 for 600) part) s;
 return null;
end $$;
create trigger index_note after insert or update of body,title,notebook on sarisa.resources for each row when(new.kind='note') execute function sarisa.index_note();
update sarisa.resources set body=body where kind='note';
create function sarisa.capture_chat() returns trigger language plpgsql set search_path='' as $$
begin
 if coalesce((select save_chats from sarisa.members where owner_id=new.owner_id),true) then
 insert into sarisa.resources(owner_id,kind,title,body,notebook,origin)
 values(new.owner_id,'note',left(regexp_replace(new.prompt,'[[:cntrl:]/\\]+',' ','g'),100),new.prompt||E'\n\n---\n\n'||new.answer,'Chats',new.id);
 end if;
 return null;
end $$;
create trigger chat_note after update of status on sarisa.replies for each row when(old.status='streaming' and new.status='complete' and new.answer<>'') execute function sarisa.capture_chat();
