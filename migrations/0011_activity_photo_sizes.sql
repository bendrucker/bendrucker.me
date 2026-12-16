-- Pixel dimensions for the photos in `photo_keys`, as a JSON object from key to
-- `[width, height]`. Only the photos activity-hub knew a size for appear in
-- it. Null for a row published before the hub sent sizes, which lays its
-- photos out the way every row did before.
ALTER TABLE activity_feed ADD COLUMN photo_sizes TEXT;
