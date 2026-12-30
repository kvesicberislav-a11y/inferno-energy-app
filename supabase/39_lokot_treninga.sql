-- =====================================================================
-- Lokot na treningu: trening klijenta uživo upisuje trener (zaključan), a kad
-- klijent neki trening radi sam, trener mu otključa SAMO taj trening.
--
-- 1) treninzi.samostalno: klijent radi taj trening sam. Otključan je dok trening
--    nije završen. Trener ga zaključa: ako ima upisanih serija, trening je
--    odrađen (ulazi u statistiku kao svaki drugi), inače se vraća treneru.
-- 2) termini_dodatni.vrijeme_prije: kad trener klijenta makne iz satnice (termin
--    bez sata, 00:00), pamti se u koliko je sati bio – za kopiranje rasporeda.
--    (Stalni termin svoj sat ima u pravilu.)
--
-- Samo dodaje: aplikacija koja za ovo ne zna radi kao prije.
-- =====================================================================

alter table public.treninzi add column if not exists samostalno boolean not null default false;
alter table public.termini_dodatni add column if not exists vrijeme_prije time;

-- ---------------------------------------------------------------------
-- Je li to moj otključan trening? (prijavljeni klijent)
-- ---------------------------------------------------------------------
create or replace function public.je_otkljucan_trening(p_trening uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.treninzi t
      join public.profili p on p.id = t.klijent_id
     where t.id = p_trening
       and t.klijent_id = auth.uid()
       and t.iz_kalendara and t.samostalno and not t.zavrsen and not t.nije_dosao
       and p.uloga = 'klijent' and p.aktivan
  );
$$;

revoke execute on function public.je_otkljucan_trening(uuid) from public, anon;
grant execute on function public.je_otkljucan_trening(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Klijent upisuje serije na otključanom treningu
-- (dodatne politike – postojeće za trenera, online i vlastite treninge ostaju)
-- ---------------------------------------------------------------------
drop policy if exists "serije_samostalno_unos" on public.odradjene_serije;
drop policy if exists "serije_samostalno_izmjena" on public.odradjene_serije;
drop policy if exists "serije_samostalno_brisanje" on public.odradjene_serije;

create policy "serije_samostalno_unos" on public.odradjene_serije for insert to authenticated
  with check (
    klijent_id = (select auth.uid())
    and plan_vjezba_id is null
    and public.je_otkljucan_trening(trening_id)
    and exists (select 1 from public.vjezbe v where v.id = vjezba_id)
  );

create policy "serije_samostalno_izmjena" on public.odradjene_serije for update to authenticated
  using (klijent_id = (select auth.uid()) and public.je_otkljucan_trening(trening_id))
  with check (
    klijent_id = (select auth.uid())
    and plan_vjezba_id is null
    and public.je_otkljucan_trening(trening_id)
    and exists (select 1 from public.vjezbe v where v.id = vjezba_id)
  );

create policy "serije_samostalno_brisanje" on public.odradjene_serije for delete to authenticated
  using (klijent_id = (select auth.uid()) and public.je_otkljucan_trening(trening_id));

-- ---------------------------------------------------------------------
-- Vježba gotova (i s manje serija nego u planu): trener, online klijent na
-- svom treningu ili klijent na otključanom treningu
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
    or exists (
      select 1 from public.trening_vjezbe x
       where x.id = p_id and public.je_otkljucan_trening(x.trening_id)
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
-- Trener otključava / zaključava trening
-- ---------------------------------------------------------------------
create or replace function public.postavi_lokot(p_trening uuid, p_otkljucan boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.je_trener() then
    raise exception 'Samo trener može otključati trening.';
  end if;
  if p_otkljucan then
    if not exists (select 1 from public.trening_vjezbe where trening_id = p_trening) then
      raise exception 'Prvo složi plan treninga.';
    end if;
    update public.treninzi
       set samostalno = true, zavrsen = false, zavrseno_at = null
     where id = p_trening and iz_kalendara;
  elsif exists (select 1 from public.odradjene_serije where trening_id = p_trening) then
    update public.treninzi set zavrsen = true, zavrseno_at = now() where id = p_trening and iz_kalendara;
  else
    update public.treninzi set samostalno = false where id = p_trening and iz_kalendara;
  end if;
  if not found then
    raise exception 'Trening nije pronađen.';
  end if;
end;
$$;

revoke execute on function public.postavi_lokot(uuid, boolean) from public, anon;
grant execute on function public.postavi_lokot(uuid, boolean) to authenticated;
