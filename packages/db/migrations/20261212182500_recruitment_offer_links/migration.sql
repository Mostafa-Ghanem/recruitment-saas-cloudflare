CREATE TABLE recruitment_offer_links (
  workspace_id TEXT NOT NULL,
  application_id TEXT NOT NULL,
  activity_id TEXT NOT NULL REFERENCES recruitment_hiring_activities(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  issued_by TEXT NOT NULL,
  PRIMARY KEY(workspace_id,application_id),
  FOREIGN KEY(workspace_id,application_id)
    REFERENCES recruitment_applications(workspace_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX recruitment_offer_activity_idx ON recruitment_offer_links(activity_id);
--> statement-breakpoint
CREATE TRIGGER recruitment_revoke_offer AFTER UPDATE OF stage ON recruitment_applications
WHEN OLD.stage = 'offer' AND NEW.stage <> 'offer'
BEGIN
 DELETE FROM recruitment_offer_links WHERE workspace_id=OLD.workspace_id AND application_id=OLD.id;
END;
