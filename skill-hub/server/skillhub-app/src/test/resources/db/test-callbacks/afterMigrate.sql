-- Existing API fixtures exercise the rules of an upgraded registry.
-- Fresh-install defaults are tested with the production migration locations.
UPDATE registry_operating_mode SET mode = NULL WHERE id = 1 AND revision = 0;
