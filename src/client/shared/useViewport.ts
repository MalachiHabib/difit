import { useEffect, useState } from 'react';

const MOBILE_QUERY = '(max-width: 767px)';

/** Says whether the window is phone sized, and keeps up as it changes. */
export function useViewport(): { isMobile: boolean } {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);

  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(query.matches);

    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return { isMobile };
}
