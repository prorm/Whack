ALTER TABLE capx_core.reel_misconception_events
  DROP CONSTRAINT reel_misconception_events_producer_check,
  ADD CONSTRAINT reel_misconception_events_producer_check
    CHECK (producer IN ('checkpoint', 'practice', 'workplace', 'trial', 'mock', 'prediction', 'recall'));
