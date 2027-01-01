alter table sarisa.members add column web_enabled boolean not null default true;
alter table sarisa.limits add column search_secret text;
alter table sarisa.tool_steps drop constraint tool_steps_step_check;
alter table sarisa.tool_steps add constraint tool_steps_step_check check(step between 1 and 15);
