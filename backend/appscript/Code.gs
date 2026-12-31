/**
 * Merly : backend du site public. Demandes d'accès, mesure d'usage, tableau de bord.
 * Installation : README.md. Aucun texte saisi par une personne n'est écrit dans les journaux.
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
    prevenir_(d, ancien);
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

// E-mails

/** Le symbole sur fond bleu, 132 px pour 44 affichés, tiré de branding/logos/creux/symbole-deux-tons.svg. */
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
  envoyer_({
    to: Session.getEffectiveUser().getEmail(),
    replyTo: d.email,
    subject: ancien ? 'Merly : une demande envoyée de nouveau' : 'Merly : nouvelle demande d’accès',
    body: `${d.prenom} ${d.nom} demande un accès.${suite ? `\n${suite}` : ''}\n\n${lignes.map(([nom, valeur]) => `${nom} : ${valeur}`).join('\n')}\n\nRépondre à ce message lui écrit directement.`,
  }, {
    resume: 'Une demande attend votre réponse.',
    titre: `${d.prenom} ${d.nom} demande un accès.`,
    textes: suite ? [suite] : [],
    lignes,
    bouton: [`Répondre à ${d.prenom}`, `mailto:${encodeURIComponent(d.email)}`],
    notes: ['Répondre à ce message lui écrit aussi directement.'],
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
  const intro = 'Merci. Le pilote est petit : nous ne pourrons pas accueillir tout le monde, mais chaque demande est lue.';
  const etapes = [
    'Une vraie personne lit votre demande.',
    'Elle vous répond à cette adresse. Cela peut prendre un peu de temps.',
    'Si une place s’ouvre, vous recevez de quoi commencer sur WhatsApp.',
  ];
  const notes = [
    'Pour corriger votre demande ou la faire effacer, répondez à ce message.',
    'Vous n’avez rien demandé ? Quelqu’un a peut-être écrit votre adresse par erreur. Répondez « effacer » et nous supprimerons la demande.',
  ];
  envoyer_({
    to: email,
    name: 'Merly',
    subject: 'Merly : votre demande est bien arrivée',
    body: `Bonjour,\n\nVotre demande d’accès à Merly est bien arrivée. ${intro}\n\nLa suite :\n${etapes.map((e, i) => `${i + 1}. ${e}`).join('\n')}\n\n${notes.join('\n\n')}\n\nMerly\n${SITE}`,
  }, {
    resume: 'Une vraie personne la lira et vous répondra.',
    titre: 'Votre demande est bien arrivée.',
    textes: [intro],
    etapes,
    bouton: ['Découvrir Merly', `${SITE}/documentation`],
    notes,
  });
}

/** À lancer depuis l'éditeur pour voir les deux e-mails dans votre boîte. N'enregistre rien. */
function essayerCourriels() {
  exigerAdmin_();
  const moi = Session.getEffectiveUser().getEmail();
  envoyerConfirmation_(moi);
  prevenir_({ prenom: 'Ana', nom: 'Exemple', occupation: 'J’étudie', precision: 'droit', envies: 'Être écouté', email: moi, whatsapp: '' }, '');
}

/**
 * Un e-mail aux couleurs de Merly. En tableaux et en styles sur place : c'est ce que les messageries savent lire.
 * Le symbole est une image jointe : Gmail, Outlook et Yahoo retirent un SVG. Le nom est en texte, au cas où les images sont bloquées.
 */
function courriel_({ resume, titre, textes = [], etapes = [], lignes = [], bouton, notes = [] }) {
  const sans = 'font-family:-apple-system,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;';
  const serif = 'font-family:Fraunces,Georgia,\'Times New Roman\',serif;font-weight:400;';
  const paragraphe = (t) => `<p style="margin:0 0 20px;${sans}font-size:17px;line-height:27px;color:#0a0a0a">${html_(t)}</p>`;
  const etape = (t, i) => `<tr><td width="48" valign="top" style="padding:14px 0;border-top:1px solid #e2e2e2;${serif}font-size:26px;line-height:28px;color:#2b5970">${i + 1}</td><td valign="top" style="padding:14px 0;border-top:1px solid #e2e2e2;${sans}font-size:16px;line-height:26px;color:#0a0a0a">${html_(t)}</td></tr>`;
  const ligne = ([nom, valeur]) => `<tr><td width="124" valign="top" style="padding:12px 16px 12px 0;border-top:1px solid #e2e2e2;${sans}font-size:15px;line-height:24px;color:#525252">${html_(nom)}</td><td valign="top" style="padding:12px 0;border-top:1px solid #e2e2e2;${sans}font-size:16px;line-height:24px;color:#0a0a0a;word-break:break-word">${html_(valeur)}</td></tr>`;
  const tableau = (contenu) => (contenu ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 32px;border-bottom:1px solid #e2e2e2">${contenu}</table>` : '');
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${html_(titre)}</title></head>
<body style="margin:0;padding:0;background:#f5f5f5">
<div style="display:none;max-height:0;overflow:hidden">${html_(resume)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f5f5" style="background:#f5f5f5"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:24px;overflow:hidden">
<tr><td bgcolor="#2b5970" style="padding:36px 32px 44px;background:#2b5970;border-radius:24px 24px 0 0">
<div style="${serif}font-size:30px;line-height:44px;color:#ffffff"><img src="cid:logo" width="44" height="44" alt="" style="vertical-align:middle;margin-right:12px;border:0"><span style="vertical-align:middle">Merly</span></div>
<h1 style="margin:56px 0 0;${serif}font-size:40px;line-height:46px;letter-spacing:-0.02em;color:#ffffff;word-break:break-word">${html_(titre)}</h1>
</td></tr>
<tr><td style="padding:36px 32px 40px">
${textes.map(paragraphe).join('')}${tableau(etapes.map(etape).join('') + lignes.map(ligne).join(''))}
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="#2b5970" style="background:#2b5970;border-radius:12px"><a href="${html_(bouton[1])}" style="display:inline-block;padding:14px 28px;${sans}font-size:16px;line-height:22px;font-weight:600;color:#ffffff;text-decoration:none">${html_(bouton[0])}</a></td></tr></table>
</td></tr>
<tr><td bgcolor="#dceaf3" style="padding:28px 32px 32px;background:#dceaf3;border-radius:0 0 24px 24px">
${notes.map((t) => `<p style="margin:0 0 12px;${sans}font-size:14px;line-height:22px;color:#0a0a0a">${html_(t)}</p>`).join('')}<p style="margin:16px 0 0;${sans}font-size:14px;line-height:22px"><a href="${SITE}" style="color:#2b5970">${SITE.replace('https://', '')}</a></p>
</td></tr></table></td></tr></table></body></html>`;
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
