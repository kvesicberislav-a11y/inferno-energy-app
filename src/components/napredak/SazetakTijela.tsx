"use client";

import { Kartica } from "@/components/ui";
import { puniDatum } from "@/lib/datum";
import { format1, zadnjeVrijednosti, type Mjerenje } from "@/lib/tijelo";

function Plocica({
  oznaka,
  vrijednost,
  jedinica,
  children,
}: {
  oznaka: string;
  vrijednost: string | null;
  jedinica?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-2xl border border-rub bg-povrsina-2 p-3">
      <span className="text-xs font-medium text-tekst-2">{oznaka}</span>
      {vrijednost !== null ? (
        <span className="mt-0.5 text-2xl font-bold">
          {vrijednost}
          {jedinica && <span className="ml-1 text-sm font-medium text-tekst-2">{jedinica}</span>}
        </span>
      ) : (
        <span className="mt-0.5 text-2xl font-bold text-tekst-2">—</span>
      )}
      {children}
    </div>
  );
}

/** Pločice s trenutnom težinom i brojem mjerenja. */
export function SazetakTijela({ mjerenja }: { mjerenja: Mjerenje[] }) {
  const z = zadnjeVrijednosti(mjerenja);
  const tezina = z.tezina_kg?.vrijednost ?? null;
  const prvaTezina = mjerenja.find((m) => m.tezina_kg !== null)?.tezina_kg ?? null;
  const promjena = tezina !== null && prvaTezina !== null ? tezina - prvaTezina : null;

  return (
    <Kartica className="flex flex-col gap-3">
      <p className="text-sm font-medium text-tekst-2">Tijelo danas</p>
      <div className="grid grid-cols-2 gap-2">
        <Plocica oznaka="Težina" vrijednost={tezina !== null ? format1(tezina) : null} jedinica="kg">
          {promjena !== null && mjerenja.filter((m) => m.tezina_kg !== null).length > 1 && (
            <span className="mt-1 text-xs text-tekst-2">
              od početka {promjena > 0 ? "+" : promjena < 0 ? "−" : "±"}
              {format1(Math.abs(promjena))} kg
            </span>
          )}
        </Plocica>
        <Plocica oznaka="Mjerenja" vrijednost={String(mjerenja.length)}>
          <span className="mt-1 text-xs text-tekst-2">
            {mjerenja.length ? `zadnje ${puniDatum(mjerenja[mjerenja.length - 1].datum)}` : "još nema unosa"}
          </span>
        </Plocica>
      </div>
    </Kartica>
  );
}
