"use client";

import { createContext, useContext } from "react";

/**
 * Trener gleda aplikaciju kao klijent (samo pregled): dijelovi koji bi nešto upisali,
 * poslali ili označili pročitanim tada se ne prikazuju i ne pokreću.
 */
const SamoPregledContext = createContext(false);

export function SamoPregled({ children }: { children: React.ReactNode }) {
  return <SamoPregledContext.Provider value={true}>{children}</SamoPregledContext.Provider>;
}

export function useSamoPregled() {
  return useContext(SamoPregledContext);
}
