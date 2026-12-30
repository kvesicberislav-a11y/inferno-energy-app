"use client";

import { Ploca } from "@/components/Ploca";
import { Gumb } from "@/components/ui";
import { type Termin } from "@/lib/raspored";

/** Trening se otključava klijentu uživo – trener bira ostaje li klijent u satnici ili se termin oslobađa. */
export function PitanjeLokota({
  termin,
  ime,
  onOstavi,
  onMakni,
  onOdustani,
}: {
  termin: Termin;
  ime: string;
  onOstavi: () => void;
  onMakni: () => void;
  onOdustani: () => void;
}) {
  return (
    <Ploca naslov={`${ime} radi samostalno`} onZatvori={onOdustani}>
      <div className="flex flex-col gap-2">
        <p className="pb-1 text-tekst-2">Što s terminom u {termin.vrijeme}?</p>
        <Gumb className="h-auto! flex-col gap-0.5! py-3" onClick={onOstavi}>
          <span>Ostavi u terminu</span>
          <span className="text-sm font-normal">
            {ime} ostaje u {termin.vrijeme}
          </span>
        </Gumb>
        <Gumb varijanta="sporedni" className="h-auto! flex-col gap-0.5! py-3" onClick={onMakni}>
          <span>Makni iz termina</span>
          <span className="text-sm font-normal text-tekst-2">{termin.vrijeme} je slobodno, možeš dodati nekog drugog</span>
        </Gumb>
        <Gumb varijanta="sporedni" onClick={onOdustani}>
          Odustani
        </Gumb>
      </div>
    </Ploca>
  );
}
