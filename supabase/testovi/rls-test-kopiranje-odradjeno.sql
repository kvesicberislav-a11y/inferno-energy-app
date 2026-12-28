-- Test: kopiranje treninga s odrađenim kilažama. Pokreni zajedno s 38 (ili nakon nje).
-- Na kraju se sve PONIŠTAVA (raise).
do $$
declare
  trener uuid;
  k uuid;
  v uuid[];
  t uuid;
  n int;
  ok boolean;
  r record;
  d date := public.danas_zagreb();
  rez text := '';
begin
  select id into trener from public.profili where uloga = 'trener' and aktivan order by kreirano limit 1;
  select array_agg(id) into v from (select id from public.vjezbe where vlasnik_id is null order by naziv limit 9) q;

  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  k := public.dodaj_klijenta('TEST Kopiranje Klijent');

  insert into public.treninzi (klijent_id, datum, naziv, skupine, iz_kalendara)
  values (k, d - 7, 'Test', '{Prsa}', true) returning id into t;
  insert into public.trening_vjezbe (trening_id, vjezba_id, redoslijed, serije, ponavljanja, kg, napomena, serije_plan) values
    (t, v[1], 0, 3, '10', 70, 'sporo', null),                                   -- sve iste, digao više
    (t, v[2], 1, 3, '10', null, '', null),                                      -- plan bez kilaže
    (t, v[3], 2, 3, '12', 50, '', '[{"ponavljanja":"12","kg":40},{"ponavljanja":"10","kg":45},{"ponavljanja":"8","kg":50}]'),
    (t, v[4], 3, 4, '10', 60, '', null),                                        -- odrađene samo 2 od 4
    (t, v[5], 4, 3, '10', 33, 'nije radio', null),                              -- ništa upisano
    (t, v[6], 5, 2, '60', null, '', '[{"ponavljanja":"60","kg":null,"sekunde":true},{"ponavljanja":"60","kg":null,"sekunde":true}]'),
    (t, v[7], 6, 2, '10', 5, '', null),                                         -- upisano riječju
    (t, v[8], 7, 2, '10', 20, '', null),                                        -- odrađena serija više od plana
    (t, v[9], 8, 2, '10', null, '', '[{"ponavljanja":"10","kg":null,"rijec":"žuta guma"},{"ponavljanja":"10","kg":null,"rijec":"žuta guma"}]');
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, redni_broj, ponavljanja, kg, sekunde, rijec) values
    (k, t, v[1], 1, 8, 75, false, null), (k, t, v[1], 2, 8, 75, false, null), (k, t, v[1], 3, 7, 75, false, null),
    (k, t, v[2], 1, 10, 20, false, null), (k, t, v[2], 2, 10, 22.5, false, null), (k, t, v[2], 3, 8, 23.75, false, null),
    (k, t, v[3], 1, 12, 45, false, null), (k, t, v[3], 2, 10, 50, false, null), (k, t, v[3], 3, 6, 55, false, null),
    (k, t, v[4], 1, 10, 62, false, null), (k, t, v[4], 2, 10, 65, false, null),
    (k, t, v[6], 1, 60, 5, true, null), (k, t, v[6], 2, 45, 5, true, null),
    (k, t, v[7], 1, 10, 0, false, 'crvena guma'), (k, t, v[7], 2, 10, 0, false, 'crvena guma'),
    (k, t, v[8], 1, 10, 22, false, null), (k, t, v[8], 2, 10, 24, false, null), (k, t, v[8], 3, 10, 26, false, null),
    (k, t, v[9], 1, 10, 8, false, null), (k, t, v[9], 2, 10, 8, false, null);

  n := public.kopiraj_trening(p_klijent => k, p_iz => d - 7, p_u => d, p_zamijeni => false, p_odradjeno => true);
  rez := rez || format(E'\n%s kopirano svih 9 vježbi', case when n = 9 then 'OK' else 'GRESKA ' || n end);

  for r in
    select x.opis, x.serije, x.kg, x.plan, tv.serije as s2, tv.ponavljanja as p2, tv.kg as kg2, tv.serije_plan as plan2
      from (values
        (v[1], 'digao više od plana → 3 × 10 · 75', 3, 75::numeric, null::jsonb),
        (v[2], 'plan bez kilaže → 20 / 22,5 / 23,75', 3, 23.75, '[{"ponavljanja":"10","kg":20},{"ponavljanja":"10","kg":22.5},{"ponavljanja":"10","kg":23.75}]'),
        (v[3], 'različite serije → 12×45, 10×50, 8×55', 3, 55, '[{"ponavljanja":"12","kg":45},{"ponavljanja":"10","kg":50},{"ponavljanja":"8","kg":55}]'),
        (v[4], '2 od 4 serije → 62, 65, 65, 65', 4, 65, '[{"ponavljanja":"10","kg":62},{"ponavljanja":"10","kg":65},{"ponavljanja":"10","kg":65},{"ponavljanja":"10","kg":65}]'),
        (v[5], 'nije odrađeno → ostaje plan (33)', 3, 33, null),
        (v[6], 'sekunde ostaju, kilaža 5', 2, 5, '[{"ponavljanja":"60","kg":5,"sekunde":true},{"ponavljanja":"60","kg":5,"sekunde":true}]'),
        (v[7], 'upisana riječ → crvena guma', 2, null, '[{"ponavljanja":"10","kg":null,"rijec":"crvena guma"},{"ponavljanja":"10","kg":null,"rijec":"crvena guma"}]'),
        (v[8], 'serija više → broj serija iz plana (2)', 2, 24, '[{"ponavljanja":"10","kg":22},{"ponavljanja":"10","kg":24}]'),
        (v[9], 'plan riječ, upisano 8 kg → 8 kg', 2, 8, null)
      ) as x(vj, opis, serije, kg, plan)
      left join public.treninzi tr on tr.klijent_id = k and tr.datum = d and tr.iz_kalendara
      left join public.trening_vjezbe tv on tv.trening_id = tr.id and tv.vjezba_id = x.vj
  loop
    rez := rez || format(E'\n%s %s', case when r.s2 = r.serije and r.kg2 is not distinct from r.kg and r.plan2 is not distinct from r.plan
      then 'OK' else format('GRESKA [%s × %s · %s | %s]', r.s2, r.p2, r.kg2, r.plan2) end, r.opis);
  end loop;

  select count(*) into n from public.trening_vjezbe tv join public.treninzi tr on tr.id = tv.trening_id
   where tr.klijent_id = k and tr.datum = d and (tv.vjezba_id = v[1] and tv.napomena = 'sporo' or tv.vjezba_id = v[5] and tv.napomena = 'nije radio');
  rez := rez || format(E'\n%s napomene se prenose', case when n = 2 then 'OK' else 'GRESKA' end);
  select count(*) into n from public.trening_vjezbe where trening_id = t and vjezba_id = v[1] and kg = 70;
  rez := rez || format(E'\n%s stari trening ostaje netaknut', case when n = 1 then 'OK' else 'GRESKA' end);

  n := public.kopiraj_trening(p_klijent => k, p_iz => d - 7, p_u => d, p_zamijeni => false, p_odradjeno => true);
  rez := rez || format(E'\n%s postojeći plan se ne prepisuje bez potvrde', case when n = 0 then 'OK' else 'GRESKA' end);

  -- objavljena aplikacija (bez p_odradjeno) radi kao prije: kopira plan
  n := public.kopiraj_trening(p_klijent => k, p_iz => d - 7, p_u => d + 1, p_zamijeni => false);
  select count(*) into n from public.trening_vjezbe tv join public.treninzi tr on tr.id = tv.trening_id
    join public.trening_vjezbe st on st.trening_id = t and st.vjezba_id = tv.vjezba_id
   where tr.klijent_id = k and tr.datum = d + 1 and tv.kg is not distinct from st.kg and tv.serije_plan is not distinct from st.serije_plan;
  rez := rez || format(E'\n%s stari poziv kopira plan kao i dosad', case when n = 9 then 'OK' else 'GRESKA ' || n end);
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  ok := false;
  begin
    n := public.kopiraj_trening(p_klijent => k, p_iz => d - 7, p_u => d + 2, p_zamijeni => false, p_odradjeno => true);
  exception when others then ok := true;
  end;
  rez := rez || format(E'\n%s klijent NE može kopirati', case when ok then 'OK' else 'GRESKA' end);
  execute 'reset role';

  raise exception 'REZULTAT:%', rez;
end $$;
