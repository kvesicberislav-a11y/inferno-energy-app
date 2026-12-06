-- =====================================================================
-- Online treninzi: online klijent ima dane treninga u Rasporedu (dan bez sata,
-- u bazi vrijeme 00:00 – stalni ili jednokratni, kao termin). Trener slaže plan
-- kao za uživo, a odrađene serije upisuje KLIJENT (sam, bilo koji dan u tjednu).
--
-- 1) online klijent smije upisati / promijeniti / obrisati svoje serije na
--    treninzima iz kalendara (uživo ih i dalje upisuje samo trener)
-- 2) "vježba gotova" (s manje serija) i "trening završen": trener ili online
--    klijent na svom treningu – kroz funkcije (mijenja se samo ta oznaka)
-- 3) popis za podsjetnik u 20:00: online klijenti koji danas imaju složen
--    trening, a još ništa nisu upisali (poziva ga samo poslužitelj tajnim ključem)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Je li prijavljeni korisnik aktivan online klijent?
-- ---------------------------------------------------------------------
create or replace function public.je_online_klijent()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profili
     where id = auth.uid() and uloga = 'klijent' and nacin = 'online' and aktivan
  );
$$;

revoke execute on function public.je_online_klijent() from public, anon;
grant execute on function public.je_online_klijent() to authenticated;

-- ---------------------------------------------------------------------
-- 1) Online klijent upisuje serije na svojim treninzima iz kalendara
--    (dodatne politike – postojeće za trenera i za vlastite treninge ostaju)
-- ---------------------------------------------------------------------
drop policy if exists "serije_online_unos" on public.odradjene_serije;
drop policy if exists "serije_online_izmjena" on public.odradjene_serije;
drop policy if exists "serije_online_brisanje" on public.odradjene_serije;

create policy "serije_online_unos" on public.odradjene_serije for insert to authenticated
  with check (
    klijent_id = (select auth.uid())
    and plan_vjezba_id is null
    and (select public.je_online_klijent())
    and exists (
      select 1 from public.treninzi t
       where t.id = trening_id and t.klijent_id = (select auth.uid()) and t.iz_kalendara
    )
    and exists (select 1 from public.vjezbe v where v.id = vjezba_id)
  );

create policy "serije_online_izmjena" on public.odradjene_serije for update to authenticated
  using (
    klijent_id = (select auth.uid())
    and (select public.je_online_klijent())
    and exists (
      select 1 from public.treninzi t
       where t.id = trening_id and t.klijent_id = (select auth.uid()) and t.iz_kalendara
    )
  )
  with check (
    klijent_id = (select auth.uid())
    and plan_vjezba_id is null
    and (select public.je_online_klijent())
    and exists (
      select 1 from public.treninzi t
       where t.id = trening_id and t.klijent_id = (select auth.uid()) and t.iz_kalendara
    )
    and exists (select 1 from public.vjezbe v where v.id = vjezba_id)
  );

create policy "serije_online_brisanje" on public.odradjene_serije for delete to authenticated
  using (
    klijent_id = (select auth.uid())
    and (select public.je_online_klijent())
    and exists (
      select 1 from public.treninzi t
       where t.id = trening_id and t.klijent_id = (select auth.uid()) and t.iz_kalendara
    )
  );

-- ---------------------------------------------------------------------
-- 2a) Vježba gotova (i s manje serija nego u planu) – trener ili online klijent
-- ---------------------------------------------------------------------
create or replace function public.oznaci_vjezbu_gotovom(p_id uuid, p_gotova boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    public.je_trener()
    or (
      public.je_online_klijent()
      and exists (
        select 1 from public.trening_vjezbe x
          join public.treninzi t on t.id = x.trening_id
         where x.id = p_id and t.klijent_id = auth.uid() and t.iz_kalendara
      )
    )
  ) then
    raise exception 'Nemaš pravo označiti ovu vježbu.';
  end if;
  update public.trening_vjezbe set zavrsena = coalesce(p_gotova, false) where id = p_id;
  if not found then
    raise exception 'Vježba nije pronađena.';
  end if;
end;
$$;

revoke execute on function public.oznaci_vjezbu_gotovom(uuid, boolean) from public, anon;
grant execute on function public.oznaci_vjezbu_gotovom(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2b) Online klijent završava svoj trening (trener i dalje izravno, kao do sada)
--     Završen trening nije "nije odradio".
-- ---------------------------------------------------------------------
create or replace function public.zavrsi_online_trening(p_trening uuid, p_zavrsen boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    public.je_online_klijent()
    and exists (
      select 1 from public.treninzi t
       where t.id = p_trening and t.klijent_id = auth.uid() and t.iz_kalendara
    )
  ) then
    raise exception 'Nemaš pravo završiti ovaj trening.';
  end if;
  update public.treninzi
     set zavrsen = coalesce(p_zavrsen, false),
         zavrseno_at = case when coalesce(p_zavrsen, false) then now() else null end,
         nije_dosao = case when coalesce(p_zavrsen, false) then false else nije_dosao end
   where id = p_trening;
end;
$$;

revoke execute on function public.zavrsi_online_trening(uuid, boolean) from public, anon;
grant execute on function public.zavrsi_online_trening(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 3) Podsjetnik u 20:00 (po Zagrebu): online klijenti koji DANAS imaju
--    dan treninga (stalni ili jednokratni, nije otkazan), trener im je složio
--    plan, a još nisu upisali nijednu seriju. S uređajima za obavijest.
-- ---------------------------------------------------------------------
create or replace function public.online_podsjetnici()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  with dan as (select public.danas_zagreb() as d),
  klijenti as (
    select p.id, p.ime
      from public.profili p, dan
     where p.uloga = 'klijent' and p.nacin = 'online' and p.aktivan and p.arhivirano is null
       -- danas ima dan treninga
       and (
         exists (select 1 from public.termini_dodatni x where x.klijent_id = p.id and x.datum = dan.d)
         or exists (
           select 1 from public.termini_pravila r
            where r.klijent_id = p.id
              and r.dan_u_tjednu = extract(isodow from dan.d)::int
              and r.od_datuma <= dan.d
              and (r.do_datuma is null or r.do_datuma >= dan.d)
              and not exists (
                select 1 from public.termini_iznimke i
                 where i.pravilo_id = r.id and i.datum = dan.d
                   and (i.otkazan or i.obrisan or (i.novi_datum is not null and i.novi_datum <> dan.d))
              )
         )
         or exists (
           select 1 from public.termini_iznimke i
             join public.termini_pravila r on r.id = i.pravilo_id
            where r.klijent_id = p.id and i.novi_datum = dan.d and not i.otkazan and not i.obrisan
              and (r.do_datuma is null or r.do_datuma >= dan.d)
         )
       )
       -- trener je složio plan (barem jedna vježba), trening nije završen ni "nije odradio"
       and exists (
         select 1 from public.treninzi t
           join public.trening_vjezbe tv on tv.trening_id = t.id
          where t.klijent_id = p.id and t.datum = dan.d and t.iz_kalendara and not t.zavrsen and not t.nije_dosao
       )
       -- danas još ništa upisano
       and not exists (
         select 1 from public.odradjene_serije s
           join public.treninzi t on t.id = s.trening_id
          where t.klijent_id = p.id and t.datum = dan.d and t.iz_kalendara
       )
  )
  select coalesce(json_agg(json_build_object(
    'klijent_id', k.id,
    'ime', k.ime,
    'uredjaji', (
      select coalesce(json_agg(json_build_object('endpoint', u.endpoint, 'p256dh', u.p256dh, 'auth', u.auth)), '[]'::json)
        from (
          select * from public.push_pretplate
           where korisnik_id = k.id
           order by kreirano desc
           limit 5
        ) u
    )
  )), '[]'::json)
  from klijenti k;
$$;

revoke execute on function public.online_podsjetnici() from public, anon, authenticated;
grant execute on function public.online_podsjetnici() to service_role;
