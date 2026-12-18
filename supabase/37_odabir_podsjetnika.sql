-- 37: trener bira koji klijenti dobivaju večernji podsjetnik (Antonio, 2026-12-18).
-- Prekidač po klijentu; svi su na početku uključeni (kao i dosad).
-- Odnosi se samo na podsjetnik u 20:00 (SQL 36) – poruke trenera i promjene termina stižu kao i prije.

alter table public.profili add column if not exists podsjetnici boolean not null default true;

-- popis za trenera: tko ima uključen podsjetnik i je li na mobitelu uopće uključio obavijesti
create or replace function public.popis_podsjetnika()
returns table (id uuid, ime text, nacin text, podsjetnici boolean, ima_uredjaj boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(p.ime, ''), p.email), p.nacin, p.podsjetnici,
         exists (select 1 from public.push_pretplate x where x.korisnik_id = p.id)
    from public.profili p
   where public.je_trener() and p.uloga = 'klijent' and p.aktivan and p.arhivirano is null;
$$;

revoke execute on function public.popis_podsjetnika() from public, anon;
grant execute on function public.popis_podsjetnika() to authenticated;

create or replace function public.postavi_podsjetnike(p_klijenti uuid[], p_ukljuceni boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.je_trener() then
    raise exception 'Samo trener može birati tko dobiva podsjetnike.';
  end if;
  update public.profili set podsjetnici = coalesce(p_ukljuceni, true)
   where id = any (p_klijenti) and uloga = 'klijent';
end;
$$;

revoke execute on function public.postavi_podsjetnike(uuid[], boolean) from public, anon;
grant execute on function public.postavi_podsjetnike(uuid[], boolean) to authenticated;

-- isto kao u 36, uz uvjet p.podsjetnici
create or replace function public.dnevni_podsjetnici()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with dan as (select public.danas_zagreb() as d),
  online as (
    select (e->>'klijent_id')::uuid as id from json_array_elements(public.online_podsjetnici()) e
  ),
  klijenti as (
    select p.id,
           (coalesce(u.created_at, p.kreirano) at time zone 'Europe/Zagreb')::date as od_dana,
           (select max(m.datum) from public.mjerenja m where m.klijent_id = p.id and m.tezina_kg is not null) as zadnja_tezina,
           (select max(m.datum) from public.mjerenja m
             where m.klijent_id = p.id
               and coalesce(m.struk_cm, m.prsa_cm, m.gluteus_cm, m.nadlaktica_l_cm, m.nadlaktica_d_cm,
                            m.natkoljenica_l_cm, m.natkoljenica_d_cm, m.list_l_cm, m.list_d_cm) is not null) as zadnje_mjere
      from public.profili p
      left join auth.users u on u.id = p.id
     where p.uloga = 'klijent' and p.aktivan and p.arhivirano is null and p.podsjetnici
       and exists (select 1 from public.push_pretplate x where x.korisnik_id = p.id)
  ),
  razlozi as (
    select k.id,
           array_remove(array[
             case when k.id in (select id from online) then 'trening' end,
             case when exists (
                    select 1 from public.ciljevi_makroa c
                     where c.klijent_id = k.id and c.kcal > 0
                       and c.vrijedi_od = (select max(c2.vrijedi_od) from public.ciljevi_makroa c2
                                            where c2.klijent_id = k.id and c2.vrijedi_od <= dan.d)
                  )
                  and not exists (select 1 from public.obroci o where o.klijent_id = k.id and o.datum = dan.d)
                  then 'obroci' end,
             case when (dan.d - coalesce(k.zadnja_tezina, k.od_dana)) >= 7
                   and (dan.d - coalesce(k.zadnja_tezina, k.od_dana)) % 7 = 0 then 'tezina' end,
             case when (dan.d - coalesce(k.zadnje_mjere, k.od_dana)) >= 14
                   and (dan.d - coalesce(k.zadnje_mjere, k.od_dana)) % 14 = 0 then 'mjere' end
           ], null) as razlozi
      from klijenti k, dan
  )
  select coalesce(json_agg(json_build_object(
    'klijent_id', r.id,
    'razlozi', to_json(r.razlozi),
    'uredjaji', (
      select coalesce(json_agg(json_build_object('endpoint', u.endpoint, 'p256dh', u.p256dh, 'auth', u.auth)), '[]'::json)
        from (
          select * from public.push_pretplate
           where korisnik_id = r.id
           order by kreirano desc
           limit 5
        ) u
    )
  )), '[]'::json)
  from razlozi r
  where cardinality(r.razlozi) > 0;
$$;

revoke execute on function public.dnevni_podsjetnici() from public, anon, authenticated;
grant execute on function public.dnevni_podsjetnici() to service_role;
