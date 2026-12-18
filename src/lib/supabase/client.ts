import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_BAZE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const JAVNI_KLJUC = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Jesu li upisane Supabase postavke (u .env.local ili na Cloudflareu). */
export const POSTAVKE_OK = Boolean(URL_BAZE && JAVNI_KLJUC);

let klijent: SupabaseClient | null = null;

/**
 * Zahtjev ne čeka beskonačno (slab signal u teretani): 20 s za podatke,
 * 2 min za učitavanje slika.
 */
const fetchSRokom: typeof fetch = (ulaz, opcije) => {
  const url = typeof ulaz === "string" ? ulaz : ulaz instanceof URL ? ulaz.href : ulaz.url;
  const ucitavanje = url.includes("/storage/v1/object") && (opcije?.method ?? "GET").toUpperCase() !== "GET";
  const rok = AbortSignal.timeout(ucitavanje ? 120_000 : 20_000);
  const signal =
    opcije?.signal && "any" in AbortSignal ? AbortSignal.any([opcije.signal, rok]) : (opcije?.signal ?? rok);
  return fetch(ulaz, { ...opcije, signal });
};

/** Je li na ovom uređaju netko prijavljen (i kad je prijava istekla, a još nije obnovljena). */
function imaSpremljenuPrijavu() {
  try {
    return window.localStorage.getItem(`sb-${new URL(URL_BAZE!).hostname.split(".")[0]}-auth-token`) !== null;
  } catch {
    return false;
  }
}

let obnova: Promise<string | null> | null = null;

/** Obnavlja isteklu prijavu odmah (najviše 8 s); istodobni zahtjevi čekaju istu obnovu. */
function obnoviPrijavu(): Promise<string | null> {
  obnova ??= (async () => {
    const auth = supabase().auth;
    // supabase-js nakon neuspjele obnove 60 s ne pokušava ponovno, nego vraća staru grešku
    (auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
    const rok = new Promise<null>((r) => setTimeout(() => r(null), 8_000));
    const token = auth.getSession().then(({ data }) => data.session?.access_token ?? null);
    return Promise.race([token, rok]).catch(() => null);
  })().finally(() => {
    obnova = null;
  });
  return obnova;
}

/**
 * Prijava vrijedi sat vremena. Ako istekne, a obnova ne uspije (slab signal, mobitel tek probuđen),
 * supabase-js zahtjev šalje bez prijave: baza tada odbije upis ("row-level security"), a čitanje
 * vrati prazno. Zato se prijavljenom korisniku prijava prvo obnovi; ako ne ide, javlja se da nema veze.
 */
const fetchSPrijavom: typeof fetch = async (ulaz, opcije) => {
  const url = typeof ulaz === "string" ? ulaz : ulaz instanceof URL ? ulaz.href : ulaz.url;
  const zaglavlja = new Headers(opcije?.headers);
  const bezPrijave = zaglavlja.get("Authorization") === `Bearer ${JAVNI_KLJUC}`;
  if (!bezPrijave || !/\/(rest|storage)\/v1\//.test(url) || !imaSpremljenuPrijavu()) return fetchSRokom(ulaz, opcije);

  const token = await obnoviPrijavu();
  // prijava je u međuvremenu stvarno završila (odjava): dalje kao neprijavljen
  if (!token && !imaSpremljenuPrijavu()) return fetchSRokom(ulaz, opcije);
  if (!token) throw new TypeError("Failed to fetch");
  zaglavlja.set("Authorization", `Bearer ${token}`);
  return fetchSRokom(ulaz, { ...opcije, headers: zaglavlja });
};

/**
 * Supabase klijent za preglednik. Koristi samo javni ključ –
 * što tko smije vidjeti odlučuje baza (Row Level Security).
 */
export function supabase(): SupabaseClient {
  if (!POSTAVKE_OK) {
    throw new Error("Nedostaju Supabase postavke.");
  }
  if (!klijent) {
    klijent = createClient(URL_BAZE!, JAVNI_KLJUC!, { global: { fetch: fetchSPrijavom } });
  }
  return klijent;
}
