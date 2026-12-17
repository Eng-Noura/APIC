"use client";

/** lucide has no trapezoid, so this one is drawn the same way (24×24, 2px outline). */
export function TrapezoidIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M7 5h10l4 14H3z" />
    </svg>
  );
}

/** lucide's cone icon is not in every version, so it is drawn the same way (24×24, 2px outline). */
export function ConeIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3 4 18" />
      <path d="M12 3l8 15" />
      <ellipse cx="12" cy="18" rx="8" ry="3" />
    </svg>
  );
}

/** A cylinder icon (24×24, 2px outline). */
export function CylinderIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
    </svg>
  );
}

/** Part of a cylinder (a rolled plate) icon (24×24, 2px outline). */
export function CylPartIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 6c4-2 10-2 14 0v12c-4-2-10-2-14 0z" />
      <path d="M5 6c4 2 10 2 14 0" />
    </svg>
  );
}

/** A curved strip (ring sector) icon (24×24, 2px outline). */
export function ArcIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M2.5 15C6 7 18 7 21.5 15l-4 1.5C15 12 9 12 6.5 16.5z" />
    </svg>
  );
}
