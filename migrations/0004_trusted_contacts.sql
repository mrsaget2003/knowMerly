-- Proches de confiance, ajoutés par la personne avec /proche. Merly ne leur écrit jamais.
create table trusted_contacts (id bigserial primary key, chat_id text not null references users on delete cascade, name text not null, phone text not null, created_at timestamptz not null default now(), unique (chat_id, phone));
alter table trusted_contacts enable row level security;
