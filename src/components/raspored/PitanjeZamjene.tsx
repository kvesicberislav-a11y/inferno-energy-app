"use client";

import { Ploca } from "@/components/Ploca";
import { Gumb } from "@/components/ui";
import { opisTermina, type Termin } from "@/lib/raspored";

/** Mobitel: termin je pušten na drugog klijenta – trener bira što želi. */
export function PitanjeZamjene({
  termin,
  drugi,
  ime,
  imeDrugog,
  onZajedno,
  onZamijeni,
  onOdustani,
}: {
  termin: Termin;
  drugi: Termin;
  ime: string;
  imeDrugog: string;
  onZajedno: () => void;
  onZamijeni: () => void;
  onOdustani: () => void;
}) {
  return (
    <Ploca naslov={`${ime} i ${imeDrugog}`} onZatvori={onOdustani}>
      <div className="flex flex-col gap-2">
        <Gumb className="h-auto! flex-col gap-0.5! py-3" onClick={onZajedno}>
          <span>Zajedno</span>
          <span className="text-sm font-normal">isti termin: {opisTermina(drugi)}</span>
        </Gumb>
        <Gumb varijanta="sporedni" className="h-auto! flex-col gap-0.5! py-3" onClick={onZamijeni}>
          <span>Zamijeni</span>
          <span className="text-sm font-normal text-tekst-2">
            {ime}: {opisTermina(drugi)}
          </span>
          <span className="text-sm font-normal text-tekst-2">
            {imeDrugog}: {opisTermina(termin)}
          </span>
        </Gumb>
        <Gumb varijanta="sporedni" onClick={onOdustani}>
          Odustani
        </Gumb>
      </div>
    </Ploca>
  );
}
