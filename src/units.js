// Conversión de unidades. Internamente todo se mide en milímetros.

export const MM_PER_INCH = 25.4;
export const PT_PER_MM = 72 / MM_PER_INCH;
export const EXPORT_DPI = 300;

export const PAPER_SIZES = {
  letter: { label: 'Carta (8.5 × 11 in)', width: 215.9, height: 279.4 },
  a4: { label: 'A4 (210 × 297 mm)', width: 210, height: 297 },
  legal: { label: 'Oficio / Legal (8.5 × 14 in)', width: 215.9, height: 355.6 },
};

export function mmToPx(mm, dpi = EXPORT_DPI) {
  return (mm / MM_PER_INCH) * dpi;
}

export function mmToInches(mm) {
  return mm / MM_PER_INCH;
}

/** Píxeles por metro, la unidad que usa el chunk pHYs de PNG. */
export function dpiToPixelsPerMeter(dpi) {
  return Math.round(dpi / (MM_PER_INCH / 1000));
}

/** Resolución real de impresión: píxeles de la foto que caen dentro del tamaño físico. */
export function effectiveDpi(sourcePxAcross, sizeMm) {
  return sourcePxAcross / mmToInches(sizeMm);
}
