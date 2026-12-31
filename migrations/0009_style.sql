-- Vrai : la façon dont la personne aime qu'on lui parle. Faux : un fait sur elle.
alter table memories add column style boolean not null default false;
