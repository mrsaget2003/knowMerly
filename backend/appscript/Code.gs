/**
 * Merly : backend du site public. Demandes d'accès, mesure d'usage, tableau de bord.
 * Dans l'éditeur Apps Script : ce fichier, appsscript.json, et deux fichiers HTML nommés « Dashboard » et « Email ».
 * Lancer `installer` une fois, puis déployer. Après un changement : « Gérer les déploiements », « Nouvelle version ».
 * Sauvegarde mensuelle : docs/docs/SETUP.md, partie 8.
 * Aucun texte saisi par une personne n'est écrit dans les journaux.
 */

const FUSEAU = 'America/Port-au-Prince';
/** L'adresse que voient les visiteurs. Les e-mails partent du compte qui installe le script : seul celui-ci leur écrit. */
const CONTACT = 'knowmerly@gmail.com';
const SITE = 'https://knowmerly.netlify.app';
// Une nouvelle colonne se met à la fin : un tableur déjà rempli reste lisible.
const DEMANDES = ['id', 'date', 'prenom', 'nom', 'occupation', 'precision', 'envies', 'email', 'statut', 'notes', 'whatsapp'];
const MESURES = ['date', 'page', 'ecran', 'evenement', 'nombre'];
const STATUTS = ['nouveau', 'en attente', 'contacté', 'accepté', 'refusé'];
const PAGES = ['/', '/documentation', '/changelog', '/usage', '/confidentialite', '/conditions', '/credits'];
const ECRANS = ['mobile', 'tablette', 'bureau'];
const EVENEMENTS = [
  'page', 'commencer', 'acces-menu', 'acces-bas', 'acces-ouvert', 'acces-etape-2', 'acces-etape-3', 'acces-etape-4',
  'acces-envoye', 'question', 'reponse', 'reponse-panne', 'reponse-limite', 'reponse-refus', 'ecrire', 'musique', 'whatsapp',
];
/** Ce que le graphique du tableau de bord montre jour par jour, dans cet ordre. */
const SUIVIS = ['page', 'question', 'acces-envoye'];
const MOIS_GARDES = 12;
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Apps Script ne donne pas l'adresse IP : les limites sont donc communes à tous les visiteurs. [nombre, secondes] */
const LIMITES = {
  demande: [[20, 3600]],
  mesure: [[2000, 21600]],
};

// Entrées web

function doPost(e) {
  try {
    const texte = (e && e.postData && e.postData.contents) || '';
    if (texte.length > 8000) return json_({ ok: false, erreur: 'trop-long' });
    let corps;
    try {
      corps = JSON.parse(texte);
    } catch (err) {
      return json_({ ok: false, erreur: 'invalide' });
    }
    const actions = { demande: demande_, mesure: mesure_ };
    const type = corps && corps.type;
    if (!Object.prototype.hasOwnProperty.call(actions, type)) return json_({ ok: false, erreur: 'invalide' });
    return json_(actions[type](corps));
  } catch (err) {
    // Le nom de l'erreur seulement : son message pourrait contenir un texte saisi.
    console.error('doPost : ' + ((err && err.name) || 'erreur'));
    return json_({ ok: false, erreur: 'interne' });
  }
}

function doGet() {
  if (!estAdmin_()) return ContentService.createTextOutput('Merly');
  return HtmlService.createHtmlOutputFromFile('Dashboard').setTitle('Merly, tableau de bord').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Demandes d'accès

function demande_(c) {
  // Piège à robots : on répond comme si tout allait bien.
  if (texte_(c.site, 200)) return { ok: true };
  const d = {
    prenom: texte_(c.prenom, 60),
    nom: texte_(c.nom, 60),
    occupation: texte_(c.occupation, 60),
    precision: texte_(c.precision, 120),
    envies: (Array.isArray(c.envies) ? c.envies : []).slice(0, 6).map((v) => texte_(v, 40)).filter(Boolean).join(', '),
    email: texte_(c.email, 120),
    whatsapp: texte_(c.whatsapp, 30).replace(/[\s().-]/g, ''),
  };
  // Merly est réservée aux adultes. Le numéro est facultatif, avec l'indicatif du pays.
  if (c.majeur !== true || (d.whatsapp && !/^\+[1-9]\d{7,14}$/.test(d.whatsapp))) return { ok: false, erreur: 'incomplet' };
  if (!d.prenom || !d.nom || !d.occupation || !/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:".]{2,}$/.test(d.email)) return { ok: false, erreur: 'incomplet' };
  // Avant la limite commune : un robot ne doit pas l'user.
  if (!humain_(c.jeton)) return { ok: false, erreur: 'robot' };
  if (!permis_('demande')) return { ok: false, erreur: 'trop' };

  const ancien = enregistrer_(d);

  try {
    prevenir_(d, ancien);
  } catch (err) {
    // La demande est enregistrée : un e-mail perdu ne doit pas la faire échouer.
    console.warn('notification non envoyée');
  }
  if (!ancien) confirmer_(d.email);
  // La même réponse dans tous les cas : personne ne peut savoir si une adresse est déjà connue.
  return { ok: true };
}

/**
 * Cloudflare Turnstile, si la propriété TURNSTILE_SECRET existe. Le jeton ne sert qu'une fois.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */
function humain_(jeton) {
  const secret = PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET');
  if (!secret) return true;
  if (typeof jeton !== 'string' || !jeton || jeton.length > 2048) return false;
  try {
    const reponse = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'post',
      payload: { secret: secret.trim(), response: jeton },
      muteHttpExceptions: true,
    });
    const verdict = JSON.parse(reponse.getContentText());
    return verdict.success === true && verdict.hostname === SITE.replace('https://', '');
  } catch (err) {
    console.warn('Turnstile injoignable');
    return false;
  }
}

/** Une adresse, une demande. Rend l'ancien statut, ou '' pour une nouvelle demande. */
function enregistrer_(d) {
  return verrou_(() => {
    const lignes = lire_('Demandes', DEMANDES);
    const index = lignes.findIndex((l) => String(l.email).toLowerCase() === d.email.toLowerCase());
    const ancienne = lignes[index];
    // N'importe qui peut écrire l'adresse d'un autre : une demande acceptée, et son numéro, ne changent plus.
    if (ancienne && ancienne.statut === 'accepté') return ancienne.statut;
    const ligne = { id: Utilities.getUuid(), statut: 'nouveau', notes: '', ...ancienne, ...d, date: new Date() };
    if (ancienne && !d.whatsapp) ligne.whatsapp = ancienne.whatsapp;
    ecrire_('Demandes', ancienne ? index + 2 : lignes.length + 2, [DEMANDES.map((c) => ligne[c])]);
    return ancienne ? ancienne.statut : '';
  });
}

// E-mails

/** Le symbole sur une tuile bleue, 144 px pour 48 affichés, tiré de branding/logos/creux/symbole-deux-tons.svg. Lisible sur fond clair ou sombre. */
const LOGO = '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';

/** Tous les e-mails passent ici, pour que l'image parte avec eux. */
function envoyer_(message, contenu) {
  const logo = Utilities.newBlob(Utilities.base64Decode(LOGO), 'image/png', 'merly.png');
  MailApp.sendEmail({ ...message, htmlBody: courriel_(contenu), inlineImages: { logo } });
}

/** Au créateur, avec la demande. */
function prevenir_(d, ancien) {
  const suite = ancien ? `Cette adresse avait déjà une demande, « ${ancien} ». ${ancien === 'accepté' ? 'Elle n’a pas été modifiée.' : 'Elle a été mise à jour.'}` : '';
  const lignes = [
    ['En ce moment', `${d.occupation}${d.precision ? ` (${d.precision})` : ''}`],
    ['Aimerait', d.envies || 'à voir'],
    ['E-mail', d.email],
    ['WhatsApp', d.whatsapp || 'pas donné'],
  ];
  const qui = `${d.prenom} ${d.nom}`;
  const objet = `${ancien ? 'Demande renvoyée' : 'Nouvelle demande'} : ${qui}`;
  const consigne = 'Répondre à cet e-mail lui écrit directement.';
  envoyer_({
    to: Session.getEffectiveUser().getEmail(),
    replyTo: d.email,
    name: 'Merly',
    subject: objet.length > 50 ? `${objet.slice(0, 49)}…` : objet,
    body: `${qui} demande un accès au pilote.${suite ? `\n${suite}` : ''}\n\n${lignes.map(([nom, valeur]) => `${nom} : ${valeur}`).join('\n')}\n\n${consigne}`,
  }, {
    resume: `${d.occupation}. Aimerait : ${d.envies || 'à voir'}.`,
    titre: ancien ? 'Demande renvoyée' : 'Nouvelle demande d’accès',
    textes: [`${qui} demande un accès au pilote.`, suite].filter(Boolean),
    lignes,
    bouton: [`Répondre à ${d.prenom}`, `mailto:${encodeURIComponent(d.email)}`],
    fin: [consigne],
    pied: ['Envoyé par le formulaire du site, à vous seulement.'],
  });
}

/** Texte fixe, sans rien de ce qui a été saisi : ce message ne peut pas servir à envoyer du spam. */
function confirmer_(email) {
  // D'un autre compte, l'adresse privée du créateur serait visible.
  if (Session.getEffectiveUser().getEmail() !== CONTACT) return;
  try {
    // 100 e-mails par jour : on garde de la place pour prévenir le créateur.
    if (MailApp.getRemainingDailyQuota() <= 20) return;
    envoyerConfirmation_(email);
  } catch (err) {
    console.warn('confirmation non envoyée');
  }
}

function envoyerConfirmation_(email) {
  const textes = [
    'Bonjour,',
    'J’ai bien reçu votre demande d’accès au pilote de Merly. Je lis chaque demande moi-même et je vous répondrai à cette adresse. Cela peut prendre un peu de temps.',
    'Le pilote est très petit, je ne pourrai donc pas accueillir tout le monde. Si une place se libère, je vous enverrai de quoi commencer sur WhatsApp.',
    'En attendant, la documentation explique ce que Merly sait faire et ce que deviennent vos messages.',
  ];
  const fin = ['Pour corriger votre demande ou la faire effacer, répondez simplement à ce message.'];
  const pied = ['Vous recevez cet e-mail parce que cette adresse a été donnée dans le formulaire d’accès. Ce n’était pas vous ? Répondez « effacer » et la demande sera supprimée.'];
  const signature = ['À bientôt,', 'Le créateur de Merly'];
  const lien = `${SITE}/documentation`;
  envoyer_({
    to: email,
    replyTo: CONTACT,
    name: 'Merly',
    subject: 'Votre demande d’accès à Merly',
    body: `${textes.join('\n\n')}\n${lien}\n\n${fin[0]}\n\n${signature.join('\n')}\n\n--\n${pied[0]}\n${SITE}`,
  }, {
    resume: 'Je l’ai bien reçue. Voici la suite.',
    titre: 'Votre demande est bien reçue',
    textes,
    bouton: ['Lire la documentation', lien],
    fin,
    signature,
    pied,
  });
}

/** À lancer depuis l'éditeur pour voir les deux e-mails dans votre boîte. N'enregistre rien. */
function essayerCourriels() {
  exigerAdmin_();
  const moi = Session.getEffectiveUser().getEmail();
  envoyerConfirmation_(moi);
  prevenir_({ prenom: 'Ana', nom: 'Exemple', occupation: 'J’étudie', precision: 'droit', envies: 'Être écouté', email: moi, whatsapp: '' }, '');
}

/** Le contenu d'un e-mail, mis en page par Email.html. */
function courriel_({ lignes = [], fin = [], signature = [], ...reste }) {
  const modele = HtmlService.createTemplateFromFile('Email');
  Object.assign(modele, { lignes, fin, signature, ...reste });
  return modele.evaluate().getContent();
}

function html_(texte) {
  return String(texte).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Mesure d'usage : des compteurs, sans identifiant

function mesure_(c) {
  if (!ECRANS.includes(c.ecran) || !c.pages || typeof c.pages !== 'object') return { ok: false, erreur: 'invalide' };
  const maintenant = new Date();
  const lignes = [];
  PAGES.forEach((page) => {
    const compteurs = Object.prototype.hasOwnProperty.call(c.pages, page) ? c.pages[page] : null;
    if (!compteurs || typeof compteurs !== 'object') return;
    EVENEMENTS.forEach((evenement) => {
      const nombre = Object.prototype.hasOwnProperty.call(compteurs, evenement) ? Math.floor(Number(compteurs[evenement])) : 0;
      if (nombre > 0) lignes.push([maintenant, page, c.ecran, evenement, Math.min(nombre, 50)]);
    });
  });
  if (!lignes.length) return { ok: false, erreur: 'invalide' };
  if (!permis_('mesure')) return { ok: false, erreur: 'trop' };
  ajouter_('Mesures', lignes);
  return { ok: true };
}

// Tableau de bord : fonctions appelées par Dashboard.html

function donnees(jours) {
  exigerAdmin_();
  const duree = [7, 30, 90, 365].includes(jours) ? jours : 30;
  const maintenant = Date.now();
  // La période, et avant elle la même durée pour comparer. Sur un an, rien à comparer : les mesures sont gardées 12 mois.
  const recul = duree === 365 ? duree : duree * 2;
  const cles = Array.from({ length: recul }, (_, i) => jour_(new Date(maintenant - (recul - 1 - i) * 86400000)));
  const parJour = Object.fromEntries(cles.map((k) => [k, SUIVIS.map(() => 0)]));
  const periode = new Set(cles.slice(-duree));
  const semaine = new Set(cles.slice(-7));
  let premier = '';
  const evenements = {};
  const sante = {};
  const pages = {};
  const ecrans = {};
  lire_('Mesures', MESURES).forEach((m) => {
    const cle = jour_(m.date);
    if (!premier || cle < premier) premier = cle;
    if (!(cle in parJour)) return;
    const suivi = SUIVIS.indexOf(m.evenement);
    if (suivi >= 0) parJour[cle][suivi] += m.nombre;
    if (semaine.has(cle) && String(m.evenement).startsWith('reponse')) sante[m.evenement] = (sante[m.evenement] || 0) + m.nombre;
    if (!periode.has(cle)) return;
    evenements[m.evenement] = (evenements[m.evenement] || 0) + m.nombre;
    if (m.evenement !== 'page') return;
    pages[m.page] = (pages[m.page] || 0) + m.nombre;
    ecrans[m.ecran] = (ecrans[m.ecran] || 0) + m.nombre;
  });
  // Une demande mise à jour remonte : l'ordre des lignes ne suffit pas.
  const demandes = lire_('Demandes', DEMANDES).reverse().sort((a, b) => (Number(new Date(b.date)) || 0) - (Number(new Date(a.date)) || 0));
  const serie = cles.map((k) => [k, ...parJour[k]]);
  return {
    parJour: serie.slice(-duree),
    // Si la mesure a commencé en cours de route, la comparaison serait fausse.
    avant: recul > duree && premier && premier <= cles[0] ? serie.slice(0, duree) : null,
    evenements,
    sante,
    sauvegardes: dossierId_() && `https://drive.google.com/drive/folders/${dossierId_()}`,
    tableur: SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getUrl(),
    pages,
    ecrans,
    statuts: STATUTS,
    nouvelles: demandes.filter((d) => d.statut === 'nouveau').length,
    total: demandes.length,
    comptes: Object.fromEntries(STATUTS.map((s) => [s, demandes.filter((d) => d.statut === s).length])),
    // Sheets peut avoir changé un texte en nombre ou en date, et une date ne passe pas vers la page.
    demandes: demandes.slice(0, 200).map((d) => Object.fromEntries(DEMANDES.map((c) => [c, c === 'date' ? jour_(d.date) : String(d[c])]))),
  };
}

function suivre(id, statut, notes) {
  exigerAdmin_();
  if (!STATUTS.includes(statut)) throw new Error('Statut inconnu');
  return verrou_(() => {
    const ligne = trouver_(id);
    feuille_('Demandes').getRange(ligne, DEMANDES.indexOf('statut') + 1, 1, 2).setValues([[statut, cellule_(texte_(notes, 500))]]);
    return true;
  });
}

function effacer(id) {
  exigerAdmin_();
  return verrou_(() => {
    feuille_('Demandes').deleteRow(trouver_(id));
    return true;
  });
}

// Installation et entretien

/** À lancer une fois depuis l'éditeur. Peut être relancée sans rien perdre. */
function installer() {
  const reglages = PropertiesService.getScriptProperties();
  // La première fois, depuis l'éditeur, le compte qui exécute devient propriétaire. Ensuite, lui seul peut relancer.
  const proprietaire = reglages.getProperty('PROPRIETAIRE') || Session.getEffectiveUser().getEmail().toLowerCase();
  if (!visiteur_() || visiteur_() !== proprietaire) throw new Error('Accès refusé');
  reglages.setProperty('PROPRIETAIRE', proprietaire);
  let classeur;
  if (reglages.getProperty('SHEET_ID')) {
    classeur = SpreadsheetApp.openById(reglages.getProperty('SHEET_ID'));
  } else {
    classeur = SpreadsheetApp.create('Merly, demandes et mesures');
    classeur.setSpreadsheetTimeZone(FUSEAU);
    reglages.setProperty('SHEET_ID', classeur.getId());
  }
  [['Demandes', DEMANDES], ['Mesures', MESURES]].forEach(([nom, colonnes]) => {
    const feuille = classeur.getSheetByName(nom) || classeur.insertSheet(nom);
    feuille.getRange(1, 1, 1, colonnes.length).setValues([colonnes]);
    feuille.setFrozenRows(1);
  });
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'nettoyer')) {
    ScriptApp.newTrigger('nettoyer').timeBased().everyDays(1).atHour(3).create();
  }
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'sauvegarder')) {
    ScriptApp.newTrigger('sauvegarder').timeBased().onMonthDay(1).atHour(4).create();
  }
  if (Session.getEffectiveUser().getEmail() !== CONTACT) console.warn('Ce compte n’est pas ' + CONTACT + ' : les visiteurs ne recevront pas d’e-mail de confirmation.');
  console.log('Tableur : ' + classeur.getUrl());
}

/** Chaque nuit : efface les mesures et les demandes sans suite de plus de 12 mois. */
function nettoyer() {
  const limite = new Date();
  limite.setMonth(limite.getMonth() - MOIS_GARDES);
  verrou_(() => {
    [['Mesures', MESURES, () => true], ['Demandes', DEMANDES, (d) => d.statut !== 'accepté']].forEach(([nom, colonnes, effacable]) => {
      const feuille = feuille_(nom);
      const lignes = lire_(nom, colonnes);
      // Du bas vers le haut, par blocs voisins : les numéros des lignes restantes ne bougent pas.
      for (let fin = lignes.length - 1; fin >= 0; fin--) {
        const vieille = (i) => i >= 0 && lignes[i].date < limite && effacable(lignes[i]);
        if (!vieille(fin)) continue;
        let debut = fin;
        while (vieille(debut - 1)) debut--;
        feuille.deleteRows(debut + 2, fin - debut + 1);
        fin = debut;
      }
    });
  });
}

// Sauvegarde de l'application : livres, résumés, réglages. Ni personne ni message.

/** Le 1er du mois, ou à la main depuis l'éditeur. Demande deux propriétés : SAUVEGARDE_CLE, la même que sur le site, et DOSSIER_SAUVEGARDE, le lien du dossier Drive. */
function sauvegarder() {
  try {
    console.log('Sauvegarde : ' + copier_());
  } catch (err) {
    const raison = String((err && err.message) || 'erreur inconnue').slice(0, 300);
    const textes = ['La copie des livres et des réglages n’a pas pu se faire. Les copies précédentes sont toujours dans votre Drive.', `Raison : ${raison}`];
    const lien = 'https://github.com/mrsaget2003/knowMerly/blob/main/docs/docs/SETUP.md#8-sauvegarde';
    const fin = ['Une fois le problème réglé, lancez « sauvegarder » dans l’éditeur Apps Script.'];
    envoyer_({
      to: Session.getEffectiveUser().getEmail(),
      name: 'Merly',
      subject: 'La sauvegarde de Merly a échoué',
      body: `${textes.join('\n\n')}\n\n${fin[0]}\n${lien}`,
    }, { resume: raison, titre: 'La sauvegarde a échoué', textes, bouton: ['Ouvrir le guide', lien], fin, pied: ['Envoyé par le script de Merly, à vous seulement.'] });
    throw err;
  }
}

/** Une feuille Google par mois, rangée par année : Merly | Sauvegarde / 2027 / janvier2027. Rend son nom. */
function copier_() {
  const cle = PropertiesService.getScriptProperties().getProperty('SAUVEGARDE_CLE');
  if (!cle) throw new Error('la propriété SAUVEGARDE_CLE manque dans Apps Script.');
  if (!dossierId_()) throw new Error('la propriété DOSSIER_SAUVEGARDE manque dans Apps Script.');
  const copie = lireSite_(cle.trim());

  let racine;
  try {
    racine = DriveApp.getFolderById(dossierId_());
  } catch (err) {
    throw new Error('le dossier de DOSSIER_SAUVEGARDE est introuvable, ou ce compte ne peut pas y écrire.');
  }
  const jour = jour_(new Date());
  const annee = jour.slice(0, 4);
  const nom = nomDuMois_(jour);
  const connus = racine.getFoldersByName(annee);
  const dossier = connus.hasNext() ? connus.next() : racine.createFolder(annee);
  const anciennes = [];
  for (const memes = dossier.getFilesByName(nom); memes.hasNext();) anciennes.push(memes.next());

  const classeur = SpreadsheetApp.create(nom);
  const fichier = DriveApp.getFileById(classeur.getId());
  try {
    [['Livres', copie.livres], ['Résumés', copie.resumes], ['Réglages', copie.reglages]]
      .filter(([, lignes]) => lignes.length)
      .forEach(([titre, lignes], i) => remplir_(i ? classeur.insertSheet(titre) : classeur.getSheets()[0].setName(titre), lignes));
    SpreadsheetApp.flush();
    fichier.moveTo(dossier);
  } catch (err) {
    fichier.setTrashed(true);
    throw err;
  }
  // Seulement une fois la nouvelle en place. La corbeille de Drive les garde encore 30 jours.
  anciennes.filter((f) => f.getMimeType() === 'application/vnd.google-apps.spreadsheet').forEach((f) => f.setTrashed(true));
  return `${annee}/${nom}`;
}

/** Le contenu rendu par le site, ou une erreur qui dit quoi réparer. */
function lireSite_(cle) {
  const reponse = UrlFetchApp.fetch(`${SITE}/api/sauvegarde`, { headers: { Authorization: `Bearer ${cle}` }, muteHttpExceptions: true, followRedirects: false });
  const code = reponse.getResponseCode();
  if (code === 401) throw new Error('la clé n’est pas la même sur le site et dans Apps Script.');
  if (code === 503) throw new Error('le site n’a pas SAUVEGARDE_CLE ou les variables du tableau de bord.');
  if (code !== 200) throw new Error(`le site a répondu ${code}.`);
  let copie = null;
  try {
    copie = JSON.parse(reponse.getContentText('UTF-8'));
  } catch (err) {
    // Une page à la place des données : traitée juste après.
  }
  // Une copie vide remplacerait la bonne copie du mois.
  if (!copie || copie.version !== 1 || !Array.isArray(copie.livres) || !copie.livres.length) throw new Error('la réponse du site ne contient aucun livre.');
  return copie;
}

/** L'apostrophe garde chaque valeur en texte : Sheets changerait sinon une date, un grand nombre ou un titre en « = ». */
function remplir_(feuille, lignes) {
  const colonnes = Object.keys(lignes[0]);
  const texte = (colonne, valeur) => (colonne === 'value' ? JSON.stringify(valeur) : valeur === null || valeur === undefined ? '' : String(valeur));
  const cases = lignes.map((l) => colonnes.map((c) => texte(c, l[c])).map((v) => (v ? `'${v}` : '')));
  const manque = cases.length + 1 - feuille.getMaxRows();
  if (manque > 0) feuille.insertRowsAfter(feuille.getMaxRows(), manque);
  feuille.getRange(1, 1, cases.length + 1, colonnes.length).setValues([colonnes, ...cases]);
  feuille.setFrozenRows(1);
}

/** « 2027-01-01 » donne « janvier2027 ». */
function nomDuMois_(jour) {
  const [annee, mois] = jour.split('-');
  return `${MOIS[Number(mois) - 1]}${annee}`;
}

/** DOSSIER_SAUVEGARDE : le lien du dossier, ou son identifiant. */
function dossierId_() {
  const valeur = (PropertiesService.getScriptProperties().getProperty('DOSSIER_SAUVEGARDE') || '').trim();
  const lien = /\/folders\/([\w-]+)/.exec(valeur);
  return lien ? lien[1] : valeur;
}

// Outils

function visiteur_() {
  return Session.getActiveUser().getEmail().toLowerCase();
}

/**
 * Le compte qui a lancé `installer`, et ceux de la propriété ADMINS (séparés par des virgules).
 * Ne pas comparer avec getEffectiveUser : dans un déploiement « en tant qu'utilisateur », c'est le visiteur lui-même.
 */
function estAdmin_() {
  const reglages = PropertiesService.getScriptProperties();
  const admins = `${reglages.getProperty('PROPRIETAIRE') || ''},${reglages.getProperty('ADMINS') || ''}`.toLowerCase().split(',').map((a) => a.trim());
  const visiteur = visiteur_();
  return Boolean(visiteur) && admins.includes(visiteur);
}

function exigerAdmin_() {
  if (!estAdmin_()) throw new Error('Accès refusé');
}

/** Une ligne de texte propre, sans caractère de contrôle, coupée à `max`. */
function texte_(valeur, max) {
  if (typeof valeur !== 'string') return '';
  return valeur.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, max);
}

/** Dans Sheets, un texte qui commence par = + - @ serait lu comme une formule. L'apostrophe l'en empêche. */
function cellule_(valeur) {
  return typeof valeur === 'string' && /^['=+\-@]/.test(valeur) ? `'${valeur}` : valeur;
}

function permis_(type) {
  return verrou_(() => {
    const cache = CacheService.getScriptCache();
    const cles = LIMITES[type].map(([max, duree]) => ({ max, duree, cle: `${type}:${duree}:${Math.floor(Date.now() / 1000 / duree)}` }));
    const comptes = cles.map(({ cle }) => Number(cache.get(cle)) || 0);
    if (cles.some(({ max }, i) => comptes[i] >= max)) return false;
    cles.forEach(({ cle, duree }, i) => cache.put(cle, String(comptes[i] + 1), duree));
    return true;
  });
}

function verrou_(action) {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  try {
    return action();
  } finally {
    SpreadsheetApp.flush();
    verrou.releaseLock();
  }
}

function feuille_(nom) {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName(nom);
}

function ajouter_(nom, lignes) {
  verrou_(() => ecrire_(nom, feuille_(nom).getLastRow() + 1, lignes));
}

/** À appeler sous verrou_. */
function ecrire_(nom, rang, lignes) {
  feuille_(nom).getRange(rang, 1, lignes.length, lignes[0].length).setValues(lignes.map((l) => l.map(cellule_)));
}

function lire_(nom, colonnes) {
  const feuille = feuille_(nom);
  const nombre = feuille.getLastRow() - 1;
  if (nombre < 1) return [];
  return feuille.getRange(2, 1, nombre, colonnes.length).getValues().map((l) => Object.fromEntries(colonnes.map((c, i) => [c, l[i]])));
}

function trouver_(id) {
  const index = lire_('Demandes', DEMANDES).findIndex((d) => d.id === id);
  if (index < 0) throw new Error('Demande introuvable');
  return index + 2;
}

function jour_(date) {
  return Utilities.formatDate(new Date(date), FUSEAU, 'yyyy-MM-dd');
}

function json_(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}
