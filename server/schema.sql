-- SinoFlash sync (V2-CP3). One table holds every synced record of every account; row-level
-- security lets each signed-in user see and change only their own rows. Safe to run again.
--
-- Apply with:  neon psql <branch> < server/schema.sql
--
-- kind: card | deck | deckCard | session | result | study | setting | savedDeck
--   (savedDeck: a deck someone shared with you, kept in your "Shared with me" list)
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
  kind text not null,
  id text not null,
  data jsonb,
  updated_at bigint not null,
  seq bigint not null default nextval('sync_seq'),
  primary key (owner_id, kind, id)
);
create index if not exists sync_rows_owner_seq on sync_rows (owner_id, seq);
alter table sync_rows drop constraint if exists sync_rows_kind_check;
alter table sync_rows add constraint sync_rows_kind_check check (
  kind in ('card', 'deck', 'deckCard', 'session', 'result', 'study', 'setting', 'savedDeck')
);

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

-- ---- sharing a deck by link (V2-CP4) ----
-- A shared deck's record has a random shareToken. Anyone with the link, signed in or not
-- (the anonymous role), can fetch that deck's name and its live words, and nothing else.
-- security definer: runs as the table's owner, so it can read across accounts, but only
-- what this query returns. Returns null for an unknown, unshared or deleted deck.
create index if not exists sync_rows_share_token on sync_rows ((data ->> 'shareToken'))
  where kind = 'deck';

create or replace function shared_deck(token text) returns jsonb
  language sql stable security definer set search_path = public
as $$
  with deck as (
    select owner_id, id, data
    from sync_rows
    where kind = 'deck'
      and length(token) >= 16
      and data ->> 'shareToken' = token
      and data ->> 'deletedAt' is null
    limit 1
  ), words as (
    select c.data
    from deck d
    join sync_rows l
      on l.owner_id = d.owner_id and l.kind = 'deckCard'
     and l.data ->> 'deckId' = d.id and l.data ->> 'deletedAt' is null
    join sync_rows c
      on c.owner_id = d.owner_id and c.kind = 'card'
     and c.id = l.data ->> 'cardId' and c.data ->> 'deletedAt' is null
  )
  select jsonb_build_object(
    'id', d.id,
    'name', d.data ->> 'name',
    'cards', coalesce(
      (select jsonb_agg(w.data order by (w.data ->> 'position')::numeric) from words w),
      '[]'::jsonb
    )
  )
  from deck d
$$;
revoke execute on function shared_deck(text) from public;
grant execute on function shared_deck(text) to anonymous, authenticated;
