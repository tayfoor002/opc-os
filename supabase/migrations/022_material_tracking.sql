-- Extend the append-only validator installed by migration 021.
do $migration$
declare
 src text := pg_get_functiondef('public.validate_material_request()'::regprocedure);
 anchor text := 'if e->>''kind''=''attachment'' then';
begin
 if position(anchor in src)=0 or position('invalid tracking' in src)>0 then raise exception 'Expected material validator 021'; end if;
 execute replace(src,anchor,$branch$
 if e->>'kind' in ('identify','assign','install') then
   idx:=(e->>'idx')::integer;
   item:=new.items->idx;
   if idx is null or idx<0 or item is null or jsonb_typeof(e->'idx') is distinct from 'number'
      or not exists(select from public.material_locations where project_id=new.project_id and id=(e->>'zone')::uuid)
      then raise exception 'invalid tracking line or site'; end if;
   if e->>'kind'='identify' then
     if jsonb_typeof(e->'names') is distinct from 'array' or jsonb_array_length(e->'names')=0
       or exists(select from unnest(array['qr','plan','reference','version']) f where coalesce(trim(e->>f),'')='')
       then raise exception 'Plan, référence, version, QR et repères requis'; end if;
     select count(*) into avail from jsonb_array_elements(old.events) x
       cross join lateral jsonb_array_elements(case when x->>'kind'='identify' then x->'names' else '[]'::jsonb end) n
       where x->'idx'=e->'idx';
     if avail+jsonb_array_length(e->'names')>(item->>'qty')::numeric then raise exception 'Quantité dépassée'; end if;
     perform pg_advisory_xact_lock(hashtext(new.project_id::text),22);
     if exists(select from jsonb_array_elements(e->'names') n where jsonb_typeof(n)<>'string' or trim(n#>>'{}')='')
       or (select count(distinct upper(trim(n))) from jsonb_array_elements_text(e->'names') n)<>jsonb_array_length(e->'names')
       or exists(select from public.material_requests d cross join lateral jsonb_array_elements(d.events) x
         cross join lateral jsonb_array_elements_text(case when x->>'kind'='identify' then x->'names' else '[]'::jsonb end) n
         where d.project_id=new.project_id and x->>'zone'=e->>'zone' and upper(trim(n)) in
           (select upper(trim(v)) from jsonb_array_elements_text(e->'names') v))
       then raise exception 'Repère vide ou déjà utilisé sur ce site'; end if;
   else
     if not exists(select from jsonb_array_elements(old.events) x where x->>'kind'='identify'
       and x->'idx'=e->'idx' and x->>'zone'=e->>'zone' and x->'names' ? (e->>'marker'))
       or exists(select from jsonb_array_elements(old.events) x where x->>'kind'=e->>'kind'
       and x->'idx'=e->'idx' and x->>'zone'=e->>'zone' and x->>'marker'=e->>'marker')
       then raise exception 'Repère inconnu ou étape déjà validée'; end if;
     if e->>'kind'='assign' then
       select coalesce(sum(case when x->>'kind'='field' then (x->>'qty')::numeric else -1 end),0)
         into avail from jsonb_array_elements(old.events) x where x->>'kind' in ('field','assign')
         and x->'idx'=e->'idx' and x->>'zone'=e->>'zone';
       if avail<1 then raise exception 'Sortie terrain requise sur ce site'; end if;
     elsif not exists(select from jsonb_array_elements(old.events) x where x->>'kind'='assign'
       and x->'idx'=e->'idx' and x->>'zone'=e->>'zone' and x->>'marker'=e->>'marker')
       then raise exception 'Affectation requise avant la pose'; end if;
   end if;
 elsif e->>'kind'='attachment' then
$branch$);
end $migration$;
