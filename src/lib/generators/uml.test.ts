import { describe, expect, it } from 'vitest';
import { generatorById } from './catalog.ts';
import { seeded } from './random.ts';
import type { Difficulty, Generated } from './types.ts';
import { code, DOMAINS, RELATION_NAMES, RELATIONS, type Relation } from './uml.ts';

function draws(id: string, params: Record<string, unknown> = {}, n = 150) {
	const generator = generatorById(id)!;
	const random = seeded(11);
	return ([1, 2, 3] as Difficulty[]).flatMap((difficulty) =>
		Array.from({ length: n }, () => generator.generate(random, { difficulty, params }))
	);
}

type Mcq = Extract<Generated, { type: 'mcq' }>;

/** The relation a diagram line draws (arrow between two classes). */
const ARROWS: [RegExp, Relation][] = [
	[/<\|--/, 'inheritance'],
	[/<\|\.\./, 'realization'],
	[/\*--/, 'composition'],
	[/o--/, 'aggregation'],
	[/\.\.>/, 'dependency'],
	[/-->/, 'association']
];
const drawn = (diagram: string) => ARROWS.find(([arrow]) => arrow.test(diagram))?.[1];

/** The relation a TypeScript snippet shows, by the course's rules. */
function written(snippet: string): Relation {
	if (/ extends /.test(snippet)) return 'inheritance';
	if (/ implements /.test(snippet)) return 'realization';
	if (/push\(new /.test(snippet)) return 'composition';
	if (/push\(/.test(snippet)) return 'aggregation';
	if (/constructor\(private readonly/.test(snippet)) return 'association';
	return 'dependency';
}

const relationNamed = (name: string) =>
	RELATIONS.find((r) => RELATION_NAMES[r] === name) as Relation;

describe('uml generators', () => {
	it('relation: the answer is the arrow drawn between the two classes asked', () => {
		for (const g of draws('uml.relation') as Mcq[]) {
			const [, a, b] = /entre `(\w+)` et `(\w+)`/.exec(g.question)!;
			const line = g.question
				.split('\n')
				.find((l) => l.includes(a) && l.includes(b) && /--|\.\./.test(l))!;
			expect(drawn(line)).toBe(relationNamed(g.answer));
		}
	});

	it('codeRelation and diagramToCode: the code shows the right relation', () => {
		for (const g of draws('uml.codeRelation') as Mcq[]) {
			expect(written(g.question)).toBe(relationNamed(g.answer));
		}
		for (const g of draws('uml.diagramToCode') as Mcq[]) {
			const relation = drawn(g.question)!;
			expect(written(g.answer)).toBe(relation);
			for (const wrong of g.distractors) expect(written(wrong)).not.toBe(relation);
		}
	});

	it('codeToDiagram: the right diagram draws the relation of the code', () => {
		for (const g of draws('uml.codeToDiagram') as Mcq[]) {
			const relation = written(g.question);
			expect(drawn(g.answer)).toBe(relation);
			for (const wrong of g.distractors) expect(drawn(wrong)).not.toBe(relation);
		}
	});

	it('multiplicity: field type and multiplicity agree, 1..* answered only at difficulty 3', () => {
		const fieldOf: Record<string, RegExp> = {
			'1 (exactement un)': /: \w+;?`?$/,
			'0..1 (zéro ou un)': /\?: \w+/,
			'* (zéro ou plusieurs)': /: \w+\[\]/,
			'1..* (un ou plusieurs)': /: \[\w+, \.\.\.\w+\[\]\]/
		};
		const generator = generatorById('uml.multiplicity')!;
		const random = seeded(3);
		for (const difficulty of [1, 2, 3] as Difficulty[]) {
			for (let i = 0; i < 150; i++) {
				const g = generator.generate(random, { difficulty, params: {} }) as Mcq;
				if (g.question.startsWith('Quelle multiplicité')) {
					const declaration = g.question.split('\n').find((l) => l.includes('private'))!;
					expect(declaration).toMatch(fieldOf[g.answer]);
				} else {
					const multiplicity = /--> "([^"]+)"/.exec(g.question)![1];
					const name = Object.keys(fieldOf).find((k) => k.startsWith(`${multiplicity} `))!;
					expect(g.answer).toMatch(fieldOf[name]);
				}
				if (difficulty < 3) expect(g.answer).not.toMatch(/1\.\.\*|\[\w+, \.\.\./);
			}
		}
	});

	it('facts: composition alone deletes its parts, a field is kept by the has-a relations', () => {
		for (const g of draws('uml.facts')) {
			if (g.type !== 'true_false') throw new Error('true / false expected');
			const relation = drawn(g.statement)!;
			if (g.statement.startsWith('Supprimer')) expect(g.answer).toBe(relation === 'composition');
			if (g.statement.includes('dans un champ'))
				expect(g.answer).toBe(['association', 'aggregation', 'composition'].includes(relation));
		}
	});

	it('keeps to the domain and relations given in params', () => {
		const library = new Set(Object.values(DOMAINS.library).flatMap((p) => [p.a, p.b]));
		for (const g of draws(
			'uml.relation',
			{ domain: 'library', relations: ['composition', 'aggregation'] },
			40
		) as Mcq[]) {
			const [, a, b] = /entre `(\w+)` et `(\w+)`/.exec(g.question)!;
			expect(library.has(a) && library.has(b)).toBe(true);
			expect(['Composition', 'Agrégation']).toContain(g.answer);
		}
		// Unknown domain or fewer than 2 known relations: the defaults (shop, every relation).
		const answers = new Set(
			(draws('uml.relation', { domain: 'mars', relations: ['nope'] }, 60) as Mcq[]).map(
				(g) => g.answer
			)
		);
		expect(answers.size).toBe(RELATIONS.length);
	});

	it('writes distinct code for each relation of the same two classes', () => {
		const pair = DOMAINS.shop.composition;
		expect(new Set(RELATIONS.map((r) => code(r, pair))).size).toBe(RELATIONS.length);
	});

	it('never writes Mermaid syntax outside a drawn block in the texts shown', () => {
		for (const id of ['uml.relation', 'uml.codeRelation', 'uml.facts']) {
			for (const g of draws(id, {}, 30)) {
				const prose = JSON.stringify(g.explanation);
				expect(prose).not.toMatch(/<\||\*--|o--|\.\.>|-->/);
			}
		}
	});
});

describe('challenge', () => {
	it('leaves the code / diagram choices out of the 60 s challenge', () => {
		expect(generatorById('uml.diagramToCode')?.quick).toBe(false);
		expect(generatorById('uml.codeToDiagram')?.quick).toBe(false);
		expect(generatorById('uml.relation')?.quick).toBeUndefined();
	});
});
