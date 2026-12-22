// Fall back to observed downloads on phones without the browser connection API.
// Never retain a URL, image, profile ID or account in the speed estimate.
let slowUntil = 0;
export function notePortraitTime(ms: number) {
  if (ms > 1600) slowUntil = Date.now() + 30000;
}
export function deckDepth(
  saver: boolean,
  reduced: boolean,
  network?: { saveData?: boolean; effectiveType?: string },
  now = Date.now(),
) {
  if (saver || network?.saveData || network?.effectiveType?.includes("2g"))
    return 1;
  return reduced || network?.effectiveType === "3g" || now < slowUntil ? 2 : 3;
}
