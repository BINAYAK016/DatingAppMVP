type Size = { width: number; height: number };
export type CropRect = Size & { originX: number; originY: number };
export type Framing = { x: number; y: number; zoom: number };
export const maxZoom = 4;
export const centered = ({ width, height }: Size): Framing => ({
  x: width / 2,
  y: height / 2,
  zoom: 1,
});

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// Store the focal point in original pixels so layout changes never move the crop.
export function framePhoto(source: Size, ratio: number, desired: Framing) {
  const zoom = clamp(desired.zoom, 1, maxZoom);
  const width = Math.max(
    1,
    Math.round(Math.min(source.width, source.height * ratio) / zoom),
  );
  const height = Math.max(
    1,
    Math.round(Math.min(source.height, source.width / ratio) / zoom),
  );
  const x = clamp(desired.x, width / 2, source.width - width / 2);
  const y = clamp(desired.y, height / 2, source.height - height / 2);
  return {
    framing: { x, y, zoom },
    rect: {
      width,
      height,
      originX: Math.round(x - width / 2),
      originY: Math.round(y - height / 2),
    },
  };
}

// The chat avatar is a centered circle inside the saved profile photo.
export function avatarRect(rect: CropRect): CropRect {
  const side = Math.min(rect.width, rect.height);
  return {
    originX: rect.originX + (rect.width - side) / 2,
    originY: rect.originY + (rect.height - side) / 2,
    width: side,
    height: side,
  };
}
