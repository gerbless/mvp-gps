import { describe, expect, it } from "vitest";
import { EVIDENCE_STAGES, evidenceKindLabel, evidenceStageLabel } from "./evidence";

describe("evidence labels", () => {
  it("lists the stages in the order of a trip", () => {
    expect(EVIDENCE_STAGES).toEqual(["salida", "ruta", "llegada", "entrega"]);
  });

  it("writes each stage and kind in Spanish", () => {
    expect(EVIDENCE_STAGES.map(evidenceStageLabel)).toEqual([
      "Salida",
      "En ruta",
      "Llegada",
      "Entrega",
    ]);
    expect(["foto", "video", "documento"].map(evidenceKindLabel)).toEqual([
      "Foto",
      "Video",
      "Documento",
    ]);
  });

  it("shows a value it does not know as it came instead of hiding it", () => {
    expect(evidenceStageLabel("otra")).toBe("otra");
    expect(evidenceKindLabel("audio")).toBe("audio");
  });
});
