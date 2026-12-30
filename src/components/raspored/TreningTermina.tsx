"use client";

import { useEffect, useState } from "react";
import { DodajVjezbe } from "@/app/trener/plan/DodajVjezbe";
import { PlanVjezbaForma, type PodaciPlanVjezbe } from "@/app/trener/plan/PlanVjezbaForma";
import { SkupineForma } from "@/app/trener/plan/SkupineForma";
import { Lokot } from "@/components/Lokot";
import { Ploca } from "@/components/Ploca";
import { StalnaNapomena } from "@/components/trening/StalnaNapomena";
import { kratkoMaxIliPolazno, useBazneIKilaze } from "@/components/trening/useBazneIKilaze";
import { Gumb, Poruka, Ucitavanje } from "@/components/ui";
import { danMjesec, danasZagreb, dodajDane, ponedjeljak } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import {
  SELECT_TRENINGA,
  SELECT_VJEZBI_TJEDNA,
  nazivTreninga,
  serijeVjezbe,
  uTreningKalendara,
  vjezbaGotova,
  vjezbeUTjednu,
  type TreningKalendara,
  type TreningVjezba,
} from "@/lib/kalendar";
import { bezSata, jeOnline, opisTermina, type Termin } from "@/lib/raspored";
import { supabase } from "@/lib/supabase/client";
import { opisCilja, opisOdradjenih, poSkupinama, sazmiSerije, type Vjezba } from "@/lib/treninzi";
import { PitanjeLokota } from "./PitanjeLokota";
import { KopirajTrening } from "./KopirajTrening";
import { UpisSerija } from "./UpisSerija";

type Stanje = { kljuc: string; trening: TreningKalendara | null; greska: string | null };

/**
 * Trening jednog termina (klijent uživo, jedan datum).
 * „Plan”: mišićne skupine → vježbe s najboljim rezultatom klijenta → serije × ponavljanja × kg.
 * „Trening”: trener upisuje što je klijent stvarno odradio.
 * Online trening (dan bez sata): plan isto, a „Ostvareno” pokazuje što je klijent sam upisao uz plan.
 * Lokot (klijent uživo): zaključan trening upisuje trener, otključan klijent sam. Trener ga na kraju zaključa.
 */
export function TreningTermina({
  termin,
  ime,
  lokot = false,
  onPromjena,
  onTermin,
  onOsoba,
  onMakni,
  onZatvori,
}: {
  termin: Termin;
  ime: string;
  /** klijent uživo s računom: trening mu se može otključati */
  lokot?: boolean;
  /** nešto je promijenjeno – kalendar osvježi oznake */
  onPromjena: () => void;
  /** otvori radnje termina (pomakni / obriši) */
  onTermin: () => void;
  /** dodaj još jednog klijenta u isti termin (isti dan, vrijeme i trajanje) */
  onOsoba: () => void;
  /** klijent radi sam: makni ga iz satnice (trening ostaje taj dan, bez sata) */
  onMakni: () => void;
  onZatvori: () => void;
}) {
  const klijentId = termin.klijentId;
  const datum = termin.datum;
  const online = jeOnline(termin);
  const kljuc = `${klijentId}|${datum}`;
  const [stanje, setStanje] = useState<Stanje | null>(null);
  const [verzija, setVerzija] = useState(0);
  const { bazne, podaci, kilaze, osvjezi: osvjeziKilaze } = useBazneIKilaze(klijentId);
  // dok trener ne odabere: današnji trening otvara upis; kad upisuje klijent, „Ostvareno” čim nešto upiše
  const [odabraniNacin, setNacin] = useState<"plan" | "trening" | null>(null);
  const [skupineOtvorene, setSkupineOtvorene] = useState(false);
  const [dodavanje, setDodavanje] = useState<string | null>(null);
  const [forma, setForma] = useState<TreningVjezba | null>(null);
  const [upis, setUpis] = useState<TreningVjezba | null>(null);
  const [greska, setGreska] = useState<string | null>(null);
  const [obavijest, setObavijest] = useState<string | null>(null);
  const [radi, setRadi] = useState(false);
  const [kopiranje, setKopiranje] = useState(false);

  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("treninzi")
      .select(SELECT_TRENINGA)
      .eq("klijent_id", klijentId)
      .eq("datum", datum)
      .eq("iz_kalendara", true)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!aktivno) return;
        setStanje({
          kljuc,
          trening: data ? uTreningKalendara(data) : null,
          greska: error ? prevediGresku(error.message) : null,
        });
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId, datum, kljuc, verzija]);

  // vježbe s drugih treninga istog tjedna (pon–ned), da se pri slaganju plana vidi što je već rađeno
  const [tjedan, setTjedan] = useState<{ kljuc: string; vjezbe: Map<string, string> } | null>(null);
  useEffect(() => {
    let aktivno = true;
    const pon = ponedjeljak(datum);
    supabase()
      .from("treninzi")
      .select(SELECT_VJEZBI_TJEDNA)
      .eq("klijent_id", klijentId)
      .eq("nije_dosao", false)
      .gte("datum", pon)
      .lte("datum", dodajDane(pon, 6))
      .neq("datum", datum)
      .then(({ data }) => {
        if (aktivno && data) setTjedan({ kljuc, vjezbe: vjezbeUTjednu(data) });
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId, datum, kljuc]);

  const sb = supabase();
  const trening = stanje?.kljuc === kljuc ? stanje.trening : null;

  function osvjezi() {
    setVerzija((v) => v + 1);
    onPromjena();
  }

  async function izvrsi(radnja: PromiseLike<{ error: { message: string } | null }>) {
    setGreska(null);
    setRadi(true);
    const { error } = await radnja;
    setRadi(false);
    if (error) {
      const g = prevediGresku(error.message);
      setGreska(g);
      return g;
    }
    osvjezi();
    return null;
  }

  /** Trening za ovaj datum (napravi ga ako ga još nema). */
  async function osigurajTrening(skupine: string[]): Promise<string> {
    if (trening) return trening.id;
    const { data, error } = await sb
      .from("treninzi")
      .insert({ klijent_id: klijentId, datum, naziv: nazivTreninga({ skupine }).slice(0, 60), skupine, iz_kalendara: true })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Trening nije spremljen.");
    return String(data.id);
  }

  async function spremiSkupine(skupine: string[]) {
    setGreska(null);
    try {
      if (trening) {
        const g = await izvrsi(
          sb.from("treninzi").update({ skupine, naziv: nazivTreninga({ skupine }).slice(0, 60) }).eq("id", trening.id),
        );
        if (g) return g;
      } else {
        await osigurajTrening(skupine);
        osvjezi();
      }
      setSkupineOtvorene(false);
      return null;
    } catch (e) {
      return prevediGresku(e instanceof Error ? e.message : null);
    }
  }

  async function dodajVjezbe(vjezbe: Vjezba[]) {
    try {
      const id = await osigurajTrening(trening?.skupine ?? (dodavanje ? [dodavanje] : []));
      const pocetak = (trening?.vjezbe ?? []).reduce((m, v) => Math.max(m, v.redoslijed), -1) + 1;
      const redovi = vjezbe.map((v, i) => {
        // prijedlog = serije upisane na njegovoj baznoj vježbi, a ako ih nema njegov najbolji rezultat
        const k = kilaze.get(v.id);
        const b = podaci.get(v.id);
        if (b?.serije_plan?.length) {
          return { trening_id: id, vjezba_id: v.id, redoslijed: pocetak + i, ...sazmiSerije(b.serije_plan) };
        }
        const serije = k?.maxSerija && k.maxSerija > 0 ? Math.min(20, k.maxSerija) : 3;
        const ponavljanja = String(k?.maxPonavljanja && k.maxPonavljanja > 0 ? k.maxPonavljanja : 10);
        const kg = k?.maxKg ?? null;
        // najbolji rezultat u sekundama (npr. plank) → i plan je u sekundama
        const plan = k?.maxSekunde
          ? sazmiSerije(Array.from({ length: serije }, () => ({ ponavljanja, kg, sekunde: true as const })))
          : { serije, ponavljanja, kg };
        return { trening_id: id, vjezba_id: v.id, redoslijed: pocetak + i, ...plan };
      });
      const { error } = await sb.from("trening_vjezbe").insert(redovi);
      if (error) return prevediGresku(error.message);
      const nove = vjezbe.filter((v) => !bazne.has(v.id));
      if (nove.length) {
        await sb
          .from("bazne_vjezbe")
          .upsert(nove.map((v) => ({ klijent_id: klijentId, vjezba_id: v.id })), { ignoreDuplicates: true });
        osvjeziKilaze();
      }
      setDodavanje(null);
      osvjezi();
      return null;
    } catch (e) {
      return prevediGresku(e instanceof Error ? e.message : null);
    }
  }

  async function spremiVjezbu(tv: TreningVjezba, p: PodaciPlanVjezbe) {
    const g = await izvrsi(sb.from("trening_vjezbe").update(p).eq("id", tv.id));
    if (!g) setForma(null);
    return g;
  }

  async function ukloniVjezbu(tv: TreningVjezba) {
    const g = await izvrsi(sb.from("trening_vjezbe").delete().eq("id", tv.id));
    if (!g) setForma(null);
    return g;
  }

  /** Pomak vježbe gore/dolje unutar njene skupine. */
  function pomak(tv: TreningVjezba, smjer: -1 | 1): (() => void) | null {
    if (!trening) return null;
    const skupine = poSkupinama(trening);
    const s = skupine.find((x) => x.vjezbe.some((v) => v.id === tv.id));
    if (!s) return null;
    const i = s.vjezbe.findIndex((v) => v.id === tv.id);
    const j = i + smjer;
    if (j < 0 || j >= s.vjezbe.length) return null;
    return async () => {
      [s.vjezbe[i], s.vjezbe[j]] = [s.vjezbe[j], s.vjezbe[i]];
      const redom = skupine.flatMap((x) => x.vjezbe);
      setRadi(true);
      const rez = await Promise.all(
        redom
          .map((v, k) => ({ v, k }))
          .filter(({ v, k }) => v.redoslijed !== k)
          .map(({ v, k }) => sb.from("trening_vjezbe").update({ redoslijed: k }).eq("id", v.id)),
      );
      setRadi(false);
      const prva = rez.find((r) => r.error);
      if (prva?.error) setGreska(prevediGresku(prva.error.message));
      setForma(null);
      osvjezi();
    };
  }

  /** Klijent nije došao (ili ipak jest). Plan ostaje; trening bez plana se pri poništavanju briše. */
  async function oznaciNijeDosao(da: boolean) {
    if (trening) {
      const prazan = !trening.skupine.length && !trening.vjezbe.length;
      await izvrsi(
        !da && prazan
          ? sb.from("treninzi").delete().eq("id", trening.id)
          : sb.from("treninzi").update({ nije_dosao: da }).eq("id", trening.id),
      );
    } else if (da) {
      await izvrsi(
        sb.from("treninzi").insert({ klijent_id: klijentId, datum, naziv: "", skupine: [], iz_kalendara: true, nije_dosao: true }),
      );
    }
  }

  async function zavrsi(zavrsen: boolean) {
    if (!trening) return;
    await izvrsi(
      sb.from("treninzi").update({ zavrsen, zavrseno_at: zavrsen ? new Date().toISOString() : null }).eq("id", trening.id),
    );
  }

  const [pitanjeLokota, setPitanjeLokota] = useState(false);

  /** U bazi: zaključavanje s upisanim serijama = trening je odrađen; bez upisa se samo vraća treneru. */
  async function promijeniLokot(otkljucaj: boolean) {
    if (!trening) return null;
    return izvrsi(sb.rpc("postavi_lokot", { p_trening: trening.id, p_otkljucan: otkljucaj }));
  }

  const samostalno = Boolean(trening?.samostalno);
  const otkljucan = samostalno && !trening?.zavrsen;
  const klijentUpisuje = online || samostalno;
  const mozeOtkljucati = Boolean(trening?.vjezbe.length);
  const imaPlan = Boolean(trening && (trening.skupine.length || trening.vjezbe.length));
  const upisanih = trening?.serije.filter((s) => s.plan_vjezba_id === null).length ?? 0;
  const nacin =
    odabraniNacin ??
    (klijentUpisuje && upisanih > 0 ? "trening" : online ? "plan" : datum === danasZagreb() ? "trening" : "plan");
  const imeKratko = ime.split(" ")[0];

  return (
    <Ploca naslov={ime} onZatvori={onZatvori}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={`font-semibold ${termin.otkazan ? "text-tekst-2 line-through" : ""}`}>{opisTermina(termin)}</p>
            <p className="text-sm text-tekst-2">
              {online
                ? "Online · serije upisuje klijent"
                : bezSata(termin)
                  ? `Bez sata (bio u ${termin.vrijemePrije})`
                  : `${termin.trajanje} min`}
              {termin.otkazan ? " · otkazan" : ""}
              {trening?.skupine.length ? ` · ${nazivTreninga(trening)}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {!bezSata(termin) && (
              <Gumb varijanta="sporedni" malen onClick={onOsoba}>
                + Osoba
              </Gumb>
            )}
            <Gumb varijanta="sporedni" malen onClick={onTermin}>
              Termin ›
            </Gumb>
          </div>
        </div>

        {(lokot || samostalno) && stanje?.kljuc === kljuc && !trening?.nijeDosao && (samostalno || !trening?.zavrsen) && (
          <div
            className={`flex items-center gap-3 rounded-2xl border p-3 transition ${
              otkljucan ? "border-vatra/60 bg-vatra/10" : "border-rub bg-povrsina-2"
            }`}
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                otkljucan ? "bg-linear-to-br from-vatra to-vatra-2 text-white" : "bg-povrsina text-tekst-2"
              }`}
            >
              <Lokot otvoren={otkljucan} className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block font-semibold">{otkljucan ? "Otključano" : "Zaključano"}</span>
              <span className="block text-sm text-tekst-2">
                {otkljucan
                  ? `Upisuje ${imeKratko}`
                  : samostalno
                    ? `Upis: ${imeKratko}`
                    : mozeOtkljucati
                      ? "Upisuje trener"
                      : "Prvo složi plan"}
              </span>
            </span>
            <Gumb
              varijanta="sporedni"
              malen
              // prvo otključavanje termina u satnici: ostaje li klijent u terminu ili se termin oslobađa
              onClick={() => (samostalno || bezSata(termin) ? promijeniLokot(!otkljucan) : setPitanjeLokota(true))}
              disabled={radi || !mozeOtkljucati}
            >
              {otkljucan ? "Zaključaj" : "Otključaj"}
            </Gumb>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-rub bg-povrsina-2 p-1" role="group" aria-label="Način">
          {(
            [
              ["plan", "Plan"],
              ["trening", klijentUpisuje ? `Ostvareno${upisanih ? ` (${upisanih})` : ""}` : "Trening (upis)"],
            ] as const
          ).map(([k, o]) => (
            <button
              key={k}
              type="button"
              onClick={() => setNacin(k)}
              aria-pressed={nacin === k}
              className={`h-10 rounded-xl text-sm font-semibold transition ${nacin === k ? "bg-vatra text-white" : "text-tekst-2"}`}
            >
              {o}
            </button>
          ))}
        </div>

        {(stanje?.greska || greska) && <Poruka tip="greska">{stanje?.greska ?? greska}</Poruka>}
        {obavijest && <Poruka tip="uspjeh">{obavijest}</Poruka>}

        {trening?.nijeDosao && (
          <div className="flex flex-col gap-2 rounded-2xl border border-zinc-600 bg-zinc-700/40 p-4">
            <p className="font-semibold">
              ✗{" "}
              {samostalno
                ? `Trening nije odrađen (${imeKratko}).`
                : `${imeKratko} ${online ? "nije odradio ovaj trening." : "nije došao na ovaj trening."}`}
            </p>
            <p className="text-sm text-tekst-2">
              Ne ulazi u statistiku.{imaPlan ? " Plan je spremljen – na sljedećem treningu ga kopiraj s „Kopiraj plan”." : ""}
            </p>
            <button
              type="button"
              onClick={() => oznaciNijeDosao(false)}
              disabled={radi}
              className="self-start text-sm text-tekst-2 underline"
            >
              {samostalno ? "Ipak je odrađen" : online ? "Ipak je odradio" : "Ipak je došao"}
            </button>
          </div>
        )}

        {stanje?.kljuc !== kljuc ? (
          <Ucitavanje />
        ) : trening?.nijeDosao && nacin === "trening" && !online ? null : !imaPlan ? (
          <div className="flex flex-col gap-3">
            <p className="text-tekst-2">
              {nacin === "plan" ? "Još nema plana za ovaj trening." : "Nema plana. Prebaci na „Plan” i dodaj vježbe."}
            </p>
            {nacin === "plan" && (
              <>
                <Gumb onClick={() => setSkupineOtvorene(true)} disabled={radi}>
                  + Mišićne skupine
                </Gumb>
                <Gumb varijanta="sporedni" onClick={() => setKopiranje(true)} disabled={radi}>
                  Kopiraj plan s drugog treninga
                </Gumb>
              </>
            )}
          </div>
        ) : (
          <>
            {poSkupinama(trening!).map(({ skupina, vjezbe }) => (
              <section key={skupina} className="flex flex-col gap-2">
                <p className="text-xs font-bold tracking-wide text-tekst-2 uppercase">{skupina}</p>
                {vjezbe.map((tv) => {
                  const upisane = serijeVjezbe(trening!, tv.vjezba_id);
                  const gotovo = vjezbaGotova(tv, upisane.length);
                  const max = kratkoMaxIliPolazno(kilaze.get(tv.vjezba_id), podaci.get(tv.vjezba_id));
                  const stalna = podaci.get(tv.vjezba_id)?.napomena;
                  return (
                    <button
                      key={tv.id}
                      type="button"
                      onClick={() => (nacin === "plan" ? setForma(tv) : setUpis(tv))}
                      className={`flex w-full items-center gap-3 rounded-2xl border bg-povrsina-2 p-3 text-left active:scale-[0.99] ${
                        nacin === "trening" && gotovo ? "border-emerald-500/40" : "border-rub"
                      }`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block leading-snug font-semibold">{tv.vjezba?.naziv ?? "Vježba"}</span>
                        <span className="block text-sm text-tekst-2 tabular-nums">{opisCilja(tv)}</span>
                        {stalna && <span className="block truncate text-xs text-amber-200">📌 {stalna}</span>}
                        {nacin === "plan"
                          ? max && <span className="block truncate text-xs text-tekst-2">{max}</span>
                          : upisane.length > 0 && (
                              <span className="block truncate text-xs text-emerald-300 tabular-nums">
                                {opisOdradjenih(upisane, false)}
                              </span>
                            )}
                      </span>
                      {nacin === "trening" ? (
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
                      ) : (
                        <span className="shrink-0 text-xl text-tekst-2" aria-hidden="true">
                          ›
                        </span>
                      )}
                    </button>
                  );
                })}
                {nacin === "plan" && (
                  <button
                    type="button"
                    disabled={radi}
                    onClick={() => setDodavanje(skupina)}
                    className="flex h-11 items-center justify-center rounded-2xl border border-dashed border-rub text-sm font-semibold text-vatra active:scale-[0.99] disabled:opacity-50"
                  >
                    + {skupina}
                  </button>
                )}
              </section>
            ))}

            {nacin === "plan" ? (
              <div className="grid grid-cols-2 gap-2">
                <Gumb varijanta="sporedni" malen onClick={() => setSkupineOtvorene(true)} disabled={radi}>
                  Skupine
                </Gumb>
                <Gumb varijanta="sporedni" malen onClick={() => setKopiranje(true)} disabled={radi}>
                  Kopiraj plan
                </Gumb>
              </div>
            ) : trening!.zavrsen ? (
              <div className="flex flex-col gap-2">
                <Poruka tip="uspjeh">
                  {samostalno
                    ? `Trening je odrađen. Upis: ${imeKratko} 💪`
                    : online
                      ? `${imeKratko} je završio trening. 💪`
                      : "Trening je završen. 💪"}
                </Poruka>
                {!samostalno && (
                  <button type="button" onClick={() => zavrsi(false)} className="self-center text-sm text-tekst-2 underline">
                    Ipak nije završen
                  </button>
                )}
              </div>
            ) : klijentUpisuje && upisanih === 0 ? (
              <Poruka>{imeKratko} još nema upisanih serija. Kad ih upiše, ovdje vidiš plan i ostvareno.</Poruka>
            ) : otkljucan ? null : (
              <Gumb onClick={() => zavrsi(true)} disabled={radi || upisanih === 0}>
                {upisanih === 0 ? "Upiši serije (dodirni vježbu)" : "Završi trening"}
              </Gumb>
            )}
          </>
        )}

        {stanje?.kljuc === kljuc && !trening?.nijeDosao && !trening?.zavrsen && upisanih === 0 && (
          <Gumb varijanta="sporedni" malen onClick={() => oznaciNijeDosao(true)} disabled={radi}>
            {samostalno ? "✗ Nije odrađen" : online ? "✗ Nije odradio" : "✗ Nije došao"}
          </Gumb>
        )}
      </div>

      {pitanjeLokota && (
        <PitanjeLokota
          termin={termin}
          ime={imeKratko}
          onOstavi={async () => {
            setPitanjeLokota(false);
            await promijeniLokot(true);
          }}
          onMakni={async () => {
            setPitanjeLokota(false);
            if (!(await promijeniLokot(true))) onMakni();
          }}
          onOdustani={() => setPitanjeLokota(false)}
        />
      )}
      {skupineOtvorene && (
        <SkupineForma
          naslov={`${ime.split(" ")[0]} · ${danMjesec(datum)}`}
          pocetne={trening?.skupine ?? []}
          onSpremi={spremiSkupine}
          onZatvori={() => setSkupineOtvorene(false)}
        />
      )}
      {dodavanje && (
        <DodajVjezbe
          skupina={dodavanje}
          klijentId={klijentId}
          bazne={bazne}
          kilaze={kilaze}
          polazno={podaci}
          vecUDanu={trening?.vjezbe.map((v) => v.vjezba_id) ?? []}
          uTjednu={tjedan?.kljuc === kljuc ? tjedan.vjezbe : undefined}
          onDodaj={dodajVjezbe}
          onZatvori={() => setDodavanje(null)}
        />
      )}
      {forma?.vjezba && (
        <PlanVjezbaForma
          mjesto="trening"
          vjezba={forma.vjezba}
          pocetno={forma}
          kilaza={kilaze.get(forma.vjezba_id) ?? null}
          polazno={podaci.get(forma.vjezba_id) ?? null}
          stalnaNapomena={
            <StalnaNapomena
              key={forma.vjezba_id}
              klijentId={klijentId}
              vjezbaId={forma.vjezba_id}
              tekst={podaci.get(forma.vjezba_id)?.napomena ?? ""}
              ime={ime}
              onPromjena={osvjeziKilaze}
            />
          }
          onZatvori={() => setForma(null)}
          onSpremi={(p) => spremiVjezbu(forma, p)}
          onUkloni={() => ukloniVjezbu(forma)}
          onPomakni={{ gore: pomak(forma, -1), dolje: pomak(forma, 1) }}
        />
      )}
      {kopiranje && (
        <KopirajTrening
          klijentId={klijentId}
          datum={datum}
          zamijeni={Boolean(trening?.vjezbe.length)}
          onKopirano={(poruka) => {
            setKopiranje(false);
            setObavijest(poruka);
            osvjezi();
          }}
          onZatvori={() => setKopiranje(false)}
        />
      )}
      {upis && trening && (
        <UpisSerija
          klijentId={klijentId}
          treningId={trening.id}
          tv={upis}
          spremljene={serijeVjezbe(trening, upis.vjezba_id)}
          kilaza={kilaze.get(upis.vjezba_id) ?? null}
          polazno={podaci.get(upis.vjezba_id) ?? null}
          stalnaNapomena={
            <StalnaNapomena
              key={upis.vjezba_id}
              klijentId={klijentId}
              vjezbaId={upis.vjezba_id}
              tekst={podaci.get(upis.vjezba_id)?.napomena ?? ""}
              ime={ime}
              onPromjena={osvjeziKilaze}
            />
          }
          onPromjena={osvjezi}
          onZatvori={() => {
            setUpis(null);
            osvjeziKilaze();
          }}
        />
      )}
    </Ploca>
  );
}
