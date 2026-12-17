// Mjere tijela: težina i opsezi (struk, gluteus, prsa, nadlaktica/natkoljenica/list lijevo i desno).

export const MJERE = [
  { kljuc: "tezina_kg", oznaka: "Težina", jedinica: "kg" },
  { kljuc: "struk_cm", oznaka: "Struk", jedinica: "cm" },
  { kljuc: "gluteus_cm", oznaka: "Gluteus", jedinica: "cm" },
  { kljuc: "prsa_cm", oznaka: "Prsa", jedinica: "cm" },
  { kljuc: "nadlaktica_l_cm", oznaka: "Nadlaktica L", jedinica: "cm" },
  { kljuc: "nadlaktica_d_cm", oznaka: "Nadlaktica D", jedinica: "cm" },
  { kljuc: "natkoljenica_l_cm", oznaka: "Natkoljenica L", jedinica: "cm" },
  { kljuc: "natkoljenica_d_cm", oznaka: "Natkoljenica D", jedinica: "cm" },
  { kljuc: "list_l_cm", oznaka: "List L", jedinica: "cm" },
  { kljuc: "list_d_cm", oznaka: "List D", jedinica: "cm" },
] as const;

export type KljucMjere = (typeof MJERE)[number]["kljuc"];

export type Mjerenje = { id: string; datum: string } & Record<KljucMjere, number | null>;

export function uMjerenje(r: Record<string, unknown>): Mjerenje {
  const broj = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const m = { id: String(r.id), datum: String(r.datum) } as Mjerenje;
  for (const mj of MJERE) m[mj.kljuc] = broj(r[mj.kljuc]);
  return m;
}

/** Zadnja poznata vrijednost svake mjere (mjerenja poredana od najstarijeg). */
export function zadnjeVrijednosti(mjerenja: Mjerenje[]) {
  const rez = {} as Record<KljucMjere, { vrijednost: number; datum: string } | null>;
  for (const m of MJERE) {
    let zadnja: { vrijednost: number; datum: string } | null = null;
    for (const red of mjerenja) {
      const v = red[m.kljuc];
      if (v !== null) zadnja = { vrijednost: v, datum: red.datum };
    }
    rez[m.kljuc] = zadnja;
  }
  return rez;
}

/** 82.5 -> "82,5"; jedno decimalno mjesto, bez nepotrebne nule. */
export function format1(broj: number) {
  const z = Math.round(broj * 10) / 10;
  return Number.isInteger(z) ? String(z) : z.toFixed(1).replace(".", ",");
}
