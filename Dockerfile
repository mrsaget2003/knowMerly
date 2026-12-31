# Le serveur de Merly. Railway construit cette image à chaque changement : voir docs/docs/SETUP.md.
# rust-toolchain.toml n'est pas copié : il ferait télécharger une deuxième version de Rust.
FROM rust:1.101-slim-trixie AS atelier
WORKDIR /merly
COPY . .
RUN cargo build --release --locked

FROM debian:trixie-slim
# Les certificats servent à vérifier Google, Supabase et Wikisource.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=atelier /merly/target/release/merly-api /usr/local/bin/merly-api
USER nobody
CMD ["merly-api"]
