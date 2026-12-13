// A part's DXF lives in columns of takeoff_parts (dxf*). The screens still get it as one object, built here.

export interface PartDxfInfo {
  fileName: string;
  filePath: string;
  valid: boolean;
  errorMessage: string | null;
  unitsDetected: string | null;
  areaSqm: number | null;
  bboxWidthMm: number | null;
  bboxHeightMm: number | null;
  outerContourCount: number | null;
  holeCount: number | null;
  unitsWarning: string | null;
}

interface DxfColumns {
  dxfFileName: string | null; dxfFilePath: string | null; dxfValid: boolean | null; dxfError: string | null; dxfUnits: string | null;
  dxfUnitsWarning: string | null; dxfAreaSqm: number | null; dxfBboxWidthMm: number | null; dxfBboxHeightMm: number | null;
  dxfOuterContours: number | null; dxfHoleCount: number | null;
}

/** null when the part has no DXF. */
export function partDxfInfo(p: DxfColumns): PartDxfInfo | null {
  if (!p.dxfFilePath) return null;
  return {
    fileName: p.dxfFileName ?? "", filePath: p.dxfFilePath, valid: p.dxfValid === true, errorMessage: p.dxfError, unitsDetected: p.dxfUnits,
    areaSqm: p.dxfAreaSqm, bboxWidthMm: p.dxfBboxWidthMm, bboxHeightMm: p.dxfBboxHeightMm, outerContourCount: p.dxfOuterContours,
    holeCount: p.dxfHoleCount, unitsWarning: p.dxfUnitsWarning,
  };
}

/** The part as the screens want it: the dxf* columns (and the big geometry) out, `dxf` in. */
export function withDxfInfo<T extends DxfColumns & { dxfGeometry?: unknown; dxfFileSize?: number | null; dxfUploadedAt?: Date | null }>(p: T) {
  const { dxfFileName, dxfFilePath, dxfFileSize, dxfValid, dxfError, dxfUnits, dxfUnitsWarning, dxfAreaSqm, dxfBboxWidthMm, dxfBboxHeightMm, dxfOuterContours, dxfHoleCount, dxfGeometry, dxfUploadedAt, ...rest } = p;
  void dxfFileSize; void dxfGeometry; void dxfUploadedAt;
  return { ...rest, dxf: partDxfInfo({ dxfFileName, dxfFilePath, dxfValid, dxfError, dxfUnits, dxfUnitsWarning, dxfAreaSqm, dxfBboxWidthMm, dxfBboxHeightMm, dxfOuterContours, dxfHoleCount }) };
}
