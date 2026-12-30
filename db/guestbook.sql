-- 방명록. 기준은 docs/GUESTBOOK_PLAN.md
create table if not exists guestbook (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 10),
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
