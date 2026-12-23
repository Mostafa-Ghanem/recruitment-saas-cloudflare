-- One row for each negotiated version of an application's offer. A version is
-- never edited: changed terms are a new version, and only the newest counts.
-- Amounts are whole piastres or halalas a month, so nothing is ever rounded.
CREATE TABLE recruitment_offers (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  application_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  currency TEXT NOT NULL CHECK (currency IN ('EGP','SAR')),
  basic INTEGER NOT NULL CHECK (typeof(basic) = 'integer' AND basic > 0),
  housing INTEGER NOT NULL DEFAULT 0 CHECK (typeof(housing) = 'integer' AND housing >= 0),
  transport INTEGER NOT NULL DEFAULT 0 CHECK (typeof(transport) = 'integer' AND transport >= 0),
  other INTEGER NOT NULL DEFAULT 0 CHECK (typeof(other) = 'integer' AND other >= 0),
  start_on TEXT CHECK (start_on IS NULL OR start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  terms TEXT NOT NULL DEFAULT '' CHECK (length(terms) <= 2000),
  change_note TEXT NOT NULL DEFAULT '' CHECK (length(change_note) <= 500),
  state TEXT NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending','approved','returned','accepted','declined')),
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  decided_by_user_id TEXT,
  decided_at TEXT,
  decision_note TEXT NOT NULL DEFAULT '' CHECK (length(decision_note) <= 500),
  answered_at TEXT,
  CONSTRAINT recruitment_offers_workspace_application_fk
    FOREIGN KEY (workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_offers_version_uidx ON recruitment_offers(workspace_id,application_id,version);
--> statement-breakpoint
CREATE INDEX recruitment_offers_state_idx ON recruitment_offers(workspace_id,state);
--> statement-breakpoint
-- What must happen before the candidate joins, followed up for each offer.
CREATE TABLE recruitment_offer_conditions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  offer_id TEXT NOT NULL REFERENCES recruitment_offers(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label TEXT NOT NULL CHECK (length(trim(label)) > 0 AND length(label) <= 200),
  state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','met','waived')),
  updated_by_user_id TEXT,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX recruitment_offer_conditions_offer_idx ON recruitment_offer_conditions(offer_id,position);
--> statement-breakpoint
CREATE TABLE recruitment_offer_templates (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0 AND length(name) <= 120),
  -- The offer form's own values, checked by the server that writes them.
  offer TEXT NOT NULL CHECK (json_valid(offer)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_offer_templates_name_uidx ON recruitment_offer_templates(workspace_id,name);
--> statement-breakpoint
-- A link belongs to one version. Links to the earlier free-text offers end here.
DROP TABLE recruitment_offer_links;
--> statement-breakpoint
CREATE TABLE recruitment_offer_links (
  workspace_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  offer_id TEXT NOT NULL REFERENCES recruitment_offers(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  PRIMARY KEY(workspace_id,application_id),
  FOREIGN KEY(workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_offer_links_offer_idx ON recruitment_offer_links(offer_id);
--> statement-breakpoint
-- What a new employee needs, each with an owner and a due day.
CREATE TABLE hr_onboarding_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  employee_id TEXT NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 200),
  owner_member_id TEXT REFERENCES workspace_members(id) ON DELETE SET NULL,
  due_on TEXT NOT NULL CHECK (due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  done_at TEXT,
  done_by_user_id TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX hr_onboarding_tasks_employee_idx ON hr_onboarding_tasks(workspace_id,employee_id,due_on);
--> statement-breakpoint
-- The three fixed checkboxes become ordinary tasks, due on the start date.
INSERT INTO hr_onboarding_tasks
  (id,workspace_id,employee_id,title,due_on,done_at,created_at,updated_at)
SELECT e.id||'-documents',e.workspace_id,e.id,'مراجعة المستندات / Check documents',
  e.start_date,CASE WHEN e.documents=1 THEN e.created_at END,e.created_at,e.created_at
FROM hr_employees e
UNION ALL
SELECT e.id||'-access',e.workspace_id,e.id,'تجهيز الحسابات / Set up accounts',
  e.start_date,CASE WHEN e.access=1 THEN e.created_at END,e.created_at,e.created_at
FROM hr_employees e
UNION ALL
SELECT e.id||'-orientation',e.workspace_id,e.id,'جلسة التعريف / Orientation',
  e.start_date,CASE WHEN e.orientation=1 THEN e.created_at END,e.created_at,e.created_at
FROM hr_employees e;
--> statement-breakpoint
ALTER TABLE hr_employees DROP COLUMN documents;
--> statement-breakpoint
ALTER TABLE hr_employees DROP COLUMN access;
--> statement-breakpoint
ALTER TABLE hr_employees DROP COLUMN orientation;
