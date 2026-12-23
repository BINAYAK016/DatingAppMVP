import { DB, one, pool } from "./db";
import { eligibility } from "./discovery";

// Only notify about a real allowance reset when billing actually meters Likes.
const likesReady = `(
  $1::boolean
  AND EXISTS(SELECT 1 FROM billing_usage prev WHERE prev.user_id=me.id AND prev.day=clock.day-1 AND prev.likes>0)
  AND NOT EXISTS(SELECT 1 FROM billing_usage today WHERE today.user_id=me.id AND today.day=clock.day AND today.likes>0)
  AND NOT EXISTS(SELECT 1 FROM billing_subscriptions bs JOIN billing_customers bc ON bc.user_id=bs.user_id
    WHERE bs.user_id=me.id AND bs.plan='premium' AND bc.mode='${process.env.BILLING_MODE === "live" ? "live" : "test"}'
      AND bs.status IN ('active','past_due') AND bs.paid_until>now())
)`;
const discoveryReady = `EXISTS(SELECT 1 FROM users u WHERE u.id<>me.id AND ${eligibility}
  AND NOT EXISTS(SELECT 1 FROM discovery_actions d WHERE d.actor=me.id AND d.target=u.id AND d.undone_at IS NULL))`;
const eligibleRecipient = `NOT me.demo AND NOT me.paused AND NOT me.suspended
  AND me.email_verified_at IS NOT NULL AND me.onboarded_at IS NOT NULL
  AND me.notifications AND me.push_token IS NOT NULL`;
const metered = () => process.env.BILLING_ENABLED === "true";

// One reminder per opted-in account per UTC day, shared across API processes.
export async function enqueueDailyNotifications(db: DB = pool) {
  if (process.env.ENABLE_PUSH !== "true") return;
  await db.query(
    `WITH clock AS (SELECT (now() AT TIME ZONE 'UTC')::date AS day),
     eligible AS (
       SELECT me.id,clock.day, ${likesReady} AS likes_ready
       FROM users me CROSS JOIN clock
       WHERE ${eligibleRecipient}
         AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.dedupe_key='daily:'||me.id::text||':'||clock.day::text)
         AND (${likesReady} OR ${discoveryReady})
       ORDER BY me.id LIMIT 100
     )
     INSERT INTO notifications(id,recipient,actor,kind,body,dedupe_key)
     SELECT gen_random_uuid(),id,id,
       CASE WHEN likes_ready THEN 'daily_likes' ELSE 'daily_discovery' END,
       CASE WHEN likes_ready THEN 'Your daily Likes are available again.' ELSE 'Your discovery picks are ready.' END,
       'daily:'||id::text||':'||day::text
     FROM eligible ON CONFLICT(dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [metered()],
  );
}

export async function dailyNoticeStillValid(kind: string, recipient: string) {
  const condition = kind === "daily_likes" ? likesReady : discoveryReady;
  return !!(await one(pool,
    `WITH clock AS (SELECT (now() AT TIME ZONE 'UTC')::date AS day)
     SELECT 1 FROM users me CROSS JOIN clock WHERE me.id=$2 AND $1::boolean IS NOT NULL AND ${eligibleRecipient} AND ${condition}`,
    // Keep the parameter types stable for both query variants.
    [metered(), recipient],
  ));
}
