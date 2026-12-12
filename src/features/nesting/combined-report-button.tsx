"use client";
import * as React from "react";
import { FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTakeoffProject } from "@/features/takeoff/project-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getReportInputs, useReportAvailability } from "./report/report-store";
import type { PartListInput } from "./report/part-list-tabs";
import type { Lists } from "@/features/takeoff/parts-export";
import type { TakeoffDrawingRow } from "@/features/takeoff/types";

/** One Excel workbook with both the 2D (plates) and 1D (bars/pipes) results. */
export function CombinedReportButton() {
  const { projects, projectId } = useTakeoffProject();
  const { has2D, has1D } = useReportAvailability();
  const [busy, setBusy] = React.useState(false);

  async function run() {
    setBusy(true);
    try {
      const [{ buildReportCombined }, { saveBlob }] = await Promise.all([import("./report/report-combined"), import("./report/excel-common")]);
      const { d2, d1 } = getReportInputs();
      // the Part List comes from the project itself, so the report always matches what is in it right now
      let partList: PartListInput | null = null;
      if (projectId) {
        const [dr, gr] = await Promise.all([
          fetch(`/api/takeoff/drawings?projectId=${projectId}`).catch(() => null),
          fetch(`/api/part-groupings?projectId=${projectId}`).catch(() => null),
        ]);
        if (dr?.ok) partList = { drawings: (await dr.json()) as TakeoffDrawingRow[], lists: gr?.ok ? ((await gr.json()) as Lists) : null };
        else toast.warning("Could not read the Part List — its three tabs will be empty.");
      }
      const blob = await buildReportCombined({ projectName: projects.find((p) => p.id === projectId)?.name, partList, d2, d1 });
      saveBlob(blob, "project-report.xlsx");
      toast.success("Project report downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create the report");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div>
        <h3 className="text-sm font-semibold">Project report</h3>
        <p className="text-xs text-muted-foreground">
          One Excel file, seven tabs: Part List (plates · sections &amp; pipes · accessories), raw material needed, scrap &amp; cost, data of the nested plates and bars.{" "}
          {has2D || has1D
            ? `Nest data: ${[has2D && "2D", has1D && "1D"].filter(Boolean).join(" + ")}.`
            : "The nest tabs stay empty until you run an optimization in 2D and/or 1D."}
        </p>
      </div>
      <Button onClick={run} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} Create project report (.xlsx)
      </Button>
    </Card>
  );
}
