"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Logo } from "@/components/Logo";
import { NapredakPrikaz } from "@/components/napredak/NapredakPrikaz";
import { Razgovor } from "@/components/poruke/Razgovor";
import { Prehrana } from "@/components/prehrana/Prehrana";
import { MojiTermini } from "@/components/raspored/MojiTermini";
import { SamoPregled } from "@/components/SamoPregled";
import { TreninziOnline } from "@/components/trening/TreninziOnline";
import { TreninziUzivo } from "@/components/trening/TreninziUzivo";
import { Poruka, Ucitavanje } from "@/components/ui";
import { prevediGresku } from "@/lib/greske";
import { supabase } from "@/lib/supabase/client";

const KARTICE = [
  ["prehrana", "Prehrana"],
  ["trening", "Trening"],
  ["napredak", "Napredak"],
  ["poruke", "Poruke"],
] as const;
type Kartica = (typeof KARTICE)[number][0];

type Klijent = { id: string; ime: string; nacin: string };
type Stanje = { id: string; klijent: Klijent | null; greska: string | null };

/**
 * Trener gleda aplikaciju točno kako je vidi klijent (Prehrana, Trening, Napredak, Poruke),
 * s klijentovim podacima. Samo pregled: ništa se ne upisuje, ne šalje ni ne označava pročitanim.
 */
export function KaoKlijent() {
  const parametri = useSearchParams();
  const router = useRouter();
  const id = parametri.get("id") ?? "";
  const kartica: Kartica = KARTICE.find(([k]) => k === parametri.get("k"))?.[0] ?? "prehrana";
  const [stanje, setStanje] = useState<Stanje | null>(null);

  useEffect(() => {
    if (!id) return;
    let aktivno = true;
    supabase()
      .from("profili")
      .select("id, ime, email, nacin, uloga")
      .eq("id", id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!aktivno) return;
        const klijent =
          data && data.uloga === "klijent"
            ? { id: String(data.id), ime: String(data.ime || data.email || "Klijent"), nacin: String(data.nacin ?? "uzivo") }
            : null;
        setStanje({
          id,
          klijent,
          greska: error ? prevediGresku(error.message) : klijent ? null : "Klijent nije pronađen.",
        });
      });
    return () => {
      aktivno = false;
    };
  }, [id]);

  if (!id) return <Poruka tip="greska">Nije odabran klijent.</Poruka>;
  if (stanje?.id !== id) return <Ucitavanje />;
  if (!stanje.klijent) return <Poruka tip="greska">{stanje.greska}</Poruka>;
  const k = stanje.klijent;
  const ime = k.ime.split(" ")[0];

  return (
    <SamoPregled>
      <div className="sticky top-0 z-30 -mx-4 -mt-2 flex items-center justify-between gap-3 border-b border-sky-400/30 bg-sky-950/95 px-4 py-2.5 backdrop-blur">
        <p className="min-w-0 text-sm text-sky-100">
          <span className="font-semibold">Gledaš kao {k.ime}</span>
          <span className="text-sky-200/70"> · samo pregled</span>
        </p>
        <Link
          href={`/trener/klijent?id=${encodeURIComponent(k.id)}`}
          className="flex h-10 shrink-0 items-center rounded-xl border border-sky-400/40 px-4 text-sm font-semibold text-sky-100 active:scale-95"
        >
          Izađi
        </Link>
      </div>

      <header className="flex flex-col gap-4">
        <Logo />
        <nav className="grid grid-cols-4 gap-1 rounded-2xl border border-rub bg-povrsina p-1">
          {KARTICE.map(([kljuc, oznaka]) => (
            <button
              key={kljuc}
              type="button"
              aria-current={kartica === kljuc ? "page" : undefined}
              onClick={() =>
                router.replace(`/trener/kao-klijent?id=${encodeURIComponent(k.id)}&k=${kljuc}`, { scroll: false })
              }
              className={`flex h-11 items-center justify-center rounded-xl text-sm font-semibold transition ${
                kartica === kljuc ? "bg-linear-to-r from-vatra to-vatra-2 text-white" : "text-tekst-2"
              }`}
            >
              {oznaka}
            </button>
          ))}
        </nav>
      </header>

      {kartica === "prehrana" && (
        <>
          <h1 className="pt-1 text-2xl font-bold">Bok{ime ? `, ${ime}` : ""}! 👋</h1>
          <Prehrana klijentId={k.id} mozeUredivati={false} />
        </>
      )}
      {kartica === "trening" &&
        (k.nacin === "online" ? (
          <TreninziOnline klijentId={k.id} />
        ) : (
          <>
            <MojiTermini klijentId={k.id} />
            <TreninziUzivo klijentId={k.id} />
          </>
        ))}
      {kartica === "napredak" && <NapredakPrikaz klijentId={k.id} jeKlijent={false} />}
      {kartica === "poruke" && (
        <>
          <div>
            <h1 className="text-2xl font-bold">Poruke</h1>
            <p className="text-tekst-2">Dopisivanje s trenerom</p>
          </div>
          <Razgovor klijentId={k.id} jaSamTrener={false} />
        </>
      )}
    </SamoPregled>
  );
}
