-- The existing movement validator owns stock. Add reel bounds before it.
create or replace function public.check_material_reel() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare
 e jsonb:=new.events->-1;
 reel text:=upper(trim(e->>'reel'));
 initial jsonb;
 deployed numeric;
begin
 if (new.items#>>'{0,source,family}') is distinct from 'Câbles et parois / PEHD' then
   if e->>'kind'='reel_test' or e ? 'reel' then raise exception 'Famille incorrecte';end if;
   return new;
 end if;
 if e->>'kind' not in ('split','field','reel_test','reserve','receive') then return new;end if;
 if e->>'kind'='reserve' then raise exception 'Utilisez le registre des tourets';end if;
 if coalesce(reel,'')='' or e->'idx' is null then raise exception 'Numéro de touret requis';end if;
 if e->>'kind' in ('split','receive') then
   perform pg_advisory_xact_lock(hashtext(new.project_id::text),24);
   if exists(select from material_requests r cross join lateral jsonb_array_elements(r.events) x
     where r.project_id=new.project_id and x->>'kind' in ('split','receive') and upper(trim(x->>'reel'))=reel)
   then raise exception 'Touret déjà enregistré';end if;
 else
   select x into initial from jsonb_array_elements(old.events) x where x->>'kind' in ('split','receive')
    and x->'idx'=e->'idx' and x->>'reel'=e->>'reel';
   if initial is null or initial->>'depot' is distinct from e->>'depot' then raise exception 'Touret ou dépôt inconnu';end if;
   select coalesce(sum((x->>'qty')::numeric),0) into deployed from jsonb_array_elements(old.events) x
     where x->>'kind'='field' and x->>'reel'=e->>'reel';
   if e->>'kind'='field' and deployed+(e->>'qty')::numeric>(initial->>'qty')::numeric then raise exception 'Longueur restante insuffisante';end if;
   if e->>'kind'='reel_test' and (deployed<=0 or coalesce(e->>'category','') not in ('Continuité','Mégohmmètre')
     or coalesce(e->>'result','') not in ('Conforme','Non conforme') or coalesce(trim(e->>'person'),'')='')
   then raise exception 'Déroulage et données de contrôle requis';end if;
 end if;
 return new;
end $$;
create trigger dm_reel_guard before update on public.material_requests for each row execute function public.check_material_reel();
do $patch$
declare src text:=pg_get_functiondef('public.validate_material_request()'::regprocedure);
 anchor text:='if e->>''kind''=''reserve'' then';
begin
 if position(anchor in src)=0 then raise exception 'Version 023 requise';end if;
 execute replace(src,anchor,'if e->>''kind''=''reel_test'' then null; els'||anchor);
end $patch$;
