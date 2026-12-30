"use client";

import { useRef, useState, type DragEvent } from "react";
import { danMjesec, dodajDane, vrijemeZagreb } from "@/lib/datum";
import { bojaKlijenta } from "@/lib/boje";
import { Lokot } from "@/components/Lokot";
import { kljucTreninga, kratkeSkupine } from "@/lib/kalendar";
import { bezSata, jePomaknut, maknutIzSatnice, type Termin } from "@/lib/raspored";
import { DANI_KRATKO } from "@/lib/treninzi";
import { usePovlacenjePrstom } from "./usePovlacenjePrstom";

const VISINA_SATA = 48; // px
const PRVI_SAT = 7;
const ZADNJI_SAT = 23; // zadnji red počinje u 22:00 i završava u 23:00

/** 495 -> "08:15" */
function uVrijeme(min: number) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Kamo je termin ispušten: na mjesto (dan + minute) ili na drugi termin (računalo: zamjena, mobitel: pitanje). */
type Cilj = { datum: string; min: number } | { kljuc: string };
export type CiljPremjestanja = { datum: string; vrijeme: string } | { zamjena: Termin };

function minute(vrijeme: string) {
  const [h, m] = vrijeme.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** Termini jednog dana raspoređeni u stupce kad se preklapaju. */
function rasporedi(termini: Termin[]) {
  const redom = [...termini].sort((a, b) => minute(a.vrijeme) - minute(b.vrijeme));
  const rez: { t: Termin; stupac: number; stupaca: number }[] = [];
  let skupina: { t: Termin; stupac: number }[] = [];
  let krajSkupine = -1;
  const zatvori = () => {
    const stupaca = Math.max(1, ...skupina.map((x) => x.stupac + 1));
    rez.push(...skupina.map((x) => ({ ...x, stupaca })));
    skupina = [];
  };
  for (const t of redom) {
    const pocetak = minute(t.vrijeme);
    const kraj = pocetak + t.trajanje;
    if (pocetak >= krajSkupine && skupina.length) zatvori();
    // prvi stupac u kojem je prethodni termin već završio
    const zauzeti = skupina.filter((x) => minute(x.t.vrijeme) + x.t.trajanje > pocetak).map((x) => x.stupac);
    let stupac = 0;
    while (zauzeti.includes(stupac)) stupac++;
    skupina.push({ t, stupac });
    krajSkupine = Math.max(krajSkupine, kraj);
  }
  if (skupina.length) zatvori();
  return rez;
}

/**
 * Tjedna mreža termina (Pon–Ned × sati).
 * Dodir na termin otvara radnje, dodir na prazno polje dodaje novi termin.
 * Online treninzi (dani bez sata) su u traci „Online” iznad sati.
 */
export function TjednaMreza({
  pon,
  danas,
  termini: sviTermini,
  imena,
  onTermin,
  onPrazno,
  oznake = {},
  istaknut,
  boje = {},
  siroko = false,
  visinaMreze,
  onPremjesti,
  prstom = false,
  onPovlacenje,
  odabrana = [],
  onOdaberi,
  odabraniTermini = [],
  onOdaberiTermin,
  onPraznoOnline,
}: {
  pon: string;
  danas: string;
  termini: Termin[];
  imena: Record<string, string>;
  /** trening iz kalendara po terminu (ključ klijent|datum): skupine, je li završen i koliko je serija upisano */
  oznake?: Record<string, { skupine: string[]; zavrsen: boolean; nijeDosao?: boolean; upisano?: number; otkljucan?: boolean }>;
  /** filter: termini koji ne odgovaraju prikazuju se posivljeno */
  istaknut?: (t: Termin) => boolean;
  /** redni broj boje po klijentu */
  boje?: Record<string, number | null>;
  /** računalo: veća polja, puna imena i skupine */
  siroko?: boolean;
  /** puni zaslon: visina mreže u px (sati se rastegnu da stane cijeli dan) */
  visinaMreze?: number;
  /** termin se povuče na drugo mjesto (ili na drugi termin = zamjena) */
  onPremjesti?: (t: Termin, cilj: CiljPremjestanja) => void;
  /** mobitel: povlači se prstom (drži pa povuci), inače mišem */
  prstom?: boolean;
  /** mobitel: termin se upravo vuče (poruke se tada sklone da ne smetaju) */
  onPovlacenje?: (vuce: boolean) => void;
  /** računalo: polja odabrana Ctrl + klikom (više termina odjednom) */
  odabrana?: { datum: string; vrijeme: string }[];
  onOdaberi?: (datum: string, vrijeme: string) => void;
  /** računalo: termini označeni Ctrl + klikom (ključevi) – za brisanje više odjednom */
  odabraniTermini?: string[];
  onOdaberiTermin?: (t: Termin) => void;
  onTermin: (t: Termin) => void;
  onPrazno: (datum: string, vrijeme: string) => void;
  /** dodir na prazno mjesto u traci „Online” = novi online trening (samo kad postoje online klijenti) */
  onPraznoOnline?: (datum: string) => void;
}) {
  const dani = Array.from({ length: 7 }, (_, i) => dodajDane(pon, i));
  // treninzi bez sata (online i klijenti koji taj trening rade sami) idu u traku iznad sati, ostali u mrežu
  const online = sviTermini.filter(bezSata);
  const termini = sviTermini.filter((t) => !bezSata(t));
  const prviSat = Math.min(PRVI_SAT, ...termini.map((t) => Math.floor(minute(t.vrijeme) / 60)));
  const zadnjiSat = Math.max(ZADNJI_SAT, ...termini.map((t) => Math.ceil((minute(t.vrijeme) + t.trajanje) / 60)));
  const sati = Array.from({ length: zadnjiSat - prviSat }, (_, i) => prviSat + i);
  const visinaSata = visinaMreze
    ? Math.max(36, Math.min(96, Math.floor(visinaMreze / sati.length)))
    : siroko
      ? 60
      : VISINA_SATA;
  const visina = sati.length * visinaSata;
  const [h, m] = vrijemeZagreb(new Date().toISOString()).split(":").map(Number);
  const sadaPx = ((h * 60 + m - prviSat * 60) / 60) * visinaSata;
  const stupciMreze = siroko ? "grid-cols-[2.5rem_repeat(7,minmax(0,1fr))]" : "grid-cols-[1.75rem_repeat(7,minmax(0,1fr))]";

  // povlačenje termina (samo kad je onPremjesti zadan)
  const [vuceni, setVuceni] = useState<Termin | null>(null);
  const [cilj, setCilj] = useState<Cilj | null>(null);
  const odmakY = useRef(0); // gdje je termin uhvaćen (px od vrha termina)

  function ciljIz(e: DragEvent<HTMLDivElement>, datum: string): Cilj {
    const kljuc = (e.target as HTMLElement).closest("[data-termin]")?.getAttribute("data-termin");
    const drugi = kljuc && vuceni && kljuc !== vuceni.kljuc ? termini.find((x) => x.kljuc === kljuc) : undefined;
    // Ctrl/Shift = stavi uz drugi termin (u isto vrijeme), bez zamjene
    if (drugi && !drugi.otkazan && !e.ctrlKey && !e.shiftKey) return { kljuc: drugi.kljuc };
    const vrh = e.currentTarget.getBoundingClientRect().top;
    const min = Math.round((prviSat * 60 + ((e.clientY - vrh - odmakY.current) / visinaSata) * 60) / 15) * 15;
    return { datum, min: Math.max(0, Math.min(24 * 60 - (vuceni?.trajanje ?? 60), min)) };
  }

  /** boja termina: svaki klijent svoja, otkazan / nije došao sivo */
  function stilTermina(t: Termin) {
    const oznaka = oznake[kljucTreninga(t.klijentId, t.datum)];
    const b = bojaKlijenta(boje[t.klijentId]);
    return t.otkazan || oznaka?.nijeDosao
      ? { background: "rgba(63, 63, 70, 0.6)", borderColor: "rgb(82, 82, 91)", color: "#a1a1aa" }
      : { background: b.pozadina, borderColor: b.rub, color: b.tekst };
  }

  const isti = (a: Cilj | null, b: Cilj) =>
    a !== null && ("kljuc" in a && "kljuc" in b ? a.kljuc === b.kljuc : "min" in a && "min" in b && a.datum === b.datum && a.min === b.min);

  function pusti(e: DragEvent<HTMLDivElement>, datum: string) {
    e.preventDefault();
    const t = vuceni;
    const c = ciljIz(e, datum);
    setVuceni(null);
    setCilj(null);
    if (t) premjesti(t, c);
  }

  function premjesti(t: Termin, c: Cilj) {
    if (!onPremjesti) return;
    if ("kljuc" in c) {
      const drugi = termini.find((x) => x.kljuc === c.kljuc);
      if (drugi) onPremjesti(t, { zamjena: drugi });
      return;
    }
    const vrijeme = uVrijeme(c.min);
    if (c.datum !== t.datum || vrijeme !== t.vrijeme) onPremjesti(t, { datum: c.datum, vrijeme });
  }

  // ---------- povlačenje prstom (mobitel) ----------
  const okvir = useRef<HTMLDivElement>(null);
  const uzPrst = useRef<HTMLDivElement>(null); // natpis iznad prsta: kamo termin ide
  const ciljPrsta = useRef<Cilj | null>(null);

  /** Mjesto ispod prsta; null = izvan kalendara (termin ostaje gdje je). */
  function ciljPod(kljuc: string, x: number, y: number, odmak: number): Cilj | null {
    const t = termini.find((p) => p.kljuc === kljuc);
    const pod = document.elementFromPoint(x, y);
    if (!t || !pod || !okvir.current?.contains(pod)) return null;
    const drugi = pod.closest("[data-termin]")?.getAttribute("data-termin");
    if (drugi && drugi !== kljuc && termini.some((p) => p.kljuc === drugi && !p.otkazan)) return { kljuc: drugi };
    const stupci = [...okvir.current.querySelectorAll<HTMLElement>("[data-dan]")];
    const stupac = stupci.filter((s) => s.getBoundingClientRect().left <= x).pop() ?? stupci[0];
    const vrh = stupac?.getBoundingClientRect().top;
    if (vrh === undefined || y < vrh) return null;
    const min = Math.round((prviSat * 60 + ((y - vrh - odmak) / visinaSata) * 60) / 15) * 15;
    return { datum: stupac.dataset.dan!, min: Math.max(prviSat * 60, Math.min(zadnjiSat * 60 - t.trajanje, min)) };
  }

  const spusti = () => {
    ciljPrsta.current = null;
    setVuceni(null);
    setCilj(null);
    onPovlacenje?.(false);
  };

  usePovlacenjePrstom(okvir, prstom && Boolean(onPremjesti), {
    digni: (kljuc) => {
      setVuceni(termini.find((t) => t.kljuc === kljuc) ?? null);
      onPovlacenje?.(true);
    },
    pomak: (kljuc, x, y, odmak) => {
      if (uzPrst.current) {
        const px = Math.max(76, Math.min(window.innerWidth - 76, x));
        uzPrst.current.style.transform = `translate(${px}px, ${Math.max(8, y - 92)}px) translateX(-50%)`;
      }
      const c = ciljPod(kljuc, x, y, odmak);
      if (c === ciljPrsta.current || (c && isti(ciljPrsta.current, c))) return;
      ciljPrsta.current = c;
      setCilj(c);
    },
    pusti: (kljuc) => {
      const t = termini.find((p) => p.kljuc === kljuc);
      const c = ciljPrsta.current;
      spusti();
      if (t && c) premjesti(t, c);
    },
    odustani: spusti,
  });

  const drugiTermin = cilj && "kljuc" in cilj ? termini.find((t) => t.kljuc === cilj.kljuc) : undefined;
  const natpisPrsta = !cilj
    ? "Ostaje gdje je"
    : "min" in cilj
      ? `${DANI_KRATKO[dani.indexOf(cilj.datum)]} ${uVrijeme(cilj.min)}`
      : `→ ${(imena[drugiTermin?.klijentId ?? ""] ?? "Klijent").split(" ")[0]}`;

  return (
    <div ref={okvir} className={`-mx-2 select-none ${prstom ? "[-webkit-touch-callout:none]" : ""}`}>
      {prstom && (
        <div
          ref={uzPrst}
          aria-hidden="true"
          className={`pointer-events-none fixed top-0 left-0 z-[60] rounded-xl border border-white/70 bg-black/90 px-3 py-1.5 text-center leading-tight whitespace-nowrap text-white shadow-xl ${vuceni ? "" : "invisible"}`}
        >
          <span className="block text-xs text-zinc-300">{vuceni ? (imena[vuceni.klijentId] ?? "Klijent") : ""}</span>
          <span className="block text-lg font-bold tabular-nums">{natpisPrsta}</span>
        </div>
      )}
      {/* dani (mobitel u punom zaslonu: ostaju na vrhu dok se sati listaju) */}
      <div className={`grid ${stupciMreze} gap-px pb-1 ${prstom && visinaMreze ? "sticky top-0 z-[35] bg-pozadina" : ""}`}>
        <span />
        {dani.map((d, i) => (
          <div
            key={d}
            className={`flex flex-col items-center rounded-lg py-1 ${siroko ? "text-sm" : "text-xs"} ${d === danas ? "bg-vatra/15 text-orange-200" : "text-tekst-2"}`}
          >
            <span className="font-semibold">{DANI_KRATKO[i]}</span>
            <span className="tabular-nums">{danMjesec(d).split(".")[0]}.</span>
          </div>
        ))}
      </div>

      {/* bez sata: online treninzi i treninzi maknuti iz satnice (klijent trenira sam i sam upisuje serije) */}
      {(online.length > 0 || onPraznoOnline) && (
        <div className={`grid ${stupciMreze} gap-px pb-1`}>
          <span
            className={`flex items-center justify-center font-semibold tracking-wide text-sky-300 uppercase ${siroko ? "text-[10px]" : "text-[8px]"}`}
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            Sami
          </span>
          {dani.map((d) => (
            <div
              key={d}
              className={`flex min-h-9 flex-col gap-0.5 rounded-md border border-sky-500/25 p-0.5 ${d === danas ? "bg-vatra/5" : "bg-povrsina"}`}
            >
              {online
                .filter((t) => t.datum === d)
                .map((t) => {
                  const puno = imena[t.klijentId] ?? "Klijent";
                  const oznaka = oznake[kljucTreninga(t.klijentId, t.datum)];
                  const prigusen = istaknut ? !istaknut(t) : false;
                  const odabran = odabraniTermini.includes(t.kljuc);
                  return (
                    <button
                      key={t.kljuc}
                      type="button"
                      onClick={(e) => {
                        if (onOdaberiTermin && (e.ctrlKey || e.metaKey)) onOdaberiTermin(t);
                        else onTermin(t);
                      }}
                      aria-pressed={onOdaberiTermin ? odabran : undefined}
                      title={`${puno} · ${maknutIzSatnice(t) ? "samostalni trening" : "online trening"}${t.pravilo ? "" : " · samo jednom"}${
                        oznaka?.zavrsen
                          ? " · odrađen"
                          : oznaka?.upisano
                            ? " · klijent upisuje"
                            : oznaka?.nijeDosao
                              ? " · nije odradio"
                              : ""
                      }`}
                      className={`relative w-full overflow-hidden rounded-md border-2 px-0.5 py-0.5 text-left leading-tight shadow-sm active:scale-[0.97] ${
                        t.pravilo ? "border-solid" : "border-dashed"
                      } ${t.otkazan ? "line-through" : ""} ${prigusen ? "opacity-25" : ""} ${odabran ? "ring-2 ring-red-500" : ""}`}
                      style={stilTermina(t)}
                    >
                      <span className={`block truncate font-semibold ${siroko ? "text-sm" : "text-[11px]"}`}>
                        {oznaka?.zavrsen ? "✓ " : oznaka?.nijeDosao ? "✗ " : oznaka?.upisano ? "◐ " : ""}
                        {oznaka?.otkljucan && !oznaka.upisano && (
                          <Lokot otvoren className="mr-0.5 inline h-3 w-3 align-[-1px]" />
                        )}
                        {jePomaknut(t) && !maknutIzSatnice(t) ? "↻ " : ""}
                        {siroko ? puno : puno.split(" ")[0]}
                      </span>
                      {oznaka?.skupine.length ? (
                        <span className={`block truncate font-medium opacity-90 ${siroko ? "text-xs" : "text-[10px]"}`}>
                          {siroko ? oznaka.skupine.join(" · ") : kratkeSkupine(oznaka.skupine)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              {onPraznoOnline && (
                <button
                  type="button"
                  aria-label={`Novi online trening ${danMjesec(d)}`}
                  onClick={() => onPraznoOnline(d)}
                  className="flex min-h-6 flex-1 items-center justify-center rounded text-sm text-sky-300/50 active:bg-sky-500/20"
                >
                  +
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* sati */}
      <div className={`grid ${stupciMreze} gap-px`}>
        <div className="relative" style={{ height: visina }}>
          {sati.map((s, i) => (
            <span
              key={s}
              className={`absolute right-1 -translate-y-1/2 text-tekst-2 tabular-nums ${siroko ? "text-xs" : "text-[10px]"}`}
              style={{ top: i * visinaSata }}
            >
              {i === 0 ? "" : s}
            </span>
          ))}
        </div>
        {dani.map((d) => (
          <div
            key={d}
            data-dan={d}
            className={`relative overflow-hidden rounded-md ${d === danas ? "bg-vatra/5" : "bg-povrsina"}`}
            style={{ height: visina }}
            onDragOver={
              onPremjesti && vuceni
                ? (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const c = ciljIz(e, d);
                    if (!isti(cilj, c)) setCilj(c);
                  }
                : undefined
            }
            onDrop={onPremjesti && vuceni ? (e) => pusti(e, d) : undefined}
          >
            {sati.map((s, i) => (
              <button
                key={s}
                type="button"
                aria-label={`Novi termin ${danMjesec(d)} u ${s}:00`}
                onClick={(e) => {
                  const vrijeme = `${String(s).padStart(2, "0")}:00`;
                  // Ctrl (Mac: Cmd) + klik = označi polje, pa se doda više termina odjednom
                  if (onOdaberi && (e.ctrlKey || e.metaKey)) onOdaberi(d, vrijeme);
                  else onPrazno(d, vrijeme);
                }}
                className="absolute inset-x-0 border-t border-rub/60 active:bg-vatra/20"
                style={{ top: i * visinaSata, height: visinaSata }}
              />
            ))}

            {/* polja odabrana Ctrl + klikom */}
            {odabrana
              .filter((o) => o.datum === d)
              .map((o) => (
                <div
                  key={o.vrijeme}
                  className="pointer-events-none absolute inset-x-0.5 z-30 rounded-md border-2 border-vatra bg-vatra/25 px-1 text-xs font-semibold text-orange-100"
                  style={{ top: ((minute(o.vrijeme) - prviSat * 60) / 60) * visinaSata + 1, height: visinaSata - 2 }}
                >
                  ✓ {o.vrijeme}
                </div>
              ))}

            {/* gdje će termin sjesti kad se pusti */}
            {vuceni && cilj && "min" in cilj && cilj.datum === d && (
              <div
                className="pointer-events-none absolute inset-x-0.5 z-30 rounded-md border-2 border-dashed border-white/80 bg-white/10 px-1 text-xs font-semibold text-white"
                style={{
                  top: ((cilj.min - prviSat * 60) / 60) * visinaSata + 1,
                  height: Math.max(20, (vuceni.trajanje / 60) * visinaSata - 2),
                }}
              >
                {uVrijeme(cilj.min)}
              </div>
            )}

            {d === danas && sadaPx > 0 && sadaPx < visina && (
              <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-vatra-2" style={{ top: sadaPx }} />
            )}

            {rasporedi(termini.filter((t) => t.datum === d)).map(({ t, stupac, stupaca }) => {
              const vrh = ((minute(t.vrijeme) - prviSat * 60) / 60) * visinaSata;
              const vis = Math.max(20, (t.trajanje / 60) * visinaSata - 2);
              const puno = imena[t.klijentId] ?? "Klijent";
              // kad je više klijenata u isto vrijeme, stupac je uzak – inicijali (npr. „IB”)
              // na računalu ima mjesta: puno ime (ili ime kad se preklapaju)
              const ime = siroko
                ? stupaca > 1
                  ? puno.split(" ")[0]
                  : puno
                : stupaca > 1
                  ? puno
                      .split(" ")
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((d) => d[0]?.toUpperCase())
                      .join("")
                  : puno.split(" ")[0];
              const oznaka = oznake[kljucTreninga(t.klijentId, t.datum)];
              const prigusen = istaknut ? !istaknut(t) : false;
              // svaki klijent svoja boja; vrsta termina po rubu: isprekidan = samo jednom, ↻ = pomaknut, sivo = otkazan
              const stil = stilTermina(t);
              return (
                <button
                  key={t.kljuc}
                  type="button"
                  data-termin={t.kljuc}
                  data-povlaci={prstom && onPremjesti && !t.otkazan ? "" : undefined}
                  draggable={Boolean(onPremjesti) && !prstom && !t.otkazan}
                  onDragStart={(e) => {
                    odmakY.current = e.clientY - e.currentTarget.getBoundingClientRect().top;
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", t.kljuc);
                    setVuceni(t);
                  }}
                  onDragEnd={() => {
                    setVuceni(null);
                    setCilj(null);
                  }}
                  onClick={(e) => {
                    // Ctrl (Mac: Cmd) + klik = označi termin, pa se briše više termina odjednom
                    if (onOdaberiTermin && (e.ctrlKey || e.metaKey)) onOdaberiTermin(t);
                    else onTermin(t);
                  }}
                  aria-pressed={onOdaberiTermin ? odabraniTermini.includes(t.kljuc) : undefined}
                  title={`${imena[t.klijentId] ?? "Klijent"} · ${t.vrijeme}${t.pravilo ? "" : " · samo jednom"}${oznaka?.nijeDosao ? " · nije došao" : ""}`}
                  className={`absolute z-20 overflow-hidden rounded-md border-2 px-0.5 text-left leading-tight shadow-sm active:scale-[0.97] ${
                    t.pravilo ? "border-solid" : "border-dashed"
                  } ${t.otkazan ? "line-through" : ""} ${prigusen || vuceni?.kljuc === t.kljuc ? "opacity-25" : ""} ${
                    cilj && "kljuc" in cilj && cilj.kljuc === t.kljuc ? "ring-2 ring-white ring-offset-1 ring-offset-black" : ""
                  } ${
                    odabraniTermini.includes(t.kljuc) ? "ring-2 ring-red-500" : ""
                  } ${onPremjesti && !t.otkazan ? "cursor-grab" : ""}`}
                  style={{
                    ...stil,
                    top: vrh + 1,
                    height: vis,
                    left: `calc(${(stupac / stupaca) * 100}% + 1px)`,
                    width: `calc(${100 / stupaca}% - 2px)`,
                  }}
                >
                  {odabraniTermini.includes(t.kljuc) && (
                    // označen za brisanje (Ctrl + klik)
                    <span
                      className="pointer-events-none absolute inset-0 flex items-start justify-end bg-red-500/50 p-0.5 text-xs"
                      aria-hidden="true"
                    >
                      🗑
                    </span>
                  )}
                  <span className={`block truncate font-semibold ${siroko ? "text-sm" : "text-[11px]"}`}>
                    {oznaka?.zavrsen ? "✓ " : oznaka?.nijeDosao ? "✗ " : oznaka?.otkljucan && oznaka.upisano ? "◐ " : ""}
                    {jePomaknut(t) ? "↻ " : ""}
                    {oznaka?.otkljucan && !oznaka.upisano && <Lokot otvoren className="mr-0.5 inline h-3 w-3 align-[-1px]" />}
                    {ime}
                  </span>
                  {siroko ? (
                    <>
                      {vis >= 38 && oznaka?.skupine.length ? (
                        <span className="block truncate text-xs font-medium opacity-90">{oznaka.skupine.join(" · ")}</span>
                      ) : null}
                      {(vis >= 56 || (vis >= 38 && !oznaka?.skupine.length)) && (
                        <span className="block truncate text-xs opacity-80 tabular-nums">{t.vrijeme}</span>
                      )}
                    </>
                  ) : (
                    vis >= 34 &&
                    (oznaka?.skupine.length ? (
                      <span className="block truncate text-[10px] font-medium opacity-90">{kratkeSkupine(oznaka.skupine)}</span>
                    ) : (
                      stupaca === 1 && <span className="block truncate text-[10px] opacity-80 tabular-nums">{t.vrijeme}</span>
                    ))
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
