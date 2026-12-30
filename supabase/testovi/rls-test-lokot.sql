-- Test: lokot na treningu (39). Klijent uživo upisuje samo otključan trening, trener zaključa = odrađen.
-- Pokreće se nakon (ili zajedno s) 39_lokot_treninga.sql. Na kraju se sve PONIŠTAVA (raise).
do $$
declare
  trener uuid; k uuid; k2 uuid; v uuid;
  t1 uuid; t2 uuid; t3 uuid; t4 uuid; tv1 uuid; tv2 uuid; s1 uuid;
  n integer; b boolean; rez text := '';
  danas date := public.danas_zagreb();
begin
  select id into trener from public.profili where uloga = 'trener' and aktivan order by kreirano limit 1;
  select id into v from public.vjezbe where vlasnik_id is null order by naziv limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  k := public.dodaj_klijenta('TEST Lokot Jedan');
  k2 := public.dodaj_klijenta('TEST Lokot Dva');
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k, danas, 'T1', true) returning id into t1;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k, danas + 2, 'T2', true) returning id into t2;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k2, danas, 'T3', true) returning id into t3;
  insert into public.treninzi (klijent_id, datum, naziv, iz_kalendara) values (k2, danas + 1, 'T4', true) returning id into t4;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t1, v, 3, '10') returning id into tv1;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t2, v, 3, '10') returning id into tv2;
  insert into public.trening_vjezbe (trening_id, vjezba_id, serije, ponavljanja) values (t3, v, 3, '10');

  select bool_and(not samostalno) into b from public.treninzi where id in (t1, t2, t3, t4);
  rez := rez || format(E'\n%s novi trening je zaključan', case when b then 'OK' else 'GRESKA' end);
  begin
    perform public.postavi_lokot(t4, true);
    rez := rez || E'\nGRESKA otključan trening bez plana';
  exception when others then rez := rez || E'\nOK trening bez plana ne može se otključati'; end;
  execute 'reset role';

  -- klijent na zaključanom treningu
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t1, v, null, 1, 10, 20);
    rez := rez || E'\nGRESKA klijent upisao zaključan trening';
  exception when others then rez := rez || E'\nOK klijent ne upisuje zaključan trening'; end;
  begin
    perform public.postavi_lokot(t1, true);
    rez := rez || E'\nGRESKA klijent sam otključao trening';
  exception when others then rez := rez || E'\nOK klijent ne može sam otključati (funkcija)'; end;
  update public.treninzi set samostalno = true where id = t1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s klijent ne može sam otključati (izravno)', case when n = 0 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  -- trener otključa samo t1
  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.postavi_lokot(t1, true);
  perform public.postavi_lokot(t3, true);
  select count(*) into n from public.treninzi where id in (t1, t2) and samostalno;
  rez := rez || format(E'\n%s otključan je samo taj trening', case when n = 1 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  -- klijent upisuje, mijenja, briše i označi vježbu gotovom
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t1, v, null, 1, 10, 20) returning id into s1;
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t1, v, null, 2, 8, 22.5);
  insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t1, v, null, 2, 9, 22.5)
    on conflict (trening_id, plan_vjezba_id, vjezba_id, redni_broj) do update set ponavljanja = excluded.ponavljanja;
  rez := rez || E'\nOK klijent upiše i ispravi seriju na otključanom';
  delete from public.odradjene_serije where id = s1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s klijent obriše svoju seriju', case when n = 1 then 'OK' else 'GRESKA' end);
  perform public.oznaci_vjezbu_gotovom(tv1, true);
  rez := rez || E'\nOK klijent označi vježbu gotovom';
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t2, v, null, 1, 10, 20);
    rez := rez || E'\nGRESKA klijent upisao drugi, zaključan trening';
  exception when others then rez := rez || E'\nOK drugi trening je i dalje zaključan'; end;
  begin
    perform public.oznaci_vjezbu_gotovom(tv2, true);
    rez := rez || E'\nGRESKA klijent označio vježbu na zaključanom';
  exception when others then rez := rez || E'\nOK vježba na zaključanom se ne može označiti'; end;
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t3, v, null, 1, 10, 20);
    rez := rez || E'\nGRESKA klijent upisao tuđi otključan trening';
  exception when others then rez := rez || E'\nOK tuđi otključan trening se ne može upisati'; end;
  update public.trening_vjezbe set serije = 9 where id = tv1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s klijent ne mijenja plan', case when n = 0 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  -- trener zaključa: s upisom = odrađen, bez upisa = natrag treneru
  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.postavi_lokot(t1, false);
  perform public.postavi_lokot(t3, false);
  select count(*) into n from public.treninzi where id = t1 and zavrsen and samostalno and zavrseno_at is not null;
  rez := rez || format(E'\n%s zaključan s upisom = odrađen', case when n = 1 then 'OK' else 'GRESKA' end);
  select count(*) into n from public.treninzi where id = t3 and not zavrsen and not samostalno;
  rez := rez || format(E'\n%s zaključan bez upisa = natrag treneru', case when n = 1 then 'OK' else 'GRESKA' end);
  select coalesce(sum(treninga), 0) into n from public.tjedni_volumen(k, danas, danas);
  rez := rez || format(E'\n%s ulazi u statistiku (%s)', case when n = 1 then 'OK' else 'GRESKA' end, n);
  select count(*) into n from public.kilaze_klijenta(k) where max_kg = 22.5;
  rez := rez || format(E'\n%s ulazi u najveće kilaže', case when n = 1 then 'OK' else 'GRESKA' end);
  -- kopija otključanog / odrađenog treninga je zaključana
  perform public.kopiraj_trening(k, danas, danas + 7, false, true);
  select count(*) into n from public.treninzi where klijent_id = k and datum = danas + 7 and not samostalno and not zavrsen;
  rez := rez || format(E'\n%s kopija je zaključana', case when n = 1 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.odradjene_serije (klijent_id, trening_id, vjezba_id, plan_vjezba_id, redni_broj, ponavljanja, kg) values (k, t1, v, null, 3, 10, 20);
    rez := rez || E'\nGRESKA klijent upisao nakon zaključavanja';
  exception when others then rez := rez || E'\nOK nakon zaključavanja klijent više ne upisuje'; end;
  delete from public.odradjene_serije where trening_id = t1;
  get diagnostics n = row_count;
  rez := rez || format(E'\n%s nakon zaključavanja klijent ne briše', case when n = 0 then 'OK' else 'GRESKA' end);
  execute 'reset role';

  -- trener ponovno otključa, pa "nije odrađeno" zatvara upis
  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.postavi_lokot(t1, true);
  update public.treninzi set nije_dosao = true where id = t1;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select public.je_otkljucan_trening(t1) into b;
  rez := rez || format(E'\n%s "nije odrađeno" zatvara upis', case when not b then 'OK' else 'GRESKA' end);
  execute 'reset role';

  raise exception 'REZULTAT:%', rez;
end $$;
