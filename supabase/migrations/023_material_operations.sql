begin;
create table public.opc_codes(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.projects,
 prefix text not null check(prefix ~ '^[A-Z][A-Z0-9]{0,11}$'),
 serial_no int not null check(serial_no>0),title text not null check(trim(title)<>''),site text not null,
 issued timestamptz default now(),unique(project_id,prefix,serial_no));
alter table public.opc_codes enable row level security;
revoke all on public.opc_codes from public,anon,authenticated;
grant select,insert(project_id,prefix,title,site) on public.opc_codes to authenticated;
create policy pdd_codes on public.opc_codes for all to authenticated
 using(exists(select from public.projects p where p.id=project_id and p.code='PDD'));
create function public.allocate_opc_code() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 perform pg_advisory_xact_lock(hashtext(new.project_id::text),20);
 select coalesce(max(serial_no),0)+1 into new.serial_no from opc_codes where project_id=new.project_id and prefix=new.prefix;
 if new.prefix='DM' then
 select greatest(new.serial_no,9,coalesce(max(number),0)+1) into new.serial_no from material_requests where project_id=new.project_id;
 end if;
 return new;
end $$;
create trigger allocate_code before insert on public.opc_codes for each row execute function public.allocate_opc_code();

do $update$
declare src text:=pg_get_functiondef('public.validate_material_request()'::regprocedure);
 anchor text:='if e->>''kind'' in (''identify'',''assign'',''install'') then';
begin
 if position(anchor in src)=0 or position('select greatest(8,coalesce(max(number),0))+1' in src)=0 then raise exception 'Expected version 022'; end if;
 src:=replace(src,'select greatest(8,coalesce(max(number),0))+1',$seq$select coalesce((select serial_no from opc_codes where project_id=new.project_id and id=new.id and prefix='DM'),
 greatest(8,coalesce(max(number),0),coalesce((select max(serial_no) from opc_codes where project_id=new.project_id and prefix='DM'),0))+1)$seq$);
 execute replace(src,anchor,$body$
 if e->>'kind' in ('receive','install','vt','surplus','ship') and coalesce(trim(e->>'person'),'')='' then raise exception 'Responsable requis'; end if;
 if e->>'kind' in ('reserve','field') then
   if e->>'ticket' is not null and e->>'kind'='field' then
     if not exists(select from jsonb_array_elements(old.events) x where x->>'kind'='reserve' and x->>'ticket'=e->>'ticket' and x->'idx'=e->'idx' and x->'qty'=e->'qty' and x->'zone'=e->'zone' and x->'depot'=e->'depot')
       or exists(select from jsonb_array_elements(old.events) x where x->>'kind'='field' and x->>'ticket'=e->>'ticket') then raise exception 'Réservation indisponible'; end if;
   else
     select coalesce(sum(case when x->>'kind' in ('receive','split') then 1 else -1 end*(x->>'qty')::numeric),0) into avail
       from jsonb_array_elements(old.events) x where x->'idx'=e->'idx' and x->'depot'=e->'depot' and
       (x->>'kind' in ('receive','split','reserve') or (x->>'kind'='field' and x->>'ticket' is null));
     if coalesce((e->>'qty')::numeric,0)<=0 or (e->>'qty')::numeric>avail then raise exception 'Stock libre insuffisant'; end if;
   end if;
 end if;
 if e->>'kind'='reserve' then
   if e->>'ticket' is null or exists(select from jsonb_array_elements(old.events) x where x->>'ticket'=e->>'ticket')
    or not exists(select from material_locations where project_id=new.project_id and id=(e->>'zone')::uuid and district<>'À préciser')
    or coalesce(e->>'depot','') not in ('MITA','Mansouriah') then raise exception 'Réservation invalide';end if;
 elsif e->>'kind'='need' then
   if coalesce((e->>'qty')::numeric,0)<=0 or coalesce(trim(e->>'part'),'')='' then raise exception 'Besoin invalide';end if;
 elsif e->>'kind'='plan' then
   if not exists(select from material_locations where project_id=new.project_id and id=(e->>'zone')::uuid)
   or coalesce(e->>'path','') not like new.project_id::text||'/'||new.id::text||'/%.pdf'
   or not exists(select from storage.objects where bucket_id='material-proofs' and name=e->>'path')
   then raise exception 'Plan ou zone invalide'; end if;
 elsif e->>'kind' in ('pin','vt','ship','surplus') then
   idx:=(e->>'idx')::integer;
   item:=new.items->idx;
   if idx is null or idx<0 or item is null then raise exception 'Ligne invalide'; end if;
   if e->>'kind' in ('pin','vt') then
     if not exists(select from jsonb_array_elements(old.events) x where x->'idx'=e->'idx' and x->>'zone'=e->>'zone'
        and ((e->>'kind'='pin' and x->>'kind'='identify' and x->'names' ? (e->>'marker'))
          or (e->>'kind'='vt' and x->>'kind'='install' and x->>'marker'=e->>'marker')))
     then raise exception 'Identification ou installation requise'; end if;
     if e->>'kind'='vt' and coalesce(e->>'result','') not in ('Conforme','Réserve') then raise exception 'Résultat VT requis';end if;
   else
     if coalesce((e->>'qty')::numeric,0)<=0 or coalesce(e->>'depot','') not in ('MITA','Mansouriah') then raise exception 'Quantité ou dépôt invalide';end if;
     select coalesce(sum((x->>'qty')::numeric),0) into avail from jsonb_array_elements(old.events) x where x->'idx'=e->'idx' and x->>'kind'='receive';
     if e->>'kind'='surplus' and (avail<>(item->>'qty')::numeric or coalesce(trim(e->>'reason'),'')='') then raise exception 'Terminez la réception et précisez le motif du surplus';end if;
     if e->>'kind'='ship' then
       qty:=0;
       for item in select value from jsonb_array_elements(old.events) x where x->'idx'=e->'idx' and x->>'kind' in ('receive','ship') loop
         qty:=greatest(0,qty+(case when item->>'kind'='ship' then 1 else -1 end)*(item->>'qty')::numeric);
       end loop;
       if qty+avail+(e->>'qty')::numeric>(new.items->idx->>'qty')::numeric then raise exception 'Expédition excessive';end if;
     end if;
   end if;
 elsif e->>'kind' in ('identify','assign','install') then
$body$);
end $update$;
notify pgrst,'reload schema';
commit;
