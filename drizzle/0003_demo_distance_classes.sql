-- Populate the newly introduced field for the existing private seminar examples.
WITH demo_distances(case_id, distance_class) AS (
  VALUES
    ('added-1251fdd32779c9bd1cbe8fc7', 'Close'),
    ('added-3d1e08d0f8d7d73dde55b966', 'Close'),
    ('added-54627214be92f86bd513ed74', 'Distant'),
    ('added-64103bb5f7dfeda8fddaf98f', 'Mid-range'),
    ('added-725b251939c65fb3f7cdb512', 'Mid-range'),
    ('added-86f7df4321c197b487b53e39', 'Mid-range'),
    ('added-9af66f173e4f9f06f9d0373b', 'Close'),
    ('added-c21a33cd06e40340464af1d4', 'Close'),
    ('added-d7e28c572766a42972b89a91', 'Distant'),
    ('added-eb2972447d4b1bda55578e8b', 'Close')
)
UPDATE submissions
SET payload = json_set(payload, '$.distanceClass',
  (SELECT distance_class FROM demo_distances WHERE case_id = submissions.case_id))
WHERE public_visible = 0
  AND COALESCE(json_extract(payload, '$.distanceClass'), 'Unknown') = 'Unknown'
  AND case_id IN (SELECT case_id FROM demo_distances)
  AND EXISTS (
    SELECT 1 FROM custom_terminals
    WHERE case_id = submissions.case_id AND name LIKE 'TEST — %'
  );
