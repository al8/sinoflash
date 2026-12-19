-- SinoFlash sync (V2-CP3). One table holds every synced record of every account; row-level
-- security lets each signed-in user see and change only their own rows. Safe to run again.
--
-- Apply with:  neon psql <branch> < server/schema.sql
--
-- kind: card | deck | deckCard | session | result | study | setting
-- data: the record as the app stores it (null = deleted for good, e.g. a deleted drill)
-- updated_at: the record's own timestamp (ms); the newer write wins
-- seq: when the row last changed here, so a device can ask for "everything since seq N"

-- auth.user_id() is the signed-in user's id, from their token. The signed-in role can't
-- look up names in the auth schema, but defaults and policies store the function itself, so
-- they can use it; function bodies (looked up by name when they run) can't, hence the
-- owner_id default doing the work in push_rows.

create sequence if not exists sync_seq;

create table if not exists sync_rows (
  owner_id text not null default auth.user_id(),
  kind text not null
    check (kind in ('card', 'deck', 'deckCard', 'session', 'result', 'study', 'setting')),
  id text not null,
  data jsonb,
  updated_at bigint not null,
  seq bigint not null default nextval('sync_seq'),
  primary key (owner_id, kind, id)
);
create index if not exists sync_rows_owner_seq on sync_rows (owner_id, seq);

alter table sync_rows enable row level security;
drop policy if exists owner_all on sync_rows;
create policy owner_all on sync_rows for all to authenticated
  using (owner_id = auth.user_id()) with check (owner_id = auth.user_id());

revoke all on sync_rows from anonymous;
grant select, insert, update on sync_rows to authenticated;
grant usage on sequence sync_seq to authenticated;

-- Push a batch: [{kind, id, data, updated_at}, ...] (no repeats in one batch). Each row is
-- written only if it's new or newer than what's stored. Returns how many rows changed.
create or replace function push_rows(rows jsonb) returns integer
  language sql security invoker set search_path = public
as $$
  with incoming as (
    select r ->> 'kind' as kind,
           r ->> 'id' as id,
           nullif(r -> 'data', 'null'::jsonb) as data,
           (r ->> 'updated_at')::bigint as updated_at
    from jsonb_array_elements(rows) as r
  ), written as (
    insert into sync_rows (kind, id, data, updated_at)
    select kind, id, data, updated_at from incoming
    on conflict (owner_id, kind, id) do update
      set data = excluded.data, updated_at = excluded.updated_at, seq = nextval('sync_seq')
      where sync_rows.updated_at < excluded.updated_at
    returning 1
  )
  select count(*)::integer from written
$$;
revoke execute on function push_rows(jsonb) from public, anonymous;
grant execute on function push_rows(jsonb) to authenticated;
