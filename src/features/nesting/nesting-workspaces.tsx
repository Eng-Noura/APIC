"use client";
import * as React from "react";
import { useSearchParams } from "next/navigation";
import { NestBoost } from "./nest-boost/nest-boost";
import { NestBoost1D } from "./nest-boost-1d/nest-boost-1d";
import { CombinedReportButton } from "./combined-report-button";
import { useProjectLock } from "../takeoff/project-lock";

/**
 * The two nesting workspaces, one at a time: `?view=1d` shows 1D (bars, pipes, profiles), anything else shows 2D (DXF on sheets).
 * BOTH stay mounted — the inactive one is only hidden — so state, results, auto-save and parts sent from
 * Part List all survive switching.
 */
export function NestingWorkspaces() {
  const view = useSearchParams().get("view") === "1d" ? "1d" : "2d";
  // somebody else is editing this project: the nests are for looking only (`inert` = nothing can be clicked or typed; the
  // page still scrolls, and the server refuses any save anyway)
  const { readOnly } = useProjectLock();
  return (
    <div className="space-y-4">
      <div hidden={view !== "2d"} inert={readOnly} className={readOnly ? "opacity-90" : undefined}>
        <NestBoost active={view === "2d"} />
      </div>
      <div hidden={view !== "1d"} inert={readOnly} className={readOnly ? "opacity-90" : undefined}>
        <NestBoost1D active={view === "1d"} />
      </div>
      <CombinedReportButton />
    </div>
  );
}
