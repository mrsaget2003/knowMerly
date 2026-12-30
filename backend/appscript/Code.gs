/**
 * Merly : backend du site public. Demandes d'accès, mesure d'usage, tableau de bord.
 * Installation : README.md. Aucun texte saisi par une personne n'est écrit dans les journaux.
 */

const FUSEAU = 'America/Port-au-Prince';
/** L'adresse que voient les visiteurs. Les e-mails partent du compte qui installe le script : seul celui-ci leur écrit. */
const CONTACT = 'knowmerly@gmail.com';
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
  if (!permis_('demande')) return { ok: false, erreur: 'trop' };

  const ancien = enregistrer_(d);

  try {
    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      replyTo: d.email,
      subject: ancien ? 'Merly : une demande envoyée de nouveau' : 'Merly : nouvelle demande d’accès',
      body: `${d.prenom} ${d.nom} demande un accès.${ancien ? `\nCette adresse avait déjà une demande, « ${ancien} ». ${ancien === 'accepté' ? 'Elle n’a pas été modifiée.' : 'Elle a été mise à jour.'}` : ''}\n\nEn ce moment : ${d.occupation}${d.precision ? ` (${d.precision})` : ''}\nAimerait : ${d.envies || 'à voir'}\nE-mail : ${d.email}\nWhatsApp : ${d.whatsapp || 'pas donné'}\n\nRépondre à ce message lui écrit directement.`,
    });
  } catch (err) {
    // La demande est enregistrée : un e-mail perdu ne doit pas la faire échouer.
    console.warn('notification non envoyée');
  }
  if (!ancien) confirmer_(d.email);
  // La même réponse dans tous les cas : personne ne peut savoir si une adresse est déjà connue.
  return { ok: true };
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

/** Texte fixe, sans rien de ce qui a été saisi : ce message ne peut pas servir à envoyer du spam. */
function confirmer_(email) {
  // D'un autre compte, l'adresse privée du créateur serait visible.
  if (Session.getEffectiveUser().getEmail() !== CONTACT) return;
  try {
    // 100 e-mails par jour : on garde de la place pour prévenir le créateur.
    if (MailApp.getRemainingDailyQuota() <= 20) return;
    MailApp.sendEmail({
      to: email,
      name: 'Merly',
      subject: 'Merly : votre demande est bien arrivée',
      body: 'Bonjour,\n\nVotre demande d’accès à Merly est bien arrivée. Une vraie personne la lira et vous répondra à cette adresse. Le pilote est petit : cela peut prendre un peu de temps, et nous ne pourrons pas accueillir tout le monde.\n\nPour corriger votre demande ou la faire effacer, répondez à ce message.\n\nVous n’avez rien demandé ? Quelqu’un a peut-être écrit votre adresse par erreur. Répondez « effacer » et nous supprimerons la demande.\n\nMerly\nhttps://knowmerly.netlify.app',
    });
  } catch (err) {
    console.warn('confirmation non envoyée');
  }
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
    tableur: SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getUrl(),
    pages,
    ecrans,
    statuts: STATUTS,
    nouvelles: demandes.filter((d) => d.statut === 'nouveau').length,
    total: demandes.length,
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
