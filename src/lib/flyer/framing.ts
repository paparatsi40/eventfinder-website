// Which part of a picture is seen in its place on a flyer. No DOM here.

export interface Size {
  width: number;
  height: number;
}

/**
 * "x" and "y" go from 0 to 1: the share of what does not fit that is left out on the left and above.
 * Like this the picture fills its place in any format, and there is nothing to correct.
 */
export interface Framing {
  x: number;
  y: number;
  /** 1 is the smallest size that fills the place. */
  zoom: number;
}

export const MAX_ZOOM = 4;

/** "fill" covers the place and cuts what is left over; "fit" shows the whole picture, with margins. */
export const FITS = ['fill', 'fit'] as const;
export type Fit = (typeof FITS)[number];

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The picture around its place: "left" and "top" are zero or negative. */
export function placed(picture: Size, place: Size, { x, y, zoom }: Framing) {
  const scale = Math.max(place.width / picture.width, place.height / picture.height) * zoom;
  // Never smaller than the place, not even by a rounding error.
  const [width, height] = [Math.max(place.width, picture.width * scale), Math.max(place.height, picture.height * scale)];
  return { left: (place.width - width) * x, top: (place.height - height) * y, width, height };
}

/** The whole picture in the middle of its place. */
export function whole(picture: Size, place: Size) {
  const scale = Math.min(place.width / picture.width, place.height / picture.height);
  const [width, height] = [picture.width * scale, picture.height * scale];
  return { left: (place.width - width) / 2, top: (place.height - height) / 2, width, height };
}

/** After moving the picture with the hand, in the units of the place. */
export function moved(picture: Size, place: Size, framing: Framing, right: number, down: number): Framing {
  const { width, height } = placed(picture, place, framing);
  const [spareX, spareY] = [width - place.width, height - place.height];
  return {
    ...framing,
    x: spareX > 0.01 ? clamp(framing.x - right / spareX, 0, 1) : framing.x,
    y: spareY > 0.01 ? clamp(framing.y - down / spareY, 0, 1) : framing.y,
  };
}

/** Another size, around what is in the middle of the place. */
export function zoomed(picture: Size, place: Size, framing: Framing, zoom: number): Framing {
  const next = clamp(zoom, 1, MAX_ZOOM);
  const before = placed(picture, place, framing);
  const after = placed(picture, place, { ...framing, zoom: next });
  /** The point in the middle stays there, as far as the edges allow. */
  const along = (place: number, from: number, size: number, now: number, old: number) =>
    now - place > 0.01 ? clamp((((place / 2 - from) / size) * now - place / 2) / (now - place), 0, 1) : old;
  return {
    x: along(place.width, before.left, before.width, after.width, framing.x),
    y: along(place.height, before.top, before.height, after.height, framing.y),
    zoom: next,
  };
}

/** A value that was saved before. */
export function readFraming(value: unknown): Framing | null {
  const { x, y, zoom } = (value ?? {}) as Partial<Framing>;
  if (![x, y, zoom].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return { x: clamp(x!, 0, 1), y: clamp(y!, 0, 1), zoom: clamp(zoom!, 1, MAX_ZOOM) };
}
