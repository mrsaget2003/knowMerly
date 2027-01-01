"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fr, hasBackend, mailto, turnstileCle } from "../site";
import { type Demande, mesure, sendDemande } from "./api";
import { gsap } from "./gsap";
import { Icon, type IconName } from "./icons";
import { CURVE } from "./Logo";
import { numero } from "./numero";
import { usePref } from "./prefs";
import { sfx } from "./sound";
import { Turnstile } from "./Turnstile";
import styles from "./Acces.module.css";

const occupations: [string, IconName][] = [
  ["J’étudie", "square-academic-cap"],
  ["Je travaille", "case-round"],
  ["Je m’occupe des miens", "home-smile"],
  ["Je cherche ma voie", "star-fall"],
];
const envies: [string, IconName][] = [
  ["Être écouté", "chat-round-line"],
  ["Retrouver des livres", "book-2"],
  ["Ne rien oublier", "alarm"],
  ["Aider le projet", "hand-shake"],
];

const titles = ["Comment vous appelez-vous ?", "Que faites-vous en ce moment ?", "Qu’aimeriez-vous trouver ici ?", "Où vous répondre ?"];
const empty: Demande = { prenom: "", nom: "", occupation: "", precision: "", envies: [], email: "", whatsapp: "", majeur: false, site: "" };

/** Chaque réponse fait descendre la lumière un peu plus près du creux du logo. */
function Chemin({ step }: { step: number }) {
  const spots = [[84, -14], [79, 24], [66, 44], [55, 50], [47.28, 41.63]];
  const [x, y] = spots[step];
  return (
    <svg className={styles.chemin} viewBox="-4 -34 108 134" aria-hidden="true">
      <path d={CURVE} />
      <circle r="15.4" style={{ translate: `${x}px ${y}px` }} data-pose={step === 4 || undefined} />
    </svg>
  );
}

/** Le bouton touché devient la fenêtre, et la fenêtre redevient ce bouton. Sans prise en charge, le changement est direct. */
function morph(from: HTMLElement | null, to: HTMLElement | null, change: () => void) {
  if (!from || !to || document.documentElement.dataset.motion === "off" || !("startViewTransition" in document)) return change();
  from.style.viewTransitionName = "acces";
  const transition = document.startViewTransition(() => {
    from.style.viewTransitionName = "";
    change();
    to.style.viewTransitionName = "acces";
  });
  void transition.finished.finally(() => {
    to.style.viewTransitionName = "";
  });
}

/** S'ouvre avec l'ancre #acces, depuis n'importe quel lien de n'importe quelle page. */
export function Acces() {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLFormElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [data, setData] = useState(empty);
  const [status, setStatus] = useState<"" | "envoi" | "erreur">("");
  const motion = usePref("motion", "off");
  const [jeton, setJeton] = useState("");
  const controle = hasBackend && turnstileCle !== "";
  const [essai, setEssai] = useState(0);
  const set = (patch: Partial<Demande>) => setData((d) => ({ ...d, ...patch }));

  useEffect(() => {
    const press = (e: MouseEvent) => {
      const link = (e.target as Element).closest<HTMLElement>('a[href="#acces"]');
      if (link) trigger.current = link;
    };
    const sync = () => {
      const el = dialog.current!;
      if (location.hash === "#acces" && !el.open) {
        morph(trigger.current, el, () => {
          el.toggleAttribute("data-morph", document.documentElement.matches(":active-view-transition"));
          el.showModal();
          el.querySelector("h2")?.focus();
        });
        sfx("ouvrir");
        mesure("acces-ouvert");
      } else if (location.hash !== "#acces" && el.open) el.close();
    };
    sync();
    addEventListener("click", press, true);
    addEventListener("hashchange", sync);
    return () => {
      removeEventListener("click", press, true);
      removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    if (motion === "on" && dialog.current?.open) gsap.from(body.current!.querySelectorAll("[data-entre] > *"), { opacity: 0, y: 18, duration: 0.45, stagger: 0.05, ease: "power2.out", clearProps: "all" });
    if (step > 0) body.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [step, motion]);

  const close = () => {
    const el = trigger.current;
    // Le menu s'est refermé ou la page a défilé : il n'y a plus de bouton où revenir.
    const seen = el?.isConnected && !el.closest("[inert]") && el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight;
    morph(seen ? dialog.current : null, el, () => dialog.current!.close());
  };

  const closed = () => {
    sfx("fermer");
    if (location.hash === "#acces") history.replaceState(null, "", location.pathname + location.search);
    if (step === 4) {
      setStep(0);
      setData(empty);
    }
  };

  const summary = () =>
    `Prénom : ${data.prenom}\nNom : ${data.nom}\nEn ce moment : ${data.occupation}${data.precision && ` (${data.precision})`}\nJ’aimerais : ${data.envies.join(", ") || "à voir"}\nE-mail : ${data.email}\nWhatsApp : ${numero(data.whatsapp) || "à demander"}\nJ’ai 18 ans ou plus : oui`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      mesure(`acces-etape-${step + 2}`);
      return setStep(step + 1);
    }
    if (!hasBackend) {
      location.href = mailto("Accès au pilote Merly", summary());
      return;
    }
    setStatus("envoi");
    try {
      await sendDemande({ ...data, whatsapp: numero(data.whatsapp) ?? "", jeton });
      mesure("acces-envoye");
      setStatus("");
      setStep(4);
      sfx("merci");
    } catch {
      // Un jeton ne sert qu'une fois : le contrôle recommence.
      setEssai((n) => n + 1);
      setStatus("erreur");
    }
  };

  return (
    <dialog ref={dialog} className={styles.acces} aria-labelledby="acces-titre" onClose={closed} onCancel={(e) => {
        e.preventDefault();
        close();
      }} onClick={(e) => e.target === dialog.current && close()}>
      <form ref={body} className={styles.carte} onSubmit={submit}>
        <button type="button" className={styles.fermer} data-muet aria-label="Fermer" onClick={close}>
          <Icon name="close-circle" size={28} live />
        </button>
        <Chemin step={step} />

        {step < 4 ? (
          <div key={step} className={styles.etape} data-entre>
            <p className={styles.rang}>Question {step + 1} sur 4</p>
            <h2 id="acces-titre" tabIndex={-1}>
              {fr(titles[step])}
            </h2>

            {step === 0 && (
              <>
                <div className={styles.duo}>
                  <label>
                    Prénom
                    <input required maxLength={60} autoComplete="given-name" value={data.prenom} onChange={(e) => set({ prenom: e.target.value })} />
                  </label>
                  <label>
                    Nom
                    <input required maxLength={60} autoComplete="family-name" value={data.nom} onChange={(e) => set({ nom: e.target.value })} />
                  </label>
                </div>
                <label className={styles.case}>
                  <input ref={(el) => el?.setCustomValidity(data.majeur ? "" : "Cochez cette case si vous avez 18 ans ou plus.")} type="checkbox" required checked={data.majeur} onChange={(e) => set({ majeur: e.target.checked })} aria-describedby="acces-majeur" />
                  <span>
                    J’ai 18 ans ou plus
                    <small id="acces-majeur">Merly est réservée aux adultes.</small>
                  </span>
                </label>
              </>
            )}

            {step === 1 && (
              <>
                <div className={styles.choix} role="radiogroup" aria-labelledby="acces-titre">
                  {occupations.map(([label, icon]) => (
                    <label key={label}>
                      <input type="radio" name="occupation" required checked={data.occupation === label} onChange={() => set({ occupation: label })} />
                      <Icon name={icon} size={26} active={data.occupation === label} />
                      {label}
                    </label>
                  ))}
                </div>
                <label>
                  En quelques mots, si vous voulez
                  <input maxLength={120} value={data.precision} onChange={(e) => set({ precision: e.target.value })} />
                </label>
              </>
            )}

            {step === 2 && (
              <div className={styles.choix} role="group" aria-labelledby="acces-titre">
                {envies.map(([label, icon]) => {
                  const on = data.envies.includes(label);
                  return (
                    <label key={label}>
                      <input type="checkbox" checked={on} onChange={() => set({ envies: on ? data.envies.filter((v) => v !== label) : [...data.envies, label] })} />
                      <Icon name={icon} size={26} active={on} />
                      {label}
                    </label>
                  );
                })}
              </div>
            )}

            {step === 3 && (
              <>
                <label>
                  Votre e-mail
                  <input type="email" required maxLength={120} autoComplete="email" value={data.email} onChange={(e) => set({ email: e.target.value })} aria-describedby="acces-note" />
                </label>
                <label>
                  Votre numéro WhatsApp, si vous voulez
                  <input
                    ref={(el) => el?.setCustomValidity(numero(data.whatsapp) === null ? "Ajoutez l’indicatif du pays, par exemple +509." : "")}
                    type="tel"
                    maxLength={30}
                    autoComplete="tel"
                    value={data.whatsapp}
                    onChange={(e) => set({ whatsapp: e.target.value })}
                    onBlur={() => set({ whatsapp: numero(data.whatsapp) ?? data.whatsapp })}
                    aria-describedby="acces-numero"
                  />
                  <small id="acces-numero">Avec l’indicatif du pays, par exemple +509. Il sert seulement à vous inviter si une place s’ouvre.</small>
                </label>
                {/* Piège à robots : une personne ne voit pas ce champ. */}
                <input className="visually-hidden" tabIndex={-1} aria-hidden="true" autoComplete="off" name="site" value={data.site} onChange={(e) => set({ site: e.target.value })} />
                {controle && <Turnstile key={essai} cle={turnstileCle} jeton={setJeton} />}
                <p id="acces-note" className={styles.note}>
                  Vos réponses servent seulement à étudier votre demande et à vous répondre. Elles arrivent chez le créateur de Merly, dans un tableur Google, et sont effacées sur demande.{" "}
                  <Link href="/confidentialite">En savoir plus</Link>
                </p>
              </>
            )}

            {status === "erreur" && (
              <p className={styles.erreur} role="alert">
                L’envoi n’a pas abouti. Vos réponses sont toujours là : réessayez, ou <a href={mailto("Accès au pilote Merly", summary())}>envoyez-les par e-mail</a>.
              </p>
            )}

            <div className={styles.actions}>
              {step > 0 && (
                <button type="button" className={styles.retour} onClick={() => setStep(step - 1)}>
                  <Icon name="arrow-left" live />
                  Retour
                </button>
              )}
              <button type="submit" className="button" disabled={status === "envoi" || (step === 3 && controle && !jeton)}>
                {step < 3 ? "Continuer" : status === "envoi" ? "Envoi en cours…" : hasBackend ? "Envoyer ma demande" : "Préparer l’e-mail"}
              </button>
            </div>
          </div>
        ) : (
          <div key="fin" className={styles.etape} data-entre>
            <h2 id="acces-titre" tabIndex={-1}>
              Merci, {data.prenom}.
            </h2>
            <p className={styles.fin}>Votre demande est bien arrivée. Une vraie personne la lira et vous répondra à {data.email}. Le pilote est petit : cela peut prendre un peu de temps.</p>
            <div className={styles.actions}>
              <button type="button" className="button" data-muet onClick={close}>
                Fermer
              </button>
            </div>
          </div>
        )}
      </form>
    </dialog>
  );
}
