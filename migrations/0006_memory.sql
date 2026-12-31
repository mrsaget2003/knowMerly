-- Le dernier message lu pour la mémoire longue. Les suivants le seront le soir.
alter table users add column remembered_id bigint not null default 0;
