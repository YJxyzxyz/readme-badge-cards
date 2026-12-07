/**
 * How the landing / share page shows a cover: a live 3D scene, or the static still.
 * Static whenever motion is unwanted or WebGL is missing — the still carries all evidence.
 */
export type CoverSceneMode = "scene" | "static";

export function chooseCoverSceneMode(env: { reducedMotion: boolean; webgl: boolean; forceStatic?: boolean }): {
  mode: CoverSceneMode;
  reason: "reduced-motion" | "no-webgl" | "forced" | "ok";
} {
  if (env.forceStatic) return { mode: "static", reason: "forced" };
  if (env.reducedMotion) return { mode: "static", reason: "reduced-motion" };
  if (!env.webgl) return { mode: "static", reason: "no-webgl" };
  return { mode: "scene", reason: "ok" };
}

/** Intro animation easing for progress 0…1 (clamped); reduced motion never calls this. */
export function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
}
