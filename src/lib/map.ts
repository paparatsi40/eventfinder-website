// Leaflet with OpenStreetMap tiles. Import this file only with import(), so that
// the library is downloaded when somebody looks at a map.
import L from 'leaflet';
import 'leaflet.markercluster'; // Extends the global L that Leaflet sets.
// As URLs: a plain import would add these styles to the first load of the pages.
import leafletCss from 'leaflet/dist/leaflet.css?url';
import clusterCss from 'leaflet.markercluster/dist/MarkerCluster.css?url';
import { t } from '../i18n/index.ts';
import { COLORS } from './brand.ts';
import { COUNTRIES, type CountryCode } from './countries.ts';
import { featuredLabel } from './featured.ts';
import type { FeedEvent } from './feed.ts';
import type { Coords, Location } from './geocode.ts';
import { EXTERNAL } from './site.ts';
import { node } from './ui.ts';

const styles = Promise.all(
  [leafletCss, clusterCss].map(
    (href) =>
      new Promise<void>((resolve, reject) => {
        const link = node('link', '', { rel: 'stylesheet', href });
        link.onload = () => resolve();
        link.onerror = () => reject(new Error('The map styles did not load'));
        document.head.append(link);
      }),
  ),
);

/** For the corner of the map. */
const credit = (name: string, href: string) => `<a href="${href}" target="${EXTERNAL.target}" rel="${EXTERNAL.rel}">${name}</a>`;

function base(element: HTMLElement, options: L.MapOptions = {}): L.Map {
  const map = L.map(element, { ...options, zoomControl: false });
  L.control.zoom({ zoomInTitle: t('site.zoomIn'), zoomOutTitle: t('site.zoomOut') }).addTo(map);
  map.attributionControl.setPrefix(credit('Leaflet', 'https://leafletjs.com'));
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: `&copy; ${credit('OpenStreetMap', 'https://www.openstreetmap.org/copyright')} ${t('site.contributors')}`,
  }).addTo(map);
  return map;
}

const pin = (approximate: boolean, featured = false) =>
  L.divIcon({
    className: ['pin', approximate && 'approximate', featured && 'starred'].filter(Boolean).join(' '),
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -26],
  });

/** One pin, or a circle when only the city is known. */
export async function showPlace(element: HTMLElement, at: Coords, approximate: boolean): Promise<void> {
  await styles;
  // Without dragging on touch screens, where the map would trap the scroll.
  const map = base(element, { scrollWheelZoom: false, dragging: !L.Browser.mobile });
  map.setView([at.lat, at.lng], approximate ? 11 : 15);
  if (approximate) L.circle([at.lat, at.lng], { radius: 3000, color: COLORS.ink }).addTo(map);
  else L.marker([at.lat, at.lng], { icon: pin(false), interactive: false, keyboard: false }).addTo(map);
}

const isOn = (e: FeedEvent) => (e.featuredUntil ?? 0) > Date.now();

function popup(e: FeedEvent): HTMLElement {
  const box = node('div');
  box.append(node('a', e.title, { href: e.path }), node('p', e.when));
  if (e.more) box.append(node('p', e.more));
  if (isOn(e)) box.prepend(featuredLabel(e.featuredUntil!));
  if (e.distance) box.append(node('p', e.distance));
  if (e.approximate) box.append(node('p', t('site.approximatePin')));
  return box;
}

/** The center of the map, what its point is called, and how far to show. */
export interface Center extends Coords {
  label: string;
  km: number;
}

/** A map of many events. Returns a function that replaces the events on it. */
export async function showEvents(element: HTMLElement): Promise<(events: FeedEvent[], center?: Center | null) => void> {
  await styles;
  const map = base(element);
  const group = L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 45,
    iconCreateFunction: (cluster) =>
      L.divIcon({ className: 'pin-group', html: String(cluster.getChildCount()), iconSize: [40, 40] }),
  }).addTo(map);
  let me: L.Marker | undefined;
  return (events, center) => {
    group.clearLayers();
    me?.remove();
    for (const e of events) {
      if (e.lat === null || e.lng === null) continue;
      const name = isOn(e) ? `${e.title} (${t('site.featured')})` : e.title;
      const marker = L.marker([e.lat, e.lng], { icon: pin(e.approximate, isOn(e)), title: name, alt: name, zIndexOffset: isOn(e) ? 500 : 0 });
      group.addLayer(marker.bindPopup(() => popup(e)));
    }
    map.invalidateSize();
    if (center) {
      const at = L.latLng(center.lat, center.lng);
      const icon = L.divIcon({ className: 'me', iconSize: [22, 22] });
      me = L.marker(at, { icon, title: center.label, alt: center.label, keyboard: false, zIndexOffset: 1000 }).addTo(map);
      // Half the planet at most. Not closer than a few streets around, which says less about where somebody is.
      map.fitBounds(at.toBounds(Math.min(Math.max(center.km, 2), 8000) * 2200), { maxZoom: 13 });
      return;
    }
    const bounds = group.getBounds();
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  };
}

/**
 * A map with one pin to drag. Returns a function that places the pin; with null
 * there is no pin, and a click on the map sets it.
 */
export async function pickPlace(
  element: HTMLElement, onMove: (at: Coords) => void,
): Promise<(at: Location, country: CountryCode) => void> {
  await styles;
  const map = base(element, { scrollWheelZoom: false });
  let marker: L.Marker | undefined;
  const moved = ({ lat, lng }: L.LatLng) => onMove({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
  const put = (at: L.LatLngExpression) => {
    marker?.remove();
    marker = L.marker(at, { icon: pin(false), draggable: true, autoPan: true, title: t('site.dragPin'), alt: t('site.pin') });
    marker.on('dragend', () => moved(marker!.getLatLng()));
    marker.addTo(map);
  };
  map.on('click', (event) => {
    if (marker) return;
    put(event.latlng);
    moved(event.latlng);
  });
  return ({ coords, approximate }, country) => {
    map.invalidateSize();
    if (coords) {
      map.setView([coords.lat, coords.lng], approximate ? 13 : 17);
      put([coords.lat, coords.lng]);
    } else {
      marker?.remove();
      marker = undefined;
      // Alaska and Hawaii would put the rest of the US out of sight.
      const [south, west, north, east] = country === 'US' ? [25, -125, 49, -66] : COUNTRIES[country].box;
      map.fitBounds([[south, west], [north, east]]);
    }
  };
}
