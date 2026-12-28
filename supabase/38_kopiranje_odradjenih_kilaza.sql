-- =====================================================================
-- Kopiranje treninga: u novi plan ide kilaža koju je klijent STVARNO DIGAO
-- na tom treningu (serija po serija), a ne ona iz starog plana.
--   * broj serija i ponavljanja ostaju iz plana
--   * serija koja nije odrađena dobiva kilažu prethodne odrađene serije
--   * vježba bez ijedne upisane serije kopira se točno kako je bila u planu
--   * ako je upisano riječju (npr. "žuta guma"), prenosi se riječ
--
-- p_odradjeno je zadano false: aplikacija koja ga ne šalje radi kao prije.
-- =====================================================================

drop function if exists public.kopiraj_trening(uuid, date, date, boolean);

create or replace function public.kopiraj_trening(
  p_klijent uuid, p_iz date, p_u date, p_zamijeni boolean default false, p_odradjeno boolean default false
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  izvor public.treninzi;
  cilj uuid;
  n integer;
begin
  if not public.je_trener() then
    raise exception 'Samo trener može kopirati trening.';
  end if;
  select * into izvor from public.treninzi where klijent_id = p_klijent and datum = p_iz and iz_kalendara;
  if not found or not exists (select 1 from public.trening_vjezbe where trening_id = izvor.id) then
    return 0;
  end if;

  select id into cilj from public.treninzi where klijent_id = p_klijent and datum = p_u and iz_kalendara;
  if cilj is not null then
    if exists (select 1 from public.trening_vjezbe where trening_id = cilj) then
      if not p_zamijeni then
        return 0;
      end if;
      delete from public.trening_vjezbe where trening_id = cilj;
    end if;
    update public.treninzi set skupine = izvor.skupine, naziv = izvor.naziv where id = cilj;
  else
    insert into public.treninzi (klijent_id, datum, naziv, skupine, iz_kalendara)
    values (p_klijent, p_u, izvor.naziv, izvor.skupine, true)
    returning id into cilj;
  end if;

  insert into public.trening_vjezbe (trening_id, vjezba_id, redoslijed, serije, ponavljanja, kg, napomena, serije_plan)
  select cilj, v.vjezba_id, v.redoslijed, v.serije, v.ponavljanja,
         case when o.plan is null then v.kg else o.kg end,
         v.napomena,
         case when o.plan is null then v.serije_plan
              -- sve serije iste, bez sekundi i riječi: kratki zapis (serije × ponavljanja × kg)
              when o.razlicitih = 1 and not o.posebno then null
              else o.plan end
    from public.trening_vjezbe v
    left join lateral (
      select jsonb_agg(x.e order by x.i)                                   as plan,
             count(distinct x.e)                                           as razlicitih,
             max((x.e->>'kg')::numeric)                                    as kg,
             bool_or(coalesce((x.e->>'sekunde')::boolean, false) or x.e ? 'rijec') as posebno
        from (
          select p.i,
                 case when s.rijec is not null
                      then (p.e - 'rijec') || jsonb_build_object('kg', null, 'rijec', s.rijec)
                      else (p.e - 'rijec') || jsonb_build_object('kg', trim_scale(nullif(s.kg, 0)))
                 end as e
            from (
              select g.i, coalesce(v.serije_plan->(g.i - 1), jsonb_build_object('ponavljanja', v.ponavljanja)) as e
                from generate_series(1, coalesce(jsonb_array_length(v.serije_plan), v.serije)) as g(i)
            ) p
            -- ista serija po redu, inače prethodna odrađena (pa najbliža)
            cross join lateral (
              select os.kg, os.rijec
                from public.odradjene_serije os
               where os.trening_id = izvor.id and os.vjezba_id = v.vjezba_id
               order by (os.redni_broj <= p.i) desc, abs(os.redni_broj - p.i)
               limit 1
            ) s
        ) x
    ) o on p_odradjeno
   where v.trening_id = izvor.id;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.kopiraj_trening(uuid, date, date, boolean, boolean) from public, anon;
grant execute on function public.kopiraj_trening(uuid, date, date, boolean, boolean) to authenticated;
