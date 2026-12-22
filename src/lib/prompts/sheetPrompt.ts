import { TRAINING_GRADE } from '#lib/data/types.ts';
import { generatorsForGrade } from '#lib/generators/catalog.ts';
import {
	CHAPTER_FORMAT,
	CHAPTERS_FORMAT,
	MAX_CHAPTERS,
	MIN_SHEETS_PER_CHAPTER
} from '#lib/schemas/chapter.ts';
import {
	FLASHCARD_LIMITS,
	MAP_LEAF_LENGTH,
	MAX_RESOURCES,
	RESOURCE_TITLE_MAX,
	SHEET_FORMAT,
	SVG_MAX_LENGTH
} from '#lib/schemas/sheet.ts';
import type { ChapterExport, SheetExport } from '#lib/import/catalogExport.ts';

/**
 * Prompts the parent copies into an external AI to get a sheet (`sheet@1`) or a whole course
 * split into chapters (`chapters@1`) back as JSON. The instructions are French content (like the sample sheets);
 * the JSON keys stay English. Pure module (unit-tested).
 */

export interface PromptContext {
	/** e.g. "Mathématiques" */
	subject: string;
	grade: string;
	chapter: string;
	group: string | null;
	/** What the parent wants (topic of the sheet, or of the chapter); may be empty. */
	request: string;
	/** Titles of the sheets already in the chapter (avoid duplicates). */
	existingTitles: string[];
	/** Sheet ids already used in the family (ids are family-wide). */
	usedIds: string[];
	/** The subject's « fil rouge » of examples (`Subject.exampleDomain`), if the parent set one. */
	exampleDomain?: string;
}

/**
 * The example domain shared by every prompt of a subject: used by default with the same names, even
 * in another conversation, but never forced when another example is clearer. Without one, an adult course
 * keeps one domain across its JSON and names it, so the parent can set it on the subject.
 */
function domainRule(grade: string, exampleDomain: string | undefined): string {
	const domain = exampleDomain?.trim();
	if (domain)
		return `
- Fil rouge de cette matière : ${domain}. Il sert à la compréhension, jamais l'inverse. Utilise-le par défaut quand il illustre naturellement la notion : l'apprenant retrouve des objets connus et voit la progression d'un chapitre à l'autre. Quand un autre exemple est nettement plus parlant, prends-le plutôt que de forcer le fil rouge : un bon exemple vaut mieux qu'une adaptation artificielle. Ne mélange pas deux domaines dans un même exemple ou un même exercice. Quand tu utilises le fil rouge, reprends ses objets sous les noms déjà employés, sans en inventer d'équivalents. Si tu introduis de nouveaux objets dans le fil rouge, liste-les dans "warnings" (« Nouveaux objets du fil rouge : … ») pour que le parent les ajoute à la matière.`;
	if (!isTraining(grade)) return '';
	return `
- Garde un fil conducteur cohérent, propre à la matière ou au cours joint : si le cours a ses propres exemples, reprends-les ; sinon, choisis un contexte d'exemple qui convient à la matière et garde-le d'une fiche à l'autre (mêmes objets, mêmes noms) au lieu d'en changer à chaque fiche. N'impose pas un domaine qui ne colle pas à la notion. Nomme ce fil conducteur dans "warnings" (« Fil rouge : … ») pour que le parent le note sur la matière.`;
}

/** "maths-3e-" from "Mathématiques" and "3e": prefix suggested for new sheet ids. */
export function idPrefix(subject: string, grade: string): string {
	const slug = (value: string) =>
		value
			.normalize('NFD')
			.replace(/[̀-ͯ]/g, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '');
	return `${slug(subject).split('-')[0]}-${slug(grade)}-`;
}

/** The shape of one sheet; its text is a reminder (school) or a lesson to discover (« Formation »). */
const sheetShape = (grade: string) => `{
  "id": "<identifiant unique>",
  "title": "<titre de la fiche>",
  "tags": ["<mot-clé>", "…"],
  "prerequisites": [],
  "keyPoints": [{ "id": "kp-…", "label": "<une idée essentielle>" }],
  "mindMap": [{ "keyPoint": "kp-…", "leaves": ["<mot>", "<formule $…$>", "<piège>"] }],
  "flashcards": [{ "tag": "definition", "front": "<question courte>", "back": "<réponse en 1 ou 2 phrases>", "example": "<exemple tiré du cours>" }],
  "sheet": {
    "sections": [{
      "title": "…",
      "text": "<${isTraining(grade) ? 'explication' : 'rappel'} en Markdown, formules KaTeX entre $…$ ou $$…$$>",
      "summary": ["<règle ou méthode en une ligne>", "…"],
      "examples": [{ "statement": "…", "solution": "…" }],
      "keyPoints": ["kp-…"]
    }],
    "pitfalls": ["<erreur fréquente>"]
  },
  "summaryInstruction": "<consigne pour que l'élève résume la fiche sur papier>",
  "exercises": [
    { "id": "…", "usage": "practice", "keyPoint": "kp-…", "difficulty": 1, "type": "mcq",
      "question": "…", "answer": "…", "distractors": ["…", "…", "…"],
      "explanation": "<pourquoi c'est la bonne réponse>" }
  ],
  "assessment": { "type": "test", "draw": { "perKeyPoint": 2 } }
}`;

/** School grades: the pupil saw the lesson in class, the sheet reminds it before the exercises. */
const SCHOOL_SECTIONS = `- Les parties ("sections") sont des rappels avant les exercices, pas un cours : dans "text", 3 à 6 lignes avec les règles, la méthode et les points importants (une courte liste à puces si ça aide), sans introduction ni répétition ; assez complet pour réviser seul. "summary" : 2 à 4 puces très courtes (une ligne chacune) qui condensent la partie.`;

/** « Formation »: the learner discovers the notion, the sheet teaches it. */
const TRAINING_SECTIONS = `- Les parties ("sections") forment un cours pour découvrir la notion, pas des rappels : l'apprenant ne la connaît pas encore. La fiche se lit en 10 à 15 minutes : 4 à 6 parties, chacune de 10 à 30 lignes dans "text". Chaque partie part du problème que l'idée résout, explique l'idée et pourquoi elle marche, la montre sur un exemple pas à pas, puis sur un cas concret avec ses compromis et ses pièges. La première partie situe la fiche : ce que l'apprenant sait déjà (les fiches précédentes) et ce qu'il saura faire à la fin. N'utilise jamais une notion avant de l'avoir expliquée. Les exemples ("examples") sont résolus étape par étape : "solution" explique le raisonnement, pas seulement le résultat. "summary" : 2 à 4 puces très courtes (une ligne chacune) qui condensent la partie, pour la réviser plus tard.`;

const SCHOOL_EXERCISES = `- Exercices ("exercises") : environ 4 exercices d'entraînement ("usage": "practice") par point-clé, de types variés, et au moins 2 de contrôle ("usage": "assessment") par point-clé, "difficulty" de 1 à 3. Ajoute aussi 8 à 10 "true_false" en "practice" (affirmations courtes, vraies ou fausses, pour un défi de rapidité). Chaque exercice a une "explanation" : une phrase qui explique la bonne réponse, affichée après la réponse de l'élève. `;

/** Formation: an adult discovers the notion and the trade of the example, so clarity wins over brevity. */
const TRAINING_CLARITY = `- Clarté (prioritaire sur la concision) :
  - Raconte avant d'analyser : qui fait quoi, dans quel but, ce qui se passe concrètement. La première fiche présente le contexte et les personnages ; les suivantes commencent par un rappel d'une ou deux phrases.
  - Explique chaque terme à sa première apparition dans la fiche, dans la même phrase : terme technique, sigle, outil, mot anglais, et vocabulaire du métier de l'exemple. Aussi dans les messages des personnages, les cas réels et les exercices. Un terme présent dans un titre de partie, une carte, une feuille de carte mentale ou un exercice est expliqué dans une partie. Un terme inutile est retiré.
  - Consignes complètes : la situation, l'action attendue et le critère. Jamais « trie » ou « compare » sans dire selon quoi.
  - Énoncés autonomes : les exercices sont tirés un par un, chacun se comprend sans la fiche.
  - Phrases entières et concrètes : une idée par phrase, pas de style télégraphique, pas d'image non expliquée.
`;

const TRAINING_EXERCISES = `- Exercices ("exercises") : 2 à 3 exercices d'entraînement ("usage": "practice") par point-clé, de types variés, rangés par difficulté croissante ("difficulty" 1, puis 2, puis 3), et au moins 2 de contrôle ("usage": "assessment") par point-clé. Ils portent uniquement sur ce que la fiche explique, jamais sur un détail absent des parties. Surtout des mises en situation (lire un extrait de code, choisir une solution dans un cas donné, repérer l'erreur) plutôt que de la mémoire. Ajoute aussi 4 à 6 "true_false" en "practice" (affirmations courtes, pour un défi de rapidité). Chaque exercice a une "explanation" de 2 ou 3 phrases : pourquoi la bonne réponse est juste, et pourquoi l'erreur la plus tentante est fausse ; elle s'affiche après la réponse. `;

/**
 * Drawings the AI writes itself (```svg, cleaned by `render/sanitize.ts`): what Mermaid and the
 * geometry figures cannot show. Measured geometry stays described: an AI places points badly.
 */
const drawingRule = (training: boolean) =>
	`- Dessins : un bloc \`\`\`svg. N'hésite pas à illustrer : dès qu'un schéma aide à comprendre ou à retenir (${training ? 'une architecture, un flux de données, une structure en mémoire, une frise' : "un schéma légendé : circuit électrique, coupe, cycle, frise, carte simple, montage d'expérience"}), ajoute un dessin, même simple, dans la partie, l'exemple ou l'exercice concerné ; jamais pour décorer : chaque dessin montre quelque chose du cours. Un seul élément <svg> par bloc, avec un "viewBox" (par exemple '0 0 320 200'), sans "width" ni "height" : il prend la largeur de l'écran. Attributs entre apostrophes (<circle cx='20' />) pour ne pas avoir à échapper les guillemets du JSON. Traits et textes en "currentColor" (le dessin suit le thème clair ou sombre), fond transparent ; une couleur seulement pour mettre un élément en valeur (#3b82f6, #ef4444, #22c55e, #f59e0b). Formes simples (line, rect, circle, ellipse, polyline, polygon, path, text), textes courts en français, taille de police 14 au moins ; ni script, ni style, ni lien, ni image, ni animation ; ${SVG_MAX_LENGTH} caractères au plus. Vérifie que rien ne se chevauche, que rien ne dépasse du viewBox et que chaque légende est à côté de ce qu'elle désigne. Dans "text", dans "solution" d'un exemple ou dans l'énoncé d'un exercice ; jamais dans les choix d'un "mcq", les "answer", les "distractors" ni les "items". ${training ? 'Pour des classes, une séquence, des états ou un enchaînement, utilise Mermaid.' : 'Jamais pour une figure de géométrie avec des mesures : utilise "figures".'}`;

/** The rules shared by every grade; sections, exercises and cards depend on who learns. */
const baseRules = (training: boolean) => `Règles :
- Réponds uniquement avec le JSON, sans texte autour. Les clés JSON restent en anglais, le contenu est en français, adapté au niveau.
- Identifiants : minuscules, chiffres, « - » ou « _ » (ex. "kp-simplify", "add-1").
- "tags" : 3 à 8 mots-clés en français, en minuscules, ceux qu'un élève taperait pour retrouver la fiche (notions, vocabulaire, méthodes), sans répéter le nom de la matière.
${training ? TRAINING_SECTIONS : SCHOOL_SECTIONS}
- "mindMap" : la carte mentale de la fiche, une branche par point-clé avec 1 à 4 feuilles très courtes (${MAP_LEAF_LENGTH} caractères au plus : un mot, une formule $…$, un exemple ou un piège), à relire d'un coup d'œil ; pas de phrase complète.
- "flashcards" : ${training ? '5 à 8' : '8 à 15'} cartes de révision. Recto ("front") : une question courte (une règle, une définition, un vrai ou faux). Verso ("back") : la réponse en une ou deux phrases ; "example" (facultatif) : un exemple tiré du cours. "tag" : "definition", "rule", "method", "true_false" ou "pitfall". Limites strictes (en caractères, formules $…$ comprises) : "front" ${FLASHCARD_LIMITS.front} au plus, "back" ${FLASHCARD_LIMITS.back}, "example" ${FLASHCARD_LIMITS.example} ; 20 cartes au maximum. Inclus 2 ou 3 cartes "pitfall" sur les erreurs fréquentes. Une carte = une seule idée. Vérifie l'exactitude de chaque réponse avant de l'écrire.
- "figures" (facultatif, pour la géométrie) : l'application dessine elle-même les figures que tu décris ; ne la dessine jamais en SVG ni en image. Une figure : { "id": "fig-…", "points": { "A": [0, 0], "B": [4, 0], "C": [0, 3] }, "segments": ["AB", "BC", "CA"], "rightAngles": ["BAC"], "labels": [{ "on": "AB", "text": "4 cm" }], "caption": "<légende courte, facultative>" }. Noms des points : une majuscule, éventuellement suivie d'un chiffre ou de « ' ». Coordonnées entre -20 et 20, proportionnées aux longueurs de l'énoncé (1 unité = 1 cm). "segments" : deux noms collés (« AB ») ; "rightAngles" : trois noms, le sommet au milieu (« BAC » = angle droit en A), et les coordonnées doivent vraiment former cet angle droit ; "labels" : une longueur ou une mesure écrite près d'un segment. Pour l'instant : points, segments, angles droits et longueurs seulement (pas de cercle ni d'arc). Une partie, un exemple ou un exercice affiche une figure avec "figure": "fig-…". Ajoute une figure dès qu'un énoncé de géométrie parle d'une figure (triangle, rectangle, configuration de Thalès…), et seulement dans ce cas.
${drawingRule(training)}
- 3 à 6 points-clés ("keyPoints", 8 au maximum). Chaque section, chaque exercice et chaque critère de "rubric" renvoie à un point-clé existant.
- Cohérence des noms : une notion, un objet ou un personnage garde exactement le même nom partout (texte, exemples, figures, carte mentale, cartes, exercices, explications) ; pas de libellé flou (« la chose », « l'autre méthode ») ni de synonyme qui ferait croire à deux notions différentes, et jamais deux noms contradictoires pour la même chose.
${training ? TRAINING_CLARITY + TRAINING_EXERCISES : SCHOOL_EXERCISES}Types possibles :
  - "mcq" : "question", "answer", "distractors" (exactement 3 mauvaises réponses, toutes différentes entre elles et différentes de "answer") ;
  - "calculation" : "statement", "answer" (un nombre ou une fraction "a/b" seulement, sans unité ni texte), "requireIrreducible" (facultatif). Le calcul à faire est la dernière formule $…$ de l'énoncé ;
  - "cloze" : "text" avec les réponses entre [[ ]], ex. "Nous [[mangeons]]." ;
  - "true_false" : "statement", "answer" (true ou false) ;
  - "match" : "instruction" (facultatif), "pairs" (2 à 6 paires { "left", "right" } à relier ; chaque texte une seule fois dans sa colonne : deux "left" différents, et deux "right" différents, même si les valeurs se ressemblent — « $1$ » ne peut pas être la réponse de deux paires) ;
  - "categorize" : "instruction" (facultatif), "categories" (2 à 4, toutes différentes), "items" ([{ "text", "category" }], "category" étant l'une des "categories") ;
  - "ordering" : "instruction", "items" (au moins 2, dans le bon ordre) ;
  - "open" : "question", "answers" (réponses courtes acceptées) ;
  - "pair" : "front", "back", "direction" ("front_to_back" ou "both") : carte à retourner ;
  - "paper" : "instruction", "answer" et "answerFormat" ("number", "fraction", "text" ou "none") facultatifs.
- "assessment" (facultatif) : "type" ("test" ou "brevet"), "draw.perKeyPoint", "exerciseIds" (ids d'exercices de la fiche), "paper" ({ "instruction", "rubric": [{ "keyPoint", "criterion" }] }).
- Limites vérifiées à l'import (un dépassement fait refuser le JSON) : "summary" 1 à 5 puces de 200 caractères au plus ; "tags" 30 caractères au plus chacun, 10 au maximum ; "keyPoints" 8 au maximum ; chaque point-clé n'a qu'une branche dans "mindMap" (8 au maximum) ; "perKeyPoint" de 1 à 15 ; deux éléments d'une même liste (identifiants, mauvaises réponses, catégories) ne sont jamais identiques ; un champ de texte n'est jamais vide.
- Relis le JSON : chaque réponse est définitive, sans hésitation ni correction (jamais « x -> non, y »). La suite « -> » est refusée à l'import dans les réponses ("answer", "answers", trous [[ ]]) et dans les choix proposés ("distractors") : « → » aussi : hors du code, écris un mot (« donne », « devient »). Dans un bloc de code ou un diagramme, les flèches restent permises.
- Si quelque chose est incertain, ajoute une phrase dans "warnings" (tableau de textes) au lieu de l'inventer. "warnings" se place à la racine du JSON, à côté de "format", jamais dans une fiche ni dans un chapitre (il y serait ignoré).`;

/**
 * The generators of the grade: the app makes a new question at each draw (answer checked by the
 * app). Nothing when the grade has none.
 */
const GENERATOR_EXAMPLE_SCHOOL =
	'{ "id": "gen-convert", "usage": "practice", "keyPoint": "kp-…", "difficulty": 2, "type": "generator", "generator": "units.length", "params": { "units": ["km", "m"] } }';
/** UML generators draw their own classes: the domain closest to the course's examples. */
const GENERATOR_EXAMPLE_TRAINING =
	'{ "id": "gen-relations", "usage": "practice", "keyPoint": "kp-…", "difficulty": 2, "type": "generator", "generator": "uml.relation", "params": { "domain": "shop", "relations": ["association", "aggregation", "composition"] } } ; choisis le "domain" le plus proche des exemples du cours et, dans "relations", celles que le point-clé enseigne';

function generatorRules(grade: string): string {
	const generators = generatorsForGrade(grade);
	if (generators.length === 0) return '';
	const list = generators
		.map((g) => `  - "${g.id}" : ${g.label}${g.params ? ` ; "params" : ${g.params}` : ''}`)
		.join('\n');
	return `
- Exercices générés ("type": "generator") : l'application fabrique une nouvelle question à chaque tirage et vérifie la réponse elle-même. Champs : "generator" (un nom de la liste ci-dessous, aucun autre), "difficulty" (1 à 3, voir la liste), "params" (facultatif). Pour chaque point-clé qui s'y prête (${isTraining(grade) ? 'relations entre classes, passage du diagramme au code, multiplicités' : 'calculs, conversions, équations…'}), ajoute 1 ou 2 générateurs en "practice", en plus des exercices écrits ; n'en mets aucun si rien ne correspond. Ils servent aussi au contrôle : chaque nouvel essai a des questions neuves. Pas de "explanation" pour eux (l'application l'écrit). Exemple : ${isTraining(grade) ? GENERATOR_EXAMPLE_TRAINING : GENERATOR_EXAMPLE_SCHOOL}. Générateurs disponibles :
${list}`;
}

/** « Formation »: an adult learning a professional topic, not a pupil revising a lesson. */
const isTraining = (grade: string) => grade === TRAINING_GRADE;

/** Who the sheet is for, in the first line of a prompt. */
const learner = (grade: string) =>
	isTraining(grade) ? 'un apprenant adulte (développeur confirmé)' : `un élève de ${grade}`;

/** Where the course comes from, in the course prompt. */
const courseSource = (grade: string) =>
	isTraining(grade)
		? "d'un cours ou d'une documentation (par exemple des captures d'écran ou un PDF joints)"
		: "d'un cours (par exemple les photos du cahier jointes)";

const TRAINING_RULES = `
- Niveau professionnel : l'apprenant est un développeur confirmé qui veut maîtriser une notion technique. « Développeur confirmé » veut dire qu'il sait coder, pas qu'il connaît déjà la notion ni le métier de l'exemple. Reste précis et exact, avec des mots simples et sans ton de professeur ; garde le vocabulaire technique du métier et les termes anglais courants, toujours expliqués (voir « Clarté »). Privilégie les cas concrets, les compromis, les pièges de la pratique et les erreurs classiques plutôt que les définitions seules.
- Code : de courts extraits (15 lignes au plus) dans des blocs Markdown balisés par leur langage (bash, csharp, dockerfile, go, java, javascript, json, python, sql, typescript, xml ou yaml ; xml pour le HTML ; pseudocode, voir la règle suivante), à mettre dans "text", dans "solution" d'un exemple et dans l'énoncé d'un exercice (« que fait ce code ? », « où est la faille ? », « quel pattern reconnais-tu ? »). Dans le JSON, les retours à la ligne s'écrivent \\n et les guillemets \\". Un bloc est réservé à l'énoncé ou à la solution : les choix d'un "mcq", les "answer", les "distractors" et les "items" restent courts, avec au plus du code en ligne entre accents graves. Un « $ » dans du code reste du code, jamais une formule.
- Pseudo-code : un bloc \`\`\`pseudocode, en français, quand l'idée compte plus que la technologie (un algorithme, le déroulé d'un pattern, une stratégie de cache ou de reprise sur erreur, une notion valable dans tous les langages) ; garde un vrai langage quand la notion en dépend (sa syntaxe, son typage, son API, un piège propre à ce langage). Conventions, toujours les mêmes d'une fiche à l'autre : « fonction nom(paramètres) … fin fonction », « si … alors … sinon … fin si », « pour chaque x dans liste faire … fin pour », « pour i de 1 à n faire … fin pour », « tant que … faire … fin tant que », « répéter … jusqu'à … », « retourner », « ← » pour l'affectation, « = » et « ≠ » pour comparer, « et », « ou », « non », « vrai », « faux », « // » pour un commentaire ; une instruction par ligne, blocs indentés de 2 espaces, noms de variables parlants en français sans accent (« total », « prixUnitaire »). Pas de syntaxe propre à un langage (accolades, points-virgules, « === », « def », « var ») : le lecteur doit pouvoir le traduire dans le sien. Mêmes limites que le code : 15 lignes au plus, dans "text", "solution" ou un énoncé, jamais dans les choix ni les réponses.
- Diagrammes : un bloc \`\`\`mermaid (syntaxe Mermaid) que l'application dessine elle-même, jamais en SVG. Types : "classDiagram" (classes, attributs, méthodes, héritage, réalisation, association, agrégation, composition, multiplicités), "sequenceDiagram" (messages entre objets), "stateDiagram-v2" (états et transitions), "flowchart" (activité, algorithme, architecture ; aussi pour un diagramme de cas d'utilisation : acteurs et cas reliés). Mets un diagramme dès que la notion a une structure (classes et relations, échanges, cycle de vie, enchaînement) : dans "text", dans "solution" d'un exemple, dans l'énoncé d'un exercice (« quelle relation entre ces classes ? », « quel code correspond à ce diagramme ? ») ou dans "explanation" ; jamais dans les choix d'un "mcq", les "answer", les "distractors" ni les "items". 12 éléments au plus, pour rester lisible sur un téléphone ; identifiants sans espace ni accent (un libellé avec espaces ou accents entre guillemets), libellés en texte simple (ni HTML ni Markdown) ; pour un cas d'utilisation : acteur en cercle « Client((Client)) », cas arrondi « UC1([Passer commande]) » ; dans un "classDiagram", la marque statique « $ » ou abstraite « * » se met tout au bout de la ligne, après le type de retour s'il y en a un : « +area() number* », « +count int$ » (jamais « +area()* number »). Vérifie la syntaxe : un diagramme invalide s'affiche en texte brut.
- Dans un "sequenceDiagram", chaque ligne de vie est une instance en notation UML « instance : Classe », déclarée en tête : « participant o as o : Order ». Chaque message porte la signature exacte de la méthode appelée, avec ses arguments (« o->>g: charge(total, card) ») ; un retour porte la valeur ou le type renvoyé (« g-->>o: Receipt ») ; jamais une phrase (« o->>g: demande le paiement »).
- Noms du code exacts : une classe, une méthode ou un champ s'écrit dans le texte, les tableaux, les cartes, les exercices et les explications exactement comme dans le code et les diagrammes, entre accents graves. Jamais traduit ni paraphrasé : pas « vérifie son statut » pour \`checkStatus()\`, pas de nom mi-français mi-anglais ; quand tu désignes une méthode précise, nomme-la (\`Checkout.confirm()\`, pas « la méthode de confirmation »). La signature complète (« \`checkStatus(orderId)\` ») s'écrit à la première mention et quand les paramètres comptent ; ensuite \`checkStatus()\` suffit. Les libellés des flèches d'un diagramme et les cases d'un tableau de correspondance (code, UML, rôle) portent ces noms exacts, jamais une description en français.
- Mermaid n'est qu'un outil de dessin, jamais une notion à apprendre : l'apprenant voit le schéma dessiné, pas son code. N'écris jamais la syntaxe Mermaid (« <|-- », « <|.. », « *-- », « o-- », « --> », « ..> », « -->> », « classDiagram »…) en dehors d'un bloc \`\`\`mermaid, ni dans le texte, ni entre accents graves. Pour nommer une relation, décris son dessin UML en mots (« flèche à triangle vide vers le parent », « flèche pointillée à triangle vide vers l'interface », « losange plein du côté du tout », « losange vide », « flèche pointillée ouverte ») ou montre-la dans un petit diagramme. Les feuilles de la carte mentale, les cartes de révision, les paires, les éléments à classer, les choix d'un "mcq" et les réponses ne peuvent pas contenir de diagramme : des mots seulement.
- "resources" (facultatif, 0 à ${MAX_RESOURCES}) : des liens pour aller plus loin, [{ "title": "<nom de la ressource>", "url": "https://…" }], "title" ${RESOURCE_TITLE_MAX} caractères au plus, "url" en https uniquement. Ne cite que des références stables et connues (documentation officielle, RFC, OWASP, livres ou articles de référence) dont tu connais l'adresse exacte avec certitude. N'invente jamais d'URL : en cas de doute, omets le lien ou donne seulement le nom de la ressource dans "warnings". L'utilisateur vérifiera chaque lien.
- "prerequisites" : les identifiants des fiches à lire avant celle-ci (parmi les fiches déjà présentes ou celles de ce JSON), uniquement celles dont une notion est réellement réutilisée ici, et le texte de la fiche dit laquelle ; [] s'il n'y en a pas.
- QCM : la bonne réponse ne se reconnaît pas à sa forme. Même longueur que les mauvaises réponses à 20 % près, même construction, pas de justification (« car… ») qu'elle seule porterait. Les mauvaises réponses sont des erreurs que font réellement des développeurs (notion voisine, mauvaise variante, compromis inversé).
- Les points-clés sont propres à la notion : n'applique pas la même grille (intention, structure, compromis) à toutes les fiches.
- Ne réduis jamais le niveau de détail pour tout faire tenir : produis moins de fiches et liste dans "warnings" celles qui restent à générer.
- N'invente rien : si tu n'es pas sûr d'un fait, de la version d'un outil ou d'une norme, dis-le dans "warnings".
- Avant de répondre, vérifie pour chaque fiche : au moins 4 parties, 5 à 8 cartes dont au moins 2 « pitfall », au moins 2 exercices d'entraînement et 2 de contrôle par point-clé, 4 à 6 vrai/faux, des blocs de code de 15 lignes au plus, les mêmes noms de classes et de méthodes dans les diagrammes, le code, le texte et les exercices, et des bonnes réponses de QCM qui ne sont pas systématiquement les plus longues. Puis relis chaque fiche à la place d'un débutant : sait-il qui agit et pourquoi ? Chaque terme est-il expliqué ? Sait-il quoi faire dans chaque exercice sans avoir lu la solution ?`;

/** What the prompt makes: a sheet to revise a lesson seen in class, or a lesson to discover. */
function sheetKind(grade: string, plural: boolean): string {
	const kind = isTraining(grade) ? 'cours' : 'révision';
	return plural ? `des fiches de ${kind}` : `une fiche de ${kind}`;
}

/** A course to discover: each chapter is a path, every sheet builds on the ones before. */
const TRAINING_PATH = `
- Chaque chapitre est un parcours : ses fiches vont des bases vers les notions avancées, et chacune s'appuie sur les précédentes, qu'elle cite dans "prerequisites".`;

/** Pupil wording becomes neutral for an adult learner (the JSON format does not change). */
const forAdult = (text: string) =>
	text
		.replaceAll("qu'un élève taperait", "que l'apprenant taperait")
		.replaceAll("l'élève", "l'apprenant")
		.replaceAll('un titre du cahier', 'un titre du document')
		.replaceAll('joins les photos du cours', 'joins le document');

const rules = (grade: string) =>
	baseRules(isTraining(grade)) + (isTraining(grade) ? TRAINING_RULES : '') + generatorRules(grade);

/** The finished prompt, worded for its reader. */
const adapt = (grade: string, prompt: string) => (isTraining(grade) ? forAdult(prompt) : prompt);

function context(ctx: PromptContext): string {
	const lines = [
		`Matière : ${ctx.subject} (${ctx.grade}).`,
		`Chapitre : ${ctx.chapter}${ctx.group ? ` (partie « ${ctx.group} »)` : ''}.`
	];
	if (ctx.existingTitles.length > 0) {
		lines.push(`Fiches déjà présentes dans ce chapitre : ${ctx.existingTitles.join(' ; ')}.`);
	}
	if (ctx.usedIds.length > 0) {
		lines.push(
			`Identifiants de fiches déjà utilisés (à ne pas reprendre) : ${ctx.usedIds.join(', ')}.`
		);
	}
	return lines.join('\n');
}

const request = (ctx: { request: string }, fallback: string) => ctx.request.trim() || fallback;

/** Prompt for ONE sheet (`sheet@1`), added to the chapter. */
export function sheetPrompt(ctx: PromptContext): string {
	const prefix = idPrefix(ctx.subject, ctx.grade);
	return adapt(
		ctx.grade,
		`Tu prépares ${sheetKind(ctx.grade, false)} pour ${learner(ctx.grade)}, au format JSON "${SHEET_FORMAT}".

${context(ctx)}
Sujet de la fiche : ${request(ctx, '<précise ici la notion à réviser>')}.

Format attendu (un seul objet JSON) :
{ "format": "${SHEET_FORMAT}", ...une fiche }
où une fiche a cette forme :
${sheetShape(ctx.grade)}

${rules(ctx.grade)}${domainRule(ctx.grade, ctx.exampleDomain)}
- L'identifiant de la fiche commence par "${prefix}" (ex. "${prefix}fractions").`
	);
}

/** What the course prompt knows of the subject. */
export interface CourseContext {
	subject: string;
	grade: string;
	/** What the parent wants (themes, notions; often « see the attached photos »); may be empty. */
	request: string;
	/** The subject's chapters already there (no duplicate), with their group if any. */
	existingChapters: { title: string; group: string | null }[];
	/** Sheet ids already used in the family (ids are family-wide). */
	usedIds: string[];
	/** The subject's « fil rouge » of examples, if the parent set one. */
	exampleDomain?: string;
}

function courseContext(ctx: CourseContext): string {
	const lines = [`Matière : ${ctx.subject} (${ctx.grade}).`];
	if (ctx.existingChapters.length > 0) {
		const titles = ctx.existingChapters.map((c) => (c.group ? `${c.title} (${c.group})` : c.title));
		lines.push(
			`Chapitres déjà présents dans cette matière (à ne pas refaire) : ${titles.join(' ; ')}.`
		);
		const groups = [...new Set(ctx.existingChapters.flatMap((c) => (c.group ? [c.group] : [])))];
		if (groups.length > 0)
			lines.push(`Parties déjà utilisées pour "group" : ${groups.join(' ; ')}.`);
	}
	if (ctx.usedIds.length > 0) {
		lines.push(
			`Identifiants de fiches déjà utilisés (à ne pas reprendre) : ${ctx.usedIds.join(', ')}.`
		);
	}
	return lines.join('\n');
}

/**
 * Prompt for a course (`chapters@1`): the AI splits it into chapters, one per big theme, each
 * with its own sheets, and avoids thin chapters.
 */
export function coursePrompt(ctx: CourseContext): string {
	const prefix = idPrefix(ctx.subject, ctx.grade);
	return adapt(
		ctx.grade,
		`Tu prépares ${sheetKind(ctx.grade, true)} pour ${learner(ctx.grade)}, à partir ${courseSource(ctx.grade)}, au format JSON "${CHAPTERS_FORMAT}".

${courseContext(ctx)}
Contenu du cours : ${request(ctx, '<précise ici les thèmes et notions, ou joins les photos du cours>')}.

Format attendu (un seul objet JSON) :
{ "format": "${CHAPTERS_FORMAT}", "chapters": [ { "title": "<titre du chapitre>", "group": "<partie, facultatif>", "sheets": [ ...des fiches ] } ] }
où chaque fiche a cette forme :
${sheetShape(ctx.grade)}

Découpage en chapitres :
- Un chapitre = un grand thème du cours (souvent un titre du cahier : un thème, une « unit », une leçon), avec ses propres fiches. Ne mets jamais plusieurs thèmes dans un même chapitre « fourre-tout », et n'écris jamais un titre comme « Thème 1 + Thème 2 ».
- Évite les chapitres trop maigres : au moins ${MIN_SHEETS_PER_CHAPTER} fiches par chapitre. Un petit thème qui ne donnerait qu'une fiche rejoint le chapitre du thème le plus proche. Si tout le cours ne forme qu'un thème, fais un seul chapitre.
- ${MAX_CHAPTERS} chapitres au plus, dans l'ordre du cours ; dans chaque chapitre, une fiche par notion, dans l'ordre où l'élève doit les ${isTraining(ctx.grade) ? 'découvrir' : 'réviser'}.${isTraining(ctx.grade) ? TRAINING_PATH : ''}
- "title" : court et parlant, il dit de quoi parle le chapitre (ex. « Le prétérit », pas « Thème 2 »). "group" (facultatif) : la partie qui regroupe des chapitres voisins (ex. « Grammaire », « Vocabulaire ») ; reprends une partie existante quand elle convient.

${rules(ctx.grade)}${domainRule(ctx.grade, ctx.exampleDomain)}
- Les identifiants des fiches sont uniques dans tout le JSON et commencent par "${prefix}".`
	);
}

/** What a « Mettre à jour avec l'IA » prompt sends: the app's export of a sheet or a chapter. */
export type UpdateSource = SheetExport | ChapterExport;

/**
 * Prompt to rewrite existing sheets (one, or a whole chapter): the current JSON goes with it and
 * the answer comes back in the same format, pasted on the chapter page (same ids = update in
 * place). The sheets being updated are left out of the « not to reuse » lists, which `ctx` gives
 * for the whole chapter / family as for a new sheet.
 */
export function updatePrompt(ctx: PromptContext, current: UpdateSource): string {
	const chapter = current.format === CHAPTER_FORMAT;
	const updated = new Set(chapter ? current.sheets.map((s) => s.id) : [current.id]);
	const titles = chapter ? [] : ctx.existingTitles.filter((title) => title !== current.title);
	const usedIds = ctx.usedIds.filter((id) => !updated.has(id));
	const lines = [
		`Matière : ${ctx.subject} (${ctx.grade}).`,
		`Chapitre : ${ctx.chapter}${ctx.group ? ` (partie « ${ctx.group} »)` : ''}.`
	];
	if (titles.length > 0) lines.push(`Autres fiches de ce chapitre : ${titles.join(' ; ')}.`);
	if (usedIds.length > 0) {
		lines.push(
			`Identifiants de fiches déjà utilisés (à ne pas reprendre) : ${usedIds.join(', ')}.`
		);
	}
	const what = chapter ? 'les fiches de ce chapitre' : sheetKind(ctx.grade, false);
	const fallback = `réécris ${chapter ? 'les fiches' : 'la fiche'} en appliquant toutes les règles ci-dessous`;
	return adapt(
		ctx.grade,
		`Tu mets à jour ${what} pour ${learner(ctx.grade)}, au format JSON "${current.format}".

${lines.join('\n')}
Ce qu'il faut changer : ${request(ctx, fallback)}.

Version actuelle (exportée par l'application) :
${JSON.stringify(current, null, 2)}

Réponds avec la version mise à jour, au même format ("${current.format}"), en entier, où chaque fiche a cette forme :
${sheetShape(ctx.grade)}

Mise à jour :
- Garde exactement les mêmes "id" de fiches : une fiche avec un autre identifiant serait créée en double.
- Garde l'"id" d'un exercice que tu conserves ou améliores ; donne un nouvel identifiant seulement à un exercice nouveau. Un exercice absent de ta réponse sera retiré.
- Garde "assessment" tel quel ("passRate" et "points" compris).${
			chapter
				? `
- Garde l'ordre des fiches. Tu peux ajouter une fiche si une notion manque : son identifiant commence par "${idPrefix(ctx.subject, ctx.grade)}".`
				: ''
		}

${rules(ctx.grade)}${domainRule(ctx.grade, ctx.exampleDomain)}`
	);
}

/**
 * Message the parent pastes back into the AI when its JSON was refused: the errors as the app
 * shows them, how to read their paths, and « fix only these, send the whole JSON again ».
 */
export function fixPrompt(errors: string[]): string {
	return `L'application a refusé ton JSON pour ces erreurs :
${errors.map((error) => `- ${error}`).join('\n')}

Chaque erreur commence par l'endroit du JSON concerné ; les numéros entre crochets commencent à 0 (ex. "chapters[0].sheets[2]" = la 3e fiche du 1er chapitre).
Corrige uniquement ces points, sans rien changer d'autre, puis renvoie le JSON complet, sans texte autour.`;
}
