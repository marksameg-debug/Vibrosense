create table members(id uuid primary key, role text check(role in ('admin','viewer')) not null);
create table devices(id uuid primary key default gen_random_uuid(), owner_id uuid not null references members, name text not null, motor text not null, threshold numeric, digest text, seen timestamptz, current_event uuid, queue jsonb, last_upload timestamptz);
create table viewers(device uuid references devices, member uuid references members, primary key(device,member));
create table display_state(device uuid primary key references devices, chosen text, changed timestamptz);
create table audit(device uuid references devices, actor uuid, changed timestamptz default now(), previous_mode text, new_mode text, previous_choice text, chosen text, note text);
create table readings(device uuid references devices, event uuid, acquired timestamptz not null, received timestamptz default clock_timestamp(), payload jsonb not null, chosen text, mode text, suspect boolean, primary key(device,event));
create index history_idx on readings(device,acquired desc,event);
create index sequence_idx on readings(device,(payload->>'session'),((payload->>'seq')::bigint));
create table alerts(id uuid primary key default gen_random_uuid(), device uuid references devices, kind text, opened timestamptz default now(), acknowledged timestamptz, resolved timestamptz);
create unique index active_alert on alerts(device,kind) where resolved is null;
create table signals(device uuid primary key references devices, updated timestamptz default clock_timestamp());
do $$ declare t text; begin
foreach t in array array['members','devices','viewers','display_state','audit','readings','alerts','signals'] loop
execute format('alter table %I enable row level security',t);
execute format('revoke all on %I from anon,authenticated,public',t);
end loop; end $$;

create function monitor(actor uuid, op text, args jsonb) returns jsonb language plpgsql set search_path=public,pg_temp as $$
declare
 d devices; choice text; item jsonb; stamp timestamptz; bad boolean; allowed boolean; result jsonb; fault text; temp numeric; eid uuid;
 did uuid:= (args->>'device')::uuid; is_admin boolean:=exists(select 1 from members where id=actor and role='admin');
begin
 if op='list' then
 return jsonb_build_object('admin',is_admin,'devices',coalesce((select jsonb_agg((to_jsonb(x)-'digest')||jsonb_build_object('issued',x.digest is not null,'manage',x.owner_id=actor and is_admin) order by x.name) from devices x where x.owner_id=actor or exists(select from viewers where member=actor and device=x.id)),'[]'));
 end if;
 if op='register' and is_admin then
 insert into devices(owner_id,name,motor,threshold) values(actor,args->>'name',args->>'motor',(args->>'threshold')::numeric) returning * into d;
 insert into display_state(device) values(d.id);
 insert into signals(device) values(d.id);
 return jsonb_build_object('id',d.id);
 end if;
 select * into d from devices where id=did for update;
 if d.id is null then return '{"error":"Forbidden"}'; end if;
 select chosen into choice from display_state where device=did;
 if op='ingest' then
 if d.digest is null or d.digest is distinct from args->>'digest' or d.motor is distinct from args->>'motor' then return '{"error":"Invalid credential or motor"}'; end if;
 if d.last_upload>clock_timestamp()-interval '100 milliseconds' then return '{"error":"Slow down"}'; end if;
 update devices set seen=clock_timestamp(),last_upload=clock_timestamp(),queue=args->'queue' where id=did;
 result:='[]';
 for item in select value from jsonb_array_elements(args->'events') loop
 eid:=(item->>'id')::uuid;
 stamp:=(item->>'at')::timestamptz;
 bad:= stamp>now()+interval '3 seconds' or item->>'clock'='suspect' or exists(
 select from readings where device=did and payload->>'session'=item->>'session' and not suspect and
 ( ((payload->>'seq')::bigint >= (item->>'seq')::bigint and acquired<=stamp) or ((payload->>'seq')::bigint < (item->>'seq')::bigint and acquired>stamp) ));
 insert into readings values(did,eid,stamp,clock_timestamp(),item,choice,case when choice is null then 'automatic' else 'manual' end,bad) on conflict do nothing;
 if found and not bad and stamp>=now()-interval '15 seconds' and not exists(select from readings where device=did and event=d.current_event and acquired>=stamp) then
 d.current_event:=eid;
 update devices set current_event=eid where id=did;
 if item->>'origin'='sensor' then
 fault:=item->>'prediction'; temp:=(item->>'temperature')::numeric;
 if fault in ('healthy','looseness','misalignment','imbalance','overheating') then
 update alerts set resolved=now() where device=did and resolved is null and kind like 'Model: %' and kind<>'Model: '||fault;
 if fault<>'healthy' then insert into alerts(device,kind) values(did,'Model: '||fault) on conflict do nothing; end if;
 end if;
 if temp>=d.threshold then insert into alerts(device,kind) values(did,'Rule: temperature') on conflict do nothing;
 elsif temp<d.threshold then update alerts set resolved=now() where device=did and resolved is null and kind='Rule: temperature'; end if;
 end if;
 end if;
 result:=result||jsonb_build_array(eid);
 end loop;
 result:=jsonb_build_object('accepted',result);
 else
 allowed:=d.owner_id=actor and is_admin;
 if op='history' and (allowed or exists(select from viewers where member=actor and device=did)) then
 return jsonb_build_object('seen',d.seen,'queue',d.queue,'chosen',choice,
 'current',(select to_jsonb(r) from readings r where device=did and event=d.current_event),
 'alerts',coalesce((select jsonb_agg(a) from (select * from alerts where device=did order by resolved nulls first,opened desc limit 100)a),'[]'),
 'rows',coalesce((select jsonb_agg(r) from (
 select * from readings where device=did and acquired between (args->>'start')::timestamptz and (args->>'end')::timestamptz
 and (args->>'origin' is null or payload->>'origin'=args->>'origin')
 and (args->>'condition' is null or payload->>'prediction'=args->>'condition')
 and (args->>'mode' is null or mode=args->>'mode')
 order by acquired desc,event limit (args->>'size')::int offset (args->>'offset')::int)r),'[]'));
 elsif allowed then
 case op
 when 'key' then update devices set digest=args->>'digest' where id=did;
 when 'ack' then update alerts set acknowledged=now() where device=did and id=(args->>'id')::uuid and acknowledged is null;
 when 'display' then
 insert into audit values(did,actor,now(),case when choice is null then 'automatic' else 'manual' end,case when args->>'chosen' is null then 'automatic' else 'manual' end,choice,args->>'chosen',args->>'note');
 update display_state set chosen=args->>'chosen',changed=now() where device=did;
 else return '{"error":"Forbidden"}'; end case;
 result:='{"ok":true}';
 else return '{"error":"Forbidden"}'; end if;
 end if;
 update signals set updated=clock_timestamp() where device=did;
 return result;
end $$;
revoke all on function monitor(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function monitor(uuid,text,jsonb) to service_role;
grant all on members,devices,viewers,display_state,audit,readings,alerts,signals to service_role;
-- Cloud notifications contain no telemetry
create function can_watch(d uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.devices where id=d and owner_id=auth.uid()) or exists(select from public.viewers where device=d and member=auth.uid())
$$;
revoke all on function can_watch(uuid) from public,anon;
grant execute on function can_watch(uuid) to authenticated;
grant select on signals to authenticated;
create policy watch on signals for select to authenticated using (can_watch(device));
alter publication supabase_realtime add table signals;
