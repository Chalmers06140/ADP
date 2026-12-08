-- Publish the ten named synthetic examples without exposing unrelated private rows.
UPDATE submissions
SET public_visible = 1
WHERE public_visible = 0
  AND case_id IN (
    'added-1251fdd32779c9bd1cbe8fc7',
    'added-3d1e08d0f8d7d73dde55b966',
    'added-54627214be92f86bd513ed74',
    'added-64103bb5f7dfeda8fddaf98f',
    'added-725b251939c65fb3f7cdb512',
    'added-86f7df4321c197b487b53e39',
    'added-9af66f173e4f9f06f9d0373b',
    'added-c21a33cd06e40340464af1d4',
    'added-d7e28c572766a42972b89a91',
    'added-eb2972447d4b1bda55578e8b'
  )
  AND EXISTS (
    SELECT 1 FROM custom_terminals
    WHERE case_id = submissions.case_id AND name LIKE 'TEST — %'
  );
