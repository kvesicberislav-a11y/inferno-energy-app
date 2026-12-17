"use client";

import { useEffect, useState, type ReactNode } from "react";
import { UpisSerija } from "@/components/raspored/UpisSerija";
import { useRaspored } from "@/components/raspored/useRaspored";
import { useSamoPregled } from "@/components/SamoPregled";
import { PrikazStalneNapomene } from "@/components/trening/StalnaNapomena";
import { TjedanNavigacija, useNajranijiTrening } from "@/components/trening/TjedanNavigacija";
import { PregledVjezbe } from "@/components/trening/TreninziUzivo";
import { useBazneIKilaze } from "@/components/trening/useBazneIKilaze";
import { useDanas } from "@/components/useDanas";
import { Gumb, Kartica, Poruka, Ucitavanje } from "@/components/ui";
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
import { opisCilja, opisOdradjenih, poSkupinama } from "@/lib/treninzi";

type Stanje = { kljuc: string; treninzi: TreningKalendara[]; greska: string | null };

/**
 * Online klijent: treninzi koje mu je trener složio u kalendaru, po tjednima (pon–ned).
 * Prvo ovaj tjedan, strelicama unatrag do prvog treninga i tjedan unaprijed.
 * Klijent sam upisuje odrađene serije (i ako je trenirao neki drugi dan u tjednu);
 * u sljedećem tjednu plan je samo za pregled.
 */
export function TreninziOnline({ klijentId }: { klijentId: string }) {
  const danas = useDanas();
  const tekuciPon = ponedjeljak(danas);
  // null = ovaj tjedan (prati današnji dan i nakon ponoći)
  const [odabraniPon, setOdabraniPon] = useState<string | null>(null);
  const pon = odabraniPon ?? tekuciPon;
  const ned = dodajDane(pon, 6);
  const buduci = pon > tekuciPon;
  // trener gleda kao klijent: plan i upisano samo za pregled
  const samoPregled = useSamoPregled();
  const bezUpisa = buduci || samoPregled;
  const kljuc = `${klijentId}|${pon}`;
  const [stanje, setStanje] = useState<Stanje | null>(null);
  const [verzija, setVerzija] = useState(0);
  const [otvoren, setOtvoren] = useState<string | null>(null);
  const [upis, setUpis] = useState<{ treningId: string; tv: TreningVjezba } | null>(null);
  const [pregled, setPregled] = useState<{ t: TreningKalendara; tv: TreningVjezba } | null>(null);
  const [radi, setRadi] = useState(false);
  const [greska, setGreska] = useState<string | null>(null);
  const najraniji = useNajranijiTrening(klijentId);
  // dani treninga odabranog tjedna (trener ih dodaje u Rasporedu)
  const { raspored } = useRaspored(klijentId, pon, ned);
  const { podaci, kilaze, osvjezi: osvjeziKilaze } = useBazneIKilaze(klijentId);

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
          treninzi: (data ?? []).map(uTreningKalendara),
          greska: error ? prevediGresku(error.message) : null,
        });
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId, pon, ned, kljuc, verzija]);

  function promijeniTjedan(novi: string) {
    setOdabraniPon(novi === tekuciPon ? null : novi);
    setOtvoren(null);
    setUpis(null);
    setGreska(null);
  }

  async function zavrsi(t: TreningKalendara, zavrsen: boolean) {
    setGreska(null);
    setRadi(true);
    const { error } = await supabase().rpc("zavrsi_online_trening", { p_trening: t.id, p_zavrsen: zavrsen });
    setRadi(false);
    if (error) return setGreska(prevediGresku(error.message));
    setVerzija((v) => v + 1);
  }

  const naslov = (
    <div className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Treninzi</h2>
      <TjedanNavigacija pon={pon} tekuciPon={tekuciPon} najraniji={najraniji} onPromjena={promijeniTjedan} />
      <p className="text-center text-sm text-tekst-2">
        {samoPregled
          ? "Samo pregled – dodirni vježbu za plan i upisano"
          : buduci
            ? "Plan za pregled – serije upisuješ kad dođe taj tjedan"
            : "Dodirni vježbu i upiši odrađene serije"}
      </p>
    </div>
  );

  const ucitano = stanje?.kljuc === kljuc && raspored ? stanje : null;
  const upisano = (t: TreningKalendara | undefined) => t?.serije.filter((s) => s.plan_vjezba_id === null).length ?? 0;
  const imaPlan = (t: TreningKalendara | undefined) => Boolean(t && t.vjezbe.length > 0);

  let sadrzaj: ReactNode;
  if (!ucitano || !raspored) {
    sadrzaj = <Ucitavanje />;
  } else if (ucitano.greska) {
    sadrzaj = <Poruka tip="greska">{ucitano.greska}</Poruka>;
  } else {
    const poDanu = new Map(ucitano.treninzi.map((t) => [t.datum, t]));
    // dani s treningom (nije otkazan), a upisani trening ostaje vidljiv i ako je dan u međuvremenu promijenjen
    const dani = [
      ...new Set([
        ...raspored.termini.filter((x) => !x.otkazan).map((x) => x.datum),
        ...ucitano.treninzi.filter((t) => upisano(t) > 0 || t.zavrsen).map((t) => t.datum),
      ]),
    ].sort();

    // u ovom tjednu otvoren je današnji trening, inače prvi sljedeći s planom koji nije završen (dok klijent ne odabere drugi)
    const zadani =
      pon !== tekuciPon
        ? null
        : ((imaPlan(poDanu.get(danas)) ? danas : null) ??
          dani.find((d) => d >= danas && imaPlan(poDanu.get(d)) && !poDanu.get(d)!.zavrsen) ??
          dani.find((d) => imaPlan(poDanu.get(d)) && !poDanu.get(d)!.zavrsen) ??
          null);
    const prikazan = otvoren ?? zadani;

    const kartica = (datum: string) => {
      const t = poDanu.get(datum);
      const jeOtvoren = datum === prikazan;
      const n = upisano(t);
      const prosao = datum < danas;
      return (
        <Kartica key={datum} className={`flex flex-col gap-3 p-4 ${datum === danas ? "border-vatra/50" : ""}`}>
          <button
            type="button"
            onClick={() => setOtvoren(jeOtvoren ? "" : datum)}
            className="flex items-start justify-between gap-3 text-left"
          >
            <span className="min-w-0">
              <span className={`block text-sm ${datum === danas ? "font-semibold text-vatra" : "text-tekst-2"}`}>
                {datum === danas ? "Danas · " : ""}
                {opisDana(datum)}
              </span>
              <span className="block text-lg font-bold">
                {imaPlan(t) ? nazivTreninga(t!) : prosao ? "Trening nije bio složen" : "Trening još nije složen"}
              </span>
            </span>
            <span className="shrink-0 pt-1 text-sm text-tekst-2">
              {t?.zavrsen ? "✓ odrađen" : n ? `u tijeku · ${n} ${n === 1 ? "serija" : n < 5 ? "serije" : "serija"}` : imaPlan(t) ? `${t!.vjezbe.length} vježbi` : ""}{" "}
              {jeOtvoren ? "▴" : "▾"}
            </span>
          </button>
          {jeOtvoren && !imaPlan(t) && (
            <p className="text-tekst-2">
              {prosao ? "Za ovaj dan nije bilo složenih vježbi." : "Trener ti još nije složio vježbe za ovaj dan."}
            </p>
          )}
          {jeOtvoren && t && imaPlan(t) && (
            <>
              {poSkupinama(t).map(({ skupina, vjezbe }) =>
                vjezbe.length === 0 ? null : (
                  <section key={skupina} className="flex flex-col gap-2">
                    <p className="text-xs font-bold tracking-wide text-tekst-2 uppercase">{skupina}</p>
                    {vjezbe.map((tv) => {
                      const upisane = serijeVjezbe(t, tv.vjezba_id);
                      const gotovo = vjezbaGotova(tv, upisane.length);
                      return (
                        <button
                          key={tv.id}
                          type="button"
                          onClick={() => (bezUpisa ? setPregled({ t, tv }) : setUpis({ treningId: t.id, tv }))}
                          className={`flex w-full items-center gap-3 rounded-2xl border bg-povrsina-2 p-3 text-left active:scale-[0.99] ${
                            gotovo ? "border-emerald-500/40" : "border-rub"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 block leading-snug font-semibold">{tv.vjezba?.naziv ?? "Vježba"}</span>
                            <span className="block text-sm text-tekst-2 tabular-nums">{opisCilja(tv)}</span>
                            <PrikazStalneNapomene tekst={podaci.get(tv.vjezba_id)?.napomena} sitno />
                            {upisane.length > 0 && (
                              <span className="block truncate text-xs text-emerald-300 tabular-nums">
                                {opisOdradjenih(upisane, false)}
                              </span>
                            )}
                          </span>
                          <span
                            className={`shrink-0 rounded-xl px-2.5 py-1 text-sm font-semibold tabular-nums ${
                              gotovo ? "bg-emerald-500/20 text-emerald-300" : "bg-povrsina text-tekst-2"
                            }`}
                          >
                            {gotovo
                              ? upisane.length < tv.serije
                                ? `✓ ${upisane.length}/${tv.serije}`
                                : "✓"
                              : `${upisane.length}/${tv.serije}`}
                          </span>
                        </button>
                      );
                    })}
                  </section>
                ),
              )}
              {bezUpisa ? (
                t.zavrsen && samoPregled ? <Poruka tip="uspjeh">Trening je završen. 💪</Poruka> : null
              ) : t.zavrsen ? (
                <div className="flex flex-col gap-2">
                  <Poruka tip="uspjeh">Trening je završen. 💪</Poruka>
                  <button
                    type="button"
                    onClick={() => zavrsi(t, false)}
                    disabled={radi}
                    className="self-center text-sm text-tekst-2 underline"
                  >
                    Ipak nije završen
                  </button>
                </div>
              ) : (
                <Gumb onClick={() => zavrsi(t, true)} disabled={radi || n === 0}>
                  {n === 0 ? "Upiši serije (dodirni vježbu)" : "Završi trening"}
                </Gumb>
              )}
            </>
          )}
        </Kartica>
      );
    };

    if (dani.length === 0) {
      sadrzaj =
        pon === tekuciPon ? (
          <Kartica>
            <p className="text-lg font-semibold">Ovaj tjedan još nema treninga.</p>
            <p className="mt-1 text-tekst-2">Kad ti trener doda trening, ovdje ćeš vidjeti vježbe i upisivati serije.</p>
          </Kartica>
        ) : (
          <Poruka>{buduci ? "Sljedeći tjedan još nema treninga." : "Taj tjedan nije bilo treninga."}</Poruka>
        );
    } else {
      sadrzaj = (
        <>
          <div className="flex flex-col gap-3">{dani.map(kartica)}</div>
          {pon === tekuciPon && !samoPregled && (
            <p className="text-center text-xs text-tekst-2">
              Treniraš neki drugi dan? Slobodno upiši serije u bilo koji trening ovog tjedna.
            </p>
          )}
        </>
      );
    }
  }

  const treningUpisa = upis ? ucitano?.treninzi.find((t) => t.id === upis.treningId) : undefined;

  return (
    <>
      {naslov}
      {greska && <Poruka tip="greska">{greska}</Poruka>}
      {sadrzaj}

      {upis && treningUpisa && (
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
              <PrikazStalneNapomene tekst={podaci.get(upis.tv.vjezba_id)?.napomena} />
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

      {pregled && (
        <PregledVjezbe
          t={pregled.t}
          tv={pregled.tv}
          stalnaNapomena={podaci.get(pregled.tv.vjezba_id)?.napomena}
          onZatvori={() => setPregled(null)}
        />
      )}
    </>
  );
}
