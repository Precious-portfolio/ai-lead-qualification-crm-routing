-- export-test-results.sql : actual result of every test event (run after the test run finishes)
select e.event_id,
       e.status                          as event_status,
       l.id                              as lead_id,
       l.email,
       l.phone_e164,
       l.country_code,
       x.detail ->> 'qualification'      as qualification,
       (x.detail ->> 'score')::int       as score,
       x.detail ->> 'intent'             as intent,
       x.detail ->> 'urgency'            as urgency,
       x.detail ->> 'language'           as language,
       x.detail ->> 'ai_status'          as ai_status,
       x.detail ->> 'rep'                as rep
from lead_events e
left join leads l on l.id = e.lead_id
left join lateral (
  select detail
  from execution_logs
  where event_id = e.event_id and step = 'completed'
  order by created_at desc
  limit 1
) x on true
where e.event_id like 'T-%'
order by e.event_id;
