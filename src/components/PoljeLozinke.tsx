"use client";

import { useState, type InputHTMLAttributes } from "react";

/** Polje za lozinku s gumbom „oko” koji pokaže ili sakrije upisano. */
export function PoljeLozinke({
  oznaka,
  id,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { oznaka: string; id: string }) {
  const [vidljiva, setVidljiva] = useState(false);
  return (
    <label htmlFor={id} className="block">
      <span className="mb-2 block text-sm font-medium text-tekst-2">{oznaka}</span>
      <span className="relative block">
        <input
          id={id}
          className="h-14 w-full rounded-2xl border border-rub bg-povrsina-2 pr-14 pl-4 text-lg text-tekst outline-none transition placeholder:text-zinc-600 focus:border-vatra focus:ring-2 focus:ring-vatra/30"
          {...props}
          type={vidljiva ? "text" : "password"}
        />
        <button
          type="button"
          onClick={() => setVidljiva((v) => !v)}
          aria-label={vidljiva ? "Sakrij lozinku" : "Prikaži lozinku"}
          aria-pressed={vidljiva}
          className="absolute inset-y-0 right-0 flex w-14 items-center justify-center text-tekst-2 active:text-tekst"
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {vidljiva && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </span>
    </label>
  );
}
