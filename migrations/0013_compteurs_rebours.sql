-- Compteurs séparés : la boutique et la page du compte à rebours.
ALTER TABLE live ADD COLUMN place TEXT NOT NULL DEFAULT 'site';
-- SQLite ne modifie pas une contrainte : events est reconstruite pour accepter « rebours ».
CREATE TABLE events_new (
  day   TEXT NOT NULL,
  type  TEXT NOT NULL CHECK (type IN ('visit','cart','checkout','rebours')),
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, type)
);
INSERT INTO events_new SELECT day, type, count FROM events;
DROP TABLE events;
ALTER TABLE events_new RENAME TO events;
