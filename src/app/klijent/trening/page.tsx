"use client";

import { useAuth } from "@/components/AuthProvider";
import { MojiTermini } from "@/components/raspored/MojiTermini";
import { TreninziOnline } from "@/components/trening/TreninziOnline";
import { TreninziUzivo } from "@/components/trening/TreninziUzivo";
import { Zaglavlje } from "@/components/Zaglavlje";
import { Zasticeno } from "@/components/Zasticeno";
import { Stranica } from "@/components/ui";

function KlijentTrening() {
  const { profil } = useAuth();
  if (!profil) return null;
  return (
    <Stranica>
      <Zaglavlje />
      {/* uživo: treninge slaže i upisuje trener u kalendaru;
          online: trener slaže treninge u kalendaru (dani bez sata), a serije upisuje klijent */}
      {(profil.nacin ?? "uzivo") === "uzivo" ? (
        <>
          <MojiTermini klijentId={profil.id} />
          <TreninziUzivo klijentId={profil.id} />
        </>
      ) : (
        <TreninziOnline klijentId={profil.id} />
      )}
    </Stranica>
  );
}

export default function KlijentTreningStranica() {
  return (
    <Zasticeno uloga="klijent">
      <KlijentTrening />
    </Zasticeno>
  );
}
