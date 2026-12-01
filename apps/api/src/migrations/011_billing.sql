-- Additive billing state; existing accounts and social data are preserved.
CREATE TABLE billing_customers (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 stripe_customer_id text UNIQUE NOT NULL, mode text NOT NULL CHECK(mode IN ('test','live')), deleting boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE billing_checkouts (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 country text NOT NULL, plan text NOT NULL CHECK(plan IN ('plus','premium')),
 period text NOT NULL CHECK(period IN ('monthly','annual')),
 currency text NOT NULL, amount integer NOT NULL CHECK(amount>0),
 stripe_session_id text UNIQUE, state text NOT NULL DEFAULT 'open',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX billing_checkout_user ON billing_checkouts(user_id,created_at DESC);
CREATE TABLE billing_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 stripe_subscription_id text UNIQUE NOT NULL, country text NOT NULL,
 plan text NOT NULL CHECK(plan IN ('plus','premium')), period text NOT NULL,
 currency text NOT NULL, amount integer NOT NULL,
 status text NOT NULL, paid_until timestamptz,
 cancel_at_period_end boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE billing_events (
 id text PRIMARY KEY, event_type text NOT NULL, processed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE billing_usage (
 user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, day date NOT NULL,
 likes integer NOT NULL DEFAULT 0, undos integer NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,day)
);
CREATE TABLE billing_preferences (
 user_id uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
 incognito boolean NOT NULL DEFAULT false,
 lifestyle jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE saved_discovery_filters (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
 name text NOT NULL, preferences jsonb NOT NULL, lifestyle jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saved_filters_user ON saved_discovery_filters(user_id,created_at);
