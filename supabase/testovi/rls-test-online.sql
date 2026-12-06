-- Test: online klijent sam upisuje serije na treninzima iz kalendara, uživo klijent ne može;
-- oznake "vježba gotova" / "trening završen" kroz funkcije; popis za podsjetnik u 20:00.
-- Pokreće se ZAJEDNO s 34_online_treninzi.sql (prije ovoga). Na kraju se sve PONIŠTAVA (raise).
do $$
declare
  trener uuid;
  k uuid;      -- online klijent
  k2 uuid;     -- uživo klijent
  k3 uuid;     -- online klijent sa stalnim danom
  v uuid;
  t1 uuid;
  t2 uuid;
  t3 uuid;
  tv1 uuid;
  tv2 uuid;
  pr uuid;
  s1 uuid;
  n integer;
  j json;
  rez text := '';
  danas date := public.danas_zagreb();
begin
  select id into trener from public.profili where uloga = 'trener' and aktivan order by kreirano limit 1;
  select id into v from public.vjezbe where vlasnik_id is null order by naziv limit 1;

  -- trener: dva klijenta online + jedan uživo, svaki s planom za danas
  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  k := public.dodaj_klijenta('TEST Online Jedan');
  k2 := public.dodaj_klijenta('TEST Uzivo Dva');
  k3 := public.dodaj_klijenta('TEST Online Tri');
  perform public.postavi_nacin(k, 'online');
  perform public.postavi_nacin(k3, 'online');
  insert into public.termini_dodatni (klijent_id, datum, vrijeme, trajanje_min) values (k, danas, '00:00', 60);
  insert into public.termini_dodatni (klijent_id, datum, vrijeme, trajanje_min) values (k2, danas, '18:00', 60);
  insert into public.termini_pravila (klijent_id, dan_u_tjednu, vrijeme, trajanje_min, od_datuma)
    values (k3, extract(isodow from danas)::int, '00:00', 60, danas - 7) returning id into pr;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k, danas, 'T1', true) returning id into t1;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k2, danas, 'T2', true) returning id into t2;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k3, danas, 'T3', true) returning id into t3;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t1, v, 3, '10') returning id into tv1;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t2, v, 3, '10') returning id into tv2;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t3, v, 3, '10');

  -- 1) trener smije označiti vježbu gotovom kroz funkciju
  perform public.oznaci_vjezbu_gotovom(tv2, true);
  select count(*) into n from public.trening_vjezbe where id = tv2 and zavrsena;
  rez := rez || format(E'\n%s trener označi vježbu gotovom (funkcija)', case when n = 1 then 'OK' else 'GRESKA' end);
  perform public.oznaci_vjezbu_gotovom(tv2, false);

  -- 2) trener ne smije pozvati popis za podsjetnik
  begin
    perform public.online_podsjetnici();
    rez := rez || E'\nGRESKA trener pozvao popis za podsjetnik';
  exception when others then
    rez := rez || E'\nOK trener ne može pozvati popis za podsjetnik';
  end;
  execute 'reset role';

  -- 3) popis za podsjetnik (poslužitelj): k i k3 su na popisu, k2 (uživo) nije
  execute 'set local role service_role';
  j := public.online_podsjetnici();
  execute 'reset role';
  select count(*) into n from json_array_elements(j) e where (e ->> 'klijent_id')::uuid in (k, k3);
  rez := rez || format(E'\n%s podsjetnik: oba online klijenta s planom danas (%s)', case when n = 2 then 'OK' else 'GRESKA' end, n);
  select count(*) into n from json_array_elements(j) e where (e ->> 'klijent_id')::uuid = k2;
  rez := rez || format(E'\n%s podsjetnik: uživo klijent nije na popisu', case when n = 0 then 'OK' else 'GRESKA' end);

  -- 4) otkazan stalni dan → nema podsjetnika
  insert into public.termini_iznimke (pravilo_id, datum, otkazan) values (pr, danas, true);
  select count(*) into n from json_array_elements(public.online_podsjetnici()) e where (e ->> 'klijent_id')::uuid = k3;
  rez := rez || format(E'\n%s podsjetnik: otkazan dan nema podsjetnik', case when n = 0 then 'OK' else 'GRESKA' end);

  -- 5) online klijent upisuje, mijenja i briše svoju seriju
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg)
    values (k, t1, v, null, 1, 10, 20) returning id into s1;
  rez := rez || E'\nOK online klijent upiše seriju';
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg)
    values (k, t1, v, null, 2, 8, 20);
  update public.odradjene_serije set ponavljanja = 12 where id = s1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s online klijent promijeni seriju', case when n = 1 then 'OK' else 'GRESKA' end);

  -- 6) online klijent označi vježbu gotovom i završi trening
  perform public.oznaci_vjezbu_gotovom(tv1, true);
  perform public.zavrsi_online_trening(t1, true);
  execute 'reset role';
  select count(*) into n from public.trening_vjezbe where id = tv1 and zavrsena;
  rez := rez || format(E'\n%s online klijent označi vježbu gotovom', case when n = 1 then 'OK' else 'GRESKA' end);
  select count(*) into n from public.treninzi where id = t1 and zavrsen and zavrseno_at is not null;
  rez := rez || format(E'\n%s online klijent završi trening', case when n = 1 then 'OK' else 'GRESKA' end);

  -- 7) nakon upisa k više nije na popisu za podsjetnik
  select count(*) into n from json_array_elements(public.online_podsjetnici()) e where (e ->> 'klijent_id')::uuid = k;
  rez := rez || format(E'\n%s podsjetnik: nakon upisa klijent nije na popisu', case when n = 0 then 'OK' else 'GRESKA' end);

  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.zavrsi_online_trening(t1, false);
  delete from public.odradjene_serije where id = s1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s online klijent obriše svoju seriju', case when n = 1 then 'OK' else 'GRESKA' end);

  -- 8) online klijent ne može upisati seriju na tuđi trening ni mijenjati tuđu vježbu
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg)
      values (k, t2, v, null, 1, 10, 20);
    rez := rez || E'\nGRESKA online klijent upisao seriju na tuđi trening';
  exception when others then
    rez := rez || E'\nOK online klijent ne može na tuđi trening';
  end;
  begin
    perform public.oznaci_vjezbu_gotovom(tv2, true);
    rez := rez || E'\nGRESKA online klijent označio tuđu vježbu';
  exception when others then
    rez := rez || E'\nOK online klijent ne označava tuđu vježbu';
  end;
  begin
    perform public.zavrsi_online_trening(t2, true);
    rez := rez || E'\nGRESKA online klijent završio tuđi trening';
  exception when others then
    rez := rez || E'\nOK online klijent ne završava tuđi trening';
  end;
  -- klijent i dalje ne mijenja plan izravno
  update public.trening_vjezbe set serije = 9 where id = tv1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s online klijent ne mijenja plan', case when n = 0 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  -- 9) uživo klijent i dalje ne upisuje sam
  perform set_config('request.jwt.claims', json_build_object('sub', k2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg)
      values (k2, t2, v, null, 1, 10, 20);
    rez := rez || E'\nGRESKA uživo klijent upisao seriju';
  exception when others then
    rez := rez || E'\nOK uživo klijent ne upisuje sam';
  end;
  begin
    perform public.oznaci_vjezbu_gotovom(tv2, true);
    rez := rez || E'\nGRESKA uživo klijent označio vježbu';
  exception when others then
    rez := rez || E'\nOK uživo klijent ne označava vježbu';
  end;
  begin
    perform public.zavrsi_online_trening(t2, true);
    rez := rez || E'\nGRESKA uživo klijent završio trening';
  exception when others then
    rez := rez || E'\nOK uživo klijent ne završava trening';
  end;
  execute 'reset role';

  -- 10) kilaže i bazne: online klijent čita svoje
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.kilaze_klijenta(k);
  rez := rez || format(E'\n%s online klijent vidi svoje kilaže (%s)', case when n >= 1 then 'OK' else 'GRESKA' end, n);
  execute 'reset role';

  raise exception 'REZULTAT:%', rez;
end $$;
