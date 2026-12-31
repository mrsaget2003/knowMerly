-- Le dernier jour où le bonjour est parti, pour n'en envoyer qu'un.
alter table users add column hello_sent_on date;

-- La prochaine date d'un rappel répété, après `after`. L'heure locale ne change pas à l'heure d'été.
create function next_due(due_at timestamptz, repeat text, zone text, after timestamptz) returns timestamptz
language sql stable set search_path = '' as $$
  select case when repeat is null then due_at else
    (local + make_interval(days => step * greatest(1,
      floor(extract(epoch from (after at time zone zone) - local) / (86400 * step))::int + 1
    ))) at time zone zone
  end
  from (select due_at at time zone zone as local, case repeat when 'weekly' then 7 else 1 end as step) as rhythm
$$;
