# Installer Rust

L'API de Merly est écrite en Rust. Ce guide suffit pour la compiler.

## Windows

Prévoir une bonne connexion et plusieurs Go d'espace libre : les outils C++ de Microsoft sont volumineux.

1. Télécharger `rustup-init.exe` (x64) sur [rustup.rs](https://rustup.rs) et le lancer.
2. S'il affiche **« Rust Visual C++ prerequisites »**, taper `1` puis Entrée. Il installe Visual Studio Community, qui fournit le linker et les bibliothèques Windows.
3. Accepter la demande d'autorisation de Windows et attendre la fin. Si l'installeur Visual Studio propose des composants, garder ceux qui sont cochés.
4. Revenir dans la fenêtre Rust. À la question sur l'installation, taper `1` (choix standard) puis Entrée.
5. Fermer tous les terminaux **et VS Code**, puis les rouvrir pour que `cargo` soit reconnu.

Ne pas choisir `3` : sans ces outils, une partie des dépendances de Merly ne compile pas.

### Si l'étape 2 échoue

1. Télécharger les **Build Tools for Visual Studio** sur [visualstudio.microsoft.com/downloads](https://visualstudio.microsoft.com/downloads/).
2. Cocher **« Développement Desktop en C++ »** et installer.
3. Relancer `rustup-init.exe`.

## macOS

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Linux (Debian, Ubuntu)

```sh
sudo apt install build-essential curl
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

## Vérifier

Dans un nouveau terminal, à la racine du projet :

```sh
rustc --version
cargo --version
cargo test
```

La première compilation télécharge les dépendances et prend plusieurs minutes. Les suivantes sont bien plus rapides. `rustfmt` et `clippy` sont ajoutés automatiquement grâce à `rust-toolchain.toml`.

## Extension VS Code

Installer **rust-analyzer** pour l'autocomplétion et les erreurs en direct.

## Problèmes fréquents

| Message | Solution |
|---|---|
| `cargo` n'est pas reconnu | Fermer et rouvrir le terminal et VS Code. Sinon, ajouter `%USERPROFILE%\.cargo\bin` au Path. |
| `linker 'link.exe' not found` | Les outils C++ manquent : voir « Si l'étape 2 échoue ». |
| Le téléchargement s'arrête | Relancer `rustup-init.exe`, ou `rustup update stable` si Rust est déjà installé. |
| `variable DATABASE_URL manquante` | Rust fonctionne. Il reste à définir la variable : voir le [README](../../README.md). |

Mettre à jour Rust : `rustup update stable`.
