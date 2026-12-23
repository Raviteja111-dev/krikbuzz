import { useEffect, useState } from 'react';
import { hasWebGLSupport, prefersReducedMotion } from './introSupport.js';

export function useSceneSupport() {
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const [webgl, setWebgl] = useState(hasWebGLSupport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (event) => setReducedMotion(event.matches);
    setReducedMotion(query.matches);
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    return undefined;
  }, []);

  return { reducedMotion, webgl, interactive: webgl && !reducedMotion };
}
