import { normalize } from '#lib/binder/seen.ts';
import type {
	Chapter,
	ConceptRecord,
	SavedKind,
	SavedRecord,
	Subject,
	WithId
} from '#lib/data/types.ts';

// « Mon carnet »: blocks of a sheet put aside by the learner (pure: ids, copies, grouping).

/** Longest copy kept (a long section with code and a drawing fits). */
export const SAVED_TEXT_MAX = 20_000;
/** Longest own words on a block. */
export const SAVED_NOTE_MAX = 300;
/** Longest sheet or section title kept. */
export const SAVED_TITLE_MAX = 300;

/** Which block of a sheet: numbers are 1-based, as shown on the sheet. */
export interface SavedTarget {
	kind: SavedKind;
	section: number | null;
	index: number | null;
	imageId: string | null;
}

export const sectionTarget = (section: number): SavedTarget => ({
	kind: 'section',
	section,
	index: null,
	imageId: null
});
export const exampleTarget = (section: number, example: number): SavedTarget => ({
	kind: 'example',
	section,
	index: example,
	imageId: null
});
export const pitfallTarget = (pitfall: number): SavedTarget => ({
	kind: 'pitfall',
	section: null,
	index: pitfall,
	imageId: null
});
export const pictureTarget = (section: number, imageId: string): SavedTarget => ({
	kind: 'picture',
	section,
	index: null,
	imageId
});

/** One document per block: saving the same block twice is impossible, and a toggle is a lookup. */
export function savedId(conceptId: string, target: SavedTarget): string {
	switch (target.kind) {
		case 'section':
			return `${conceptId}~section-${target.section}`;
		case 'example':
			return `${conceptId}~example-${target.section}-${target.index}`;
		case 'pitfall':
			return `${conceptId}~pitfall-${target.index}`;
		case 'picture':
			return `${conceptId}~picture-${target.imageId}`;
	}
}

const cut = (text: string, max: number) =>
	text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** The block's title and Markdown copy; null when the sheet has no such block. */
export function excerpt(
	sheet: ConceptRecord['sheet'],
	target: SavedTarget
): { title: string; text: string } | null {
	if (target.kind === 'pitfall') {
		const pitfall = sheet.pitfalls[(target.index ?? 0) - 1];
		return pitfall === undefined ? null : { title: '', text: pitfall };
	}
	const section = sheet.sections[(target.section ?? 0) - 1];
	if (!section) return null;
	if (target.kind === 'section') return { title: section.title, text: section.text };
	if (target.kind === 'picture') return target.imageId ? { title: section.title, text: '' } : null;
	const example = section.examples[(target.index ?? 0) - 1];
	return example
		? { title: section.title, text: `${example.statement}\n\n${example.solution}` }
		: null;
}

/** The document to write for a block of this sheet (timestamps added by the data layer). */
export function savedRecord(
	sheet: WithId<ConceptRecord>,
	target: SavedTarget
): Omit<SavedRecord, 'createdAt' | 'updatedAt'> | null {
	const block = excerpt(sheet.sheet, target);
	if (!block) return null;
	return {
		subjectId: sheet.subjectId,
		chapterId: sheet.chapterId,
		conceptId: sheet.id,
		sheetTitle: cut(sheet.title, SAVED_TITLE_MAX),
		kind: target.kind,
		section: target.section,
		index: target.index,
		imageId: target.imageId,
		title: cut(block.title, SAVED_TITLE_MAX),
		text: cut(block.text, SAVED_TEXT_MAX),
		note: ''
	};
}

/** Saved items whose title, copy, own words or sheet title match (case and accents ignored). */
export function searchNotebook<T extends SavedRecord>(items: T[], query: string): T[] {
	const words = normalize(query);
	if (!words) return items;
	return items.filter((item) =>
		normalize([item.sheetTitle, item.title, item.text, item.note].join(' ')).includes(words)
	);
}

export interface NotebookSheet {
	conceptId: string;
	title: string;
	items: WithId<SavedRecord>[];
}
export interface NotebookChapter {
	id: string;
	/** Null when the chapter is gone or hidden. */
	title: string | null;
	sheets: NotebookSheet[];
}
export interface NotebookSubject {
	id: string;
	/** Null when the subject is gone or hidden. */
	subject: WithId<Subject> | null;
	chapters: NotebookChapter[];
}

const KIND_RANK: Record<SavedKind, number> = { section: 0, picture: 1, example: 2, pitfall: 3 };

/** Blocks in reading order: by section, the section before its pictures and examples, pitfalls last. */
const blockOrder = (a: SavedRecord, b: SavedRecord) =>
	(a.section ?? Infinity) - (b.section ?? Infinity) ||
	KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
	(a.index ?? 0) - (b.index ?? 0) ||
	(a.imageId ?? '').localeCompare(b.imageId ?? '');

/** Rank of an id in a list ordered by `order`; unknown ids go last. */
function ranks<T extends { id: string; order: number }>(list: T[]): (id: string) => number {
	const rank = new Map([...list].sort((a, b) => a.order - b.order).map((x, i) => [x.id, i]));
	return (id) => rank.get(id) ?? Infinity;
}

/** Subject → chapter → sheet → blocks, in the binder's order (what is gone comes last). */
export function groupNotebook(
	items: WithId<SavedRecord>[],
	binder: {
		subjects: WithId<Subject>[];
		chapters: WithId<Chapter>[];
		sheets: WithId<ConceptRecord>[];
	}
): NotebookSubject[] {
	const subjects = new Map(binder.subjects.filter((s) => !s.archived).map((s) => [s.id, s]));
	const chapters = new Map(binder.chapters.filter((c) => !c.archived).map((c) => [c.id, c]));
	const sheets = new Map(binder.sheets.filter((s) => !s.archived).map((s) => [s.id, s]));
	const subjectRank = ranks([...subjects.values()]);
	const chapterRank = ranks([...chapters.values()]);
	const sheetRank = ranks([...sheets.values()]);

	const tree = new Map<string, Map<string, Map<string, WithId<SavedRecord>[]>>>();
	for (const item of items) {
		const byChapter = tree.get(item.subjectId) ?? new Map();
		const bySheet = byChapter.get(item.chapterId) ?? new Map();
		bySheet.set(item.conceptId, [...(bySheet.get(item.conceptId) ?? []), item]);
		byChapter.set(item.chapterId, bySheet);
		tree.set(item.subjectId, byChapter);
	}
	const byRank = (rank: (id: string) => number) => (a: string, b: string) => rank(a) - rank(b);

	return [...tree.keys()].sort(byRank(subjectRank)).map((subjectId) => {
		const byChapter = tree.get(subjectId)!;
		return {
			id: subjectId,
			subject: subjects.get(subjectId) ?? null,
			chapters: [...byChapter.keys()].sort(byRank(chapterRank)).map((chapterId) => {
				const bySheet = byChapter.get(chapterId)!;
				return {
					id: chapterId,
					title: chapters.get(chapterId)?.title ?? null,
					sheets: [...bySheet.keys()].sort(byRank(sheetRank)).map((conceptId) => {
						const blocks = [...bySheet.get(conceptId)!].sort(blockOrder);
						return {
							conceptId,
							title: sheets.get(conceptId)?.title ?? blocks[0].sheetTitle,
							items: blocks
						};
					})
				};
			})
		};
	});
}
