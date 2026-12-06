"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Ploca } from "@/components/Ploca";
import { useRaspored } from "@/components/raspored/useRaspored";
import { PrikazStalneNapomene } from "@/components/trening/StalnaNapomena";
import { TjedanNavigacija, useNajranijiTrening } from "@/components/trening/TjedanNavigacija";
import { useStalneNapomene } from "@/components/trening/useBazneIKilaze";
import { useDanas } from "@/components/useDanas";
import { Kartica, Poruka, Ucitavanje } from "@/components/ui";
import { VideoVjezbe } from "@/components/vjezbe/VideoVjezbe";
import { dodajDane, opisDana, ponedjeljak } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import {
  SELECT_TRENINGA,
  nazivTreninga,
  serijeVjezbe,
  uTreningKalendara,
  type TreningKalendara,
  type TreningVjezba,
} from "@/lib/kalendar";
import { supabase } from "@/lib/supabase/client";
import { opisCilja, opisOdradjene, opisOdradjenih, poSkupinama } from "@/lib/treninzi";

type Stanje = { kljuc: string; treninzi: TreningKalendara[]; greska: string | null };

/** Pregled vježbe iz plana (samo čitanje): video, plan, napomene i upisane serije. */
export function PregledVjezbe({
  t,
  tv,
  stalnaNapomena,
  onZatvori,
}: {
  t: TreningKalendara;
  tv: TreningVjezba;
  stalnaNapomena?: string | null;
  onZatvori: () => void;
}) {
  const upisane = serijeVjezbe(t, tv.vjezba_id);
  return (
    <Ploca naslov={tv.vjezba?.naziv ?? "Vježba"} onZatvori={onZatvori}>
      <div className="flex flex-col gap-4">
        <VideoVjezbe url={tv.vjezba?.youtube_url ?? null} naslov={tv.vjezba?.naziv ?? "Video"} />
        <div className="rounded-2xl bg-povrsina-2 px-4 py-3">
          <p className="text-sm text-tekst-2">Plan</p>
          <p className="text-xl font-bold tabular-nums">{opisCilja(tv)}</p>
          {tv.napomena && <p className="mt-1 text-sm text-amber-200">{tv.napomena}</p>}
        </div>
        <PrikazStalneNapomene tekst={stalnaNapomena ?? undefined} />
        {upisane.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-sm font-semibold">Odrađeno</p>
            {upisane.map((s) => (
              <p key={s.id} className="text-tekst-2 tabular-nums">
                {s.redni_broj}. serija: {opisOdradjene(s)}
              </p>
            ))}
          </div>
        )}
        {tv.vjezba?.opis && <p className="whitespace-pre-line text-tekst-2">{tv.vjezba.opis}</p>}
      </div>
    </Ploca>
  );
}

/**
 * Klijent uživo: treninzi koje mu je trener složio u kalendaru (samo pregled, upisuje trener).
 * Prikaz po tjednima (pon–ned): prvo ovaj tjedan, strelicama unatrag do prvog treninga
 * i tjedan unaprijed.
 */
export function TreninziUzivo({ klijentId }: { klijentId: string }) {
  const danas = useDanas();
  const tekuciPon = ponedjeljak(danas);
  // null = ovaj tjedan (prati današnji dan i nakon ponoći)
  const [odabraniPon, setOdabraniPon] = useState<string | null>(null);
  const pon = odabraniPon ?? tekuciPon;
  const ned = dodajDane(pon, 6);
  const kljuc = `${klijentId}|${pon}`;
  const [stanje, setStanje] = useState<Stanje | null>(null);
  const [otvoren, setOtvoren] = useState<string | null>(null);
  const [vjezba, setVjezba] = useState<{ t: TreningKalendara; tv: TreningVjezba } | null>(null);
  const najraniji = useNajranijiTrening(klijentId);
  // plan vrijedi samo za dan na koji klijent stvarno ima termin (ne otkazan)
  const { raspored } = useRaspored(klijentId, pon, ned);
  // stalne napomene trenera uz vježbe (npr. "sjedalo lvl3")
  const napomene = useStalneNapomene(klijentId);

  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("treninzi")
      .select(SELECT_TRENINGA)
      .eq("klijent_id", klijentId)
      .eq("iz_kalendara", true)
      .gte("datum", pon)
      .lte("datum", ned)
      .order("datum")
      .then(({ data, error }) => {
        if (!aktivno) return;
        setStanje({
          kljuc,
          treninzi: (data ?? []).map(uTreningKalendara).filter((t) => t.vjezbe.length > 0 || t.skupine.length > 0),
          greska: error ? prevediGresku(error.message) : null,
        });
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId, pon, ned, kljuc]);

  function promijeniTjedan(novi: string) {
    setOdabraniPon(novi === tekuciPon ? null : novi);
    setOtvoren(null);
  }

  const kartica = (t: TreningKalendara, jeOtvoren: boolean) => {
    const upisano = t.serije.filter((s) => s.plan_vjezba_id === null).length;
    return (
      <Kartica key={t.id} className="flex flex-col gap-3 p-4">
        <button type="button" onClick={() => setOtvoren(jeOtvoren ? "" : t.id)} className="flex items-start justify-between gap-3 text-left">
          <span className="min-w-0">
            <span className={`block text-sm ${t.datum === danas ? "font-semibold text-vatra" : "text-tekst-2"}`}>
              {t.datum === danas ? "Danas · " : ""}
              {opisDana(t.datum)}
            </span>
            <span className="block text-lg font-bold">{nazivTreninga(t)}</span>
          </span>
          <span className="shrink-0 pt-1 text-sm text-tekst-2">
            {t.zavrsen ? "✓ odrađen" : t.nijeDosao ? "✗ nije održan" : upisano ? "u tijeku" : `${t.vjezbe.length} vježbi`}{" "}
            {jeOtvoren ? "▴" : "▾"}
          </span>
        </button>
        {jeOtvoren &&
          poSkupinama(t).map(({ skupina, vjezbe }) =>
            vjezbe.length === 0 ? null : (
              <section key={skupina} className="flex flex-col gap-2">
                <p className="text-xs font-bold tracking-wide text-tekst-2 uppercase">{skupina}</p>
                {vjezbe.map((tv) => {
                  const upisane = serijeVjezbe(t, tv.vjezba_id);
                  return (
                    <button
                      key={tv.id}
                      type="button"
                      onClick={() => setVjezba({ t, tv })}
                      className="flex w-full flex-col rounded-2xl border border-rub bg-povrsina-2 p-3 text-left active:scale-[0.99]"
                    >
                      <span className="leading-snug font-semibold">{tv.vjezba?.naziv ?? "Vježba"}</span>
                      <span className="text-sm text-tekst-2 tabular-nums">{opisCilja(tv)}</span>
                      <PrikazStalneNapomene tekst={napomene.get(tv.vjezba_id)} sitno />
                      {upisane.length > 0 && (
                        <span className="text-sm text-emerald-300 tabular-nums">
                          ✓ {opisOdradjenih(upisane, false)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </section>
            ),
          )}
      </Kartica>
    );
  };

  let sadrzaj: ReactNode;
  if (stanje?.kljuc !== kljuc || !raspored) {
    sadrzaj = <Ucitavanje />;
  } else if (stanje.greska) {
    sadrzaj = <Poruka tip="greska">{stanje.greska}</Poruka>;
  } else {
    const daniSTerminom = new Set(raspored.termini.filter((x) => !x.otkazan).map((x) => x.datum));
    // prošli trening s upisanim serijama ostaje vidljiv i ako je termin u međuvremenu promijenjen
    const vidljivi = stanje.treninzi.filter(
      (t) => daniSTerminom.has(t.datum) || (t.datum < danas && (t.zavrsen || t.serije.length > 0)),
    );
    // u ovom i sljedećem tjednu otvoren je današnji (ili prvi sljedeći) trening, dok klijent ne odabere drugi
    const prikazan = otvoren ?? (pon >= tekuciPon ? (vidljivi.find((t) => t.datum >= danas)?.id ?? null) : null);

    if (vidljivi.length === 0) {
      sadrzaj =
        pon === tekuciPon ? (
          <Kartica>
            <p className="text-lg font-semibold">Ovaj tjedan još nema složenih treninga.</p>
            <p className="mt-1 text-tekst-2">Kad ti trener složi trening za termin, ovdje ćeš vidjeti vježbe, serije i kilažu.</p>
          </Kartica>
        ) : (
          <Poruka>{pon < tekuciPon ? "Taj tjedan nije bilo treninga." : "Treninzi za sljedeći tjedan još nisu složeni."}</Poruka>
        );
    } else {
      sadrzaj = <div className="flex flex-col gap-3">{vidljivi.map((t) => kartica(t, t.id === prikazan))}</div>;
    }
  }

  return (
    <>
      <div className="flex flex-col gap-2 pt-2">
        <h2 className="text-lg font-semibold">Treninzi</h2>
        <TjedanNavigacija pon={pon} tekuciPon={tekuciPon} najraniji={najraniji} onPromjena={promijeniTjedan} />
      </div>
      {sadrzaj}

      {vjezba && (
        <PregledVjezbe
          t={vjezba.t}
          tv={vjezba.tv}
          stalnaNapomena={napomene.get(vjezba.tv.vjezba_id)}
          onZatvori={() => setVjezba(null)}
        />
      )}
    </>
  );
}
