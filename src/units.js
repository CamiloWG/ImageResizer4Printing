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


// Margen perimetral que Cricut Design Space reserva automáticamente en el tapete (0.125 in).
export const JOY_MAT_INSET_MM = 0.125 * MM_PER_INCH; // 3.175 mm

export const CRICUT_MATS = {
  none: { label: 'Sin tapete (hoja completa)' },
  'joy-short': {
    label: 'Cricut Joy · Tapete 4.5 × 6.5 in',
    cardWidth: 4.5 * MM_PER_INCH,   // 114.3 mm (ancho de la cuadrícula)
    cardHeight: 6.5 * MM_PER_INCH,  // 165.1 mm (alto de la cuadrícula)
    inset: JOY_MAT_INSET_MM,
  },
  'joy-long': {
    label: 'Cricut Joy · Tapete 4.5 × 12 in (ajustado al alto de la hoja)',
    cardWidth: 4.5 * MM_PER_INCH,   // 114.3 mm
    cardHeight: 12 * MM_PER_INCH,   // 304.8 mm (se recortará al alto útil del papel si es Carta/A4)
    inset: JOY_MAT_INSET_MM,
  },
};