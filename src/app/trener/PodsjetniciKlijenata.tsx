"use client";

import { useEffect, useState } from "react";
import { Ploca } from "@/components/Ploca";
import { Gumb, Poruka, Ucitavanje } from "@/components/ui";
import { prevediGresku } from "@/lib/greske";
import { supabase } from "@/lib/supabase/client";

type Red = { id: string; ime: string; nacin: string; podsjetnici: boolean; imaUredjaj: boolean };

/** Trener bira koji klijenti dobivaju večernji podsjetnik (20:00) kad nešto nije upisano. */
export function PodsjetniciKlijenata() {
  const [otvoreno, setOtvoreno] = useState(false);
  return (
    <>
      <Gumb varijanta="sporedni" onClick={() => setOtvoreno(true)}>
        🔔 Tko dobiva podsjetnike
      </Gumb>
      {otvoreno && <Popis onZatvori={() => setOtvoreno(false)} />}
    </>
  );
}

function Popis({ onZatvori }: { onZatvori: () => void }) {
  const [redovi, setRedovi] = useState<Red[] | null>(null);
  const [greska, setGreska] = useState<string | null>(null);
  const [sprema, setSprema] = useState(false);

  useEffect(() => {
    let aktivno = true;
    supabase()
      .rpc("popis_podsjetnika")
      .then(({ data, error }) => {
        if (!aktivno) return;
        if (error) return setGreska(prevediGresku(error.message));
        setRedovi(
          ((data as Record<string, unknown>[] | null) ?? [])
            .map((r) => ({
              id: String(r.id),
              ime: String(r.ime ?? "Klijent"),
              nacin: String(r.nacin ?? "uzivo"),
              podsjetnici: r.podsjetnici !== false,
              imaUredjaj: r.ima_uredjaj === true,
            }))
            .sort((a, b) => a.ime.localeCompare(b.ime, "hr")),
        );
      });
    return () => {
      aktivno = false;
    };
  }, []);

  async function postavi(ids: string[], ukljuceni: boolean) {
    setGreska(null);
    setSprema(true);
    const { error } = await supabase().rpc("postavi_podsjetnike", { p_klijenti: ids, p_ukljuceni: ukljuceni });
    setSprema(false);
    if (error) return setGreska(prevediGresku(error.message));
    setRedovi((rr) => rr?.map((r) => (ids.includes(r.id) ? { ...r, podsjetnici: ukljuceni } : r)) ?? null);
  }

  const ukljucenih = redovi?.filter((r) => r.podsjetnici).length ?? 0;

  return (
    <Ploca naslov="Tko dobiva podsjetnike" onZatvori={onZatvori}>
      <div className="flex flex-col gap-4">
        <p className="-mt-2 text-sm text-tekst-2">
          Podsjetnik stiže u 20:00 kad klijent nije upisao online trening, obroke, težinu ili mjere. Poruke i promjene
          termina stižu svima, neovisno o ovome.
        </p>
        {greska && <Poruka tip="greska">{greska}</Poruka>}
        {redovi === null ? (
          !greska && <Ucitavanje />
        ) : redovi.length === 0 ? (
          <Poruka>Još nema klijenata.</Poruka>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">
                Uključeno {ukljucenih} od {redovi.length}
              </p>
              <button
                type="button"
                disabled={sprema}
                onClick={() => {
                  const ukljuci = ukljucenih < redovi.length;
                  void postavi(redovi.filter((r) => r.podsjetnici !== ukljuci).map((r) => r.id), ukljuci);
                }}
                className="h-10 text-sm font-semibold text-vatra disabled:opacity-50"
              >
                {ukljucenih < redovi.length ? "Uključi sve" : "Isključi sve"}
              </button>
            </div>
            <div className="flex flex-col gap-2">
              {redovi.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="switch"
                  aria-checked={r.podsjetnici}
                  disabled={sprema}
                  onClick={() => postavi([r.id], !r.podsjetnici)}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-rub bg-povrsina-2 px-4 py-2.5 text-left"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.ime}</span>
                    <span className="block text-xs text-tekst-2">
                      {r.nacin === "online" ? "Online" : "Uživo"}
                      {!r.imaUredjaj && " · nema uključene obavijesti na mobitelu"}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`relative h-7 w-12 shrink-0 rounded-full transition ${r.podsjetnici ? "bg-vatra" : "bg-zinc-700"}`}
                  >
                    <span
                      className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white transition-transform ${
                        r.podsjetnici ? "translate-x-5" : ""
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Ploca>
  );
}
