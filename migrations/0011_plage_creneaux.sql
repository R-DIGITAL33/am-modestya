-- Un créneau de retrait est une plage : de starts_at à ends_at (« HH:MM », le même jour).
ALTER TABLE slots ADD COLUMN ends_at TEXT;
