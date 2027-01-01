-- Numéros autorisés depuis le tableau de bord. chat_id : l'identifiant vu par WhatsApp, rempli au premier message.
create table access (id bigserial primary key, phone text not null unique, name text not null, chat_id text unique, created_at timestamptz not null default now());
alter table access enable row level security;
-- Quand un inconnu a reçu la réponse d'accès : une empreinte de son identifiant, jamais le numéro.
create table refusals (sender text primary key, sent_at timestamptz not null default now());
alter table refusals enable row level security;
