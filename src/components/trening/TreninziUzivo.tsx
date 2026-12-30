"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Lokot } from "@/components/Lokot";
import { Ploca } from "@/components/Ploca";
import { UpisSerija } from "@/components/raspored/UpisSerija";
import { useSamoPregled } from "@/components/SamoPregled";
import { useRaspored } from "@/components/raspored/useRaspored";
import { PrikazStalneNapomene } from "@/components/trening/StalnaNapomena";
import { TjedanNavigacija, useNajranijiTrening } from "@/components/trening/TjedanNavigacija";
import { useBazneIKilaze, useStalneNapomene } from "@/components/trening/useBazneIKilaze";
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
  vjezbaGotova,
  type TreningKalendara,
  type TreningVjezba,
} from "@/lib/kalendar";
import { supabase } from "@/lib/supabase/client";
import { opisCilja, opisOdradjene, opisOdradjenih, poSkupinama } from "@/lib/treninzi";

const jeOtkljucan = (t: TreningKalendara) => t.samostalno && !t.zavrsen && !t.nijeDosao;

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
 * Trening koji mu je trener otključao (lokot) klijent radi sam i sam upisuje serije dok ga trener ne zaključa.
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
  const [verzija, setVerzija] = useState(0);
  const [upis, setUpis] = useState<{ treningId: string; tv: TreningVjezba } | null>(null);
  const samoPregled = useSamoPregled();
  const { podaci, kilaze, osvjezi: osvjeziKilaze } = useBazneIKilaze(klijentId);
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
  }, [klijentId, pon, ned, kljuc, verzija]);

  // aplikacija vraćena iz pozadine: trener je u međuvremenu možda otključao ili zaključao trening
  useEffect(() => {
    const naPovratak = () => {
      if (document.visibilityState === "visible") setVerzija((v) => v + 1);
    };
    document.addEventListener("visibilitychange", naPovratak);
    return () => document.removeEventListener("visibilitychange", naPovratak);
  }, []);

  function promijeniTjedan(novi: string) {
    setOdabraniPon(novi === tekuciPon ? null : novi);
    setOtvoren(null);
  }

  const kartica = (t: TreningKalendara, jeOtvoren: boolean) => {
    const otkljucan = jeOtkljucan(t);
    const upisujem = otkljucan && !samoPregled;
    const sveGotovo = t.vjezbe.length > 0 && t.vjezbe.every((tv) => vjezbaGotova(tv, serijeVjezbe(t, tv.vjezba_id).length));
    const upisano = t.serije.filter((s) => s.plan_vjezba_id === null).length;
    return (
      <Kartica key={t.id} className={`flex flex-col gap-3 p-4 ${otkljucan ? "border-vatra/60" : ""}`}>
        <button type="button" onClick={() => setOtvoren(jeOtvoren ? "" : t.id)} className="flex items-start justify-between gap-3 text-left">
          <span className="min-w-0">
            <span className={`block text-sm ${t.datum === danas ? "font-semibold text-vatra" : "text-tekst-2"}`}>
              {t.datum === danas ? "Danas · " : ""}
              {opisDana(t.datum)}
            </span>
            <span className="block text-lg font-bold">{nazivTreninga(t)}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 pt-1 text-sm text-tekst-2">
            {otkljucan ? (
              <Lokot otvoren className="h-4 w-4 text-vatra" />
            ) : !t.zavrsen && !t.nijeDosao && t.datum >= danas ? (
              <Lokot otvoren={false} className="h-4 w-4" />
            ) : null}
            {t.zavrsen ? "✓ odrađen" : t.nijeDosao ? "✗ nije održan" : upisano ? "u tijeku" : `${t.vjezbe.length} vježbi`}{" "}
            {jeOtvoren ? "▴" : "▾"}
          </span>
        </button>
        {jeOtvoren && otkljucan && (
          <div className="flex items-center gap-3 rounded-2xl border border-vatra/40 bg-vatra/10 px-3 py-2.5 text-sm">
            <Lokot otvoren className="h-6 w-6 shrink-0 text-vatra" />
            <span>
              <span className="block font-semibold">Ovaj trening upisuješ ti</span>
              <span className="block text-tekst-2">Dodirni vježbu i upiši odrađene serije.</span>
            </span>
          </div>
        )}
        {jeOtvoren &&
          poSkupinama(t).map(({ skupina, vjezbe }) =>
            vjezbe.length === 0 ? null : (
              <section key={skupina} className="flex flex-col gap-2">
                <p className="text-xs font-bold tracking-wide text-tekst-2 uppercase">{skupina}</p>
                {vjezbe.map((tv) => {
                  const upisane = serijeVjezbe(t, tv.vjezba_id);
                  const gotovo = vjezbaGotova(tv, upisane.length);
                  if (upisujem) {
                    return (
                      <button
                        key={tv.id}
                        type="button"
                        onClick={() => setUpis({ treningId: t.id, tv })}
                        className={`flex w-full items-center gap-3 rounded-2xl border bg-povrsina-2 p-3 text-left active:scale-[0.99] ${
                          gotovo ? "border-emerald-500/40" : "border-rub"
                        }`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block leading-snug font-semibold">{tv.vjezba?.naziv ?? "Vježba"}</span>
                          <span className="block text-sm text-tekst-2 tabular-nums">{opisCilja(tv)}</span>
                          <PrikazStalneNapomene tekst={napomene.get(tv.vjezba_id)} sitno />
                          {upisane.length > 0 && (
                            <span className="block truncate text-xs text-emerald-300 tabular-nums">{opisOdradjenih(upisane, false)}</span>
                          )}
                        </span>
                        <span
                          className={`shrink-0 rounded-xl px-2.5 py-1 text-sm font-semibold tabular-nums ${
                            gotovo ? "bg-emerald-500/20 text-emerald-300" : "bg-povrsina text-tekst-2"
                          }`}
                        >
                          {gotovo ? "✓" : `${upisane.length}/${tv.serije}`}
                        </span>
                      </button>
                    );
                  }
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
        {jeOtvoren && upisujem && (
          <Poruka tip={sveGotovo ? "uspjeh" : undefined}>
            {sveGotovo ? "Sve je upisano. 💪 Možeš ispraviti dok trener ne zaključa trening." : "Sve što upišeš odmah je spremljeno."}
          </Poruka>
        )}
        {jeOtvoren && t.zavrsen && t.samostalno && <Poruka tip="uspjeh">Trening je završen. 💪</Poruka>}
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
    // otvoren je otključan trening, inače (ovaj i sljedeći tjedan) današnji ili prvi sljedeći, dok klijent ne odabere drugi
    const prvi =
      vidljivi.find(jeOtkljucan) ?? (pon >= tekuciPon ? vidljivi.find((t) => t.datum >= danas) : undefined);
    const prikazan = otvoren ?? prvi?.id ?? null;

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

  const treningUpisa = upis ? stanje?.treninzi.find((t) => t.id === upis.treningId) : undefined;

  return (
    <>
      <div className="flex flex-col gap-2 pt-2">
        <h2 className="text-lg font-semibold">Treninzi</h2>
        <TjedanNavigacija pon={pon} tekuciPon={tekuciPon} najraniji={najraniji} onPromjena={promijeniTjedan} />
      </div>
      {sadrzaj}

      {upis && treningUpisa && jeOtkljucan(treningUpisa) && (
        <UpisSerija
          key={upis.tv.id}
          uvod={<VideoVjezbe url={upis.tv.vjezba?.youtube_url ?? null} naslov={upis.tv.vjezba?.naziv ?? "Video"} />}
          klijentId={klijentId}
          treningId={treningUpisa.id}
          tv={upis.tv}
          spremljene={serijeVjezbe(treningUpisa, upis.tv.vjezba_id)}
          kilaza={kilaze.get(upis.tv.vjezba_id) ?? null}
          polazno={podaci.get(upis.tv.vjezba_id) ?? null}
          stalnaNapomena={
            <>
              <PrikazStalneNapomene tekst={napomene.get(upis.tv.vjezba_id)} />
              {upis.tv.vjezba?.opis && <p className="text-sm whitespace-pre-line text-tekst-2">{upis.tv.vjezba.opis}</p>}
            </>
          }
          onPromjena={() => setVerzija((v) => v + 1)}
          onZatvori={() => {
            setUpis(null);
            osvjeziKilaze();
          }}
        />
      )}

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
