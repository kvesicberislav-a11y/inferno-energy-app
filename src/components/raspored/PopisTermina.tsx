"use client";

import { Lokot } from "@/components/Lokot";
import { danasZagreb, opisDana } from "@/lib/datum";
import { jeOnline, jePomaknut, maknutIzSatnice, type Termin } from "@/lib/raspored";

/** Termini grupirani po danima. Ako je `onOdabir` zadan, termin se može dodirnuti (trener). */
export function PopisTermina({
  termini,
  imena,
  prikaziIme,
  onOdabir,
  prazno = "Nema termina.",
  samostalni,
}: {
  termini: Termin[];
  imena?: Record<string, string>;
  prikaziIme: boolean;
  onOdabir?: (t: Termin) => void;
  prazno?: string;
  /** klijent: datumi treninga koje mu je trener otključao (radi ih sam) → je li već odrađen */
  samostalni?: Map<string, boolean>;
}) {
  const danas = danasZagreb();
  if (termini.length === 0) return <p className="text-sm text-tekst-2">{prazno}</p>;

  const dani = [...new Set(termini.map((t) => t.datum))];
  return (
    <div className="flex flex-col gap-3">
      {dani.map((d) => (
        <div key={d} className="flex flex-col gap-1.5">
          <p className={`text-sm font-semibold ${d === danas ? "text-vatra" : "text-tekst-2"}`}>
            {d === danas ? "Danas · " : ""}
            {opisDana(d)}
          </p>
          {termini
            .filter((t) => t.datum === d)
            .map((t) => {
              const maknut = maknutIzSatnice(t);
              const mojUpis = !t.otkazan && Boolean(samostalni?.has(t.datum));
              const pomaknut = jePomaknut(t) && !maknut && !mojUpis;
              const sadrzaj = (
                <>
                  <span
                    className={`w-14 shrink-0 font-bold tabular-nums ${jeOnline(t) ? "text-sm text-sky-300" : "text-lg"} ${t.otkazan ? "text-tekst-2 line-through" : ""}`}
                  >
                    {mojUpis || maknut ? (
                      <Lokot otvoren={mojUpis && !samostalni!.get(t.datum)} className="h-6 w-6 text-vatra" />
                    ) : jeOnline(t) ? (
                      "Online"
                    ) : (
                      t.vrijeme
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${t.otkazan ? "text-tekst-2 line-through" : ""}`}>
                      {prikaziIme ? (imena?.[t.klijentId] ?? "Klijent") : mojUpis ? "Radiš samostalno" : maknut ? "Samostalni trening" : "Trening s trenerom"}
                    </span>
                    <span className="block truncate text-xs text-tekst-2">
                      {mojUpis
                        ? samostalni!.get(t.datum)
                          ? "odrađen"
                          : "upisuješ ti"
                        : maknut
                          ? "bez sata"
                          : jeOnline(t)
                            ? "online trening"
                            : `${t.trajanje} min`}
                      {t.otkazan ? " · otkazano" : pomaknut ? " · pomaknuto" : ""}
                      {!t.pravilo ? " · dodatni" : ""}
                      {t.napomena ? ` · ${t.napomena}` : ""}
                    </span>
                  </span>
                  {t.otkazan ? (
                    <span className="shrink-0 rounded-lg bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-300">
                      otkazano
                    </span>
                  ) : pomaknut ? (
                    <span className="shrink-0 rounded-lg bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-200">
                      pomaknuto
                    </span>
                  ) : null}
                </>
              );
              const stil = "flex w-full items-center gap-3 rounded-2xl border border-rub bg-povrsina-2 px-3 py-2.5 text-left";
              return onOdabir ? (
                <button key={t.kljuc} type="button" onClick={() => onOdabir(t)} className={`${stil} active:scale-[0.99]`}>
                  {sadrzaj}
                </button>
              ) : (
                <div key={t.kljuc} className={stil}>
                  {sadrzaj}
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
}
