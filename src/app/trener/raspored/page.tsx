"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Lokot } from "@/components/Lokot";
import { KopirajPlanove } from "@/components/raspored/KopirajPlanove";
import { KopirajRaspored } from "@/components/raspored/KopirajRaspored";
import { NoviTermin, type MjestoTermina } from "@/components/raspored/NoviTermin";
import { PitanjeZamjene } from "@/components/raspored/PitanjeZamjene";
import { TerminRadnje } from "@/components/raspored/TerminRadnje";
import { premjestiTermin, vratiTermin, type Rezultat } from "@/components/raspored/premjestanje";
import { TjednaMreza, type CiljPremjestanja } from "@/components/raspored/TjednaMreza";
import { TreningTermina } from "@/components/raspored/TreningTermina";
import { ocistiPlanoveBezTermina, useRaspored } from "@/components/raspored/useRaspored";
import { useDanas } from "@/components/useDanas";
import { Zaglavlje } from "@/components/Zaglavlje";
import { Zasticeno } from "@/components/Zasticeno";
import { Cip, Gumb, Poruka, Stranica, Ucitavanje } from "@/components/ui";
import { danMjesec, dodajDane, ponedjeljak, tjedanUGodini } from "@/lib/datum";
import { prevediGresku } from "@/lib/greske";
import { imeZaDatoteku } from "@/lib/izvoz/podaci";
import { mozeDijeliti, podijeli, preuzmi } from "@/lib/izvoz/spremi";
import { kljucTreninga } from "@/lib/kalendar";
import { BEZ_SATA, bezSata, jePomaknut, opisTermina, type Termin } from "@/lib/raspored";
import { supabase } from "@/lib/supabase/client";
import { MISICNE_SKUPINE, uSkupinu } from "@/lib/treninzi";

type Oznake = Record<
  string,
  { skupine: string[]; zavrsen: boolean; nijeDosao: boolean; upisano: number; otkljucan: boolean }
>;

/** prozor širok kao na računalu (isti prag kao Tailwind lg) */
const RACUNALO = "(min-width: 1024px)";
/** mobitel okrenut vodoravno (ili tablet): u punom zaslonu stanu puna imena i skupine */
const SIROK_ZASLON = "(min-width: 640px)";

function useSirina(upit: string) {
  return useSyncExternalStore(
    (javi) => {
      const m = window.matchMedia(upit);
      m.addEventListener("change", javi);
      return () => m.removeEventListener("change", javi);
    },
    () => window.matchMedia(upit).matches,
    () => false,
  );
}

/** Skupine i stanje treninga iz kalendara za tjedan (za oznake na terminima). */
function useOznake(od: string, doDana: string, verzija: number) {
  const [stanje, setStanje] = useState<{ kljuc: string; oznake: Oznake } | null>(null);
  const kljuc = `${od}|${doDana}|${verzija}`;
  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("treninzi")
      .select("klijent_id, datum, skupine, zavrsen, nije_dosao, samostalno, serije:odradjene_serije(count)")
      .eq("iz_kalendara", true)
      .gte("datum", od)
      .lte("datum", doDana)
      .then(({ data }) => {
        if (!aktivno) return;
        const oznake: Oznake = {};
        for (const r of data ?? []) {
          oznake[kljucTreninga(String(r.klijent_id), String(r.datum))] = {
            skupine: Array.isArray(r.skupine) ? r.skupine.map(uSkupinu) : [],
            zavrsen: Boolean(r.zavrsen),
            nijeDosao: Boolean(r.nije_dosao),
            otkljucan: r.samostalno === true && !r.zavrsen && !r.nije_dosao,
            // online: koliko je serija klijent već upisao (◐ dok trening nije završen)
            upisano: Number((r.serije as { count?: number }[] | null)?.[0]?.count ?? 0),
          };
        }
        setStanje({ kljuc, oznake });
      });
    return () => {
      aktivno = false;
    };
  }, [od, doDana, kljuc]);
  return stanje?.oznake ?? {};
}

/** Ima li aktivnih online klijenata (tada se u kalendaru mogu dodavati online treninzi). */
function useImaOnline() {
  const [ima, setIma] = useState(false);
  useEffect(() => {
    let aktivno = true;
    supabase()
      .from("profili")
      .select("id", { count: "exact", head: true })
      .eq("uloga", "klijent")
      .eq("nacin", "online")
      .eq("aktivan", true)
      .is("arhivirano", null)
      .then(({ count }) => {
        if (aktivno) setIma((count ?? 0) > 0);
      });
    return () => {
      aktivno = false;
    };
  }, []);
  return ima;
}

function TjedniRaspored() {
  const danas = useDanas();
  const [pon, setPon] = useState(() => ponedjeljak(danas));
  const ned = dodajDane(pon, 6);
  const { raspored, osvjezi } = useRaspored(null, pon, ned);
  const [verzijaOznaka, setVerzijaOznaka] = useState(0);
  const oznake = useOznake(pon, ned, verzijaOznaka);
  const [trening, setTrening] = useState<Termin | null>(null);
  const [radnje, setRadnje] = useState<Termin | null>(null);
  const [novi, setNovi] = useState<MjestoTermina[] | null>(null);
  // novi online trening (dan bez sata) – dodir na prazno mjesto u traci „Sami”
  const [noviOnline, setNoviOnline] = useState<MjestoTermina[] | null>(null);
  const imaOnline = useImaOnline();
  // „+ Osoba” u postojećem terminu: novi termin s istim danom, vremenom, trajanjem i ponavljanjem
  const [uIstiTermin, setUIstiTermin] = useState<Termin | null>(null);
  // računalo: Ctrl + klik na prazna polja označi više termina, pa se dodaju odjednom
  const [odabir, setOdabir] = useState<MjestoTermina[]>([]);
  // računalo: Ctrl + klik na postojeće termine označi ih, pa se brišu odjednom
  const [zaBrisanje, setZaBrisanje] = useState<Termin[]>([]);
  const [obavijest, setObavijest] = useState<string | null>(null);
  const [klijentFiltar, setKlijentFiltar] = useState<string>("");
  const [imeFiltra, setImeFiltra] = useState<string>("");
  const [skupineFiltar, setSkupineFiltar] = useState<string[]>([]);
  const [kopiranje, setKopiranje] = useState(false);
  const [kopiranjeRasporeda, setKopiranjeRasporeda] = useState(false);
  // PDF rasporeda (za klijente bez aplikacije): preuzme se, a na mobitelu se može i poslati
  const [pdf, setPdf] = useState<{ pon: string; blob: Blob; ime: string } | null>(null);
  const [pdfRadi, setPdfRadi] = useState(false);
  const [greskaPdf, setGreskaPdf] = useState<string | null>(null);
  // povlačenje termina: zadnja promjena se može poništiti
  const [premjesta, setPremjesta] = useState(false);
  const [povlaci, setPovlaci] = useState(false); // mobitel: termin je na prstu
  // mobitel: termin je pušten na drugog klijenta – pita se „Zajedno / Zamijeni / Odustani”
  const [pitanje, setPitanje] = useState<{ termin: Termin; drugi: Termin } | null>(null);
  const [ponisti, setPonisti] = useState<{
    opis: string;
    vrati: () => Promise<Rezultat[]>;
    /** poruka nakon „Poništi” */
    vraceno?: string;
    /** termin iz kojeg je klijent maknut – nudi se „Dodaj drugog” */
    slobodno?: Termin;
  } | null>(null);
  // klijent je maknut iz termina (radi sam) – u oslobođeni termin ide netko drugi
  const [uSlobodno, setUSlobodno] = useState<Termin | null>(null);

  useEffect(() => {
    if (!ponisti) return;
    const t = setTimeout(() => setPonisti(null), 20_000);
    return () => clearTimeout(t);
  }, [ponisti]);
  const [brise, setBrise] = useState(false);
  const [greskaBrisanja, setGreskaBrisanja] = useState<string | null>(null);
  const racunalo = useSirina(RACUNALO);
  const sirokZaslon = useSirina(SIROK_ZASLON);
  // puni zaslon: samo raspored (bez zaglavlja i izbornika), preko cijelog ekrana
  const [puni, setPuni] = useState(false);
  // puni zaslon: visina slobodnog prostora za kalendar (prati promjenu veličine prozora)
  const [visinaPodrucja, setVisinaPodrucja] = useState(0);
  const podrucje = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVisinaPodrucja(Math.floor(e.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    // Esc ili izlaz iz punog zaslona preglednika vraća običan prikaz
    const naPromjenu = () => {
      if (!document.fullscreenElement) setPuni(false);
    };
    document.addEventListener("fullscreenchange", naPromjenu);
    return () => document.removeEventListener("fullscreenchange", naPromjenu);
  }, []);

  useEffect(() => {
    // u punom zaslonu poruka ne smije dugo prekrivati kalendar
    if (!puni || !obavijest) return;
    const t = setTimeout(() => setObavijest(null), 8_000);
    return () => clearTimeout(t);
  }, [puni, obavijest]);

  // mobitel, običan prikaz: poruke nakon povlačenja (i „Poništi”) su na dnu ekrana, jer je vrh stranice izvan pogleda
  const [plutaju, setPlutaju] = useState(false);
  useEffect(() => {
    if (!plutaju || premjesta || ponisti) return;
    const t = setTimeout(() => {
      setPlutaju(false);
      setObavijest(null);
    }, 8_000);
    return () => clearTimeout(t);
  }, [plutaju, premjesta, ponisti]);

  const imaOdabir = odabir.length > 0 || zaBrisanje.length > 0;
  useEffect(() => {
    // Esc poništi odabir polja i termina
    if (!imaOdabir) return;
    const naTipku = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOdabir([]);
        setZaBrisanje([]);
      }
    };
    window.addEventListener("keydown", naTipku);
    return () => window.removeEventListener("keydown", naTipku);
  }, [imaOdabir]);

  function odaberiTermin(t: Termin) {
    setZaBrisanje((o) => (o.some((x) => x.kljuc === t.kljuc) ? o.filter((x) => x.kljuc !== t.kljuc) : [...o, t]));
  }

  /** Obriši termine označene Ctrl + klikom. Stalni termin nestaje samo taj dan, kao „Obriši samo ovaj termin”. */
  async function obrisiOdabrane() {
    const za = zaBrisanje;
    if (za.length === 0) return;
    if (
      !window.confirm(
        `Obrisati ${za.length} ${za.length === 1 ? "termin" : "termina"}?

` + "Planovi treninga bez upisanih serija se brišu, upisane serije ostaju.",
      )
    ) {
      return;
    }
    setGreskaBrisanja(null);
    setBrise(true);
    const sb = supabase();
    const iznimke = za
      .filter((t) => t.pravilo)
      .map((t) => ({
        pravilo_id: t.pravilo!.id,
        datum: t.izvorniDatum ?? t.datum,
        otkazan: true,
        obrisan: true,
        novi_datum: null,
        novo_vrijeme: null,
      }));
    const dodatni = za.filter((t) => t.dodatni).map((t) => t.dodatni!.id);
    const rez = await Promise.all([
      iznimke.length
        ? sb.from("termini_iznimke").upsert(iznimke, { onConflict: "pravilo_id,datum" })
        : Promise.resolve({ error: null }),
      dodatni.length ? sb.from("termini_dodatni").delete().in("id", dodatni) : Promise.resolve({ error: null }),
    ]);
    const g = rez.find((r) => r.error)?.error;
    if (!g) {
      // plan bez termina ide s terminom (od najranijeg obrisanog dana tog klijenta)
      const odDana = new Map<string, string>();
      for (const t of za) {
        const d = [t.datum, t.izvorniDatum ?? t.datum].sort()[0];
        if (!odDana.has(t.klijentId) || d < odDana.get(t.klijentId)!) odDana.set(t.klijentId, d);
      }
      await Promise.all([...odDana].map(([k, od]) => ocistiPlanoveBezTermina(k, od).catch(() => undefined)));
    }
    setBrise(false);
    if (g) return setGreskaBrisanja(prevediGresku(g.message));
    gotovo(`Obrisano ${za.length} ${za.length === 1 ? "termin" : "termina"}.`);
  }

  function odaberiPolje(datum: string, vrijeme: string) {
    setOdabir((o) =>
      o.some((x) => x.datum === datum && x.vrijeme === vrijeme)
        ? o.filter((x) => !(x.datum === datum && x.vrijeme === vrijeme))
        : [...o, { datum, vrijeme }],
    );
  }

  async function ukljuciPuniZaslon() {
    setPuni(true);
    await document.documentElement.requestFullscreen?.().catch(() => undefined);
    if (racunalo || !document.fullscreenElement) return;
    // mobitel (Android): aplikacija je inače uvijek uspravna, a u punom zaslonu se smije okrenuti.
    // Izlaskom iz punog zaslona to prestaje. iPhone se okreće sam (ako okretanje nije zaključano).
    const smjer = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    await smjer.lock?.("any").catch(() => undefined);
  }

  async function iskljuciPuniZaslon() {
    setPuni(false);
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
  }

  /** Obriši sve termine prikazanog tjedna (ili samo odabranog klijenta). Stalni termini nestaju samo ovaj tjedan. */
  async function obrisiTjedan() {
    if (!raspored) return;
    const za = raspored.termini.filter((t) => !klijentFiltar || t.klijentId === klijentFiltar);
    if (za.length === 0) return;
    const tko = klijentFiltar ? ` za ${raspored.imena[klijentFiltar] ?? "klijenta"}` : "";
    if (
      !window.confirm(
        `Obrisati sve termine u tjednu ${danMjesec(pon)} – ${danMjesec(ned)}${tko} (${za.length})?

` +
          "Stalni termini nestaju samo ovaj tjedan, sljedeći tjedni ostaju. " +
          "Planovi treninga bez upisanih serija se brišu, upisane serije ostaju.",
      )
    ) {
      return;
    }
    setGreskaBrisanja(null);
    setBrise(true);
    const sb = supabase();
    const iznimke = za
      .filter((t) => t.pravilo)
      .map((t) => ({
        pravilo_id: t.pravilo!.id,
        datum: t.izvorniDatum ?? t.datum,
        otkazan: true,
        obrisan: true,
        novi_datum: null,
        novo_vrijeme: null,
      }));
    const dodatni = za.filter((t) => t.dodatni).map((t) => t.dodatni!.id);
    const rez = await Promise.all([
      iznimke.length
        ? sb.from("termini_iznimke").upsert(iznimke, { onConflict: "pravilo_id,datum" })
        : Promise.resolve({ error: null }),
      dodatni.length ? sb.from("termini_dodatni").delete().in("id", dodatni) : Promise.resolve({ error: null }),
    ]);
    const g = rez.find((r) => r.error)?.error;
    if (!g) {
      await Promise.all([...new Set(za.map((t) => t.klijentId))].map((k) => ocistiPlanoveBezTermina(k, pon).catch(() => undefined)));
    }
    setBrise(false);
    if (g) return setGreskaBrisanja(prevediGresku(g.message));
    gotovo(`Obrisano ${za.length} ${za.length === 1 ? "termin" : "termina"} u tjednu ${danMjesec(pon)} – ${danMjesec(ned)}.`);
  }

  function osvjeziSve() {
    osvjezi();
    setVerzijaOznaka((v) => v + 1);
  }

  /** Termin povučen prstom: kad se pusti na drugog klijenta, prvo se pita (na mobitelu nema tipke Ctrl). */
  function naPustiPrstom(t: Termin, cilj: CiljPremjestanja) {
    if (!("zamjena" in cilj) || cilj.zamjena.klijentId === t.klijentId) return void naPremjesti(t, cilj);
    const drugi = cilj.zamjena;
    if (drugi.datum === t.datum && drugi.vrijeme === t.vrijeme) return; // već su zajedno
    setPitanje({ termin: t, drugi });
  }

  /**
   * Povučen termin: na prazno mjesto = premjesti, na drugi termin = zamjena mjesta.
   * `uz` = klijent uz kojeg se stavlja (isti termin), samo za poruku.
   */
  async function naPremjesti(t: Termin, cilj: CiljPremjestanja, uz?: Termin) {
    setPlutaju(!racunalo);
    const ime = (k: string) => (raspored?.imena[k] ?? "Klijent").split(" ")[0];
    setObavijest(null);
    setGreskaBrisanja(null);
    setPonisti(null);
    let rez: Rezultat[];
    let opis: string;
    let vrati: () => Promise<Rezultat[]>;
    setPremjesta(true);
    if ("zamjena" in cilj) {
      const b = cilj.zamjena;
      if (b.klijentId === t.klijentId) {
        setPremjesta(false);
        return setGreskaBrisanja("To je termin istog klijenta – povuci ga na prazno mjesto.");
      }
      const prvi = await premjestiTermin(t, b.datum, b.vrijeme);
      const drugi = prvi.greska ? null : await premjestiTermin(b, t.datum, t.vrijeme);
      // ako drugi ne uspije, prvi se vraća (da ne ostanu napola zamijenjeni)
      if (drugi?.greska) await vratiTermin(t, b.datum);
      rez = drugi ? [prvi, drugi] : [prvi];
      opis = `${ime(t.klijentId)} i ${ime(b.klijentId)} su zamijenili termine.`;
      vrati = async () => [await vratiTermin(t, b.datum), await vratiTermin(b, t.datum)];
    } else {
      rez = [await premjestiTermin(t, cilj.datum, cilj.vrijeme)];
      opis = uz
        ? `${ime(t.klijentId)} i ${ime(uz.klijentId)} su u istom terminu: ${opisTermina(cilj)}.`
        : `${ime(t.klijentId)}: termin je premješten na ${opisTermina(cilj)}.`;
      vrati = async () => [await vratiTermin(t, cilj.datum)];
    }
    setPremjesta(false);
    osvjeziSve();
    const greska = rez.find((r) => r.greska)?.greska;
    if (greska) return setGreskaBrisanja(greska);
    const upozorenja = rez.map((r) => r.upozorenje).filter(Boolean).join(" ");
    setPonisti({ opis: upozorenja ? `${opis} ${upozorenja}` : opis, vrati });
  }

  /** Klijenti u istom terminu (dan i vrijeme), uključujući i tog klijenta. */
  const uIstomTerminu = (t: Termin) => [
    ...new Set(
      (raspored?.termini ?? [])
        .filter((x) => x.datum === t.datum && x.vrijeme === t.vrijeme && !x.otkazan)
        .map((x) => x.klijentId)
        .concat(t.klijentId),
    ),
  ];

  /** Klijent radi sam: trening ostaje taj dan, ali bez sata, pa je njegov termin slobodan. */
  async function makniIzTermina(t: Termin) {
    setTrening(null);
    setPlutaju(!racunalo);
    setObavijest(null);
    setPremjesta(true);
    const rez = await premjestiTermin(t, t.datum, BEZ_SATA);
    setPremjesta(false);
    osvjeziSve();
    if (rez.greska) return setGreskaBrisanja(rez.greska);
    const ime = (raspored?.imena[t.klijentId] ?? "Klijent").split(" ")[0];
    setPonisti({
      opis: `${ime} radi samostalno. ${uIstomTerminu(t).length > 1 ? "Ostali su i dalje u terminu" : "Slobodan je termin"} u ${t.vrijeme}.`,
      vrati: async () => [await vratiTermin(t, t.datum)],
      vraceno: `${ime} je opet u terminu u ${t.vrijeme}. Trening je i dalje otključan.`,
      slobodno: t,
    });
  }

  async function ponistiPremjestanje() {
    if (!ponisti) return;
    const p = ponisti;
    setPlutaju(!racunalo);
    setPonisti(null);
    setPremjesta(true);
    const rez = await p.vrati();
    setPremjesta(false);
    osvjeziSve();
    const greska = rez.find((r) => r.greska)?.greska;
    if (greska) setGreskaBrisanja(`Poništavanje nije uspjelo: ${greska}`);
    else setObavijest(p.vraceno ?? "Vraćeno kako je bilo.");
  }

  function gotovo(poruka: string) {
    setRadnje(null);
    setTrening(null);
    setNovi(null);
    setNoviOnline(null);
    setUIstiTermin(null);
    setOdabir([]);
    setZaBrisanje([]);
    setKopiranjeRasporeda(false);
    setObavijest(poruka);
    osvjezi();
    setVerzijaOznaka((v) => v + 1);
  }

  const aktivniTermini = raspored?.termini.filter((t) => !t.otkazan) ?? [];
  const brojKlijenata = new Set(aktivniTermini.map((t) => t.klijentId)).size;
  const ovajTjedan = pon === ponedjeljak(danas);
  const { tjedan, godina } = tjedanUGodini(pon);

  /** PDF rasporeda prikazanog tjedna – svi klijenti, ili samo odabrani u filtru. */
  async function izveziPdf() {
    if (!raspored) return;
    setGreskaPdf(null);
    setPdfRadi(true);
    try {
      const { napraviPdfRasporeda } = await import("@/lib/izvoz/rasporedPdf");
      const zaKoga = klijentFiltar ? (raspored.imena[klijentFiltar] ?? "Klijent") : undefined;
      const blob = await napraviPdfRasporeda({
        pon,
        // PDF je raspored termina u teretani – treninzi bez sata (online i samostalni) ne idu u njega
        termini: raspored.termini.filter((t) => !bezSata(t) && (!klijentFiltar || t.klijentId === klijentFiltar)),
        imena: raspored.imena,
        boje: raspored.boje,
        zaKoga,
      });
      const ime = `INFERNO_raspored_${godina}_tjedan_${tjedan}${zaKoga ? `_${imeZaDatoteku(zaKoga)}` : ""}.pdf`;
      preuzmi(blob, ime);
      setPdf({ pon, blob, ime });
    } catch (e) {
      setGreskaPdf(`PDF nije uspio: ${e instanceof Error ? e.message : "nepoznata greška"}`);
    } finally {
      setPdfRadi(false);
    }
  }

  async function posaljiPdf() {
    if (!pdf) return;
    try {
      await podijeli(pdf.blob, pdf.ime, `Raspored – ${tjedan}. tjedan ${godina}`);
    } catch {
      setGreskaPdf("Slanje nije uspjelo. PDF je u mapi Preuzimanja, pošalji ga odande.");
    }
  }

  // filter: klijent i/ili mišićne skupine (termin je istaknut ako trening ima barem jednu odabranu skupinu)
  const skupineTermina = (t: Termin) => oznake[kljucTreninga(t.klijentId, t.datum)]?.skupine ?? [];
  const odgovaraKlijentu = (t: Termin) => !klijentFiltar || t.klijentId === klijentFiltar;
  const istaknut = (t: Termin) =>
    odgovaraKlijentu(t) && (skupineFiltar.length === 0 || skupineTermina(t).some((s) => skupineFiltar.includes(s)));
  const imaFiltar = Boolean(klijentFiltar) || skupineFiltar.length > 0;
  const klijentiTjedna = raspored
    ? [...new Set(raspored.termini.map((t) => t.klijentId))]
        .map((id) => ({ id, ime: raspored.imena[id] ?? "Klijent" }))
        .sort((a, b) => a.ime.localeCompare(b.ime, "hr"))
    : [];
  // odabrani klijent ostaje u popisu i u tjednu u kojem nema termina
  if (klijentFiltar && !klijentiTjedna.some((k) => k.id === klijentFiltar)) {
    klijentiTjedna.unshift({ id: klijentFiltar, ime: imeFiltra || "Odabrani klijent" });
  }
  const brojPoSkupini = skupineFiltar.map((s) => ({
    s,
    n: aktivniTermini.filter((t) => odgovaraKlijentu(t) && skupineTermina(t).includes(s)).length,
  }));

  // ---------- dijelovi (isti u običnom prikazu i u punom zaslonu) ----------
  const strelica = (smjer: -1 | 1, mali = false) => (
    <button
      type="button"
      aria-label={smjer < 0 ? "Prethodni tjedan" : "Sljedeći tjedan"}
      onClick={() => setPon(dodajDane(pon, 7 * smjer))}
      className={`flex ${mali ? "h-10 w-10 text-xl" : "h-12 w-12 text-2xl"} shrink-0 items-center justify-center rounded-2xl border border-rub bg-povrsina text-tekst-2 active:scale-95`}
    >
      {smjer < 0 ? "‹" : "›"}
    </button>
  );

  const kucica = (mali = false) => (
    <button
      type="button"
      aria-label="Natrag na ovaj tjedan"
      title="Natrag na ovaj tjedan"
      onClick={() => setPon(ponedjeljak(danas))}
      className={`flex ${mali ? "h-10 w-10" : "h-12 w-12"} shrink-0 items-center justify-center rounded-2xl border active:scale-95 ${
        ovajTjedan ? "border-rub bg-povrsina text-tekst-2 opacity-50" : "border-vatra bg-vatra/15 text-vatra"
      }`}
    >
      <svg viewBox="0 0 24 24" className={mali ? "h-5 w-5" : "h-6 w-6"} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 11.5 12 4l9 7.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10" strokeLinejoin="round" />
      </svg>
    </button>
  );

  const odabirKlijenta = (klasa: string) => (
    <select
      aria-label="Klijent"
      value={klijentFiltar}
      onChange={(e) => {
        setKlijentFiltar(e.target.value);
        setImeFiltra(raspored?.imena[e.target.value] ?? "");
      }}
      className={`rounded-2xl border border-rub bg-povrsina px-3 text-base text-tekst outline-none focus:border-vatra ${klasa}`}
    >
      <option value="">Svi klijenti</option>
      {klijentiTjedna.map((k) => (
        <option key={k.id} value={k.id}>
          {k.ime}
        </option>
      ))}
    </select>
  );

  const prikaziSve = imaFiltar && (
    <button
      type="button"
      onClick={() => {
        setKlijentFiltar("");
        setSkupineFiltar([]);
      }}
      className="shrink-0 px-2 text-sm font-semibold text-vatra"
    >
      Prikaži sve
    </button>
  );

  const cipovi = MISICNE_SKUPINE.map((s) => (
    <Cip
      key={s}
      aktivan={skupineFiltar.includes(s)}
      onClick={() => setSkupineFiltar((f) => (f.includes(s) ? f.filter((x) => x !== s) : [...f, s]))}
    >
      {s}
    </Cip>
  ));

  const brojeviSkupina = brojPoSkupini.length > 0 && (
    <p className="text-sm font-semibold">
      {brojPoSkupini.map(({ s, n }) => `${s} ${n}×`).join(" · ")}
      <span className="font-normal text-tekst-2"> ovaj tjedan{klijentFiltar ? "" : " (svi klijenti)"}</span>
    </p>
  );

  const gumbPdf = (
    <Gumb
      varijanta="sporedni"
      malen
      onClick={izveziPdf}
      disabled={
        pdfRadi ||
        !raspored ||
        !raspored.termini.some((t) => !t.otkazan && !bezSata(t) && (!klijentFiltar || t.klijentId === klijentFiltar))
      }
    >
      {pdfRadi ? "…" : "⤓ PDF"}
    </Gumb>
  );

  const gumbTermin = (
    <Gumb malen onClick={() => setNovi([{ datum: pon > danas ? pon : danas, vrijeme: "18:00" }])}>
      + Termin
    </Gumb>
  );

  const gumbKopirajRaspored = (
    <Gumb varijanta="sporedni" malen onClick={() => setKopiranjeRasporeda(true)}>
      Kopiraj raspored
    </Gumb>
  );
  const gumbKopirajPlanove = (
    <Gumb varijanta="sporedni" malen onClick={() => setKopiranje(true)} disabled={aktivniTermini.length === 0}>
      Kopiraj planove
    </Gumb>
  );

  const poruke = (
    <>
      {obavijest && <Poruka tip="uspjeh">{obavijest}</Poruka>}
      {greskaPdf && <Poruka tip="greska">{greskaPdf}</Poruka>}
      {ponisti && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-100">
          <span>{ponisti.opis}</span>
          <span className="flex shrink-0 flex-col gap-2">
            {ponisti.slobodno && (
              <Gumb
                malen
                onClick={() => {
                  setUSlobodno(ponisti.slobodno!);
                  setPonisti(null);
                }}
              >
                + Dodaj drugog
              </Gumb>
            )}
            <Gumb varijanta="sporedni" malen onClick={ponistiPremjestanje} disabled={premjesta}>
              Poništi
            </Gumb>
          </span>
        </div>
      )}
      {pdf?.pon === pon && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rub bg-povrsina p-3 text-sm">
          <span>PDF rasporeda je preuzet{mozeDijeliti(pdf.blob, pdf.ime) ? " – možeš ga i poslati." : " (mapa Preuzimanja)."}</span>
          <div className="flex shrink-0 items-center gap-2">
            {mozeDijeliti(pdf.blob, pdf.ime) && (
              <Gumb malen onClick={posaljiPdf}>
                Pošalji
              </Gumb>
            )}
            <button type="button" aria-label="Zatvori" onClick={() => setPdf(null)} className="px-2 text-tekst-2">
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );

  // puni zaslon: sati se rastegnu da cijeli dan stane u slobodni prostor (bez reda s danima; mobitel i bez trake „Sami”)
  const imaTraku = imaOnline || Boolean(raspored?.termini.some(bezSata));
  const slobodno = visinaPodrucja - (racunalo || !imaTraku ? 56 : 100);
  const visinaMreze =
    puni && visinaPodrucja > 0
      ? racunalo || !sirokZaslon
        ? slobodno
        : Math.max(slobodno, 16 * 48) // okrenut mobitel je nizak: sati se listaju, ali ime i skupine stanu u termin
      : undefined;

  const mreza = raspored && (
    <TjednaMreza
      pon={pon}
      danas={danas}
      termini={raspored.termini}
      imena={raspored.imena}
      oznake={oznake}
      boje={raspored.boje}
      istaknut={imaFiltar ? istaknut : undefined}
      siroko={racunalo || (puni && sirokZaslon)}
      onPremjesti={premjesta ? undefined : racunalo ? naPremjesti : naPustiPrstom}
      prstom={!racunalo}
      onPovlacenje={setPovlaci}
      visinaMreze={visinaMreze}
      onTermin={setTrening}
      onPrazno={(datum, vrijeme) => setNovi([{ datum, vrijeme }])}
      onPraznoOnline={imaOnline ? (datum) => setNoviOnline([{ datum, vrijeme: BEZ_SATA }]) : undefined}
      odabrana={odabir}
      onOdaberi={racunalo || puni ? odaberiPolje : undefined}
      odabraniTermini={zaBrisanje.map((t) => t.kljuc)}
      onOdaberiTermin={racunalo || puni ? odaberiTermin : undefined}
    />
  );

  const trakaOdabira = imaOdabir && (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-vatra/50 bg-povrsina p-3 text-sm shadow-lg">
      <span>
        <b>
          Odabrano:{" "}
          {[
            odabir.length > 0 && `${odabir.length} ${odabir.length === 1 ? "prazno polje" : "prazna polja"}`,
            zaBrisanje.length > 0 && `${zaBrisanje.length} ${zaBrisanje.length === 1 ? "termin" : "termina"}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </b>
        <span className="text-tekst-2"> · Ctrl + klik za još, Esc poništava</span>
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Gumb
          varijanta="sporedni"
          malen
          onClick={() => {
            setOdabir([]);
            setZaBrisanje([]);
          }}
        >
          Poništi odabir
        </Gumb>
        {zaBrisanje.length > 0 && (
          <Gumb varijanta="opasni" malen onClick={obrisiOdabrane} disabled={brise}>
            {brise ? "Brišem…" : `🗑 Obriši termine (${zaBrisanje.length})`}
          </Gumb>
        )}
        {odabir.length > 0 && (
          <Gumb malen onClick={() => setNovi(odabir)}>
            + Dodaj termine
          </Gumb>
        )}
      </div>
    </div>
  );

  const prozori = (
    <>
      {trening && raspored && (
        <TreningTermina
          key={trening.kljuc}
          termin={trening}
          ime={raspored.imena[trening.klijentId] ?? "Klijent"}
          lokot={raspored.sLokotom.has(trening.klijentId)}
          onPromjena={() => setVerzijaOznaka((v) => v + 1)}
          onTermin={() => {
            setRadnje(trening);
            setTrening(null);
          }}
          onOsoba={() => {
            setUIstiTermin(trening);
            setTrening(null);
          }}
          onMakni={() => void makniIzTermina(trening)}
          onZatvori={() => setTrening(null)}
        />
      )}
      {pitanje && raspored && (
        <PitanjeZamjene
          termin={pitanje.termin}
          drugi={pitanje.drugi}
          ime={(raspored.imena[pitanje.termin.klijentId] ?? "Klijent").split(" ")[0]}
          imeDrugog={(raspored.imena[pitanje.drugi.klijentId] ?? "Klijent").split(" ")[0]}
          onZajedno={() => {
            setPitanje(null);
            void naPremjesti(pitanje.termin, { datum: pitanje.drugi.datum, vrijeme: pitanje.drugi.vrijeme }, pitanje.drugi);
          }}
          onZamijeni={() => {
            setPitanje(null);
            void naPremjesti(pitanje.termin, { zamjena: pitanje.drugi });
          }}
          onOdustani={() => setPitanje(null)}
        />
      )}
      {uIstiTermin && (
        <NoviTermin
          termini={[{ datum: uIstiTermin.datum, vrijeme: uIstiTermin.vrijeme }]}
          trajanje={uIstiTermin.trajanje}
          stalni={Boolean(uIstiTermin.pravilo) && !jePomaknut(uIstiTermin)}
          iskljuci={uIstomTerminu(uIstiTermin)}
          onGotovo={gotovo}
          onZatvori={() => setUIstiTermin(null)}
        />
      )}
      {uSlobodno && (
        <NoviTermin
          termini={[{ datum: uSlobodno.datum, vrijeme: uSlobodno.vrijeme }]}
          trajanje={uSlobodno.trajanje}
          iskljuci={uIstomTerminu(uSlobodno)}
          onGotovo={(poruka) => {
            setUSlobodno(null);
            gotovo(poruka);
          }}
          onZatvori={() => setUSlobodno(null)}
        />
      )}
      {radnje && raspored && (
        <TerminRadnje
          termin={radnje}
          ime={raspored.imena[radnje.klijentId] ?? "Klijent"}
          onGotovo={gotovo}
          onZatvori={() => setRadnje(null)}
        />
      )}
      {kopiranje && raspored && (
        <KopirajPlanove
          pon={pon}
          termini={aktivniTermini}
          imena={raspored.imena}
          imaPlan={(k, d) => Boolean(oznake[kljucTreninga(k, d)]?.skupine.length)}
          pocetniKlijent={klijentFiltar}
          onGotovo={(poruka) => {
            setKopiranje(false);
            setObavijest(poruka);
            setVerzijaOznaka((v) => v + 1);
          }}
          onZatvori={() => setKopiranje(false)}
        />
      )}
      {kopiranjeRasporeda && raspored && (
        <KopirajRaspored
          pon={pon}
          postojeci={raspored.termini}
          onGotovo={gotovo}
          onZatvori={() => setKopiranjeRasporeda(false)}
        />
      )}
      {novi && (
        <NoviTermin termini={novi} onGotovo={gotovo} onZatvori={() => setNovi(null)} />
      )}
      {noviOnline && (
        <NoviTermin online termini={noviOnline} onGotovo={gotovo} onZatvori={() => setNoviOnline(null)} />
      )}
    </>
  );

  // ---------- PUNI ZASLON: jedan red kontrola na vrhu, kalendar preko cijelog ostatka ----------
  // mobitel: samo tjedan, novi termin i izlaz – sve ostalo je u običnom prikazu
  const vrhMobitel = (
    <div className="flex items-center gap-1.5">
      {strelica(-1, true)}
      <div className="flex min-w-0 flex-1 flex-col items-center leading-tight">
        <span className="font-bold whitespace-nowrap">{tjedan}. tjedan</span>
        <span className="text-xs whitespace-nowrap text-tekst-2">
          {danMjesec(pon)} – {danMjesec(ned)}
        </span>
      </div>
      {strelica(1, true)}
      {!ovajTjedan && kucica(true)}
      <button
        type="button"
        aria-label="Novi termin"
        onClick={() => setNovi([{ datum: pon > danas ? pon : danas, vrijeme: "18:00" }])}
        className="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-2xl bg-linear-to-r from-vatra to-vatra-2 px-3 text-lg font-bold text-white active:scale-95"
      >
        +<span className="hidden text-base min-[420px]:inline">&nbsp;Termin</span>
      </button>
      <button
        type="button"
        aria-label="Izađi iz punog zaslona"
        onClick={iskljuciPuniZaslon}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-rub bg-povrsina text-lg text-tekst-2 active:scale-95"
      >
        ✕
      </button>
    </div>
  );

  // poruke iskaču na dnu, iznad kalendara (dok je termin na prstu, sklone se)
  const porukeNaDnu = (
    <div className={`pointer-events-none fixed inset-x-0 bottom-4 z-[45] flex justify-center px-3 ${povlaci ? "invisible" : ""}`}>
      <div className="pointer-events-auto flex w-full max-w-xl flex-col gap-2 rounded-2xl bg-pozadina/90 shadow-lg">
        {trakaOdabira}
        {poruke}
        {greskaBrisanja && <Poruka tip="greska">{greskaBrisanja}</Poruka>}
      </div>
    </div>
  );

  if (puni) {
    return (
      <>
        <div
          className={`fixed inset-0 z-40 flex flex-col bg-pozadina ${
            racunalo
              ? "gap-2 px-3 pt-2 pb-1"
              : "gap-1 pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.5rem,env(safe-area-inset-right))] pb-[max(0.25rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))]"
          }`}
        >
          {!racunalo && vrhMobitel}
          {!racunalo && imaFiltar && (
            <div className="flex items-center justify-between text-xs text-tekst-2">
              <span>Uključen je filter: ostali termini su zatamnjeni.</span>
              {prikaziSve}
            </div>
          )}
          <div className={racunalo ? "flex flex-wrap items-center gap-2" : "hidden"}>
            {strelica(-1, true)}
            <div className="flex flex-col px-1 leading-tight">
              <span className="font-bold whitespace-nowrap">
                {tjedan}. tjedan {godina}
              </span>
              <span className="text-xs whitespace-nowrap text-tekst-2">
                {danMjesec(pon)} – {danMjesec(ned)}
                {ovajTjedan && " · ovaj tjedan"}
              </span>
            </div>
            {kucica(true)}
            {strelica(1, true)}
            {odabirKlijenta("h-10 w-52")}
            {prikaziSve}
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">{cipovi}</div>
            <div className="flex shrink-0 items-center gap-2">
              {gumbKopirajRaspored}
              {gumbKopirajPlanove}
              {gumbPdf}
              {gumbTermin}
              <Gumb varijanta="sporedni" malen onClick={iskljuciPuniZaslon}>
                ✕ Izađi
              </Gumb>
            </div>
          </div>
          {racunalo && brojeviSkupina}
          {raspored?.greska && <Poruka tip="greska">{raspored.greska}</Poruka>}
          <div ref={podrucje} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2">
            {mreza || <Ucitavanje />}
          </div>
        </div>
        {porukeNaDnu}
        {prozori}
      </>
    );
  }

  // ---------- OBIČAN PRIKAZ ----------
  return (
    <>
      <div className="w-full lg:mx-auto lg:max-w-md">
        <Zaglavlje />
      </div>
      <div className="flex items-center justify-between gap-3 pt-1">
        <h1 className="text-2xl font-bold">Raspored</h1>
        <div className="flex items-center gap-2">
          <span className="hidden lg:block">
            <Gumb varijanta="sporedni" malen onClick={ukljuciPuniZaslon}>
              ⛶ Puni zaslon
            </Gumb>
          </span>
          {gumbPdf}
          {gumbTermin}
        </div>
      </div>

      <div className="flex w-full items-center justify-between gap-2 lg:mx-auto lg:max-w-xl">
        {strelica(-1)}
        <div className="flex min-w-0 flex-1 flex-col items-center">
          <span className="text-lg font-bold">
            {tjedan}. tjedan {godina}
          </span>
          <span className="text-sm text-tekst-2">
            {danMjesec(pon)} – {danMjesec(ned)}
            {ovajTjedan && " · ovaj tjedan"}
          </span>
        </div>
        {kucica()}
        {strelica(1)}
      </div>

      {/* filter: klijent + mišićne skupine */}
      <div className="flex w-full flex-col gap-2 lg:mx-auto lg:max-w-3xl">
        <div className="flex items-center gap-2">
          {odabirKlijenta("h-11 min-w-0 flex-1")}
          {prikaziSve}
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">{cipovi}</div>
        {brojeviSkupina}
      </div>

      {plutaju && !racunalo
        ? porukeNaDnu
        : (obavijest || greskaPdf || ponisti || pdf?.pon === pon) && (
            <div className="flex w-full flex-col gap-2 lg:mx-auto lg:max-w-xl">{poruke}</div>
          )}

      {!raspored ? (
        <Ucitavanje />
      ) : (
        <>
          {raspored.greska && <Poruka tip="greska">{raspored.greska}</Poruka>}
          <p className="-mb-2 text-sm text-tekst-2">
            {aktivniTermini.length} {aktivniTermini.length === 1 ? "termin" : "termina"} · {brojKlijenata}{" "}
            {brojKlijenata === 1 ? "klijent" : "klijenata"} · dodirni termin za trening, prazno polje za novi termin
          </p>
          {/* novi tjedan: prvo raspored s ranijeg tjedna, prilagodi ga, pa planovi */}
          <div className="grid grid-cols-2 gap-2 lg:mx-auto lg:w-full lg:max-w-xl">
            {gumbKopirajRaspored}
            {gumbKopirajPlanove}
            <Gumb varijanta="sporedni" malen className="col-span-2 lg:hidden" onClick={ukljuciPuniZaslon}>
              ⛶ Puni zaslon
            </Gumb>
          </div>
          {mreza}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-tekst-2">
            <span>Svaki klijent ima svoju boju.</span>
            <Legenda boja="border-2 border-solid border-tekst-2">svaki tjedan</Legenda>
            <Legenda boja="border-2 border-dashed border-tekst-2">samo jednom</Legenda>
            <span>↻ pomaknut</span>
            <Legenda boja="border border-zinc-600 bg-zinc-700/60">otkazan</Legenda>
            <span>✓ odrađen</span>
            <span>✗ nije došao</span>
            <span className="inline-flex items-center gap-1">
              <Lokot otvoren className="h-3.5 w-3.5" /> otključan trening (◐ klijent upisuje)
            </span>
            {imaTraku && (
              <span>
                Sami: treninzi bez sata, serije upisuje klijent (◐ upisuje, ✓ odrađen).
                {imaOnline ? " Dodirni + u traci za novi online trening." : ""}
              </span>
            )}
            {!racunalo && (
              <span>
                Drži prst na terminu dok se ne odlijepi pa ga povuci: na prazno mjesto = premjesti, na drugog klijenta =
                biraš hoće li biti zajedno ili se zamijeniti. Pusti ga izvan kalendara i ostaje gdje je.
              </span>
            )}
            {racunalo && (
              <span>
                Povuci termin mišem: na prazno mjesto = premjesti, na drugi termin = zamijene mjesta (drži Ctrl = stavi ga uz
                taj termin). Ctrl + klik na prazna polja = dodaj više termina odjednom, Ctrl + klik na termine = obriši više
                odjednom.
              </span>
            )}
          </div>
          {trakaOdabira && (
            <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[45] flex justify-center px-3">
              <div className="pointer-events-auto w-full max-w-xl">{trakaOdabira}</div>
            </div>
          )}
          {greskaBrisanja && (racunalo || !plutaju) && <Poruka tip="greska">{greskaBrisanja}</Poruka>}
          {raspored.termini.some((t) => !klijentFiltar || t.klijentId === klijentFiltar) && (
            <Gumb varijanta="opasni" onClick={obrisiTjedan} disabled={brise}>
              {brise
                ? "Brišem…"
                : klijentFiltar
                  ? `Obriši tjedan – samo ${(raspored.imena[klijentFiltar] ?? "klijent").split(" ")[0]}`
                  : "Obriši cijeli tjedan"}
            </Gumb>
          )}
        </>
      )}

      {prozori}
    </>
  );
}

function Legenda({ boja, children }: { boja: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-3 w-4 rounded ${boja}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export default function TrenerRasporedStranica() {
  return (
    <Zasticeno uloga="trener">
      <Stranica siroka>
        <TjedniRaspored />
      </Stranica>
    </Zasticeno>
  );
}
