-- Comptes du tableau de bord (web/), pour Better Auth 1.7. Ce schéma n'est pas exposé par Supabase.
-- `npm test` dans web/ vérifie que ces tables suffisent à la version installée.
create schema web_auth;
create table web_auth."user" (id text not null primary key, name text not null, email text not null unique, "emailVerified" boolean not null, image text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null);
create table web_auth.session (id text not null primary key, "expiresAt" timestamptz not null, token text not null unique, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references web_auth."user" (id) on delete cascade);
create table web_auth.account (id text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references web_auth."user" (id) on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text, password text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null);
create table web_auth.verification (id text not null primary key, identifier text not null, value text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null);
create table web_auth."rateLimit" (id text not null primary key, key text not null unique, count integer not null, "lastRequest" bigint not null);
create index "session_userId_idx" on web_auth.session ("userId");
create index "account_userId_idx" on web_auth.account ("userId");
create index verification_identifier_idx on web_auth.verification (identifier);
alter table web_auth."user" enable row level security;
alter table web_auth.session enable row level security;
alter table web_auth.account enable row level security;
alter table web_auth.verification enable row level security;
alter table web_auth."rateLimit" enable row level security;
