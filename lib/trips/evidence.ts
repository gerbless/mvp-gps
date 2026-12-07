// The stages evidence belongs to, in the order of a trip, and the kinds of file it can be.
export const EVIDENCE_STAGES = ["salida", "ruta", "llegada", "entrega"] as const;

const STAGE_LABELS: Record<string, string> = {
  salida: "Salida",
  ruta: "En ruta",
  llegada: "Llegada",
  entrega: "Entrega",
};

const KIND_LABELS: Record<string, string> = {
  foto: "Foto",
  video: "Video",
  documento: "Documento",
};

// A value this version does not know is shown as it came, never hidden.
export const evidenceStageLabel = (stage: string) => STAGE_LABELS[stage] ?? stage;
export const evidenceKindLabel = (kind: string) => KIND_LABELS[kind] ?? kind;
