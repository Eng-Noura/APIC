import { drawSheet } from "../nest-boost/engine";
import { decodeSnapshot } from "../nest-boost/persist";
import type { Piece1D, Result1D, Settings1D, Source1D } from "../nest-boost-1d/engine";
import { renderBarPng } from "./draw-1d";
import type { Report1DInput } from "./report-1d";
import type { Report2DInput } from "./report-2d";

/**
 * The 2D and 1D inputs of the project report built from the project's SAVED nests (what the Nesting tabs auto-save), for pages
 * where the Nesting tools are not open (Scrap Management). A nest that was never run gives null, so its tabs stay empty.
 * Client only: the pictures of the sheets and bars are drawn on canvases.
 */
export async function loadSavedReportInputs(projectId: string, projectName?: string): Promise<{ d2: Report2DInput | null; d1: Report1DInput | null }> {
  const [r2, r1] = await Promise.all([
    fetch(`/api/nesting/workspace?kind=2D&projectId=${projectId}`).catch(() => null),
    fetch(`/api/nesting/workspace?kind=1D&projectId=${projectId}`).catch(() => null),
  ]);

  let d2: Report2DInput | null = null;
  const snap = r2?.ok ? decodeSnapshot((await r2.json())?.data) : null;
  if (snap?.result && snap.result.sheets.length > 0 && snap.resS) {
    const result = snap.result;
    const S = snap.resS;
    d2 = {
      projectName,
      result,
      S,
      groups: snap.groups,
      renderSheet: (i) => {
        const sh = result.sheets[i];
        const W = sh.W ?? S.W;
        const H = sh.H ?? S.H;
        const k = Math.min(3, 3200 / W); // supersampled so the pictures in Excel stay sharp
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(W * k));
        cv.height = Math.max(1, Math.round(H * k));
        drawSheet(sh, cv, k, S, null, false, { dpr: 2 });
        const out = document.createElement("canvas");
        out.width = cv.width;
        out.height = cv.height;
        const c = out.getContext("2d");
        if (!c) return null;
        c.fillStyle = "#fff";
        c.fillRect(0, 0, out.width, out.height);
        c.drawImage(cv, 0, 0);
        c.strokeStyle = "#475569";
        c.strokeRect(0.5, 0.5, out.width - 1, out.height - 1);
        return { dataUrl: out.toDataURL("image/png"), width: out.width, height: out.height };
      },
    };
  }

  let d1: Report1DInput | null = null;
  const data1 = r1?.ok ? ((await r1.json())?.data as { pieces?: Piece1D[]; sources?: Source1D[]; result?: Result1D | null; resS?: Settings1D | null } | null) : null;
  if (data1?.result?.layouts?.length && data1.resS && Array.isArray(data1.pieces) && Array.isArray(data1.sources)) {
    const result = data1.result;
    const S = data1.resS;
    d1 = {
      projectName,
      result,
      S,
      pieces: data1.pieces,
      sources: data1.sources,
      renderBar: (i) => renderBarPng(result.layouts[i].bars[0], S),
    };
  }
  return { d2, d1 };
}
