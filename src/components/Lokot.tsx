/** Lokot: zatvoren = upisuje trener, otvoren = klijent sam upisuje taj trening. */
export function Lokot({ otvoren, className = "h-5 w-5" }: { otvoren: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.6" fill="currentColor" fillOpacity={otvoren ? 0.25 : 0.15} />
      <path d={otvoren ? "M8 10.5V7a4 4 0 0 1 7.6-1.7" : "M8 10.5V7a4 4 0 0 1 8 0v3.5"} />
      <path d="M12 14.6v2" />
    </svg>
  );
}
