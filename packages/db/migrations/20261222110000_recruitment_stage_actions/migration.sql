-- What a stage move recorded: why it was rejected, or the date its action was postponed to.
-- Interviews, offers and referrals saved with a move are recruitment_hiring_activities rows.
ALTER TABLE recruitment_stage_history ADD COLUMN reason TEXT
  CHECK (reason IS NULL OR reason IN ('experience','skills','salary','location','unreachable','no_show','filled','other'));
--> statement-breakpoint
ALTER TABLE recruitment_stage_history ADD COLUMN note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500);
--> statement-breakpoint
ALTER TABLE recruitment_stage_history ADD COLUMN due_on TEXT
  CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]');
