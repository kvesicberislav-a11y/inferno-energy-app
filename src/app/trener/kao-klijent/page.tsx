"use client";

import { Suspense } from "react";
import { Zasticeno } from "@/components/Zasticeno";
import { Stranica, Ucitavanje } from "@/components/ui";
import { KaoKlijent } from "./KaoKlijent";

export default function TrenerKaoKlijentStranica() {
  return (
    <Zasticeno uloga="trener">
      <Stranica>
        <Suspense fallback={<Ucitavanje />}>
          <KaoKlijent />
        </Suspense>
      </Stranica>
    </Zasticeno>
  );
}
