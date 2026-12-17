-- 35: nove mjere za napredak (Antonio, 2026-12-17)
-- Težina, struk, gluteus, prsa, nadlaktica L/D, natkoljenica L/D, list L/D.
-- Korak 1 (sad, prije objave): samo DODAJE nove kolone. Stare (vrat, bokovi, ruka, bedro)
-- ostaju dok je stara verzija aplikacije živa – one se uklanjaju u 35b nakon objave.

alter table public.mjerenja
  add column if not exists gluteus_cm        numeric(5,1) check (gluteus_cm is null or gluteus_cm between 30 and 250),
  add column if not exists nadlaktica_l_cm   numeric(5,1) check (nadlaktica_l_cm is null or nadlaktica_l_cm between 10 and 100),
  add column if not exists nadlaktica_d_cm   numeric(5,1) check (nadlaktica_d_cm is null or nadlaktica_d_cm between 10 and 100),
  add column if not exists natkoljenica_l_cm numeric(5,1) check (natkoljenica_l_cm is null or natkoljenica_l_cm between 15 and 150),
  add column if not exists natkoljenica_d_cm numeric(5,1) check (natkoljenica_d_cm is null or natkoljenica_d_cm between 15 and 150),
  add column if not exists list_l_cm         numeric(5,1) check (list_l_cm is null or list_l_cm between 15 and 80),
  add column if not exists list_d_cm         numeric(5,1) check (list_d_cm is null or list_d_cm between 15 and 80);

-- "barem jedna mjera" sad uključuje i stare i nove kolone
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.mjerenja'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%coalesce%'
  loop
    execute format('alter table public.mjerenja drop constraint %I', c);
  end loop;
end $$;

alter table public.mjerenja add constraint mjerenja_barem_jedna_mjera check (
  coalesce(tezina_kg, struk_cm, prsa_cm, gluteus_cm, nadlaktica_l_cm, nadlaktica_d_cm,
           natkoljenica_l_cm, natkoljenica_d_cm, list_l_cm, list_d_cm,
           vrat_cm, bokovi_cm, ruka_cm, bedro_cm) is not null
);

select json_agg(column_name::text order by ordinal_position) as stupci
  from information_schema.columns
 where table_schema = 'public' and table_name = 'mjerenja';
