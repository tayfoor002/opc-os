begin;
-- Separate logistics destinations from the pre-existing planning hierarchy.
create table public.material_locations(
 id uuid primary key default gen_random_uuid(),project_id uuid not null references public.projects(id),
 district text not null,name text not null,position integer not null,
 planning_site uuid references public.zone_elements(id) on delete set null,
 unique(project_id,name)
);
alter table public.material_locations enable row level security;
revoke all on public.material_locations from anon,authenticated;
grant select on public.material_locations to authenticated;
create policy pdd_locations on public.material_locations for select to authenticated
using(exists(select 1 from public.projects p where p.id=project_id and p.code='PDD'));
insert into public.material_locations(project_id,district,name,position,planning_site)
select p.id,v.district,v.name,v.pos,(select id from public.zone_elements z where z.project_id=p.id and z.code=v.code limit 1)
from public.projects p cross join (values
 ('Casa','Casa Port',1,'CASA-PORT'),('Casa','Triangle Casa',2,'TRIANGLE'),('Casa','Casa Voyageurs',3,'CASA-VOY'),
 ('Centre','Zenata',4,'ZENATA'),('Centre','Mohammedia',5,'MOHAMMEDIA'),('Centre','Mansouriah',6,'MANSOURIAH'),
 ('Rabat','Rabat',7,'RABAT'),('Rabat','Témara',8,'TEMARA'),('Rabat','Skhirat',9,'SKHIRAT'),('Rabat','Bouznika',10,'BOUZNIKA'),
 ('Rabat','Benslimane',11,'BENSLIMANE'),('Rabat','Salé',12,'SALE'),
 ('À préciser','Plusieurs sites',13,null),('À préciser','Site à confirmer',14,null)
) v(district,name,pos,code) where p.code='PDD';
-- Retain previously referenced destinations on existing installations.
insert into public.material_locations(id,project_id,district,name,position)
select z.id,z.project_id,'Ancien découpage',z.name||' (historique)',99 from public.zones z
where exists(select 1 from public.material_requests r where r.project_id=z.project_id);
alter table public.material_requests drop constraint material_requests_zone_fkey,
 add foreign key(zone) references public.material_locations(id),
 alter column number drop not null, alter column created_by drop not null,
 add column archive_ref text, add constraint dm_identifier check((number is null)<>(archive_ref is null)),
 drop constraint material_requests_depot_check, add check(depot in ('MITA','Mansouriah','À confirmer'));
create unique index dm_source_ref on public.material_requests(project_id,upper(trim(items#>>'{0,source,ref}')))
 where items#>>'{0,source,ref}' is not null;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('material-proofs','material-proofs',false,20971520,array['application/pdf','image/png','image/jpeg','image/webp']);
create policy proof_read on storage.objects for select to authenticated using (
 bucket_id='material-proofs' and exists(select 1 from public.material_requests r where r.project_id::text=split_part(name,'/',1) and r.id::text=split_part(name,'/',2)));
create policy proof_write on storage.objects for insert to authenticated with check (
 bucket_id='material-proofs' and exists(select 1 from public.material_requests r where r.project_id::text=split_part(name,'/',1) and r.id::text=split_part(name,'/',2)));
create or replace function public.validate_material_request() returns trigger language plpgsql
set search_path=public,pg_temp as $$
declare
  e jsonb; item jsonb; avail numeric; qty numeric; idx integer;
begin
  if tg_op='INSERT' then
    if new.archive_ref is not null then
      if new.number is not null or new.archive_ref is distinct from new.items#>>'{0,source,ref}' then raise exception 'Référence historique invalide'; end if;
    elsif new.number is null then
      perform pg_advisory_xact_lock(hashtext(new.project_id::text),20);
      select greatest(8,coalesce(max(number),0))+1 into new.number
      from public.material_requests where project_id=new.project_id;
    elsif new.number not between 1 and 8 then
      raise exception 'Numéro historique hors plage';
    end if;
    if not exists(select 1 from public.material_locations where project_id=new.project_id and id=new.zone)
      then raise exception 'Zone invalide'; end if;
    for item in select value from jsonb_array_elements(new.items) loop
      if coalesce(trim(item->>'code'),'')='' or coalesce(trim(item->>'name'),'')=''
        or coalesce(trim(item->>'unit'),'')='' or jsonb_typeof(item->'qty') is distinct from 'number'
        or (item->>'qty')::numeric<=0 or not exists(
          select 1 from public.material_locations where project_id=new.project_id and id=(item->>'zone')::uuid)
        then raise exception 'Article ou zone invalide'; end if;
    end loop;
    return new;
  end if;
  e:=new.events->-1;
  if jsonb_typeof(new.events) is distinct from 'array' or new.events is distinct from old.events || jsonb_build_array(e)
    then raise exception 'Historique modifié, actualisez'; end if;
  if e->>'kind'='attachment' then
    if coalesce(e->>'path','') not like new.project_id::text||'/'||new.id::text||'/%'
       or coalesce(e->>'category','') not in ('PC scanné','BL signé','Photo réception','Autre')
       or not exists (select 1 from storage.objects where bucket_id='material-proofs' and name=e->>'path')
       then raise exception 'Pièce jointe invalide'; end if;
  elsif e->>'kind'='issue' then
    if length(trim(coalesce(e->>'reason',''))) not between 1 and 3000 or (e->>'ticket')::uuid is null then raise exception 'Description manquante'; end if;
  elsif e->>'kind'='resolved' then
    if not exists(select 1 from jsonb_array_elements(old.events) x where x->>'kind'='issue' and x->>'ticket'=e->>'ticket')
    or exists(select 1 from jsonb_array_elements(old.events) x where x->>'kind'='resolved' and x->>'ticket'=e->>'ticket')
    then raise exception 'Signalement introuvable ou déjà traité'; end if;
  elsif e->>'kind'='qualify' then
    idx:=(e->>'idx')::int;
    if idx is null or idx<0 or new.items->idx is null or coalesce(trim(e->>'unit'),'') in ('','?') or
      not exists(select 1 from public.material_locations where project_id=new.project_id and id=(e->>'zone')::uuid and district<>'À préciser')
      or exists(select 1 from jsonb_array_elements(old.events) x where x->>'kind'='field' and (x->>'idx')::int=idx)
      then raise exception 'Vérifiez la ligne, le site et l’unité avant réception'; end if;
    new.items:=jsonb_set(new.items,array[idx::text],(new.items->idx)||jsonb_build_object('zone',e->>'zone','unit',trim(e->>'unit')));
  elsif e->>'kind'='link' then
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
      if item->>'unit'='?' then raise exception 'Confirmez d’abord l’unité'; end if;
      if e->>'kind'='receive' then
        select (item->>'qty')::numeric-coalesce(sum((x->>'qty')::numeric),0) into avail
        from jsonb_array_elements(old.events) x where (x->>'idx')::int=idx and x->>'kind'='receive';
      elsif e->>'kind'='split' then
        select coalesce(sum(case when x->>'kind'='split' then -1 else 1 end*(x->>'qty')::numeric),0) into avail
        from jsonb_array_elements(old.events) x where (x->>'idx')::int=idx and
        (x->>'kind'='split' or (x->>'kind'='receive' and x->>'depot'='À répartir'));
      elsif e->>'kind'='field' then
        if not exists(select 1 from public.material_locations where project_id=new.project_id and id=(e->>'zone')::uuid and district<>'À préciser')
          or (e->>'zone'<>item->>'zone' and coalesce(trim(e->>'reason'),'')='')
          then raise exception 'Zone ou motif manquant'; end if;
        select coalesce(sum(case when x->>'kind'='field' then -1 else 1 end*(x->>'qty')::numeric),0) into avail
        from jsonb_array_elements(old.events) x where (x->>'idx')::int=idx and x->>'depot'=e->>'depot' and x->>'kind' in ('receive','split','field');
      else raise exception 'Action inconnue';
      end if;
      if qty>avail then raise exception 'Quantité supérieure au disponible'; end if;
    end if;
  end if;
  new.events:=old.events || jsonb_build_array(e || jsonb_build_object('at',now(),'actor',auth.uid()));
  new.revision:=old.revision+1;
  return new;
end $$;
notify pgrst,'reload schema';
commit;
