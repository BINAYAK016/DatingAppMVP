import { demoIds, id } from "./demoPersonas";

export const portraitsEnabled = () => process.env.DEMO_CATALOG === "portraits";
export const portraitIds = [1, 2, 4, 5, 25, 27].map((index) => id(index));
export const activeDemoIds = () => (portraitsEnabled() ? portraitIds : demoIds);
export function demoModeEnabled() {
  return process.env.DEMO_MODE === "true" && process.env.ENABLE_DEMO === "true";
}
// Authenticated fictional-world preview affects profile media only. Discovery,
// matching and every social-content permission continue using real eligibility.
export function demoProfilePreviewSql() {
  if (!demoModeEnabled()) return "FALSE";
  const ids = activeDemoIds()
    .map((id) => `'${id}'::uuid`)
    .join(",");
  return `(me.demo AND u.demo AND me.id IN (${ids}) AND u.id IN (${ids})
    AND NOT me.suspended AND NOT u.suspended
    AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.actor=me.id AND b.target=u.id) OR (b.actor=u.id AND b.target=me.id)))`;
}
