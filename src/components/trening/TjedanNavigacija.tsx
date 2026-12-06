"use client";

import { useEffect, useState } from "react";
import { danMjesec, dodajDane, ponedjeljak, puniDatum } from "@/lib/datum";
import { supabase } from "@/lib/supabase/client";

/** "tjedan" / "tjedna" / "tjedana" za zadani broj. */
function tjedana(n: number) {
  if (n % 10 === 1 && n % 100 !== 11) return "tjedan";
  if (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) return "tjedna";
  return "tjedana";
}

/** Datum prvog treninga klijenta u kalendaru (do njega se može vraćati po tjednima). undefined = još se učitava. */
export function useNajranijiTrening(klijentId: string): string | null | undefined {
  const [stanje, setStanje] = useState<{ klijentId: string; datum: string | null } | null>(null);

  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("treninzi")
      .select("datum")
      .eq("klijent_id", klijentId)
      .eq("iz_kalendara", true)
      .order("datum")
      .limit(1)
      .then(({ data }) => {
        if (aktivno) setStanje({ klijentId, datum: data?.[0] ? String(data[0].datum) : null });
      });
    return () => {
      aktivno = false;
    };
  }, [klijentId]);

  return stanje?.klijentId === klijentId ? stanje.datum : undefined;
}

/**
 * Klijent: odabir tjedna treninga (pon–ned). Unatrag do tjedna prvog treninga,
 * unaprijed najviše do sljedećeg tjedna.
 */
export function TjedanNavigacija({
  pon,
  tekuciPon,
  najraniji,
  onPromjena,
}: {
  pon: string;
  tekuciPon: string;
  najraniji: string | null | undefined;
  onPromjena: (pon: string) => void;
}) {
  const ned = dodajDane(pon, 6);
  const razlika = Math.round((Date.parse(pon) - Date.parse(tekuciPon)) / (7 * 86_400_000));
  const naziv =
    razlika === 0
      ? "Ovaj tjedan"
      : razlika === -1
        ? "Prošli tjedan"
        : razlika === 1
          ? "Sljedeći tjedan"
          : razlika < 0
            ? `Prije ${-razlika} ${tjedana(-razlika)}`
            : `Za ${razlika} ${tjedana(razlika)}`;
  const mozeNazad = Boolean(najraniji) && pon > ponedjeljak(najraniji!);
  const mozeNaprijed = pon < dodajDane(tekuciPon, 7);
  // tjedan iz druge godine: uz datum i godina
  const doDatuma = ned.slice(0, 4) === tekuciPon.slice(0, 4) ? danMjesec(ned) : puniDatum(ned);
  const strelica =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rub bg-povrsina text-2xl leading-none text-tekst active:scale-95 disabled:opacity-30 disabled:active:scale-100";

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label="Prethodni tjedan"
        disabled={!mozeNazad}
        onClick={() => onPromjena(dodajDane(pon, -7))}
        className={strelica}
      >
        ‹
      </button>
      <div className="min-w-0 flex-1 text-center">
        <p className="font-semibold">{naziv}</p>
        <p className="text-sm text-tekst-2 tabular-nums">
          {danMjesec(pon)} – {doDatuma}
        </p>
        {razlika !== 0 && (
          <button type="button" onClick={() => onPromjena(tekuciPon)} className="py-1 text-sm text-vatra underline">
            Natrag na ovaj tjedan
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Sljedeći tjedan"
        disabled={!mozeNaprijed}
        onClick={() => onPromjena(dodajDane(pon, 7))}
        className={strelica}
      >
        ›
      </button>
    </div>
  );
}
