-- What a campaign cost, entered by hand: one source and campaign, one currency,
-- one run of days. Amounts are minor units and are never converted.
CREATE TABLE recruitment_campaign_spend (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 120),
  campaign TEXT NOT NULL DEFAULT '' CHECK (length(campaign) <= 120),
  currency TEXT NOT NULL CHECK (currency IN ('EGP','SAR')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 100000000000),
  starts_on TEXT NOT NULL CHECK (starts_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  ends_on TEXT NOT NULL CHECK (ends_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  recorded_by_user_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (ends_on >= starts_on)
);
--> statement-breakpoint
CREATE INDEX recruitment_campaign_spend_period_idx ON recruitment_campaign_spend(workspace_id,starts_on);
