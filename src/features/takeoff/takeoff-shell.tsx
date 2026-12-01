"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { TakeoffProjectProvider } from "./project-context";
import { ProjectLockBanner, ProjectLockProvider } from "./project-lock";
import { WorkspaceBar } from "./workspace-bar";
import { ProjectGate } from "./project-gate";

function activeTabClass(isActive: boolean) {
  return isActive
    ? "border-b-2 border-primary px-1 pb-2 text-sm font-semibold text-foreground"
    : "px-1 pb-2 text-sm font-medium text-muted-foreground transition hover:text-foreground";
}

/** "2D Nesting" (2D) and "1D Nesting" are two views of the same page: `?view=1d` opens the 1D one. */
function NestingTabLinks({ isNesting }: { isNesting: boolean }) {
  const view = useSearchParams().get("view");
  const is1D = isNesting && view === "1d";
  return (
    <>
      <Link href="/takeoff/nesting" scroll={false} className={activeTabClass(isNesting && !is1D)}>
        2D Nesting
      </Link>
      <Link href="/takeoff/nesting?view=1d" scroll={false} className={activeTabClass(is1D)}>
        1D Nesting
      </Link>
    </>
  );
}

function TakeoffTopBar({ showScrap, showPricing }: { showScrap: boolean; showPricing: boolean }) {
  const pathname = usePathname();
  const isNesting = pathname?.startsWith("/takeoff/nesting") ?? false;
  const isScrap = pathname?.startsWith("/takeoff/scrap-management") ?? false;
  const isNozzles = pathname?.startsWith("/takeoff/nozzles") ?? false;
  const isPricing = pathname?.startsWith("/takeoff/pricing") ?? false;
  const isRates = pathname?.startsWith("/takeoff/rate-library") ?? false;
  const isStandard = !isNesting && !isScrap && !isNozzles && !isPricing && !isRates;

  return (
    <div className="space-y-4">
      <WorkspaceBar />

      <div className="flex gap-5 overflow-x-auto border-b border-border">
        <Link href="/takeoff" className={activeTabClass(isStandard)}>
          Part List
        </Link>
        <React.Suspense
          fallback={
            <>
              <Link href="/takeoff/nesting" scroll={false} className={activeTabClass(isNesting)}>2D Nesting</Link>
              <Link href="/takeoff/nesting?view=1d" scroll={false} className={activeTabClass(false)}>1D Nesting</Link>
            </>
          }
        >
          <NestingTabLinks isNesting={isNesting} />
        </React.Suspense>
        {showScrap && (
          <Link href="/takeoff/scrap-management" className={activeTabClass(isScrap)}>
            Scrap Management
          </Link>
        )}
        {showPricing && (
          <Link href="/takeoff/pricing" className={activeTabClass(isPricing)}>
            Pricing
          </Link>
        )}
        {showPricing && (
          <Link href="/takeoff/rate-library" className={activeTabClass(isRates)}>
            Rate Library
          </Link>
        )}
        {/* TEMP-HIDDEN (Nozzles) - uncomment to restore, or delete for good later.
        <Link href="/takeoff/nozzles" className={activeTabClass(isNozzles)}>
          Nozzles
        </Link>
        */}
      </div>
    </div>
  );
}

export function TakeoffShell({
  children,
  showScrap = false,
  showPricing = false,
}: {
  children: React.ReactNode;
  showScrap?: boolean;
  showPricing?: boolean;
}) {
  return (
    <TakeoffProjectProvider>
      <ProjectLockProvider>
        <div className="space-y-6">
          <TakeoffTopBar showScrap={showScrap} showPricing={showPricing} />
          {/* The lock banner and the page both make room for the Part Details panel (it sets data-part-details="open" while it is shown) */}
          <div className="space-y-6 transition-[margin] duration-300 motion-reduce:transition-none lg:has-[[data-part-details=open]]:mr-[25.5rem]">
            <ProjectLockBanner />
            <ProjectGate>{children}</ProjectGate>
          </div>
        </div>
      </ProjectLockProvider>
    </TakeoffProjectProvider>
  );
}
