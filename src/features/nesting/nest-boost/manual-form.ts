import type { ManualShape } from "./engine";

/** Form of the "Add part by dimensions" popup (everything is text so the fields can be empty while typing). */
export type ManualForm = {
  kind: ManualShape["kind"];
  w: string; h: string; // rectangle
  a: string; b: string; angle: string; // triangle
  tzA: string; tzB: string; tzH: string; tzRight: boolean; // trapezoid: bottom base, top base, height, one side at 90°
  d: string; // circle
  coneD1: string; coneD2: string; coneH: string; // cone: bottom Ø, top Ø (empty = pointed), height
  cylD: string; cylH: string; // cylinder: diameter, height
  arcR: string; arcW: string; arcAngle: string; // arc: inner radius (empty = 0), strip width, angle
  cpR: string; cpH: string; cpBy: "angle" | "arc" | "chord" | "slope"; cpV: string; // cylinder part: radius, height, how the piece is given, its value
  cpCut: boolean; cpH2: string; // cylinder part cut off at a slant: on/off, height at the other end
  hasHole: boolean; hole: string;
  th: string; material: string; qty: string; name: string;
};

export const EMPTY_MANUAL: ManualForm = {
  kind: "rect", w: "", h: "", a: "", b: "", angle: "90", tzA: "", tzB: "", tzH: "", tzRight: false, d: "", coneD1: "", coneD2: "", coneH: "", cylD: "", cylH: "", arcR: "", arcW: "", arcAngle: "", cpR: "", cpH: "", cpBy: "chord", cpV: "", cpCut: false, cpH2: "", hasHole: false, hole: "", th: "", material: "", qty: "1", name: "",
};

/** Shapes that cannot have a round hole. */
export const hasNoHoleOption = (mf: ManualForm): boolean => mf.kind === "cone" || mf.kind === "cylinder" || mf.kind === "arc" || mf.kind === "cylpart";

/** The typed text of the form as a shape (empty fields become NaN, which the builder reports). */
export function toManualShape(mf: ManualForm): ManualShape {
  const mfNum = (v: string) => (v.trim() === "" ? NaN : Number(v));
  const mfNoHole = hasNoHoleOption(mf);
  const mfHole = mf.hasHole && !mfNoHole ? mfNum(mf.hole) : 0;
  return mf.kind === "cylpart"
    ? { kind: "cylpart", r: mfNum(mf.cpR), h: mfNum(mf.cpH), ...(mf.cpCut ? { h2: mfNum(mf.cpH2) } : {}), by: !mf.cpCut && mf.cpBy === "slope" ? "chord" : mf.cpBy, v: mfNum(mf.cpV) }
    : mf.kind === "cylinder"
    ? { kind: "cylinder", d: mfNum(mf.cylD), h: mfNum(mf.cylH) }
    : mf.kind === "arc"
    ? { kind: "arc", r: mf.arcR.trim() === "" ? 0 : mfNum(mf.arcR), w: mfNum(mf.arcW), angle: mfNum(mf.arcAngle) }
    : mf.kind === "cone"
    ? { kind: "cone", d1: mfNum(mf.coneD1), d2: mf.coneD2.trim() === "" ? 0 : mfNum(mf.coneD2), h: mfNum(mf.coneH) }
    : mf.kind === "rect"
    ? { kind: "rect", w: mfNum(mf.w), h: mfNum(mf.h), hole: mfHole }
    : mf.kind === "circle"
      ? { kind: "circle", d: mfNum(mf.d), hole: mfHole }
      : mf.kind === "trapezoid"
        ? { kind: "trapezoid", a: mfNum(mf.tzA), b: mfNum(mf.tzB), h: mfNum(mf.tzH), right: mf.tzRight, hole: mfHole }
        : { kind: "triangle", a: mfNum(mf.a), b: mfNum(mf.b), angle: mfNum(mf.angle), hole: mfHole };
}

/** True once a size was typed: the "what is wrong" message is only shown from then on. */
export const isManualFormTouched = (mf: ManualForm): boolean => mf.w + mf.h + mf.a + mf.b + mf.d + mf.tzA + mf.tzB + mf.tzH + mf.coneD1 + mf.coneD2 + mf.coneH + mf.cylD + mf.cylH + mf.cpR + mf.cpH + mf.cpV + mf.cpH2 + mf.arcR + mf.arcW + mf.arcAngle !== "" || (mf.hasHole && mf.hole !== "");
