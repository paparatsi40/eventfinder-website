// The small map and the directions button of an event page.
import type { Coords } from './geocode.ts';

/** Opens the map app of the device; elsewhere, Google Maps in the browser. */
export function directionsUrl(target: string): string {
  const to = encodeURIComponent(target);
  const agent = navigator.userAgent;
  if (/Android/.test(agent)) return `geo:0,0?q=${to}`;
  // iPads introduce themselves as Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
    return `https://maps.apple.com/?daddr=${to}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${to}`;
}

/** Loads the map when it is about to be seen. */
export function showMapWhenSeen(element: HTMLElement, at: Coords, approximate: boolean): void {
  const observer = new IntersectionObserver(
    async (entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      observer.disconnect();
      try {
        await (await import('./map.ts')).showPlace(element, at, approximate);
      } catch (error) {
        console.error(error);
        element.hidden = true;
      }
    },
    { rootMargin: '200px' },
  );
  observer.observe(element);
}
