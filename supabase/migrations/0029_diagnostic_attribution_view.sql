-- Shared 20-minute Diagnostic attribution (SIV-S1).
--
-- The dashboard classifier already counts this event by utm_source:
-- utm_source=crc is chrisrubincreativ.com; any other source, including no
-- UTM, is brandmultiplier.ai. This view is the counting contract for
-- data-access readers, and it still assigned the event to
-- chrisrubincreativ.com by slug alone.
--
-- Recreates calendly_booking_classes with the same columns, security_invoker,
-- and grants. Booking rows are not rewritten or deleted.
-- Numbered 0029 because 0028 is funnel_events.

create or replace view public.calendly_booking_classes
with (security_invoker = true) as
with recursive walk as (
  select
    b.calendly_uri,
    b.invitee_uri as pointer,
    b.booked_at as counted_at,
    0 as depth
  from public.calendly_bookings b
  union all
  select
    w.calendly_uri,
    parent.invitee_uri,
    parent.booked_at,
    w.depth + 1
  from walk w
  join public.calendly_bookings current_row
    on current_row.invitee_uri = w.pointer
  join public.calendly_bookings parent
    on parent.invitee_uri = current_row.old_invitee_uri
  where w.depth < 8
    and current_row.old_invitee_uri is not null
),
roots as (
  select distinct on (calendly_uri)
    calendly_uri,
    counted_at
  from walk
  order by calendly_uri, depth desc
),
labeled as (
  select
    b.*,
    lower(replace(replace(coalesce(b.event_name, ''), '’', ''''), '`', '''')) as event_name_key,
    lower(trim(both '/' from coalesce(b.event_slug, ''))) as event_slug_key,
    lower(split_part(coalesce(b.invitee_email, ''), '@', 2)) as email_domain,
    coalesce(r.counted_at, b.booked_at, b.scheduled_at) as counted_at,
    (
      b.new_invitee_uri is not null
      and exists (
        select 1
        from public.calendly_bookings successor
        where successor.invitee_uri = b.new_invitee_uri
      )
    ) as superseded
  from public.calendly_bookings b
  left join roots r on r.calendly_uri = b.calendly_uri
)
select
  calendly_uri,
  event_name,
  event_slug,
  status,
  scheduled_at,
  booked_at,
  counted_at,
  invitee_name,
  invitee_email,
  utm_source,
  utm_medium,
  utm_campaign,
  utm_content,
  utm_term,
  superseded,
  case
    when invitee_name ~* '(^|[^a-z])test' or split_part(coalesce(invitee_email, ''), '@', 1) ~* '(^|[^a-z])test'
      then 'excluded'
    when email_domain in ('brandmultiplier.ai', 'chrisrubincreativ.com')
      then 'excluded'
    when event_slug_key = 'book-crc/the-diagnostic-20-min-with-chris'
      or event_slug_key = 'book-crc/storyline'
      or event_name_key = 'what''s your storyline?'
      or event_slug_key like '%diagnostic%'
      or event_name_key like '%diagnostic%'
      then 'primary'
    when event_slug_key = 'book-crc/connector-call' or event_name_key = 'the connector fit call'
      then 'partner'
    when event_slug_key = 'book-crc/quick-chat' or event_name_key = 'quick chat'
      then 'relay'
    else 'excluded'
  end as conversion_class,
  case
    when invitee_name ~* '(^|[^a-z])test' or split_part(coalesce(invitee_email, ''), '@', 1) ~* '(^|[^a-z])test'
      then null
    when email_domain in ('brandmultiplier.ai', 'chrisrubincreativ.com')
      then null
    when event_slug_key = 'book-crc/the-diagnostic-20-min-with-chris'
      then case
        when lower(trim(coalesce(utm_source, ''))) = 'crc' then 'chrisrubincreativ.com'
        else 'brandmultiplier.ai'
      end
    when event_slug_key = 'book-crc/storyline'
      or event_name_key = 'what''s your storyline?'
      or event_slug_key like '%diagnostic%'
      or event_name_key like '%diagnostic%'
      then 'brandmultiplier.ai'
    else null
  end as source_property,
  case
    when invitee_name ~* '(^|[^a-z])test' or split_part(coalesce(invitee_email, ''), '@', 1) ~* '(^|[^a-z])test'
      then 'test'
    when email_domain in ('brandmultiplier.ai', 'chrisrubincreativ.com')
      then 'company-domain'
    when event_slug_key in (
        'book-crc/the-diagnostic-20-min-with-chris',
        'book-crc/storyline',
        'book-crc/connector-call',
        'book-crc/quick-chat'
      )
      or event_name_key in ('what''s your storyline?', 'the connector fit call', 'quick chat')
      or event_slug_key like '%diagnostic%'
      or event_name_key like '%diagnostic%'
      then null
    else 'outside-taxonomy'
  end as exclusion_reason
from labeled;

revoke all on public.calendly_booking_classes from public, anon;
grant select on public.calendly_booking_classes to authenticated, signals_reader;
