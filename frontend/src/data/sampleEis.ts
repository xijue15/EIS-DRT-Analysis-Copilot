/**
 * Generate a realistic synthetic 2-ZARC + R_inf + subtle high-frequency inductance EIS CSV
 * (50 points from 100 kHz to 0.01 Hz) for instant demonstration and workflow testing.
 * Ground truth:
 *   R_inf = 12.0 Ohm, L = 1.5e-6 H
 *   ZARC 1: R1 = 35.0 Ohm, tau1 = 3.0e-3 s (log10 tau ≈ -2.52), phi1 = 0.88
 *   ZARC 2: R2 = 90.0 Ohm, tau2 = 0.6 s (log10 tau ≈ -0.22), phi2 = 0.90
 */
export function buildSampleEisCsv(): string {
  const n = 50;
  const logFMin = -2; // 0.01 Hz
  const logFMax = 5;  // 100 kHz
  const rInf = 12.0;
  const L = 1.5e-6;
  const r1 = 35.0;
  const tau1 = 3e-3;
  const phi1 = 0.88;
  const r2 = 90.0;
  const tau2 = 0.6;
  const phi2 = 0.90;

  const cPow = (re: number, im: number, p: number): [number, number] => {
    const r = Math.hypot(re, im);
    const theta = Math.atan2(im, re);
    const rp = Math.pow(r, p);
    return [rp * Math.cos(theta * p), rp * Math.sin(theta * p)];
  };

  const cDiv = (a: [number, number], b: [number, number]): [number, number] => {
    const denom = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / denom, (a[1] * b[0] - a[0] * b[1]) / denom];
  };

  const lines = ['Freq,Z_re,Z_im'];
  for (let i = 0; i < n; i++) {
    const logF = logFMax - (i * (logFMax - logFMin)) / (n - 1);
    const f = Math.pow(10, logF);
    const omega = 2 * Math.PI * f;

    // 1 / (1 + (j*omega*tau)^phi)
    const [p1r, p1i] = cPow(0, omega * tau1, phi1);
    const [z1r, z1i] = cDiv([r1, 0], [1 + p1r, p1i]);

    const [p2r, p2i] = cPow(0, omega * tau2, phi2);
    const [z2r, z2i] = cDiv([r2, 0], [1 + p2r, p2i]);

    const zRe = rInf + z1r + z2r;
    const zIm = omega * L + z1i + z2i;

    lines.push(`${f.toPrecision(6)},${zRe.toFixed(6)},${zIm.toFixed(6)}`);
  }
  return lines.join('\n');
}
