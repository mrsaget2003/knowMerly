-- Questions posées sur le site, par jour : une empreinte par visiteur et un total, jamais d'adresse IP.
create table site_quota (cle text not null, jour date not null, n int not null default 1, primary key (cle, jour));
alter table site_quota enable row level security;
