-- 35b: pokrenuti TEK NAKON objave verzije s novim mjerama (35).
-- Prenosi eventualne stare vrijednosti u nove kolone i uklanja stare kolone
-- (vrat, bokovi, ruka, bedro). Do objave su sve bile prazne (provjereno 2026-12-17).

update public.mjerenja set gluteus_cm = bokovi_cm where gluteus_cm is null and bokovi_cm is not null;
update public.mjerenja set nadlaktica_l_cm = ruka_cm where nadlaktica_l_cm is null and ruka_cm is not null;
update public.mjerenja set natkoljenica_l_cm = bedro_cm where natkoljenica_l_cm is null and bedro_cm is not null;

alter table public.mjerenja drop constraint if exists mjerenja_barem_jedna_mjera;
-- redak koji je imao samo vrat ostao bi prazan: takvi se brišu (do 2026-12-17 nije ih bilo)
delete from public.mjerenja
 where coalesce(tezina_kg, struk_cm, prsa_cm, gluteus_cm, nadlaktica_l_cm, nadlaktica_d_cm,
                natkoljenica_l_cm, natkoljenica_d_cm, list_l_cm, list_d_cm) is null;

alter table public.mjerenja
  drop column if exists vrat_cm,
  drop column if exists bokovi_cm,
  drop column if exists ruka_cm,
  drop column if exists bedro_cm;

alter table public.mjerenja add constraint mjerenja_barem_jedna_mjera check (
  coalesce(tezina_kg, struk_cm, prsa_cm, gluteus_cm, nadlaktica_l_cm, nadlaktica_d_cm,
           natkoljenica_l_cm, natkoljenica_d_cm, list_l_cm, list_d_cm) is not null
);

select json_agg(column_name::text order by ordinal_position) as stupci
  from information_schema.columns
 where table_schema = 'public' and table_name = 'mjerenja';
