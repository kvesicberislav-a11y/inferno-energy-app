"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { LinkZaSlanje } from "@/components/LinkZaSlanje";
import { LinkZaInstalaciju } from "./LinkZaInstalaciju";
import { PodsjetniciKlijenata } from "./PodsjetniciKlijenata";
import { Cip, Gumb, Kartica, Polje, Poruka, Ucitavanje } from "@/components/ui";
import { aktivnost, type Aktivnost } from "@/lib/aktivnost";
import { danMjesec, formatDatum } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import { formatKcal } from "@/lib/makroi";
import { supabase } from "@/lib/supabase/client";
import { format1 } from "@/lib/tijelo";
import type { Pozivnica } from "@/lib/tipovi";
import { adresaZaKlijente } from "@/lib/adresa";

function linkPozivnice(kod: string) {
  return `${adresaZaKlijente()}/pozivnica?kod=${kod}`;
}

function porukaPozivnice(ime: string, link: string) {
  return `Bok ${ime.split(" ")[0]}! Ovo je tvoj link za registraciju u INFERNO ENERGY aplikaciju:\n${link}`;
}

export type PregledKlijenta = {
  id: string;
  ime: string;
  email: string;
  kreirano: string;
  nacin: "uzivo" | "online";
  zadnjaAktivnost: string | null;
  zadnjaTezina: number | null;
  datumTezine: string | null;
  plan: string | null;
  kcalDanas: number | null;
  kcalCilj: number | null;
  aktivnost: Aktivnost;
  /** false = u arhivi */
  aktivan: boolean;
  arhivirano: string | null;
  /** false = još nema račun (čeka registraciju preko pozivnice) */
  registriran: boolean;
};

type Podaci = {
  klijenti: PregledKlijenta[] | null;
  pozivnice: Pozivnica[] | null;
  greska: string | null;
};

async function dohvatiPodatke(): Promise<Podaci> {
  const sb = supabase();
  const [k, p, bezRacuna] = await Promise.all([
    sb.rpc("pregled_klijenata"),
    sb
      .from("pozivnice")
      .select("*")
      .is("iskoristena_at", null)
      .gt("vrijedi_do", new Date().toISOString())
      .order("kreirano", { ascending: false }),
    sb.from("profili").select("id").eq("registriran", false),
  ]);
  const neregistrirani = new Set(((bezRacuna.data as { id: string }[] | null) ?? []).map((r) => r.id));
  if (k.error || p.error) {
    return { klijenti: null, pozivnice: null, greska: prevediGresku((k.error ?? p.error)?.message) };
  }
  type Red = Record<string, unknown>;
  const klijenti = ((k.data as Red[] | null) ?? []).map((r) => {
    const zadnja = r.zadnja_aktivnost ? String(r.zadnja_aktivnost) : null;
    const kreirano = String(r.kreirano);
    return {
      id: String(r.id),
      ime: String(r.ime ?? ""),
      email: String(r.email ?? ""),
      kreirano,
      nacin: r.nacin === "online" ? ("online" as const) : ("uzivo" as const),
      zadnjaAktivnost: zadnja,
      zadnjaTezina: r.zadnja_tezina == null ? null : Number(r.zadnja_tezina),
      datumTezine: r.datum_tezine ? String(r.datum_tezine) : null,
      plan: r.plan ? String(r.plan) : null,
      kcalDanas: r.kcal_danas == null ? null : Number(r.kcal_danas),
      kcalCilj: r.kcal_cilj == null ? null : Number(r.kcal_cilj),
      aktivnost: neregistrirani.has(String(r.id))
        ? { danaBez: 0, nikad: true, upozorenje: false, opis: "Čeka registraciju (nema račun)" }
        : aktivnost(zadnja, kreirano),
      registriran: !neregistrirani.has(String(r.id)),
      aktivan: r.aktivan !== false,
      arhivirano: r.arhivirano ? String(r.arhivirano) : null,
    };
  });
  // Prvo oni kojima treba pažnja (najdulje bez unosa), zatim ostali po imenu
  klijenti.sort((a, b) =>
    a.aktivnost.upozorenje !== b.aktivnost.upozorenje
      ? Number(b.aktivnost.upozorenje) - Number(a.aktivnost.upozorenje)
      : a.aktivnost.upozorenje
        ? b.aktivnost.danaBez - a.aktivnost.danaBez
        : (a.ime || a.email).localeCompare(b.ime || b.email, "hr"),
  );
  return { klijenti, pozivnice: p.data as Pozivnica[], greska: null };
}

export function KlijentiIPozivnice() {
  const [podaci, setPodaci] = useState<Podaci | null>(null);
  const [verzija, setVerzija] = useState(0);
  const [filtar, setFiltar] = useState<"svi" | "paznja">("svi");
  const [nacin, setNacin] = useState<"svi" | "uzivo" | "online">("svi");
  const [upit, setUpit] = useState("");
  const [arhiva, setArhiva] = useState(false);

  useEffect(() => {
    let aktivno = true;
    dohvatiPodatke().then((rezultat) => {
      if (aktivno) setPodaci(rezultat);
    });
    return () => {
      aktivno = false;
    };
  }, [verzija]);

  const ucitaj = useCallback(() => setVerzija((v) => v + 1), []);
  const sviKlijenti = podaci?.klijenti ?? null;
  // arhivirani (prestali trenirati) ne broje se i ne prikazuju u običnom popisu
  const klijenti = sviKlijenti?.filter((k) => k.aktivan) ?? null;
  const arhivirani = sviKlijenti?.filter((k) => !k.aktivan) ?? [];
  const pozivnice = podaci?.pozivnice ?? null;
  // pozivnica klijenta bez računa šalje se s njegove kartice; u „Poslane pozivnice” idu samo ostale
  const pozivnicaKlijenta = new Map((pozivnice ?? []).filter((p) => p.profil_id).map((p) => [p.profil_id!, p]));
  const slobodnePozivnice = (pozivnice ?? []).filter((p) => !p.profil_id);
  const greska = podaci?.greska ?? null;

  const trebaPaznju = klijenti?.filter((k) => k.aktivnost.upozorenje).length ?? 0;
  const aktivniDanas = klijenti?.filter((k) => !k.aktivnost.nikad && k.aktivnost.danaBez === 0).length ?? 0;
  const u = upit.trim().toLowerCase();
  const prikazani = arhiva
    ? arhivirani.filter((k) => !u || `${k.ime} ${k.email}`.toLowerCase().includes(u))
    : klijenti?.filter(
      (k) =>
        (filtar === "svi" || k.aktivnost.upozorenje) &&
        (nacin === "svi" || k.nacin === nacin) &&
        (!u || `${k.ime} ${k.email}`.toLowerCase().includes(u)),
    ) ?? [];

  return (
    <>
      <h1 className="pt-2 text-3xl font-bold">Klijenti</h1>
      {greska && <Poruka tip="greska">{greska}</Poruka>}

      {klijenti && klijenti.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          <Plocica oznaka="Klijenata" vrijednost={klijenti.length} />
          <Plocica oznaka="Aktivni danas" vrijednost={aktivniDanas} />
          <Plocica oznaka="Treba pažnju" vrijednost={trebaPaznju} upozorenje={trebaPaznju > 0} />
        </div>
      )}

      <NoviKlijent naPromjenu={ucitaj} />
      <LinkZaInstalaciju />
      <PodsjetniciKlijenata />

      {pozivnice === null || klijenti === null ? (
        !greska && <Ucitavanje />
      ) : (
        <>
          {slobodnePozivnice.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold text-tekst-2">Poslane pozivnice</h2>
              {slobodnePozivnice.map((p) => (
                <RedPozivnice key={p.id} pozivnica={p} naPromjenu={ucitaj} />
              ))}
            </section>
          )}

          <section className="flex flex-col gap-3">
            {klijenti.length === 0 && arhivirani.length === 0 ? (
              <Poruka>Još nema klijenata. Dodaj prvog gumbom iznad.</Poruka>
            ) : (
              <>
                <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1">
                  <Cip
                    aktivan={!arhiva && nacin === "svi"}
                    onClick={() => {
                      setArhiva(false);
                      setNacin("svi");
                    }}
                  >
                    Svi ({klijenti.length})
                  </Cip>
                  <Cip
                    aktivan={!arhiva && nacin === "uzivo"}
                    onClick={() => {
                      setArhiva(false);
                      setNacin("uzivo");
                    }}
                  >
                    Uživo ({klijenti.filter((k) => k.nacin === "uzivo").length})
                  </Cip>
                  <Cip
                    aktivan={!arhiva && nacin === "online"}
                    onClick={() => {
                      setArhiva(false);
                      setNacin("online");
                    }}
                  >
                    Online ({klijenti.filter((k) => k.nacin === "online").length})
                  </Cip>
                  <span className="mx-1 h-6 w-px shrink-0 bg-rub" aria-hidden="true" />
                  <Cip
                    aktivan={!arhiva && filtar === "paznja"}
                    onClick={() => {
                      setArhiva(false);
                      setFiltar(filtar === "paznja" && !arhiva ? "svi" : "paznja");
                    }}
                  >
                    ⚠ Treba pažnju ({trebaPaznju})
                  </Cip>
                  {arhivirani.length > 0 && (
                    <Cip aktivan={arhiva} onClick={() => setArhiva(!arhiva)}>
                      Arhiva ({arhivirani.length})
                    </Cip>
                  )}
                </div>
                {(arhiva ? arhivirani : klijenti).length > 5 && (
                  <input
                    type="search"
                    aria-label="Pretraži klijente"
                    placeholder="Pretraži po imenu ili e-mailu…"
                    value={upit}
                    onChange={(e) => setUpit(e.target.value)}
                    className="h-12 w-full rounded-2xl border border-rub bg-povrsina px-4 text-base text-tekst outline-none placeholder:text-zinc-600 focus:border-vatra focus:ring-2 focus:ring-vatra/30"
                  />
                )}
                {prikazani.length === 0 ? (
                  <Poruka>{!arhiva && filtar === "paznja" ? "Svi klijenti su aktivni. 👍" : "Nema rezultata."}</Poruka>
                ) : (
                  prikazani.map((k) => (
                    <KarticaKlijenta key={k.id} k={k} pozivnica={pozivnicaKlijenta.get(k.id) ?? null} />
                  ))
                )}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

function Plocica({ oznaka, vrijednost, upozorenje }: { oznaka: string; vrijednost: number; upozorenje?: boolean }) {
  return (
    <div
      className={`flex flex-col rounded-2xl border p-3 ${
        upozorenje ? "border-amber-400/40 bg-amber-400/10" : "border-rub bg-povrsina"
      }`}
    >
      <span className="text-xs text-tekst-2">{oznaka}</span>
      <span className="text-2xl font-bold">{vrijednost}</span>
    </div>
  );
}

export function KarticaKlijenta({ k, pozivnica = null }: { k: PregledKlijenta; pozivnica?: Pozivnica | null }) {
  const a: Aktivnost = k.aktivan
    ? k.aktivnost
    : { ...k.aktivnost, upozorenje: false, nikad: true, opis: `U arhivi od ${formatDatum(k.arhivirano ?? k.kreirano)}` };
  const boja = a.upozorenje ? "bg-amber-400" : a.danaBez === 0 && !a.nikad ? "bg-emerald-400" : "bg-zinc-500";
  const ikona = a.upozorenje ? "!" : a.danaBez === 0 && !a.nikad ? "✓" : "";
  const okvir = `flex flex-col gap-2 rounded-3xl border bg-povrsina p-4 ${
    a.upozorenje ? "border-amber-400/50" : "border-rub"
  } ${k.aktivan ? "" : "opacity-60"}`;
  const zaglavlje = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="flex items-center gap-2">
          <span className="truncate text-lg font-semibold">{k.ime || k.email}</span>
          <OznakaNacina nacin={k.nacin} />
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-tekst-2">
          <span
            className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-black ${boja}`}
            aria-hidden="true"
          >
            {ikona}
          </span>
          {a.opis}
        </p>
      </div>
      <span className="text-2xl text-tekst-2" aria-hidden="true">
        ›
      </span>
    </div>
  );

  // klijent bez računa: umjesto praznih podataka gumb za slanje pozivnice
  if (!k.registriran && k.aktivan) {
    return (
      <div className={okvir}>
        <Link href={`/trener/klijent?id=${k.id}`} className="active:scale-[0.99]">
          {zaglavlje}
        </Link>
        <PozivnicaKlijenta k={k} pozivnica={pozivnica} />
      </div>
    );
  }

  return (
    <Link href={`/trener/klijent?id=${k.id}`} className={`${okvir} active:scale-[0.99]`}>
      {zaglavlje}
      <div className="grid grid-cols-3 gap-2 text-sm">
        <Podatak
          oznaka="Danas"
          vrijednost={k.kcalDanas !== null ? formatKcal(k.kcalDanas) : "—"}
          jedinica={k.kcalDanas !== null ? "kcal" : ""}
          ispod={k.kcalCilj ? `cilj ${formatKcal(k.kcalCilj)}` : undefined}
        />
        <Podatak
          oznaka="Težina"
          vrijednost={k.zadnjaTezina !== null ? format1(k.zadnjaTezina) : "—"}
          jedinica={k.zadnjaTezina !== null ? "kg" : ""}
          ispod={k.datumTezine ? danMjesec(k.datumTezine) : undefined}
        />
        <div className="min-w-0 rounded-xl bg-povrsina-2 px-2.5 py-2">
          <p className="truncate text-xs text-tekst-2">Plan</p>
          <p className="line-clamp-2 text-sm leading-tight font-semibold break-words">
            {/* dopusti prijelom iza kose crte ("Gornji/donji") */}
            {k.plan ? k.plan.replace(/\//g, "/​") : "nema"}
          </p>
        </div>
      </div>
    </Link>
  );
}

/** Pozivnica klijenta bez računa (s kartice u popisu). Ako je link istekao ili poništen, napravi novi. */
function PozivnicaKlijenta({ k, pozivnica }: { k: PregledKlijenta; pozivnica: Pozivnica | null }) {
  const [otvorena, setOtvorena] = useState<Pozivnica | null>(null);
  const [radi, setRadi] = useState(false);
  const [greska, setGreska] = useState<string | null>(null);

  async function otvori() {
    if (pozivnica) {
      setOtvorena(pozivnica);
      return;
    }
    setRadi(true);
    setGreska(null);
    const sb = supabase();
    // stara (istekla) pozivnica tog klijenta se briše, inače nova ne može nastati
    await sb.from("pozivnice").delete().eq("profil_id", k.id).is("iskoristena_at", null);
    const { data, error } = await sb
      .from("pozivnice")
      .insert({ ime: k.ime || "Klijent", profil_id: k.id })
      .select()
      .single();
    setRadi(false);
    if (error) return setGreska(prevediGresku(error.message));
    setOtvorena(data as Pozivnica);
  }

  if (otvorena) {
    const link = linkPozivnice(otvorena.kod);
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-tekst-2">
          Link vrijedi do {formatDatum(otvorena.vrijedi_do)} i može se iskoristiti samo jednom.
        </p>
        <LinkZaSlanje link={link} poruka={porukaPozivnice(k.ime, link)} />
      </div>
    );
  }

  return (
    <>
      <Gumb varijanta="sporedni" malen className="w-full" onClick={otvori} disabled={radi}>
        {radi ? "…" : "📨 Pošalji pozivnicu"}
      </Gumb>
      {greska && <Poruka tip="greska">{greska}</Poruka>}
    </>
  );
}

export function OznakaNacina({ nacin }: { nacin: "uzivo" | "online" }) {
  return (
    <span
      className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold ${
        nacin === "online" ? "bg-sky-400/15 text-sky-200" : "bg-vatra/15 text-orange-200"
      }`}
    >
      {nacin === "online" ? "Online" : "Uživo"}
    </span>
  );
}

function Podatak({
  oznaka,
  vrijednost,
  jedinica,
  ispod,
}: {
  oznaka: string;
  vrijednost: string;
  jedinica?: string;
  ispod?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-povrsina-2 px-2.5 py-2">
      <p className="truncate text-xs text-tekst-2">{oznaka}</p>
      <p className="truncate font-semibold tabular-nums">
        {vrijednost}
        {jedinica ? <span className="ml-0.5 text-xs font-normal text-tekst-2">{jedinica}</span> : null}
      </p>
      {ispod && <p className="truncate text-xs text-tekst-2 tabular-nums">{ispod}</p>}
    </div>
  );
}

/** „+ Dodaj klijenta”: klijent odmah postoji (bez računa), pozivnica se šalje kasnije s njegove kartice. */
function NoviKlijent({ naPromjenu }: { naPromjenu: () => void }) {
  const [otvoreno, setOtvoreno] = useState(false);
  const [ime, setIme] = useState("");
  const [nacin, setNacin] = useState<"uzivo" | "online">("uzivo");
  const [sprema, setSprema] = useState(false);
  const [greska, setGreska] = useState<string | null>(null);
  const [dodan, setDodan] = useState<string | null>(null);

  async function dodaj(e: FormEvent) {
    e.preventDefault();
    const novo = ime.trim().replace(/\s+/g, " ");
    if (novo.length < 2) return setGreska("Upiši ime i prezime.");
    setGreska(null);
    setSprema(true);
    const { error } = await supabase().rpc("dodaj_klijenta", { p_ime: novo, p_nacin: nacin });
    setSprema(false);
    if (error) return setGreska(prevediGresku(error.message));
    setDodan(novo);
    setIme("");
    setNacin("uzivo");
    setOtvoreno(false);
    naPromjenu();
  }

  function zatvori() {
    setOtvoreno(false);
    setGreska(null);
  }

  if (!otvoreno) {
    return (
      <>
        <Gumb
          onClick={() => {
            setDodan(null);
            setOtvoreno(true);
          }}
        >
          + Dodaj klijenta
        </Gumb>
        {dodan && (
          <Poruka tip="uspjeh">
            {dodan} je dodan. Već mu možeš slagati termine i treninge, a pozivnicu pošalji kad želiš – gumb je na
            njegovoj kartici.
          </Poruka>
        )}
      </>
    );
  }

  return (
    <Kartica className="flex flex-col gap-4">
      <form onSubmit={dodaj} className="flex flex-col gap-4">
        <p className="text-lg font-semibold">Novi klijent</p>
        <Polje
          id="ime-klijenta"
          oznaka="Ime i prezime klijenta"
          autoComplete="off"
          autoCapitalize="words"
          autoFocus
          required
          maxLength={100}
          value={ime}
          onChange={(e) => setIme(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-rub bg-povrsina-2 p-1" role="group" aria-label="Način rada">
          {(
            [
              ["uzivo", "Uživo"],
              ["online", "Online"],
            ] as const
          ).map(([k, o]) => (
            <button
              key={k}
              type="button"
              onClick={() => setNacin(k)}
              aria-pressed={nacin === k}
              className={`h-10 rounded-xl text-sm font-semibold transition ${
                nacin === k ? (k === "online" ? "bg-sky-500/25 text-sky-100" : "bg-vatra/25 text-orange-100") : "text-tekst-2"
              }`}
            >
              {o}
            </button>
          ))}
        </div>
        {greska && <Poruka tip="greska">{greska}</Poruka>}
        <div className="grid grid-cols-2 gap-3">
          <Gumb type="button" varijanta="sporedni" onClick={zatvori}>
            Odustani
          </Gumb>
          <Gumb type="submit" disabled={sprema || !ime.trim()}>
            {sprema ? "…" : "Dodaj"}
          </Gumb>
        </div>
      </form>
    </Kartica>
  );
}

function RedPozivnice({
  pozivnica,
  naPromjenu,
}: {
  pozivnica: Pozivnica;
  naPromjenu: () => void;
}) {
  const [prikaziLink, setPrikaziLink] = useState(false);
  const [brise, setBrise] = useState(false);
  const link = prikaziLink ? linkPozivnice(pozivnica.kod) : "";

  async function ponisti() {
    const poruka = pozivnica.profil_id
      ? `Poništiti pozivnicu za ${pozivnica.ime}? Klijent i njegovi podaci ostaju, ali se bez pozivnice ne može registrirati.`
      : `Poništiti pozivnicu za ${pozivnica.ime}?`;
    if (!window.confirm(poruka)) return;
    setBrise(true);
    await supabase().from("pozivnice").delete().eq("id", pozivnica.id);
    naPromjenu();
  }

  return (
    <Kartica className="flex flex-col gap-3">
      <div>
        <p className="text-lg font-semibold">{pozivnica.ime}</p>
        <p className="text-sm text-tekst-2">
          Čeka registraciju · vrijedi do {formatDatum(pozivnica.vrijedi_do)}
        </p>
      </div>
      {prikaziLink ? (
        <LinkZaSlanje link={link} poruka={porukaPozivnice(pozivnica.ime, link)} />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Gumb varijanta="sporedni" malen onClick={() => setPrikaziLink(true)}>
            Pošalji ponovno
          </Gumb>
          <Gumb varijanta="opasni" malen onClick={ponisti} disabled={brise}>
            Poništi
          </Gumb>
        </div>
      )}
    </Kartica>
  );
}
