alter table sarisa.members
 add column response_style text not null default 'Balanced' check(response_style in ('Balanced','Concise','Detailed')),
 add column reply_language text not null default '' check(length(reply_language)<=48),
 add column instructions text not null default '' check(length(instructions)<=1000),
 add column use_name boolean not null default false,
 add column recall_memory boolean not null default true,
 add column recall_notes boolean not null default true,
 add column settings_revision integer not null default 1;
-- A change made in Knowledge must not be silently undone by an older Settings tab.
create function sarisa.bump_settings() returns trigger language plpgsql set search_path='' as $$
begin
 new.settings_revision:=old.settings_revision+1;
 return new;
end $$;
create trigger bump_preferences before update of save_chats,response_style,reply_language,instructions,use_name,recall_memory,recall_notes
 on sarisa.members for each row execute function sarisa.bump_settings();

-- Identity deletion may be executed by a different role. Cascades must still
-- enqueue private blob cleanup without granting access to the auth service.
-- Both trigger functions use a fixed empty search_path and qualified relations.
revoke all on function sarisa.queue_blob(),sarisa.queue_abandoned() from public,anon,authenticated;
alter function sarisa.queue_blob() security definer;
alter function sarisa.queue_abandoned() security definer;
