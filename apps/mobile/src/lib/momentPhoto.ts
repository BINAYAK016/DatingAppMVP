// Fit the whole image. Bound unusual panoramas and long screenshots so the
// caption and controls stay reachable. Use the same frame in compose and feed.
export function momentPhotoRatio(width: number, height: number) {
  if (!(
    width > 0 &&
    height > 0 &&
    Number.isFinite(width) &&
    Number.isFinite(height)
  ))
    return 1;
  return Math.min(2.4, Math.max(9 / 16, width / height));
}

export const maxMomentPhotoHeight = 720;
