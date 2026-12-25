// Platinum RTD (PT100 / PT1000) per IEC 60751 Callendar-Van Dusen, T ≥ 0 °C:
//   R(T) = R0 · (1 + A·T + B·T²)
// The T < 0 branch (C-term quartic) is P1 and NOT implemented — callers must
// surface the supported range (DESIGN §2).

export const CVD_A = 3.9083e-3;
export const CVD_B = -5.775e-7;

/** Resistance in Ω at tempC (≥ 0). Returns null outside the supported range. */
export function rtdResistance(tempC: number, r0 = 100): number | null {
  if (!Number.isFinite(tempC) || tempC < 0 || tempC > 850) return null;
  return r0 * (1 + CVD_A * tempC + CVD_B * tempC * tempC);
}

/**
 * Temperature in °C from resistance (inverse via quadratic formula).
 * Valid for R ≥ R0 (T ≥ 0). Returns null outside the supported range.
 */
export function rtdTemperature(r: number, r0 = 100): number | null {
  if (!Number.isFinite(r) || r < r0) return null;
  const disc = CVD_A * CVD_A - 4 * CVD_B * (1 - r / r0);
  if (disc < 0) return null;
  const t = (-CVD_A + Math.sqrt(disc)) / (2 * CVD_B);
  return t < 0 || t > 850 ? null : t;
}

// ---------------------------------------------------------------------------
// The whole range of the standard, −200…850 °C. The two functions above stay as
// they are for the MCP tool, which promises 0…850 °C.
// ---------------------------------------------------------------------------

export const CVD_C = -4.183e-12;
export const RTD_MIN = -200;
export const RTD_MAX = 850;

const cvd = (t: number): number => 1 + CVD_A * t + CVD_B * t * t + (t < 0 ? CVD_C * (t - 100) * t ** 3 : 0);

/** Resistance in Ω at −200…850 °C, null outside. */
export function rtdOhms(tempC: number, r0 = 100): number | null {
  return tempC >= RTD_MIN && tempC <= RTD_MAX ? r0 * cvd(tempC) : null;
}

/** Temperature in °C for a resistance, null where it is outside −200…850 °C. */
export function rtdCelsius(ohms: number, r0 = 100): number | null {
  const w = ohms / r0;
  if (!(w >= cvd(RTD_MIN) && w <= cvd(RTD_MAX))) return null;
  if (w >= 1) return (-CVD_A + Math.sqrt(CVD_A * CVD_A - 4 * CVD_B * (1 - w))) / (2 * CVD_B);
  // Below 0 °C the equation has no closed inverse; Newton's method settles within a few steps.
  let t = (w - 1) / CVD_A;
  for (let i = 0; i < 20; i++) {
    const slope = CVD_A + 2 * CVD_B * t + CVD_C * (4 * t ** 3 - 300 * t * t), next = t - (cvd(t) - w) / slope;
    if (Math.abs(next - t) < 1e-12) return next;
    t = next;
  }
  return t;
}

/** Tolerance of IEC 60751 in K: ±(a + b·|t|). */
export const RTD_CLASSES = { AA: [0.1, 0.0017], A: [0.15, 0.002], B: [0.3, 0.005], C: [0.6, 0.01] } as const;
export const rtdTolerance = (tempC: number, cls: keyof typeof RTD_CLASSES): number => RTD_CLASSES[cls][0] + RTD_CLASSES[cls][1] * Math.abs(tempC);
