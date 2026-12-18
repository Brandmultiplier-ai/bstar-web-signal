-- Funnel Part B (SIV-48): the site now sends gate_view, form_start,
-- form_success and form_error with form_id. Allow them as event keys.
-- Existing rows are untouched; form_submission stays as the legacy key.
alter table public.ga4_key_events_daily
  drop constraint if exists ga4_key_events_daily_event_key_check;

alter table public.ga4_key_events_daily
  add constraint ga4_key_events_daily_event_key_check check (
    event_key in (
      'calendly_outbound_click',
      'form_submission',
      'calculator_completion',
      'gate_open',
      'vsl_play',
      'gate_view',
      'form_start',
      'form_success',
      'form_error'
    )
  );
