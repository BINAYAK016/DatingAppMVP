# Sangai subscriptions and Stripe setup

Updated 2026-12-01 on `prod-ready`. This replaces the historical display-only
subscription proposal. The user authorized Free + Plus + Premium, regional prices,
Stripe checkout and a GitHub push. Existing deployment is not changed by this work.

## Plans and exact customer price targets

| Market                        | Plus monthly |  Plus annual | Premium monthly | Premium annual |
| ----------------------------- | -----------: | -----------: | --------------: | -------------: |
| Nepal                         |   NPR 299.00 | NPR 2,870.00 |      NPR 399.00 |   NPR 3,830.00 |
| Australia                     |     AUD 7.99 |    AUD 76.70 |        AUD 9.99 |      AUD 95.90 |
| United States                 |     USD 5.99 |    USD 57.50 |        USD 7.99 |      USD 76.70 |
| Canada                        |     CAD 7.99 |    CAD 76.70 |        CAD 9.99 |      CAD 95.90 |
| United Kingdom                |     GBP 4.99 |    GBP 47.90 |        GBP 5.99 |      GBP 57.50 |
| Supported euro-area countries |     EUR 5.99 |    EUR 57.50 |        EUR 7.99 |      EUR 76.70 |
| New Zealand                   |     NZD 8.99 |    NZD 86.30 |       NZD 10.99 |     NZD 105.50 |

Annual charges are paid upfront and approximately 20% below twelve monthly
payments. The latest approved Nepal annual targets are rounded to whole rupees;
the old NPR 2,870.40 display-only preview is superseded. These are launch hypotheses,
not evidence of willingness to pay. The server catalog is authoritative.

| Benefit                                                  | Free                           | Plus     | Premium       |
| -------------------------------------------------------- | ------------------------------ | -------- | ------------- |
| Daily Likes                                              | 20                             | 100      | No plan quota |
| Daily eligible Pass undos                                | 1                              | 10       | No plan quota |
| Additional voluntary lifestyle filters                   | No                             | Yes      | Yes           |
| Saved filter combinations                                | Current basic preferences only | 3        | No plan quota |
| Incognito discovery                                      | Basic pause/privacy stays Free | Yes      | Yes           |
| Mutual-match chat, posts, stories, snaps and Plan a Date | Included                       | Included | Included      |
| Seven standard games                                     | Included                       | Included | Included      |
| Block/report, account deletion and basic privacy         | Included                       | Included | Included      |

No incoming-Likes inbox, guaranteed match, paid bypass of consent, or premium-only
standard game was added. Light and dark appearance are available on every plan.
Bonus game packs, additional paid themes and a complimentary trial are
future product work and are not advertised as current purchasing benefits.
Unlimited removes daily membership quotas; existing rate, file-size, media and
safety limits remain. Quotas count successful distinct Like/Super Like actions,
not retries, and are not refunded when a decision changes. Days reset at UTC
midnight. Demo accounts cannot purchase and retain their existing synthetic-world
testing allowances. Membership quotas are enabled only with `BILLING_ENABLED=true`.

## Implemented customer flow

1. Open **Explore Sangai plans** in Profile. Membership starts on Annual and shows
   each plan’s monthly equivalent and full annual charge. Switch to Monthly or
   choose **Change** to select another billing country. Current membership,
   renewal status and usage follow the comparison.
2. Choose Plus or Premium to review the full recurring amount, billing country, consent and an
   explicit test-mode indicator. No card fields or secret keys enter Sangai.
3. Stripe-hosted subscription Checkout collects card and billing-address details.
   The API derives its price from plan/period/country; client amounts, price IDs,
   redirect URLs and entitlement flags are rejected.
4. A return page checks account-owned provider state. A success URL alone never
   grants access. Signed webhooks also reconcile subscriptions from fresh Stripe
   state, with deduplication and account locks for out-of-order delivery.
5. Manage subscription opens a customer-bound Stripe portal. Available plan
   changes stay within the existing billing region and currency. Upgrades use
   Stripe's invoiced proration; decreases/shorter intervals are scheduled at period
   end. Scheduled cancellation retains access through paid time. Failed upgrades
   do not raise the tier, and unpaid renewals do not extend paid access.
6. Membership preferences controls Incognito, exact-match voluntary lifestyle
   answers and saved filters. Expired Incognito stays hidden; the customer can
   always turn it off. Existing matches retain their original audience rules.

Billing country is taken from the address collected by Stripe, not citizenship,
IP, profile city or travel location. The selected country must match that address.
A mismatch cancels the subscription and requests a refund of its initial card
payment before granting benefits. This is an after-payment validation/refund flow,
not pre-payment proof of residence; Stripe address entry is not identity verification.
Provider/bank refund processing may take time and processor fees may remain.
Additional fraud controls can be evaluated using actual usage.

Fully refunded/disputed payments of the current invoice cancel its membership;
an old invoice's refund cannot cancel a newer membership. Partial refunds do not
automatically remove access. Deleting an account first expires open Checkouts and
cancels its Stripe subscriptions. Cancellation failure preserves the account so
recurring charges are not orphaned. Deletion does not automatically refund unused
time, and Stripe financial records have their own retention requirements.

## Configure a real Stripe sandbox

Checkout is disabled by default. Use separate staging and production databases;
test-mode customers are never automatically reused as live customers. No Stripe
credentials were committed. Put the
following in the ignored repository-root `.env`, using your own sandbox values:

```dotenv
BILLING_ENABLED=true
BILLING_MODE=test
BILLING_WEB_ORIGIN=http://localhost:8081
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
BILLING_NATIVE_TEST_CHECKOUT=false
STRIPE_AUTOMATIC_TAX=false
```

`STRIPE_SECRET_KEY` must be the server-only sandbox secret key. The signing secret
must come from the matching webhook endpoint/Stripe CLI listener, not the API-key
page. Never set `EXPO_PUBLIC_STRIPE_SECRET_KEY` or expose these through an app bundle.
The hosted integration does not need a publishable key in the client.

1. Use a legitimate Stripe account in a supported merchant country. Stripe's
   [availability list](https://stripe.com/global) currently includes Australia and
   does not list Nepal for direct merchant accounts. Nepal customer pricing does
   not require pretending the merchant is based in Nepal or another country.
2. Install/authenticate the official Stripe CLI. For local verification run
   `stripe listen --forward-to localhost:4100/v1/billing/webhook`, and put that
   listener's signing secret in the ignored `.env`. Keep the listener running.
3. Run the normal backend with the new environment; preserve existing database
   and media volumes. Billing migration `011_billing.sql` is additive and uses the
   existing checksum-verified migration runner. Never use `down -v` as an upgrade.
4. Install API dependencies, then optionally run
   `npm run billing:catalog --prefix apps/api` to pre-create/verify the two products
   and 28 regional recurring prices. This reads the root `.env` without printing
   credentials. Checkout can also prepare its region on first use; pre-warming
   avoids first-checkout setup latency. Existing incompatible lookup keys fail
   closed; do not overwrite sold price versions.
5. Build/preview the web app and use your own verified, completed, non-demo account.
   Test a successful card, a decline, required authentication, a country mismatch,
   cancellation, renewal failure, upgrade/downgrade, refunds and account deletion.
   Use only [Stripe's documented sandbox payment details](https://docs.stripe.com/testing).
6. For a later HTTPS environment, register
   `https://YOUR_HOST/v1/billing/webhook`, use its own signing secret and exact
   `BILLING_WEB_ORIGIN`, and approve that web origin through the existing CORS/session
   configuration. Nginx must pass the raw body and Stripe-Signature header through.
   No broad anonymous API exception is needed: only this exact signed POST route
   bypasses user-session authentication.

Supported events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.expired`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`,
`invoice.payment_failed`, `charge.refunded`, `charge.dispute.created`.

An already migrated EC2 server uses `~/sangai-compose` and its private saved
configuration. Add the new billing variables to that private configuration before
rebuilding/recreating its API; editing an unrelated root `.env` does not necessarily
change that wrapper's active settings. No EC2/DNS changes are part of this commit.

## Native builds and live payments

The shared screens build for Android/iOS/web. Sideloaded beta builds can opt into
**test-only** hosted Checkout with `BILLING_NATIVE_TEST_CHECKOUT=true`; Stripe returns
to the web confirmation page, whose Return to Sangai button opens the existing
`sangai://subscription-return` route. Saved native authentication then performs an
account-owned provider check. Test return linking on actual devices before release.

Live Stripe purchases are not enabled through native checkout by this flag. Native
App Store/Google Play digital subscriptions need their applicable store billing
integration/approved exceptions, which is separate work. Native billing management
can cancel/view invoices, but its live Stripe portal cannot change paid plans.
See [Apple purchase rules](https://developer.apple.com/app-store/review/guidelines/#in-app-purchase)
and [Google's payments policy](https://support.google.com/googleplay/android-developer/answer/9858738).

For later live **web** purchases, configure `BILLING_MODE=live`, live keys, a matching
live webhook, legitimate merchant/business details, support/refund terms and tax
settings. Stripe prices have inclusive tax behavior. `STRIPE_AUTOMATIC_TAX=true`
enables Stripe Tax only after registrations/configuration are ready; false means
the integration does not calculate automatic tax. Tax compliance is not established
by this implementation. Existing application-wide beta/production guards remain.

## Verification and operations

Local automated tests use the real pinned Stripe Node SDK against an isolated
loopback provider fixture and disposable PostgreSQL databases. Browser fixtures
intercept every Stripe navigation. They verify application contracts and safety
transitions, not Stripe's actual hosted form, settlement, merchant approval or
real sandbox delivery. See [executed verification](verification.md).

Secrets missing or mismatched with the selected mode disable Checkout. Provider
failures are retryable, failed webhook processing returns an error for Stripe to
retry, and paid access stops at its last verified paid period if renewal cannot be
confirmed. Operators should monitor webhook failures and reconcile affected accounts
through the authenticated refresh endpoint; this is not a replacement for payment
monitoring. A real sandbox run and native device validation remain required.

To stop new sales, disable `BILLING_ENABLED`; this does not cancel external Stripe
subscriptions or remove existing paid-through access. Retain compatible billing
code and keys while subscriptions exist. Do not roll back to a pre-billing binary
or drop billing tables with active subscriptions. Cancel or migrate outstanding
subscriptions and preserve financial records before retiring the billing service.

Official implementation references: [Checkout subscriptions](https://docs.stripe.com/billing/subscriptions/build-subscriptions),
[webhook handling](https://docs.stripe.com/webhooks),
[customer portal](https://docs.stripe.com/customer-management/integrate-customer-portal).
