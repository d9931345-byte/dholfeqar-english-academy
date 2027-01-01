-- REVIEW ONLY — DO NOT APPLY TO PRODUCTION.
-- Update/cancel lifecycle for normalized group timetable v2.
-- Depends on institute-group-timetable-v2-review.sql.

begin;

-- SUPERSEDED IMPLEMENTATIONS REMOVED FROM THIS REVIEW FRAGMENT.
-- The audit-aware manager implementations of update/cancel are defined only
-- in institute-group-timetable-audit-v2-review.sql so that a timetable change
-- and its append-only audit row are committed in the same transaction.
-- Do not restore the older non-audited definitions here.

rollback;
