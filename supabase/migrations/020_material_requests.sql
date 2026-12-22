begin;
create table public.material_requests (
  id uuid primary key,
  project_id uuid not null references public.projects(id),
  number integer not null check(number > 0),
  requested date not null,
  requester text not null check(trim(requester) <> ''),
  zone uuid not null references public.zones(id),
  origin text not null check(trim(origin) <> ''),
  depot text not null check(depot in ('MITA','Mansouriah')),
  items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
  events jsonb not null default '[]',
  revision integer not null default 0,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique(project_id,number)
);
alter table public.material_requests enable row level security;
revoke all on public.material_requests from public, anon, authenticated;
grant select, insert(id,project_id,number,requested,requester,zone,origin,depot,items), update(events)
on public.material_requests to authenticated;
create policy dm_pdd on public.material_requests for all to authenticated
using(exists(select 1 from public.projects p where p.id=project_id and p.code='PDD'));

create function public.validate_material_request() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare
  e jsonb; item jsonb; avail numeric; qty numeric; idx integer;
begin
  if tg_op='INSERT' then
    if new.number is null then
      perform pg_advisory_xact_lock(hashtext(new.project_id::text),20);
      select greatest(8,coalesce(max(number),0))+1 into new.number
      from public.material_requests where project_id=new.project_id;
    elsif new.number not between 1 and 8 then
      raise exception 'Numéro historique hors plage';
    end if;
    if not exists(select 1 from zones where project_id=new.project_id and id=new.zone)
      then raise exception 'Zone invalide'; end if;
    for item in select value from jsonb_array_elements(new.items) loop
      if coalesce(trim(item->>'code'),'')='' or coalesce(trim(item->>'name'),'')=''
        or coalesce(trim(item->>'unit'),'')='' or jsonb_typeof(item->'qty') is distinct from 'number'
        or (item->>'qty')::numeric<=0 or not exists(
          select 1 from zones where project_id=new.project_id and id=(item->>'zone')::uuid)
        then raise exception 'Article ou zone invalide'; end if;
    end loop;
    return new;
  end if;
  e:=new.events->-1;
  if jsonb_typeof(new.events) is distinct from 'array' or new.events is distinct from old.events || jsonb_build_array(e)
    then raise exception 'Historique modifié, actualisez'; end if;
  if e->>'kind'='link' then
    if coalesce(trim(e->>'ref'),'')='' or exists(select 1 from jsonb_array_elements(old.events) x
      where x->>'kind'='link' and x->>'ref'=e->>'ref') then raise exception 'Référence vide ou déjà liée'; end if;
  elsif e->>'kind'='sent' then
    if old.events @> '[{"kind":"sent"}]' then raise exception 'Déjà transmise'; end if;
  else
    idx:=(e->>'idx')::int;
    item:=new.items->idx;
    if idx is null or idx<0 or item is null then raise exception 'Ligne invalide'; end if;
    if e->>'kind'='photo' then
      if coalesce(e->>'url','') !~ '^data:image/jpeg;base64,' or length(e->>'url')>180000 then raise exception 'Photo invalide'; end if;
    else
      qty:=(e->>'qty')::numeric;
      if jsonb_typeof(e->'qty') is distinct from 'number' or qty<=0 or coalesce(e->>'depot','') not in ('MITA','Mansouriah')
        then raise exception 'Mouvement invalide'; end if;
      if e->>'kind'='receive' then
        select (item->>'qty')::numeric-coalesce(sum((x->>'qty')::numeric),0) into avail
        from jsonb_array_elements(old.events) x where (x->>'idx')::int=idx and x->>'kind'='receive';
      elsif e->>'kind'='field' then
        if not exists(select 1 from zones where project_id=new.project_id and id=(e->>'zone')::uuid)
          or (e->>'zone'<>item->>'zone' and coalesce(trim(e->>'reason'),'')='')
          then raise exception 'Zone ou motif manquant'; end if;
        select coalesce(sum(case when x->>'kind'='receive' then 1 else -1 end*(x->>'qty')::numeric),0) into avail
        from jsonb_array_elements(old.events) x where (x->>'idx')::int=idx and x->>'depot'=e->>'depot' and x->>'kind' in ('receive','field');
      else raise exception 'Action inconnue';
      end if;
      if qty>avail then raise exception 'Quantité supérieure au disponible'; end if;
    end if;
  end if;
  new.events:=old.events || jsonb_build_array(e || jsonb_build_object('at',now(),'actor',auth.uid()));
  new.revision:=old.revision+1;
  return new;
end $$;
create trigger dm_validate before insert or update on public.material_requests
for each row execute function public.validate_material_request();
notify pgrst,'reload schema';
commit;
