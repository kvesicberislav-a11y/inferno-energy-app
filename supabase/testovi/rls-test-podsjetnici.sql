-- Test: trener bira tko dobiva večernji podsjetnik (SQL 37); klijent to ne može ni vidjeti ni mijenjati.
-- Pokreće se ZAJEDNO s 37_odabir_podsjetnika.sql (prije ovoga). Na kraju se sve PONIŠTAVA (raise).
do $$
declare
  trener uuid;
  k uuid := gen_random_uuid();
  k2 uuid := gen_random_uuid();
  n integer;
  b boolean;
  rez text := '';
  danas date := public.danas_zagreb();
begin
  select id into trener from public.profili where uloga = 'trener' and aktivan order by kreirano limit 1;
  insert into public.profili (id, ime, uloga, aktivan, kreirano)
    values (k, 'TEST Podsjetnik', 'klijent', true, now() - interval '14 days'),
           (k2, 'TEST Drugi', 'klijent', true, now() - interval '14 days');
  insert into public.push_pretplate (korisnik_id, endpoint, p256dh, auth) values (k, 'https://test.invalid/' || k, 'a', 'b');

  select p.podsjetnici into b from public.profili p where p.id = k;
  rez := rez || case when b then 'OK' else 'GRESKA' end || ' novi klijent ima ukljucen podsjetnik; ';
  select count(*) into n from json_array_elements(public.dnevni_podsjetnici()) e where (e->>'klijent_id')::uuid = k;
  rez := rez || case when n = 1 then 'OK' else 'GRESKA' end || ' ukljucen dobiva; ';

  -- klijent
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.profili set podsjetnici = false where id = k;
    get diagnostics n = row_count;
    rez := rez || case when n = 0 then 'OK' else 'GRESKA' end || ' klijent ne mijenja izravno; ';
  exception when insufficient_privilege then rez := rez || 'OK klijent ne mijenja izravno; ';
  end;
  begin
    perform public.postavi_podsjetnike(array[k], false);
    rez := rez || 'GRESKA klijent ne mijenja funkcijom; ';
  exception when others then rez := rez || 'OK klijent ne mijenja funkcijom; ';
  end;
  select count(*) into n from public.popis_podsjetnika();
  rez := rez || case when n = 0 then 'OK' else 'GRESKA' end || ' klijent ne vidi popis; ';
  begin
    perform public.dnevni_podsjetnici();
    rez := rez || 'GRESKA klijent ne poziva slanje; ';
  exception when insufficient_privilege then rez := rez || 'OK klijent ne poziva slanje; ';
  end;

  -- trener
  perform set_config('request.jwt.claims', json_build_object('sub', trener, 'role', 'authenticated')::text, true);
  select count(*) into n from public.popis_podsjetnika() x where (x.id = k and x.ima_uredjaj) or (x.id = k2 and not x.ima_uredjaj);
  rez := rez || case when n = 2 then 'OK' else 'GRESKA' end || ' trener vidi popis i uredaje; ';
  perform public.postavi_podsjetnike(array[k], false);
  execute 'reset role';
  select count(*) into n from public.profili p where (p.id = k and not p.podsjetnici) or (p.id = k2 and p.podsjetnici);
  rez := rez || case when n = 2 then 'OK' else 'GRESKA' end || ' mijenja se samo odabrani; ';
  select count(*) into n from json_array_elements(public.dnevni_podsjetnici()) e where (e->>'klijent_id')::uuid = k;
  rez := rez || case when n = 0 then 'OK' else 'GRESKA' end || ' iskljucen ne dobiva; ';

  execute 'set local role authenticated';
  perform public.postavi_podsjetnike(array[k, k2], true);
  execute 'reset role';
  select count(*) into n from json_array_elements(public.dnevni_podsjetnici()) e where (e->>'klijent_id')::uuid = k;
  rez := rez || case when n = 1 then 'OK' else 'GRESKA' end || ' ponovno ukljucen dobiva; ';

  execute 'set local role anon';
  begin
    perform public.popis_podsjetnika();
    rez := rez || 'GRESKA neprijavljen nema pristup; ';
  exception when insufficient_privilege then rez := rez || 'OK neprijavljen nema pristup; ';
  end;
  execute 'reset role';

  raise exception 'REZULTAT: %', rez;
end $$;
