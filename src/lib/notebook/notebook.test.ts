import { describe, expect, it } from 'vitest';
import type { Chapter, ConceptRecord, SavedRecord, Subject, WithId } from '#lib/data/types.ts';
import {
	exampleTarget,
	excerpt,
	findQuote,
	groupNotebook,
	pictureTarget,
	pitfallTarget,
	quoteTarget,
	SAVED_TEXT_MAX,
	savedId,
	savedRecord,
	searchNotebook,
	sectionTarget,
	wholeWords
} from './notebook.ts';

const sheet = (id: string, order: number, over: Partial<ConceptRecord> = {}) =>
	({
		id,
		subjectId: 'poo',
		chapterId: 'ch1',
		title: `Fiche ${id}`,
		order,
		archived: false,
		sheet: {
			sections: [
				{
					title: 'Le problème',
					text: 'Un `Order` garde ses lignes.',
					keyPoints: ['kp1'],
					examples: [{ statement: 'Que fait `add()` ?', solution: 'Il ajoute une ligne.' }]
				},
				{ title: 'La solution', text: 'Composition.', keyPoints: ['kp1'], examples: [] }
			],
			pitfalls: ['Confondre agrégation et composition.']
		},
		...over
	}) as unknown as WithId<ConceptRecord>;

const saved = (conceptId: string, over: Partial<SavedRecord> = {}): WithId<SavedRecord> => ({
	id: `${conceptId}~${over.kind ?? 'section'}-${over.section ?? over.index}`,
	subjectId: 'poo',
	chapterId: 'ch1',
	conceptId,
	sheetTitle: `Fiche ${conceptId}`,
	kind: 'section',
	section: 1,
	index: null,
	imageId: null,
	title: '',
	text: '',
	note: '',
	createdAt: null,
	updatedAt: null,
	...over
});

describe('savedId', () => {
	it('gives one id per block of a sheet', () => {
		const ids = [
			savedId('s1', sectionTarget(2)),
			savedId('s1', exampleTarget(2, 1)),
			savedId('s1', pitfallTarget(1)),
			savedId('s1', pictureTarget(2, 'section-2-1')),
			savedId('s2', sectionTarget(2))
		];
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids[0]).toBe('s1~section-2');
		expect(ids[1]).toBe('s1~example-2-1');
	});
});

describe('excerpt', () => {
	const { sheet: body } = sheet('s1', 0);

	it('copies a section, an example (statement then solution) and a pitfall', () => {
		expect(excerpt(body, sectionTarget(1))).toEqual({
			title: 'Le problème',
			text: 'Un `Order` garde ses lignes.'
		});
		expect(excerpt(body, exampleTarget(1, 1))?.text).toBe(
			'Que fait `add()` ?\n\nIl ajoute une ligne.'
		);
		expect(excerpt(body, pitfallTarget(1))).toEqual({
			title: '',
			text: 'Confondre agrégation et composition.'
		});
	});

	it('keeps only a reference for a picture', () => {
		expect(excerpt(body, pictureTarget(2, 'section-2-1'))).toEqual({
			title: 'La solution',
			text: ''
		});
	});

	it('finds nothing for a block the sheet does not have', () => {
		expect(excerpt(body, sectionTarget(3))).toBeNull();
		expect(excerpt(body, exampleTarget(2, 1))).toBeNull();
		expect(excerpt(body, pitfallTarget(2))).toBeNull();
	});
});

describe('savedRecord', () => {
	it('places the block in its subject, chapter and sheet, without own words yet', () => {
		expect(savedRecord(sheet('s1', 0), sectionTarget(2))).toMatchObject({
			subjectId: 'poo',
			chapterId: 'ch1',
			conceptId: 's1',
			sheetTitle: 'Fiche s1',
			kind: 'section',
			section: 2,
			title: 'La solution',
			text: 'Composition.',
			note: ''
		});
	});

	it('cuts a copy that is too long', () => {
		const long = sheet('s1', 0);
		long.sheet.sections[0].text = 'x'.repeat(SAVED_TEXT_MAX + 50);
		const record = savedRecord(long, sectionTarget(1))!;
		expect(record.text).toHaveLength(SAVED_TEXT_MAX);
		expect(record.text.endsWith('…')).toBe(true);
	});
});

describe('searchNotebook', () => {
	const items = [
		saved('s1', { title: 'Composition', text: 'Le tout crée ses parties.' }),
		saved('s2', { section: 2, note: 'À revoir pour le projet' }),
		saved('s3', { section: 3, sheetTitle: 'Héritage' })
	];

	it('looks into the title, the copy, the own words and the sheet title, accents ignored', () => {
		expect(searchNotebook(items, 'parties').map((i) => i.conceptId)).toEqual(['s1']);
		expect(searchNotebook(items, 'a revoir').map((i) => i.conceptId)).toEqual(['s2']);
		expect(searchNotebook(items, 'heritage').map((i) => i.conceptId)).toEqual(['s3']);
		expect(searchNotebook(items, '  ')).toHaveLength(3);
	});
});

describe('groupNotebook', () => {
	const subjects = [
		{ id: 'poo', name: 'POO', order: 1, archived: false },
		{ id: 'sql', name: 'SQL', order: 0, archived: false }
	] as unknown as WithId<Subject>[];
	const chapters = [
		{ id: 'ch1', subjectId: 'poo', title: 'Relations', order: 2, archived: false },
		{ id: 'ch2', subjectId: 'poo', title: 'Bases', order: 1, archived: false }
	] as unknown as WithId<Chapter>[];
	const sheets = [sheet('s1', 1), sheet('s2', 0)];

	it('follows the binder order, and reading order inside a sheet', () => {
		const tree = groupNotebook(
			[
				saved('s1', { kind: 'pitfall', section: null, index: 1 }),
				saved('s1', { kind: 'example', section: 1, index: 1 }),
				saved('s2', { section: 2 }),
				saved('s1', { section: 1 }),
				saved('s9', { chapterId: 'ch2' }),
				saved('q1', { subjectId: 'sql', chapterId: 'sq' })
			],
			{ subjects, chapters, sheets }
		);
		expect(tree.map((s) => s.id)).toEqual(['sql', 'poo']);
		const poo = tree[1];
		expect(poo.chapters.map((c) => c.title)).toEqual(['Bases', 'Relations']);
		const relations = poo.chapters[1];
		expect(relations.sheets.map((s) => s.conceptId)).toEqual(['s2', 's1']);
		const parts = relations.sheets[1].parts;
		expect(parts.map((p) => [p.section, p.title])).toEqual([
			[1, 'Le problème'],
			[null, null]
		]);
		expect(parts[0].items.map((i) => i.kind)).toEqual(['section', 'example']);
		expect(parts[1].items.map((i) => i.kind)).toEqual(['pitfall']);
	});

	it('puts the passages of a part under its title, in reading order, before its examples', () => {
		const [poo] = groupNotebook(
			[
				saved('s1', { kind: 'example', section: 2, index: 1 }),
				saved('s1', { kind: 'quote', section: 2, index: 40, text: 'b' }),
				saved('s1', { kind: 'quote', section: 2, index: 3, text: 'a' }),
				saved('s1', { kind: 'quote', section: 9, index: 0, title: 'Partie disparue' })
			],
			{ subjects, chapters, sheets }
		).flatMap((s) => s.chapters);
		const parts = poo.sheets[0].parts;
		expect(parts.map((p) => p.title)).toEqual(['La solution', 'Partie disparue']);
		expect(parts[0].items.map((i) => i.text || i.kind)).toEqual(['a', 'b', 'example']);
	});

	it('keeps a block whose sheet, chapter or subject is hidden, under its saved title', () => {
		const tree = groupNotebook([saved('gone', { subjectId: 'old', chapterId: 'x' })], {
			subjects,
			chapters,
			sheets
		});
		expect(tree[0].subject).toBeNull();
		expect(tree[0].chapters[0].title).toBeNull();
		expect(tree[0].chapters[0].sheets[0].title).toBe('Fiche gone');
	});
});

describe('passages', () => {
	it('finds a passage whatever the spaces, and gives offsets in the text', () => {
		const text = 'On divise\n  le numérateur et le dénominateur par le PGCD.';
		const found = findQuote(text, 'le numérateur et  le\ndénominateur');
		expect(found).not.toBeNull();
		expect(text.slice(found!.start, found!.end)).toBe('le numérateur et le dénominateur');
		expect(findQuote(text, 'le PPCM')).toBeNull();
		expect(findQuote(text, '   ')).toBeNull();
	});

	it('names a passage by its words and keeps it squashed', () => {
		const a = savedId('c1', quoteTarget(2, 10), 'le  PGCD\n');
		expect(a).toBe(savedId('c1', quoteTarget(2, 40), 'le PGCD'));
		expect(a).not.toBe(savedId('c1', quoteTarget(2, 10), 'le PPCM'));
		expect(a.startsWith('c1~quote-2-')).toBe(true);
	});

	it('copies a passage of a section, within its limits', () => {
		const record = savedRecord(sheet('c1', 1), quoteTarget(1, 3), '  garde ses\nlignes ');
		expect(record).toMatchObject({ kind: 'quote', section: 1, index: 3, title: 'Le problème' });
		expect(record?.text).toBe('garde ses lignes');
		expect(savedRecord(sheet('c1', 1), quoteTarget(1, 0), 'ab')).toBeNull();
		expect(savedRecord(sheet('c1', 1), quoteTarget(1, 0), 'x'.repeat(501))).toBeNull();
		expect(savedRecord(sheet('c1', 1), quoteTarget(9, 0), 'garde ses lignes')).toBeNull();
	});

	it('widens a selection to whole words', () => {
		const text = "Une fraction est irréductible quand on l'écrit.";
		const cut = wholeWords(text, 9, 22);
		expect(text.slice(cut.start, cut.end)).toBe('fraction est irréductible');
		const apostrophe = wholeWords(text, 41, 44);
		expect(text.slice(apostrophe.start, apostrophe.end)).toBe("l'écrit");
		expect(wholeWords(text, 4, 12)).toEqual({ start: 4, end: 12 });
	});
});
