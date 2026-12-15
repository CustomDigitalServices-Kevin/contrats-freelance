# Générateur de contrats freelance

Comment fonctionne l'outil : [article en français](https://www.custom-digital-services.com/blog/generateur-contrats-clauses-docx-navigateur/?utm_source=github&utm_medium=readme&utm_campaign=contrats-freelance) · How it works: [English article](https://www.custom-digital-services.com/en-us/blog/generateur-contrats-clauses-docx-navigateur/?utm_source=github&utm_medium=readme&utm_campaign=contrats-freelance)

Générateur de **CGV**, **contrats de prestation de services** et **NDA** (accords de
confidentialité) en droit français, pour les relations **entre professionnels
(B2B)**. Trois fichiers à conserver ensemble, **100 % local, hors ligne, sans compte et sans envoi de
données saisies sur Internet**.

> Renseigne ton profil une seule fois, choisis un document, personnalise les
> coordonnées du client et les clauses, imprime en PDF ou télécharge en DOCX.

Convient à toute entreprise prestataire de services B2B, pas uniquement aux freelances :
micro-entrepreneur, EI, EURL, SASU ou toute autre société qui facture des prestations à
d'autres professionnels peut l'utiliser.

## En 3 étapes

1. **Mon profil** : nom / raison sociale, statut, SIREN, adresse, franchise en base de
   TVA, ville du tribunal compétent, logo (optionnel, avec couleur d'accent extraite
   automatiquement). Enregistré dans le navigateur, à remplir une fois.
2. **Document + client** : choisis CGV, contrat de prestation ou NDA, puis renseigne les
   coordonnées du client et les champs marqués d'un astérisque. Le premier brouillon
   d'un nouveau type reprend le client, le modèle visuel et la couleur. Les brouillons
   restent ensuite séparés. Le profil reste commun.
3. **Clauses** : précise si les deux parties sont commerçantes. Par défaut, le modèle
   retient les règles de droit commun. Ajuste les options, puis imprime en PDF ou
   télécharge en DOCX.

Un article personnalisé conserve ton texte, même si tu changes ensuite les champs
ou les options. Relis chaque article signalé avant d'exporter. « Rétablir le modèle »
remplace ton texte par celui du modèle à jour. Le prix de la prestation est requis
à l'export uniquement si « Prix et paiement » utilise le modèle.

Dans les modèles de CGV et de prestation, le délai est limité à 60 jours après émission de la
facture, ou 45 jours pour une facture périodique. L'option distincte « 45 jours fin
de mois » ajoute 45 jours à la date d'émission puis retient le dernier jour du mois
obtenu. Si tu as personnalisé l'article de règlement, un dépassement dans les paramètres
déclenche un avis sans bloquer l'export. Voir [les délais de paiement entre professionnels](https://entreprendre.service-public.gouv.fr/vosdroits/F23211).

## Pourquoi cet outil

- **Gratuit et sans compte.** Aucune limite, aucun filigrane, aucune clé API.
- **Privé.** Les données du contrat restent dans le navigateur
  (RGPD by design).
- **Hors ligne.** Garde `index.html`, `clauses.js` et `docx.min.js` dans le même dossier.
- **Droit français.** Les principales références figurent dans le tableau ci-dessous.
- **Open source**, double licence (code MIT + contenu des clauses CC BY 4.0).

## Documents disponibles

| Document | Contenu |
|---|---|
| **CGV de prestation de services (B2B)** | Conditions de règlement, taux des pénalités de retard, indemnité forfaitaire de recouvrement, barème de prix, mention TVA le cas échéant |
| **Contrat de prestation de services** | Objet, durée, prix et paiement, obligations réciproques, propriété intellectuelle / cession de droits, confidentialité, résiliation, responsabilité, sous-traitance, non-sollicitation, juridiction |
| **NDA (accord de confidentialité)** | Unilatéral ou réciproque : définition des informations confidentielles, exclusions, durée, restitution, sanctions |

## Périmètre : B2B uniquement (V1)

Cet outil est **réservé aux relations entre professionnels**. Le B2C (droit de
rétractation, médiateur de la consommation) est explicitement hors périmètre : l'utiliser
pour un client particulier n'apporte pas les protections légales requises dans ce cas.

## Mentions légales couvertes

| Mention | Base légale |
|---|---|
| Conditions de règlement des CGV | art. L441-1 code de commerce |
| Plafonds des délais de paiement | art. L441-10 code de commerce |
| Taux des pénalités de retard | art. L441-10 code de commerce |
| Indemnité forfaitaire de recouvrement (40 €) | art. L441-10 / D441-5 code de commerce |
| Barème des prix unitaires ou méthode de calcul | art. L441-1 code de commerce |
| Mention « TVA non applicable, art. 293 B du CGI » (si franchise en base) | art. 293 B du CGI |
| Cession de droits de propriété intellectuelle (écrite, expresse, délimitée) | code de la propriété intellectuelle |

**Clauses à risque de requalification en salariat** (exclusivité, horaires imposés) :
jamais activées par défaut, avec un avertissement explicite si tu choisis de les inclure.
Sources : voir le RAG juridique interne (economie.gouv.fr, Légifrance, impots.gouv.fr,
Urssaf, bpifrance-creation.fr).

## Disclaimer

> Ce document est un modèle type à personnaliser, fourni à titre informatif. Il ne
> constitue pas une consultation juridique et ne remplace pas l'avis d'un avocat pour
> votre situation particulière.

Ce disclaimer est affiché avant la génération de chaque document et repris en pied de
page du document généré. Un générateur de modèles génériques non personnalisés à un cas
précis échappe au périmètre de la consultation juridique réglementée (loi du 31 décembre
1971) : c'est le principe sur lequel opèrent les modèles gratuits de type
bpifrance-creation / service-public.

## Vie privée

La génération et les exports fonctionnent hors ligne, sans compte ni cookie de suivi.
Le profil, les coordonnées du client et les clauses restent dans le `localStorage` du navigateur.
Le lien d'aide « Service Public » ouvre un site externe si tu cliques dessus.
Aucune donnée du brouillon n'est transmise à ce site.

## Prérequis

Un navigateur moderne (Chrome, Edge, Firefox ou Safari récent). Rien d'autre à installer.

## Installation

1. **Télécharger les fichiers** [`index.html`](index.html), [`clauses.js`](clauses.js)
   et [`docx.min.js`](docx.min.js) dans le même dossier, puis ouvrir `index.html`.
2. **Télécharger le ZIP** : bouton vert *Code* → *Download ZIP*, décompresser,
   double-cliquer sur `index.html`.
3. **Cloner** :
   ```bash
   git clone https://github.com/CustomDigitalServices-Kevin/contrats-freelance.git
   cd contrats-freelance
   # puis ouvrir index.html dans le navigateur
   ```

## English quick start

Save `index.html`, `clauses.js` and `docx.min.js` in the same folder and open `index.html`
in a browser. Generation and exports work offline.
The Service Public help link opens an external site when clicked. It sends no draft data.
Each document type has its own draft and shares the provider profile. A new draft copies
the current client, layout and color. The template uses ordinary jurisdiction rules
unless both parties are confirmed as traders.

Customized articles keep your exact wording when fields or options change. Review the
flagged articles before export or select “Restore template” to replace your edits.
The service price is required at export only when using the default payment article.

For general terms and service agreements, enter up to 60 days from the invoice date
or 45 days for periodic invoices. The separate month-end option adds 45 days to the
issue date and uses the last day of the resulting month. If you customize the payment
article, an excessive delay in settings triggers a warning without blocking export.

## Export DOCX

Le bouton **Télécharger DOCX** s'appuie sur la librairie
[dolanmiu/docx](https://github.com/dolanmiu/docx) (MIT), vendorée localement dans
`docx.min.js` (aucun CDN, export hors ligne). Si ce fichier venait à
manquer, le bouton affiche un message clair au lieu de générer un faux fichier.

- **Version vendorée** : `docx` v9.7.1 (registre npm officiel, `npm view docx version`
  au 2026-07-18).
- **Origine du fichier** : le paquet npm ne publie aucun bundle déjà minifié ; le seul
  fichier navigateur autonome est `dist/index.iife.js` (assignation directe
  `var docx = (function(...) {...})(...)`, confirmant le global `window.docx`), fourni
  non minifié (~1,1 Mo). `docx.min.js` est ce même fichier passé une fois dans
  [esbuild](https://esbuild.github.io/) (`--minify`), sans modification de code.
- **Taille vendorée** : `docx.min.js` fait **402 Ko** (411 835 octets).
- Le document `.docx` généré suit exactement le même modèle de données que l'aperçu
  HTML (titre, sous-titre, articles avec titres en gras/styles de titre Word, paragraphes
  justifiés, mentions de bas de page + disclaimer en fin de document).
- Nom de fichier téléchargé : `<document>-<raison-sociale-client>-<date>.docx`
  (ex. `cgv-client-test-sarl-2026-07-18.docx`).

Avec `@playwright/test` et Chromium déjà disponibles, lance les parcours depuis la racine du dépôt avec `playwright test e2e/contrats.spec.mjs --browser=chromium`.

## Licence

Double licence :

- **Code** (`index.html`, structure de l'outil) : licence **MIT**, voir [`LICENSE`](LICENSE).
- **Contenu des clauses** (`clauses.js`, textes juridiques des modèles) : licence
  **[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr)**.

## À propos

Conçu et maintenu par [Kevin Tomas](https://www.custom-digital-services.com/?utm_source=github&utm_medium=readme&utm_campaign=contrats-freelance), consultant freelance Power Platform et IA Microsoft (Custom Digital Services).
Essayer en ligne : [www.custom-digital-services.com/outils/contrats](https://www.custom-digital-services.com/outils/contrats/?utm_source=github&utm_medium=readme&utm_campaign=contrats-freelance). Autres outils gratuits : [www.custom-digital-services.com/outils](https://www.custom-digital-services.com/outils/?utm_source=github&utm_medium=readme&utm_campaign=contrats-freelance)
