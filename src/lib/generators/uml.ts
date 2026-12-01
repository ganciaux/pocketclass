import { TRAINING_GRADE } from '#lib/data/types.ts';
import { mcq, trueFalse } from './build.ts';
import { chance, pick } from './random.ts';
import type { Difficulty, Generator, Random } from './types.ts';

/**
 * UML class diagrams and TypeScript, both ways (« Formation »). The app draws the diagram
 * (a ```mermaid block it renders) and writes the code, so both are always valid and the answer
 * is sure. Relations follow the course's rules:
 * - association: a field, the other object is needed for the whole life (or several operations);
 * - dependency: a parameter or a local variable, used for one operation, never kept;
 * - composition: the whole creates its parts, alone changes them, they go with it;
 * - aggregation: the whole references parts that already exist (received, not created);
 * - inheritance (`extends`) and realization (`implements` an interface).
 * Classes come from small consistent domains (a shop by default), never random pairs.
 */

export const RELATIONS = [
	'inheritance',
	'realization',
	'association',
	'aggregation',
	'composition',
	'dependency'
] as const;
export type Relation = (typeof RELATIONS)[number];

/** Answer labels (French). */
export const RELATION_NAMES: Record<Relation, string> = {
	inheritance: 'Héritage',
	realization: 'Réalisation (interface)',
	association: 'Association',
	aggregation: 'Agrégation',
	composition: 'Composition',
	dependency: 'Dépendance'
};

/** The usual confusions first: they make the distractors. */
const CONFUSIONS: Record<Relation, Relation[]> = {
	inheritance: ['realization', 'association', 'composition', 'dependency'],
	realization: ['inheritance', 'dependency', 'association', 'aggregation'],
	association: ['dependency', 'aggregation', 'composition', 'inheritance'],
	aggregation: ['composition', 'association', 'dependency', 'inheritance'],
	composition: ['aggregation', 'association', 'dependency', 'realization'],
	dependency: ['association', 'aggregation', 'realization', 'composition']
};

/** How the course explains each relation (no Mermaid syntax: the learner sees the drawing). */
const WHY: Record<Relation, (a: string, b: string) => string> = {
	inheritance: (a, b) =>
		`Héritage : trait plein terminé par un triangle vide vers le parent. \`${a}\` est un \`${b}\` (\`extends\`).`,
	realization: (a, b) =>
		`Réalisation : trait pointillé terminé par un triangle vide vers l'interface. \`${a}\` réalise le contrat \`${b}\` (\`implements\`).`,
	association: (a, b) =>
		`Association : trait plein avec une flèche. \`${a}\` garde un \`${b}\` dans un champ, dont il a besoin pendant toute sa vie.`,
	aggregation: (a, b) =>
		`Agrégation : losange vide du côté du tout. \`${a}\` regroupe des \`${b}\` qui existent sans lui : il les reçoit, il ne les crée pas.`,
	composition: (a, b) =>
		`Composition : losange plein du côté du tout. \`${a}\` crée ses \`${b}\`, est seul à les modifier, et ils disparaissent avec lui.`,
	dependency: (a, b) =>
		`Dépendance : flèche pointillée ouverte. \`${a}\` utilise un \`${b}\` le temps d'une opération (un paramètre), sans le garder.`
};

/** Two classes of a domain and the names their code uses. `a` is the child / the whole / the user. */
interface Pair {
	a: string;
	b: string;
	/** Field of `a` holding the `b` (association, optional link) or the `b`s (whole / part). */
	field?: string;
	/** Method adding a part (aggregation, composition), or using `b` (dependency). */
	method?: string;
	/** Parameter name (aggregation, dependency). */
	param?: string;
	/** Method of `b` called by a dependency. */
	call?: string;
}

type Domain = Record<Relation | 'optional', Pair>;

export const DOMAINS: Record<string, Domain> = {
	shop: {
		inheritance: { a: 'CardPayment', b: 'Payment' },
		realization: { a: 'StripeGateway', b: 'PaymentGateway' },
		association: { a: 'Order', b: 'Customer', field: 'customer' },
		aggregation: {
			a: 'Wishlist',
			b: 'Product',
			field: 'products',
			method: 'add',
			param: 'product'
		},
		composition: { a: 'Order', b: 'OrderLine', field: 'lines', method: 'addLine' },
		dependency: {
			a: 'Order',
			b: 'PaymentGateway',
			method: 'pay',
			param: 'gateway',
			call: 'charge'
		},
		optional: { a: 'Order', b: 'Coupon', field: 'coupon' }
	},
	library: {
		inheritance: { a: 'Ebook', b: 'Book' },
		realization: { a: 'EmailNotifier', b: 'Notifier' },
		association: { a: 'Loan', b: 'Member', field: 'member' },
		aggregation: {
			a: 'ReadingList',
			b: 'Book',
			field: 'books',
			method: 'add',
			param: 'book'
		},
		composition: { a: 'Book', b: 'Chapter', field: 'chapters', method: 'addChapter' },
		dependency: {
			a: 'Member',
			b: 'LoanPolicy',
			method: 'canBorrow',
			param: 'policy',
			call: 'allows'
		},
		optional: { a: 'Loan', b: 'Penalty', field: 'penalty' }
	},
	travel: {
		inheritance: { a: 'FlightBooking', b: 'Booking' },
		realization: { a: 'SmsSender', b: 'MessageSender' },
		association: { a: 'Booking', b: 'Traveler', field: 'traveler' },
		aggregation: {
			a: 'Trip',
			b: 'Hotel',
			field: 'hotels',
			method: 'addHotel',
			param: 'hotel'
		},
		composition: { a: 'Trip', b: 'Stage', field: 'stages', method: 'addStage' },
		dependency: {
			a: 'Booking',
			b: 'PriceCalculator',
			method: 'quote',
			param: 'calculator',
			call: 'priceFor'
		},
		optional: { a: 'Booking', b: 'Insurance', field: 'insurance' }
	}
};

const PARAMS = `{ "domain": "shop" (boutique : Order, Customer, Product…), "library" (bibliothèque) ou "travel" (voyage) ; "relations": liste parmi inheritance, realization, association, aggregation, composition, dependency }`;

const lowerFirst = (name: string) => name[0].toLowerCase() + name.slice(1);

/** The domain from params (`shop` by default). */
const domainOf = (params: Record<string, unknown>): Domain =>
	DOMAINS[typeof params.domain === 'string' && params.domain in DOMAINS ? params.domain : 'shop'];

/** Relations asked (params `relations`, at least 2 known, else all). */
function relationsOf(params: Record<string, unknown>): Relation[] {
	const value = params.relations;
	if (!Array.isArray(value)) return [...RELATIONS];
	const chosen = RELATIONS.filter((r) => value.includes(r));
	return chosen.length >= 2 ? chosen : [...RELATIONS];
}

const fence = (language: string, lines: string[]) => ['```' + language, ...lines, '```'].join('\n');

// ---------------------------------------------------------------- diagrams

/** Multiplicities drawn on a whole / part or an association (difficulty 2 and more). */
const ENDS: Partial<Record<Relation, [string, string]>> = {
	association: ['*', '1'],
	aggregation: ['*', '*'],
	composition: ['1', '*']
};

/** One relation line of a class diagram between `a` and `b`. */
function relationLine(relation: Relation, { a, b }: Pair, ends: boolean): string {
	const [from, to] = ends && ENDS[relation] ? ENDS[relation].map((e) => ` "${e}"`) : ['', ''];
	switch (relation) {
		case 'inheritance':
			return `  ${b} <|-- ${a}`;
		case 'realization':
			return `  ${b} <|.. ${a}`;
		case 'association':
			return `  ${a}${from} -->${to} ${b}`;
		case 'aggregation':
			return `  ${a}${from} o--${to} ${b}`;
		case 'composition':
			return `  ${a}${from} *--${to} ${b}`;
		case 'dependency':
			return `  ${a} ..> ${b}`;
	}
}

/** A class diagram of some relations (an interface is marked as one). */
function diagram(links: [Relation, Pair][], ends = false): string {
	const interfaces = [
		...new Set(links.filter(([r]) => r === 'realization').map(([, p]) => p.b))
	].flatMap((name) => [`  class ${name} {`, '    <<interface>>', '  }']);
	return fence('mermaid', [
		'classDiagram',
		...interfaces,
		...links.map(([r, p]) => relationLine(r, p, ends))
	]);
}

/** At difficulty 3, another relation of the domain sharing a class (noise around the asked one). */
function withNoise(
	random: Random,
	domain: Domain,
	relation: Relation,
	difficulty: Difficulty
): [Relation, Pair][] {
	const asked: [Relation, Pair] = [relation, domain[relation]];
	if (difficulty < 3) return [asked];
	const { a, b } = domain[relation];
	const others = RELATIONS.filter(
		(r) =>
			r !== relation &&
			[domain[r].a, domain[r].b].some((name) => name === a || name === b) &&
			!(domain[r].a === a && domain[r].b === b)
	);
	if (others.length === 0) return [asked];
	const other = pick(random, others);
	return chance(random) ? [asked, [other, domain[other]]] : [[other, domain[other]], asked];
}

// ---------------------------------------------------------------- code

/**
 * TypeScript of `a` linked to `b` by `relation` (only the members that show it). Works for any
 * pair: a distractor shows the same two classes with another relation.
 */
export function code(relation: Relation, pair: Pair): string {
	const { a, b } = pair;
	const one = pair.field && !pair.field.endsWith('s') ? pair.field : lowerFirst(b);
	const many = pair.field?.endsWith('s') ? pair.field : `${lowerFirst(b)}s`;
	const param = pair.param ?? lowerFirst(b);
	switch (relation) {
		case 'inheritance':
			return fence('typescript', [`class ${b} {}`, '', `class ${a} extends ${b} {}`]);
		case 'realization':
			return fence('typescript', [`interface ${b} {}`, '', `class ${a} implements ${b} {}`]);
		case 'association':
			return fence('typescript', [
				`class ${a} {`,
				`  constructor(private readonly ${one}: ${b}) {}`,
				'}'
			]);
		case 'aggregation':
			return fence('typescript', [
				`class ${a} {`,
				`  private readonly ${many}: ${b}[] = [];`,
				'',
				`  ${pair.param && !pair.call ? pair.method : `add${b}`}(${param}: ${b}): void {`,
				`    this.${many}.push(${param});`,
				'  }',
				'}'
			]);
		case 'composition':
			return fence('typescript', [
				`class ${a} {`,
				`  private readonly ${many}: ${b}[] = [];`,
				'',
				`  ${pair.method && !pair.param ? pair.method : `add${b}`}(): void {`,
				`    this.${many}.push(new ${b}());`,
				'  }',
				'}'
			]);
		case 'dependency':
			return fence('typescript', [
				`class ${a} {`,
				`  ${pair.call ? pair.method : 'use'}(${param}: ${b}): void {`,
				`    ${param}.${pair.call ?? 'run'}();`,
				'  }',
				'}'
			]);
	}
}

/** Distractor relations: the usual confusions, kept to those asked when possible. */
function confusions(relation: Relation, asked: Relation[]): Relation[] {
	const preferred = CONFUSIONS[relation].filter((r) => asked.includes(r));
	return [...preferred, ...CONFUSIONS[relation].filter((r) => !preferred.includes(r))];
}

// ---------------------------------------------------------------- multiplicity

const MULTIPLICITIES = ['1', '0..1', '*', '1..*'] as const;
type Multiplicity = (typeof MULTIPLICITIES)[number];

const MULTIPLICITY_NAMES: Record<Multiplicity, string> = {
	'1': '1 (exactement un)',
	'0..1': '0..1 (zéro ou un)',
	'*': '* (zéro ou plusieurs)',
	'1..*': '1..* (un ou plusieurs)'
};

/** The field of `a` that gives each multiplicity of `b`. */
function field(multiplicity: Multiplicity, b: string, one: string, many: string): string {
	switch (multiplicity) {
		case '1':
			return `${one}: ${b}`;
		case '0..1':
			return `${one}?: ${b}`;
		case '*':
			return `${many}: ${b}[]`;
		case '1..*':
			return `${many}: [${b}, ...${b}[]]`;
	}
}

const MULTIPLICITY_WHY: Record<Multiplicity, string> = {
	'1': 'un champ obligatoire d’un seul objet',
	'0..1': 'un champ facultatif (`?`) : l’objet peut manquer',
	'*': 'un tableau, éventuellement vide',
	'1..*': 'un tableau qui ne peut pas être vide (`[T, ...T[]]` : au moins un élément)'
};

// ---------------------------------------------------------------- facts (true / false)

interface Fact {
	/** Relations it can be asked about (meaningful there). */
	on: Relation[];
	/** Relations where it is true. */
	trueFor: Relation[];
	text: (a: string, b: string) => string;
}

const FACTS: Fact[] = [
	{
		on: [...RELATIONS],
		trueFor: ['inheritance', 'realization'],
		text: (a, b) => `Un objet \`${a}\` peut être utilisé partout où un \`${b}\` est attendu.`
	},
	{
		on: ['association', 'aggregation', 'composition', 'dependency'],
		trueFor: ['composition'],
		text: (a, b) => `Supprimer un \`${a}\` supprime aussi ses \`${b}\`.`
	},
	{
		on: ['association', 'aggregation', 'composition', 'dependency'],
		trueFor: ['association', 'aggregation', 'dependency'],
		text: (a, b) => `Un \`${b}\` peut exister sans aucun \`${a}\`.`
	},
	{
		on: [...RELATIONS],
		trueFor: ['association', 'aggregation', 'composition'],
		text: (a, b) => `\`${a}\` garde une référence vers \`${b}\` dans un champ.`
	},
	{
		on: ['association', 'aggregation', 'composition'],
		trueFor: ['composition'],
		text: (a, b) => `\`${a}\` crée lui-même ses \`${b}\`.`
	}
];

// ---------------------------------------------------------------- generators

const grades = [TRAINING_GRADE] as const;

export const umlGenerators: Generator[] = [
	{
		id: 'uml.relation',
		family: 'uml',
		grades,
		label:
			'lire une relation sur un diagramme de classes dessiné (1 : deux classes, 2 : avec multiplicités, 3 : une relation de plus autour)',
		params: PARAMS,
		generate(random, { difficulty, params }) {
			const domain = domainOf(params);
			const relation = pick(random, relationsOf(params));
			const { a, b } = domain[relation];
			return mcq(
				`Quelle relation ce diagramme montre-t-il entre \`${a}\` et \`${b}\` ?\n\n${diagram(withNoise(random, domain, relation, difficulty), difficulty >= 2)}`,
				RELATION_NAMES[relation],
				confusions(relation, relationsOf(params)).map((r) => RELATION_NAMES[r]),
				WHY[relation](a, b)
			);
		}
	},
	{
		id: 'uml.codeRelation',
		family: 'uml',
		grades,
		label: 'reconnaître dans du code TypeScript la relation UML entre deux classes',
		params: PARAMS,
		generate(random, { params }) {
			const domain = domainOf(params);
			const relation = pick(random, relationsOf(params));
			const pair = domain[relation];
			return mcq(
				`Quelle relation UML ce code crée-t-il entre \`${pair.a}\` et \`${pair.b}\` ?\n\n${code(relation, pair)}`,
				RELATION_NAMES[relation],
				confusions(relation, relationsOf(params)).map((r) => RELATION_NAMES[r]),
				WHY[relation](pair.a, pair.b)
			);
		}
	},
	{
		id: 'uml.codeToDiagram',
		family: 'uml',
		grades,
		quick: false,
		label: 'choisir le diagramme de classes qui correspond à un code TypeScript',
		params: PARAMS,
		generate(random, { difficulty, params }) {
			const domain = domainOf(params);
			const relation = pick(random, relationsOf(params));
			const pair = domain[relation];
			const draw = (r: Relation) => diagram([[r, pair]], difficulty >= 2);
			return mcq(
				`Quel diagramme correspond à ce code ?\n\n${code(relation, pair)}`,
				draw(relation),
				confusions(relation, relationsOf(params)).map(draw),
				WHY[relation](pair.a, pair.b)
			);
		}
	},
	{
		id: 'uml.diagramToCode',
		family: 'uml',
		grades,
		quick: false,
		label: 'choisir le code TypeScript qui correspond à un diagramme de classes',
		params: PARAMS,
		generate(random, { difficulty, params }) {
			const domain = domainOf(params);
			const relation = pick(random, relationsOf(params));
			const pair = domain[relation];
			return mcq(
				`Quel code correspond à ce diagramme ?\n\n${diagram([[relation, pair]], difficulty >= 2)}`,
				code(relation, pair),
				confusions(relation, relationsOf(params)).map((r) => code(r, pair)),
				WHY[relation](pair.a, pair.b)
			);
		}
	},
	{
		id: 'uml.multiplicity',
		family: 'uml',
		grades,
		label:
			'passer d’une multiplicité UML (1, 0..1, *, 1..*) au champ TypeScript, et inversement (3 : avec 1..*)',
		params: '{ "domain": "shop", "library" ou "travel" }',
		generate(random, { difficulty, params }) {
			const domain = domainOf(params);
			const choices: Multiplicity[] = difficulty >= 3 ? [...MULTIPLICITIES] : ['1', '0..1', '*'];
			const multiplicity = pick(random, choices);
			const pair =
				multiplicity === '0..1'
					? domain.optional
					: multiplicity === '1'
						? domain.association
						: domain.composition;
			const one = pair.field && !pair.field.endsWith('s') ? pair.field : lowerFirst(pair.b);
			const many = pair.field?.endsWith('s') ? pair.field : `${lowerFirst(pair.b)}s`;
			const others = MULTIPLICITIES.filter((m) => m !== multiplicity);
			const why = `Du côté de \`${pair.b}\` : ${MULTIPLICITY_NAMES[multiplicity]}, c'est ${MULTIPLICITY_WHY[multiplicity]}.`;
			if (chance(random)) {
				const declaration = fence('typescript', [
					`class ${pair.a} {`,
					`  private ${field(multiplicity, pair.b, one, many)};`,
					'}'
				]);
				return mcq(
					`Quelle multiplicité dessiner du côté de \`${pair.b}\` pour ce champ ?\n\n${declaration}`,
					MULTIPLICITY_NAMES[multiplicity],
					others.map((m) => MULTIPLICITY_NAMES[m]),
					why
				);
			}
			const drawn = fence('mermaid', [
				'classDiagram',
				`  ${pair.a} --> "${multiplicity}" ${pair.b}`
			]);
			return mcq(
				`Quel champ de \`${pair.a}\` correspond à ce diagramme ?\n\n${drawn}`,
				`\`${field(multiplicity, pair.b, one, many)}\``,
				others.map((m) => `\`${field(m, pair.b, one, many)}\``),
				why
			);
		}
	},
	{
		id: 'uml.facts',
		family: 'uml',
		grades,
		label: 'vrai ou faux sur ce que dit une relation dessinée (cycle de vie, champ, substitution)',
		params: PARAMS,
		generate(random, { params }) {
			const domain = domainOf(params);
			const relation = pick(random, relationsOf(params));
			const { a, b } = domain[relation];
			const fact = pick(
				random,
				FACTS.filter((f) => f.on.includes(relation))
			);
			const answer = fact.trueFor.includes(relation);
			return trueFalse(
				`${fact.text(a, b)}\n\n${diagram([[relation, domain[relation]]])}`,
				answer,
				`${answer ? 'Vrai' : 'Faux'}. ${WHY[relation](a, b)}`
			);
		}
	}
];
