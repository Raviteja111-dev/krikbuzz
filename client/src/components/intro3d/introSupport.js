export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function hasWebGLSupport() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof window.WebGLRenderingContext === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function canRenderCinematicIntro({
  reducedMotion = prefersReducedMotion(),
  webgl = hasWebGLSupport(),
} = {}) {
  return !reducedMotion && webgl;
}
