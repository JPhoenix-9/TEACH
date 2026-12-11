# TEACH subscription sandbox

The local-only Edge Function uses the existing TEACH Stripe sandbox. It accepts one confirmed synthetic family with an existing profile. It grants access after a signed sandbox webhook and a Stripe read confirm an active subscription, a paid invoice and the exact expected price.

| Offer key | Stripe price | Billing |
| --- | --- | --- |
| `activity-monthly` | `price_1UiObICpDRQH1pYOtnpbQVoJ` | $4.99 monthly |
| `activity-annual` | `price_1UiObTCpDRQH1pYOlGn3EK4L` | $47.88 annually |
| `planner-annual` | `price_1UiObQCpDRQH1pYOCuJw3eYM` | $5.99 annually |

1. Start an isolated local TEACH Supabase stack with the family, Planner and Activity Generator schema. Apply `supabase/teach-subscription-sandbox.sql` on top through the local database connection. Create one confirmed synthetic Auth user and save a family profile via the regular profile flow. Start with neither product granted.
2. Use a test Stripe key for the TEACH sandbox account. Store it in the local Edge Function environment as `TEACH_SANDBOX_STRIPE_KEY`. Set `TEACH_SANDBOX_FAMILY_ID` to the local synthetic Auth user ID and `TEACH_SANDBOX_RETURN_ORIGIN` to the local browser origin, such as `http://localhost:3000`.
3. Use Stripe CLI in the TEACH sandbox context to forward `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated` and `customer.subscription.deleted` to `http://127.0.0.1:54321/functions/v1/teach-subscription-sandbox/webhook`. Set `TEACH_SANDBOX_WEBHOOK_SECRET` to the listener signing secret. Serve the local function with gateway JWT verification disabled so Stripe can reach the webhook; the function checks Stripe signatures and validates checkout user tokens itself.
4. With the synthetic parent's local session access token, POST a JSON body containing only `offer` to `/functions/v1/teach-subscription-sandbox/checkout`. Send the access token as a Bearer token. Open the returned Stripe Checkout URL and complete it with a Stripe test payment method. Repeat for the other product with the same family. Confirm the CLI reports successful delivery.
5. Using the synthetic parent's database/API permissions, check that `has_activity_access()` is true and that the family can read its active Planner subscription. Repeat a webhook to check idempotency. Cancel the synthetic subscriptions in Stripe sandbox to check revocation.

The signed-event integration test is `node --test tests/teach-subscription-sandbox.test.mjs`. It uses fixture Stripe responses, real Stripe signature verification and a local Postgres engine. The test requires no environment secrets.

The feature verifies the backend checkout and grant flow. Public TEACH purchase buttons, live prices, production billing lifecycle and expansion credits are outside this local test setup.
