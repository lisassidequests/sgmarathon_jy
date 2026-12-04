export const MARATHON_KM = 42.195;
export const HALF_KM = 21.0975;
export const HEAT_FACTOR = 1.05;

/** Riegel: T2 = T1 × (D2 / D1)^1.06 */
export const riegel = (t1Seconds: number, d1Km: number, d2Km = MARATHON_KM) => t1Seconds * Math.pow(d2Km / d1Km, 1.06);

/** Marathon prediction with the 5% heat adjustment. */
export const predictMarathon = (t1Seconds: number, d1Km: number) => riegel(t1Seconds, d1Km) * HEAT_FACTOR;
