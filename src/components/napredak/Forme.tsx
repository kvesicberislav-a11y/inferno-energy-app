"use client";

import { useState, type FormEvent } from "react";
import { Ploca } from "@/components/Ploca";
import { Gumb, Poruka } from "@/components/ui";
import { danasZagreb, opisDana } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import { parsirajBroj } from "@/lib/makroi";
import { supabase } from "@/lib/supabase/client";
import { MJERE, format1, type KljucMjere, type Mjerenje } from "@/lib/tijelo";

/** Natpis u obrascu (lijeva/desna strana napisane cijelom riječju). */
const NATPIS: Partial<Record<KljucMjere, string>> = {
  nadlaktica_l_cm: "Nadlaktica lijeva",
  nadlaktica_d_cm: "Nadlaktica desna",
  natkoljenica_l_cm: "Natkoljenica lijeva",
  natkoljenica_d_cm: "Natkoljenica desna",
  list_l_cm: "List lijevi",
  list_d_cm: "List desni",
};

const UPUTE: Partial<Record<KljucMjere, string>> = {
  tezina_kg: "ujutro, prije doručka",
  struk_cm: "u visini pupka, opušteno",
  gluteus_cm: "najširi dio stražnjice",
  prsa_cm: "preko bradavica",
  nadlaktica_l_cm: "najširi dio nadlaktice",
  natkoljenica_l_cm: "najširi dio natkoljenice",
  list_l_cm: "najširi dio lista",
};

/** Mjere preko cijele širine; ostale idu po dvije u redu (lijeva i desna jedna do druge). */
const CIJELI_RED: KljucMjere[] = ["tezina_kg", "prsa_cm"];

/** Unos ili izmjena mjera za jedan dan. */
export function MjereForma({
  mjerenja,
  pocetniDatum,
  onZatvori,
  onSpremljeno,
}: {
  mjerenja: Mjerenje[];
  pocetniDatum: string;
  onZatvori: () => void;
  onSpremljeno: () => void;
}) {
  const danas = danasZagreb();
  const [datum, setDatum] = useState(pocetniDatum);
  const postojece = mjerenja.find((m) => m.datum === datum) ?? null;
  const [vrijednosti, setVrijednosti] = useState<Record<KljucMjere, string>>(() => uTekst(postojece));
  const [greska, setGreska] = useState<string | null>(null);
  const [salje, setSalje] = useState(false);

  function uTekst(m: Mjerenje | null) {
    const r = {} as Record<KljucMjere, string>;
    for (const mj of MJERE) r[mj.kljuc] = m?.[mj.kljuc] != null ? format1(m[mj.kljuc]!) : "";
    return r;
  }

  function promijeniDatum(novi: string) {
    if (!novi || novi > danas) return;
    setDatum(novi);
    setVrijednosti(uTekst(mjerenja.find((m) => m.datum === novi) ?? null));
  }

  async function spremi(e: FormEvent) {
    e.preventDefault();
    setGreska(null);
    const podaci: Record<string, number | null> = {};
    for (const mj of MJERE) {
      const t = vrijednosti[mj.kljuc].trim();
      if (!t) {
        podaci[mj.kljuc] = null;
        continue;
      }
      const b = parsirajBroj(t);
      if (b === null || b <= 0) return setGreska(`${NATPIS[mj.kljuc] ?? mj.oznaka}: upiši ispravan broj.`);
      podaci[mj.kljuc] = b;
    }
    if (Object.values(podaci).every((v) => v === null)) return setGreska("Upiši barem jednu mjeru.");

    setSalje(true);
    const { error } = await supabase()
      .from("mjerenja")
      .upsert({ ...podaci, datum }, { onConflict: "klijent_id,datum" });
    setSalje(false);
    if (error) {
      return setGreska(
        /check/i.test(error.message) ? "Neka mjera je izvan razumnog raspona – provjeri brojke." : prevediGresku(error.message),
      );
    }
    onSpremljeno();
  }

  async function obrisi() {
    if (!postojece || !window.confirm(`Obrisati mjere za ${opisDana(datum)}?`)) return;
    setSalje(true);
    const { error } = await supabase().from("mjerenja").delete().eq("id", postojece.id);
    setSalje(false);
    if (error) return setGreska(prevediGresku(error.message));
    onSpremljeno();
  }

  return (
    <Ploca naslov={postojece ? "Uredi mjere" : "Nove mjere"} onZatvori={onZatvori}>
      <form onSubmit={spremi} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium text-tekst-2">Datum</span>
          <input
            type="date"
            value={datum}
            max={danas}
            onChange={(e) => promijeniDatum(e.target.value)}
            className="h-12 w-full rounded-2xl border border-rub bg-povrsina-2 px-4 text-base text-tekst outline-none focus:border-vatra"
          />
        </label>
        <p className="-mt-2 text-sm text-tekst-2">Sve mjere su neobavezne – upiši ono što si izmjerio.</p>
        <div className="grid grid-cols-2 gap-3">
          {MJERE.map((mj) => (
            <label key={mj.kljuc} className={`flex flex-col gap-1 ${CIJELI_RED.includes(mj.kljuc) ? "col-span-2" : ""}`}>
              <span className="text-sm font-medium text-tekst">
                {NATPIS[mj.kljuc] ?? mj.oznaka} <span className="font-normal text-tekst-2">({mj.jedinica})</span>
              </span>
              <input
                inputMode="decimal"
                value={vrijednosti[mj.kljuc]}
                placeholder="—"
                onChange={(e) => setVrijednosti((v) => ({ ...v, [mj.kljuc]: e.target.value }))}
                onFocus={(e) => e.target.select()}
                className="h-14 w-full rounded-2xl border border-rub bg-povrsina-2 px-4 text-xl font-semibold tabular-nums text-tekst outline-none placeholder:text-zinc-600 focus:border-vatra focus:ring-2 focus:ring-vatra/30"
              />
              {UPUTE[mj.kljuc] && <span className="text-xs text-tekst-2">{UPUTE[mj.kljuc]}</span>}
            </label>
          ))}
        </div>
        {greska && <Poruka tip="greska">{greska}</Poruka>}
        <Gumb type="submit" disabled={salje}>
          {salje ? "Spremam…" : "Spremi mjere"}
        </Gumb>
        {postojece && (
          <Gumb type="button" varijanta="opasni" onClick={obrisi} disabled={salje}>
            Obriši ovaj unos
          </Gumb>
        )}
      </form>
    </Ploca>
  );
}
