"use client";

import { useState } from "react";
import styles from "../admin.module.css";

export function Connexion() {
  const [erreur, setErreur] = useState("");
  const [attend, setAttend] = useState(false);
  const entrer = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAttend(true);
    const { email, password } = Object.fromEntries(new FormData(e.currentTarget));
    const reponse = await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) }).catch(() => null);
    if (reponse?.ok) return location.replace("/admin");
    setAttend(false);
    setErreur(reponse?.status === 429 ? "Trop d’essais. Attendez une minute, puis réessayez." : reponse && reponse.status < 500 ? "Adresse ou mot de passe incorrect." : "Le site ne répond pas. Réessayez dans un moment.");
  };
  return (
    <form onSubmit={entrer} method="post">
      <div className={styles.champ}>
        <label htmlFor="email">Adresse e-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className={styles.champ}>
        <label htmlFor="password">Mot de passe</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required aria-describedby="erreur" />
        <p id="erreur" role="alert" className={erreur && styles.faute}>
          {erreur}
        </p>
      </div>
      <button className="button" disabled={attend}>
        {attend ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}
