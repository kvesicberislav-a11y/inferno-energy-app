"use client";

import { useEffect, useState } from "react";
import { Kartica } from "@/components/ui";
import { danMjesec, danasZagreb, dodajDane, vrijemeZagreb } from "@/lib/datum";
import { bezSata } from "@/lib/raspored";
import { supabase } from "@/lib/supabase/client";
import { DANI, danUTjednu } from "@/lib/treninzi";
import { PopisTermina } from "./PopisTermina";
import { useRaspored } from "./useRaspored";

/** Klijent: termini s trenerom (sljedeća 2 tjedna). Ne prikazuje se ako ih nema. */
export function MojiTermini({ klijentId }: { klijentId: string }) {
  const danas = danasZagreb();
  const { raspored } = useRaspored(klijentId, danas, dodajDane(danas, 13));
  const [svi, setSvi] = useState(false);
  // treninzi koje je trener otključao (klijent ih radi sam) → je li već odrađen
  const [samostalni, setSamostalni] = useState<Map<string, boolean>>(new Map());

  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("treninzi")
      .select("datum, zavrsen")
      .eq("klijent_id", klijentId)
      .eq("iz_kalendara", true)
      .eq("samostalno", true)
      .eq("nije_dosao", false)
      .gte("datum", danas)
      .then(({ data }) => {
        if (aktivno) setSamostalni(new Map((data ?? []).map((r) => [String(r.datum), Boolean(r.zavrsen)])));
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId, danas]);

  if (!raspored || (raspored.pravila.length === 0 && raspored.termini.length === 0)) return null;

  // današnji termin koji je već završio nije "sljedeći"
  const [h, m] = vrijemeZagreb(new Date().toISOString()).split(":").map(Number);
  const sadaMin = h * 60 + m;
  const zavrsio = (t: { datum: string; vrijeme: string; trajanje: number }) => {
    if (t.datum !== danas) return false;
    const [th, tm] = t.vrijeme.split(":").map(Number);
    return th * 60 + tm + t.trajanje <= sadaMin;
  };
  const sljedeci = raspored.termini.find((t) => !t.otkazan && !bezSata(t) && !samostalni.has(t.datum) && !zavrsio(t)) ?? null;
  const prikazani = svi ? raspored.termini : raspored.termini.slice(0, 4);
  const stalni = [...raspored.pravila]
    .sort((a, b) => a.dan_u_tjednu - b.dan_u_tjednu)
    .map((p) => `${DANI[p.dan_u_tjednu - 1].slice(0, 3)} ${p.vrijeme}`)
    .join(" · ");

  return (
    <Kartica className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">Termini s trenerom</h2>
        {stalni && <p className="text-sm text-tekst-2">Svaki tjedan: {stalni}</p>}
      </div>
      {sljedeci && (
        <div className="rounded-2xl border border-vatra/40 bg-vatra/10 px-4 py-3">
          <p className="text-xs text-tekst-2">Sljedeći termin</p>
          <p className="text-xl font-bold">
            {sljedeci.datum === danas
              ? "Danas"
              : sljedeci.datum === dodajDane(danas, 1)
                ? "Sutra"
                : `${DANI[danUTjednu(sljedeci.datum) - 1]}, ${danMjesec(sljedeci.datum)}`}{" "}
            u {sljedeci.vrijeme}
          </p>
        </div>
      )}
      <PopisTermina termini={prikazani} prikaziIme={false} samostalni={samostalni} prazno="Nema termina u sljedeća 2 tjedna." />
      {raspored.termini.length > 4 && (
        <button type="button" onClick={() => setSvi((s) => !s)} className="self-start text-sm text-tekst-2 underline">
          {svi ? "Prikaži manje" : `Prikaži sve (${raspored.termini.length})`}
        </button>
      )}
    </Kartica>
  );
}
