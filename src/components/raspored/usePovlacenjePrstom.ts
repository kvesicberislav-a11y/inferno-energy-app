"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

/** koliko dugo prst mora mirovati na terminu da se „odlijepi” */
const DRZI_MS = 400;
/** veći pomak prije toga je listanje, ne povlačenje */
const POMAK_PX = 8;
/** uz rub se kalendar sam pomiče */
const RUB_PX = 56;

type Radnje = {
  /** termin je „odlijepljen” */
  digni: (kljuc: string) => void;
  /** prst je na (x, y); odmakY = koliko je ispod vrha termina uhvaćen */
  pomak: (kljuc: string, x: number, y: number, odmakY: number) => void;
  pusti: (kljuc: string) => void;
  odustani: () => void;
};

/** Element koji se stvarno pomiče: najbliži okvir s klizanjem ili cijela stranica. */
function klizacOd(el: HTMLElement): Element {
  for (let r = el.parentElement; r && r !== document.body; r = r.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(r).overflowY)) return r;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * Povlačenje termina prstom (mobitel): drži prst na terminu pa ga povuci.
 * Kratki dodir i listanje rade kao i inače. Preglednici na mobitelu nemaju povlačenje mišem (drag & drop),
 * pa se ovdje prate dodiri. Elementi koji se mogu povući imaju `data-termin` i `data-povlaci`.
 */
export function usePovlacenjePrstom(okvir: RefObject<HTMLElement | null>, ukljuceno: boolean, radnje: Radnje) {
  const digni = useEffectEvent(radnje.digni);
  const pomak = useEffectEvent(radnje.pomak);
  const pusti = useEffectEvent(radnje.pusti);
  const odustani = useEffectEvent(radnje.odustani);

  useEffect(() => {
    const el = okvir.current;
    if (!el || !ukljuceno) return;

    let ceka: ReturnType<typeof setTimeout> | null = null;
    let kljuc: string | null = null; // termin koji se vuče
    let pocetak = { x: 0, y: 0 };
    let prst = { x: 0, y: 0 };
    let odmakY = 0;
    let krenuo = false; // prst se nakon „odlijepljivanja” pomaknuo
    let slika = 0;

    const prestaniCekati = () => {
      if (ceka) clearTimeout(ceka);
      ceka = null;
    };
    const zavrsi = () => {
      kljuc = null;
      cancelAnimationFrame(slika);
    };
    const prekini = () => {
      prestaniCekati();
      if (kljuc === null) return;
      zavrsi();
      odustani();
    };

    const naPocetak = (e: TouchEvent) => {
      prekini(); // drugi prst prekida povlačenje
      if (e.touches.length !== 1) return;
      const termin = (e.target as HTMLElement).closest<HTMLElement>("[data-povlaci]");
      const k = termin?.dataset.termin;
      if (!termin || !k) return;
      const t = e.touches[0];
      pocetak = prst = { x: t.clientX, y: t.clientY };
      odmakY = t.clientY - termin.getBoundingClientRect().top;
      krenuo = false;
      ceka = setTimeout(() => {
        ceka = null;
        kljuc = k;
        navigator.vibrate?.(20);
        digni(k);
        pomak(k, prst.x, prst.y, odmakY);
        const klizac = klizacOd(el);
        const klizi = () => {
          if (kljuc === null) return;
          const stranica = klizac === document.scrollingElement;
          const { top, bottom } = stranica ? { top: 0, bottom: window.innerHeight } : klizac.getBoundingClientRect();
          const gore = top + RUB_PX - prst.y;
          const dolje = prst.y - (bottom - RUB_PX);
          const brzina = !krenuo ? 0 : gore > 0 ? -Math.min(12, gore / 4) : dolje > 0 ? Math.min(12, dolje / 4) : 0;
          if (brzina !== 0) {
            const prije = klizac.scrollTop;
            klizac.scrollTop = prije + brzina;
            if (klizac.scrollTop !== prije) pomak(kljuc, prst.x, prst.y, odmakY);
          }
          slika = requestAnimationFrame(klizi);
        };
        slika = requestAnimationFrame(klizi);
      }, DRZI_MS);
    };

    const naPomak = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || (ceka === null && kljuc === null)) return;
      const daleko = Math.hypot(t.clientX - pocetak.x, t.clientY - pocetak.y) > POMAK_PX;
      if (kljuc === null) {
        if (daleko) prestaniCekati();
        else prst = { x: t.clientX, y: t.clientY };
        return;
      }
      // preglednik je već počeo listati stranicu – ne povlači istodobno
      if (!e.cancelable) return prekini();
      e.preventDefault();
      prst = { x: t.clientX, y: t.clientY };
      krenuo ||= daleko;
      pomak(kljuc, prst.x, prst.y, odmakY);
    };

    const naKraj = (e: TouchEvent) => {
      prestaniCekati();
      if (kljuc === null) return;
      if (e.cancelable) e.preventDefault(); // bez „klika” koji bi otvorio termin
      const k = kljuc;
      zavrsi();
      if (krenuo) pusti(k);
      else odustani();
    };

    // dugi pritisak na Androidu inače otvara izbornik preglednika i prekida dodir
    const naIzbornik = (e: Event) => {
      if ((e.target as HTMLElement).closest("[data-povlaci]")) e.preventDefault();
    };

    el.addEventListener("touchstart", naPocetak, { passive: true });
    el.addEventListener("touchmove", naPomak, { passive: false });
    el.addEventListener("touchend", naKraj, { passive: false });
    el.addEventListener("touchcancel", prekini);
    el.addEventListener("contextmenu", naIzbornik);
    return () => {
      prekini();
      el.removeEventListener("touchstart", naPocetak);
      el.removeEventListener("touchmove", naPomak);
      el.removeEventListener("touchend", naKraj);
      el.removeEventListener("touchcancel", prekini);
      el.removeEventListener("contextmenu", naIzbornik);
    };
  }, [okvir, ukljuceno]);
}
