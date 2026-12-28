"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { NapredakPrikaz } from "@/components/napredak/NapredakPrikaz";
import { Prehrana } from "@/components/prehrana/Prehrana";
import { Poruka, Ucitavanje } from "@/components/ui";
import { aktivnost, type Aktivnost } from "@/lib/aktivnost";
import { danasZagreb, formatDatum } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import type { Profil } from "@/lib/tipovi";
import { supabase } from "@/lib/supabase/client";
import { ArhivaKlijenta } from "./ArhivaKlijenta";
import { BazneVjezbe } from "./BazneVjezbe";
import { Biljeske } from "./Biljeske";
import { CiljeviForma } from "./CiljeviForma";
import { ImeKlijenta } from "./ImeKlijenta";
import { Izvoz } from "./Izvoz";
import { NovaLozinka } from "./NovaLozinka";
import { PovijestTreninga } from "./PovijestTreninga";
import { ProgramKlijenta } from "./ProgramKlijenta";
import { TerminiKlijenta } from "./TerminiKlijenta";
import { VjezbeKlijenta } from "./VjezbeKlijenta";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KARTICE = [
  ["treninzi", "Treninzi"],
  ["prehrana", "Prehrana"],
  ["napredak", "Napredak"],
  ["biljeske", "Bilješke"],
] as const;
type Kartica = (typeof KARTICE)[number][0];

type Ucitano = {
  id: string;
  profil: Profil | null;
  aktivnost: Aktivnost | null;
  /** koliko puta nije došao na trening (ovaj mjesec i ukupno) */
  izostanci: { mjesec: number; ukupno: number };
  /** otvorena pozivnica klijenta bez računa */
  pozivnica: { id: string; vrijedi_do: string } | null;
  greskaVeze: boolean;
};

const puta = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "put" : "puta");

export function KlijentDetalji() {
  const parametri = useSearchParams();
  const id = parametri.get("id") ?? "";
  const ispravan = UUID.test(id);
  const [ucitano, setUcitano] = useState<Ucitano | null>(null);
  const [verzijaCilja, setVerzijaCilja] = useState(0);
  const [pokusaj, setPokusaj] = useState(0);
  const [kartica, setKartica] = useState<Kartica>(() => {
    const k = parametri.get("kartica");
    return KARTICE.some(([kljuc]) => kljuc === k) ? (k as Kartica) : "treninzi";
  });

  useEffect(() => {
    if (!ispravan) return;
    let aktivno = true;
    const sb = supabase();
    Promise.all([
      sb.from("profili").select("*").eq("id", id).eq("uloga", "klijent").maybeSingle(),
      // pregled samo ovog klijenta (brže nego računati sve)
      sb.rpc("pregled_klijenata", { p_klijent: id }),
      sb.from("treninzi").select("datum").eq("klijent_id", id).eq("nije_dosao", true),
      sb
        .from("pozivnice")
        .select("id, vrijedi_do")
        .eq("profil_id", id)
        .is("iskoristena_at", null)
        .gt("vrijedi_do", new Date().toISOString())
        .maybeSingle(),
    ]).then(([p, pregled, izostanci, pozivnica]) => {
      if (!aktivno) return;
      const red = ((pregled.data as Record<string, unknown>[] | null) ?? []).find((r) => r.id === id);
      const profil = (p.data as Profil | null) ?? null;
      setUcitano({
        id,
        profil,
        aktivnost:
          profil?.registriran === false
            ? { danaBez: 0, nikad: true, upozorenje: false, opis: "Čeka registraciju (nema račun)" }
            : red && profil
              ? aktivnost(red.zadnja_aktivnost ? String(red.zadnja_aktivnost) : null, profil.kreirano)
              : null,
        izostanci: {
          mjesec: (izostanci.data ?? []).filter((r) => String(r.datum).slice(0, 7) === danasZagreb().slice(0, 7)).length,
          ukupno: (izostanci.data ?? []).length,
        },
        pozivnica: (pozivnica.data as { id: string; vrijedi_do: string } | null) ?? null,
        greskaVeze: Boolean(p.error),
      });
    });
    return () => {
      aktivno = false;
    };
  }, [id, ispravan, pokusaj]);

  async function promijeniNacin(novi: "uzivo" | "online") {
    if (!ucitano?.profil || ucitano.profil.nacin === novi) return;
    const { error } = await supabase().rpc("postavi_nacin", { p_klijent: ucitano.profil.id, p_nacin: novi });
    if (!error) setUcitano({ ...ucitano, profil: { ...ucitano.profil, nacin: novi } });
  }

  async function ponistiPozivnicu() {
    if (!ucitano?.profil || !ucitano.pozivnica) return;
    const ime = ucitano.profil.ime || ucitano.profil.email;
    if (
      !window.confirm(
        `Poništiti pozivnicu za ${ime}? Link koji si mu poslao više neće raditi. Klijent i njegovi podaci ostaju, a novu pozivnicu možeš poslati s popisa klijenata.`,
      )
    ) {
      return;
    }
    const { error } = await supabase().from("pozivnice").delete().eq("id", ucitano.pozivnica.id);
    if (error) {
      window.alert(prevediGresku(error.message));
      return;
    }
    setUcitano({ ...ucitano, pozivnica: null });
  }

  function promijeniKarticu(k: Kartica) {
    setKartica(k);
    // Zapamti karticu u adresi (povratak "natrag" vraća na istu karticu)
    const url = new URL(window.location.href);
    url.searchParams.set("kartica", k);
    window.history.replaceState(null, "", url);
  }

  const natrag = (
    <Link href="/trener" className="self-start py-2 text-base font-medium text-vatra">
      ‹ Klijenti
    </Link>
  );

  if (ispravan && ucitano?.id !== id) return <Ucitavanje />;

  const profil = ispravan ? ucitano?.profil : null;
  if (!profil) {
    return (
      <>
        {natrag}
        {ucitano?.greskaVeze ? (
          <>
            <Poruka tip="greska">Ne mogu učitati klijenta. Provjeri internet.</Poruka>
            <button type="button" onClick={() => setPokusaj((p) => p + 1)} className="py-2 font-medium text-vatra">
              Pokušaj ponovno
            </button>
          </>
        ) : (
          <Poruka tip="greska">Klijent nije pronađen.</Poruka>
        )}
      </>
    );
  }

  const a = ucitano?.aktivnost ?? null;
  const ime = profil.ime || profil.email;

  return (
    <>
      {natrag}
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <ImeKlijenta
              klijentId={profil.id}
              ime={ime}
              onPromjena={(novo) => setUcitano({ ...ucitano!, profil: { ...profil, ime: novo } })}
            />
            <p className="truncate text-tekst-2">
              {profil.registriran === false ? "Još nema račun – pošalji mu pozivnicu" : profil.email}
            </p>
            {profil.registriran === false && ucitano?.pozivnica && (
              <p className="text-sm text-tekst-2">
                Pozivnica vrijedi do {formatDatum(ucitano.pozivnica.vrijedi_do)} ·{" "}
                <button type="button" onClick={ponistiPozivnicu} className="py-1 font-medium text-red-300">
                  Poništi pozivnicu
                </button>
              </p>
            )}
            <p className="text-sm text-tekst-2">Klijent od {formatDatum(profil.kreirano)}</p>
            {ucitano && ucitano.izostanci.ukupno > 0 && (
              <p className="text-sm text-amber-200">
                ✗ Nije došao: {ucitano.izostanci.mjesec} {puta(ucitano.izostanci.mjesec)} ovaj mjesec ·{" "}
                {ucitano.izostanci.ukupno} ukupno
              </p>
            )}
          </div>
          <Link
            href={`/trener/poruke?id=${profil.id}`}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl border border-rub bg-povrsina-2 px-4 text-base font-semibold text-tekst transition active:scale-[0.98]"
          >
            💬 Poruka
          </Link>
        </div>
        {profil.arhivirano && (
          <ArhivaKlijenta
            klijentId={profil.id}
            ime={ime}
            arhivirano={profil.arhivirano}
            onPromjena={(arhivirano) =>
              setUcitano({ ...ucitano!, profil: { ...profil, arhivirano, aktivan: arhivirano === null } })
            }
          />
        )}
        {a && !profil.arhivirano && (
          <div
            className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-sm ${
              a.upozorenje ? "border-amber-400/40 bg-amber-400/10 text-amber-100" : "border-rub bg-povrsina text-tekst-2"
            }`}
          >
            <span
              className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-black ${
                a.upozorenje ? "bg-amber-400" : a.danaBez === 0 && !a.nikad ? "bg-emerald-400" : "bg-zinc-500"
              }`}
              aria-hidden="true"
            >
              {a.upozorenje ? "!" : a.danaBez === 0 && !a.nikad ? "✓" : ""}
            </span>
            {a.opis}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-rub bg-povrsina p-1" role="group" aria-label="Način rada">
            {(
              [
                ["uzivo", "Uživo"],
                ["online", "Online"],
              ] as const
            ).map(([k, o]) => (
              <button
                key={k}
                type="button"
                onClick={() => promijeniNacin(k)}
                aria-pressed={(profil.nacin ?? "uzivo") === k}
                className={`h-10 rounded-xl px-4 text-sm font-semibold transition ${
                  (profil.nacin ?? "uzivo") === k
                    ? k === "online"
                      ? "bg-sky-500/25 text-sky-100"
                      : "bg-vatra/25 text-orange-100"
                    : "text-tekst-2"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/trener/kao-klijent?id=${encodeURIComponent(profil.id)}`}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl border border-sky-400/40 bg-sky-500/10 px-4 text-base font-semibold text-sky-100 transition active:scale-[0.98]"
            >
              Gledaj kao klijent
            </Link>
            <Izvoz klijentId={profil.id} ime={ime} />
            <NovaLozinka klijentId={profil.id} ime={ime} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-rub bg-povrsina p-1">
        {KARTICE.map(([kljuc, oznaka]) => (
          <button
            key={kljuc}
            type="button"
            onClick={() => promijeniKarticu(kljuc)}
            className={`h-11 rounded-xl text-sm font-semibold transition ${
              kartica === kljuc ? "bg-povrsina-2 text-tekst shadow" : "text-tekst-2"
            }`}
          >
            {oznaka}
          </button>
        ))}
      </div>

      {kartica === "treninzi" && (
        <>
          {profil.arhivirano ? null : (profil.nacin ?? "uzivo") === "uzivo" ? (
            <TerminiKlijenta klijentId={profil.id} ime={ime} />
          ) : null}
          <Link
            href="/trener/raspored"
            className="flex items-center justify-between gap-3 rounded-3xl border border-rub bg-povrsina p-5 active:scale-[0.99]"
          >
            <span>
              <span className="block text-lg font-semibold">Treninzi u kalendaru</span>
              <span className="block text-sm text-tekst-2">
                {(profil.nacin ?? "uzivo") === "uzivo"
                  ? "Klijent uživo: trening slažeš i upisuješ u Rasporedu. Dodirni njegov termin."
                  : "Online klijent: dane treninga dodaješ u Rasporedu (traka „Online”, dodirni +) i slažeš plan. Serije upisuje klijent."}
              </span>
            </span>
            <span className="text-2xl text-tekst-2">›</span>
          </Link>
          {/* kartica starog programa samo ako mu je ostao (da ga se može ukloniti) – treninzi se slažu u Rasporedu */}
          <ProgramKlijenta klijentId={profil.id} ime={ime} samoAkoPostoji />
          <BazneVjezbe klijentId={profil.id} ime={ime} />
          <PovijestTreninga klijentId={profil.id} />
          <VjezbeKlijenta klijentId={profil.id} />
        </>
      )}
      {kartica === "prehrana" && (
        <>
          <CiljeviForma klijentId={profil.id} onSpremljeno={() => setVerzijaCilja((v) => v + 1)} />
          <Prehrana key={verzijaCilja} klijentId={profil.id} mozeUredivati={false} />
        </>
      )}
      {kartica === "napredak" && <NapredakPrikaz klijentId={profil.id} jeKlijent={false} saVolumenom />}
      {kartica === "biljeske" && <Biljeske klijentId={profil.id} />}

      {!profil.arhivirano && (
        <ArhivaKlijenta
          klijentId={profil.id}
          ime={ime}
          arhivirano={null}
          onPromjena={(arhivirano) =>
            setUcitano({ ...ucitano!, profil: { ...profil, arhivirano, aktivan: arhivirano === null } })
          }
        />
      )}
    </>
  );
}
