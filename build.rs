/// Recompile quand une migration change : `sqlx::migrate!` ne le détecte pas seul.
fn main() {
    println!("cargo:rerun-if-changed=migrations");
}
