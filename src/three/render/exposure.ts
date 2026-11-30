import * as THREE from "three";

// Fixed calibration, not auto-exposure. ACES keeps the warm sun/wood contrast
// and is closer to the arch-viz look than AgX's flatter response. Neutral is a
// calmer material-review alternative; switch here if a project needs it.
export const EXPOSURE_EV = 0;
export const EXPOSURE = 2 ** EXPOSURE_EV;

export function configureExposure(renderer: THREE.WebGLRenderer, exposure = EXPOSURE): void {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = exposure;
}

// Dusk and dawn, as a photographer takes them: the camera opens up while the
// sky's light fades, so the façades stay readable and lit windows glow
// against them (the blue hour of architectural photos). Up to +2 EV a few
// degrees under the horizon, back to the fixed calibration by full night,
// so night scenes lit by lamps look as before.
export function exposureFor(sunAltitude: number): number {
  const s = THREE.MathUtils.smoothstep;
  const ev = 2 * s(-sunAltitude, -4, 3) * (1 - s(-sunAltitude, 8, 15));
  return EXPOSURE * 2 ** ev;
}

// What the renderer's tone curve (three.js's ACES fit) makes of a linear
// colour, still linear: for colours mixed in after tone mapping, like fog,
// to match what the sky shows.
export function toneMapped(color: THREE.Color, exposure = EXPOSURE): THREE.Color {
  const k = exposure / 0.6;
  const [r, g, b] = [color.r * k, color.g * k, color.b * k];
  // Input matrix (columns as in the shader).
  const i = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.076 * r + 0.90834 * g + 0.01566 * b, 0.0284 * r + 0.13383 * g + 0.83777 * b];
  const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const [x, y, z] = i.map(fit);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return new THREE.Color(
    clamp(1.60475 * x - 0.53108 * y - 0.07367 * z),
    clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z),
    clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z),
  );
}
