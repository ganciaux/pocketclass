import { describe, expect, it } from 'vitest';
import {
	prerequisiteSheets,
	sheetPosition,
	sheetsInBinderOrder,
	childSheets,
	freeColor,
	groupChapters,
	isAcquired,
	isFailed,
	isRead,
	groupNames,
	moveItem,
	placeItem,
	nextOrder,
	nextUnread,
	reachableSheets,
	sheetState,
	sheetStatus,
	tally,
	tallyBy,
	seesSubject,
	visibleSubjects,
	type SheetProgress
} from './binder.ts';
import type { Grade } from '#lib/data/types.ts';

const at = (ms: number) => ({ toMillis: () => ms });

function subject(id: string, grade: Grade, order: number, archived = false) {
	return { id, name: id, grade, order, archived };
}

describe('seesSubject', () => {
	it('is true for the grade or a subject added by the parent', () => {
		const maths6e = { id: 'maths-6e', grade: '6e' as const };
		expect(seesSubject({ grade: '6e' }, maths6e)).toBe(true);
		expect(seesSubject({ grade: '3e' }, maths6e)).toBe(false);
		expect(seesSubject({ grade: '3e', extraSubjects: ['maths-6e'] }, maths6e)).toBe(true);
	});
});

describe('visibleSubjects', () => {
	const subjects = [
		subject('french-3e', '3e', 1),
		subject('maths-3e', '3e', 0),
		subject('maths-6e', '6e', 0),
		subject('old-3e', '3e', 2, true),
		subject('english-4e', '4e', 0)
	];

	it('shows the active subjects of the grade, in order', () => {
		expect(visibleSubjects(subjects, { grade: '3e' }).map((s) => s.id)).toEqual([
			'maths-3e',
			'french-3e'
		]);
	});

	it('adds the extra subjects after those of the grade', () => {
		const ids = visibleSubjects(subjects, {
			grade: '3e',
			extraSubjects: ['english-4e', 'maths-6e', 'old-3e']
		}).map((s) => s.id);
		expect(ids).toEqual(['maths-3e', 'french-3e', 'maths-6e', 'english-4e']);
	});

	it('shows only the extras when the profile has no grade', () => {
		expect(visibleSubjects(subjects, { grade: null, extraSubjects: ['maths-6e'] })).toHaveLength(1);
	});
});

describe('ordering', () => {
	const items = [
		{ id: 'a', order: 0 },
		{ id: 'b', order: 1 },
		{ id: 'c', order: 2 }
	];

	it('moves an item and returns only the changed orders', () => {
		expect(moveItem(items, 'c', -1)).toEqual([
			{ id: 'c', order: 1 },
			{ id: 'b', order: 2 }
		]);
		expect(moveItem(items, 'a', 1)).toEqual([
			{ id: 'b', order: 0 },
			{ id: 'a', order: 1 }
		]);
	});

	it('places an item several rows away (drag and drop)', () => {
		expect(placeItem(items, 'a', 2)).toEqual([
			{ id: 'b', order: 0 },
			{ id: 'c', order: 1 },
			{ id: 'a', order: 2 }
		]);
		expect(placeItem(items, 'c', 0)).toEqual([
			{ id: 'c', order: 0 },
			{ id: 'a', order: 1 },
			{ id: 'b', order: 2 }
		]);
		expect(placeItem(items, 'b', 1)).toEqual([]);
		expect(placeItem(items, 'b', 3)).toEqual([]);
	});

	it('does nothing at either end or for an unknown id', () => {
		expect(moveItem(items, 'a', -1)).toEqual([]);
		expect(moveItem(items, 'c', 1)).toEqual([]);
		expect(moveItem(items, 'z', 1)).toEqual([]);
	});

	it('renumbers gaps and duplicates while moving', () => {
		const messy = [
			{ id: 'a', order: 3 },
			{ id: 'b', order: 3 },
			{ id: 'c', order: 9 }
		];
		expect(moveItem(messy, 'c', -1)).toEqual([
			{ id: 'a', order: 0 },
			{ id: 'c', order: 1 },
			{ id: 'b', order: 2 }
		]);
	});

	it('appends after the highest order', () => {
		expect(nextOrder([])).toBe(0);
		expect(nextOrder(items)).toBe(3);
	});
});

describe('chapters', () => {
	const chapter = (title: string, order: number, group: string | null) => ({ title, order, group });

	it('groups chapters under their heading, placed at their first chapter', () => {
		const groups = groupChapters([
			chapter('Pythagore', 2, 'Géométrie'),
			chapter('Fractions', 0, 'Nombres'),
			chapter('Révisions', 3, null),
			chapter('Puissances', 4, ' Nombres '),
			chapter('Thalès', 1, 'Géométrie')
		]);
		expect(groups.map((g) => [g.group, g.chapters.map((c) => c.title)])).toEqual([
			['Nombres', ['Fractions', 'Puissances']],
			['Géométrie', ['Thalès', 'Pythagore']],
			[null, ['Révisions']]
		]);
	});

	it('lists the group names once, for suggestions', () => {
		expect(
			groupNames([chapter('a', 0, 'Nombres'), chapter('b', 1, 'Algèbre'), chapter('c', 2, null)])
		).toEqual(['Algèbre', 'Nombres']);
		expect(groupNames([chapter('a', 0, 'Nombres'), chapter('b', 1, 'Nombres')])).toEqual([
			'Nombres'
		]);
	});
});

describe('sheet states', () => {
	const sheet = { updatedAt: at(100) };

	it('is new until opened', () => {
		expect(sheetState(sheet, undefined)).toBe('new');
	});

	it('is updated when re-imported after the last opening', () => {
		expect(sheetState({ updatedAt: at(200) }, { openedAt: at(150), readAt: at(150) })).toBe(
			'updated'
		);
		expect(sheetState(sheet, { openedAt: at(150) })).toBe('opened');
	});

	it('is read once marked, even while the write is pending', () => {
		expect(sheetState(sheet, { openedAt: at(150), readAt: at(160) })).toBe('read');
		expect(sheetState(sheet, { openedAt: null, readAt: null })).toBe('read');
	});

	it('a pending opening (null) counts as just opened', () => {
		expect(sheetState({ updatedAt: at(999) }, { openedAt: null })).toBe('opened');
		expect(sheetState({ updatedAt: null }, { openedAt: at(1) })).toBe('opened');
	});

	it('is read once acquired, even never opened or not marked', () => {
		expect(sheetState(sheet, { acquiredAt: at(50) })).toBe('read');
		expect(sheetState(sheet, { openedAt: at(150), acquiredAt: null })).toBe('read');
		expect(isRead({ openedAt: at(150), acquiredAt: at(160) })).toBe(true);
		expect(isRead({ openedAt: at(150) })).toBe(false);
	});
});

describe('sheet status (filters)', () => {
	const sheet = { updatedAt: at(100) };

	it('gives one status by priority: acquired, failed, new, read, opened', () => {
		expect(sheetStatus(sheet, undefined)).toBe('new');
		expect(sheetStatus({ updatedAt: at(200) }, { openedAt: at(150), readAt: at(150) })).toBe('new');
		expect(sheetStatus(sheet, { openedAt: at(150) })).toBe('opened');
		expect(sheetStatus(sheet, { openedAt: at(150), readAt: at(150) })).toBe('read');
		expect(sheetStatus(sheet, { openedAt: at(150), readAt: at(150), failedAt: at(160) })).toBe(
			'failed'
		);
		expect(sheetStatus(sheet, { openedAt: at(150), failedAt: at(160), acquiredAt: at(170) })).toBe(
			'acquired'
		);
	});

	it('is failed only while not acquired', () => {
		expect(isFailed({ failedAt: at(1) })).toBe(true);
		expect(isFailed({ failedAt: at(1), acquiredAt: at(2) })).toBe(false);
		expect(isFailed(undefined)).toBe(false);
	});
});

describe('acquired stamp', () => {
	it('is acquired once stamped, even while the write is pending', () => {
		expect(isAcquired(undefined)).toBe(false);
		expect(isAcquired({ openedAt: at(1) })).toBe(false);
		expect(isAcquired({ openedAt: at(1), acquiredAt: at(2) })).toBe(true);
		expect(isAcquired({ acquiredAt: null })).toBe(true);
	});
});

describe('progress counts', () => {
	const sheets = [
		{ id: 's1', subjectId: 'maths', chapterId: 'fractions', updatedAt: at(100), archived: false },
		{ id: 's2', subjectId: 'maths', chapterId: 'fractions', updatedAt: at(300), archived: false },
		{ id: 's3', subjectId: 'maths', chapterId: 'powers', updatedAt: at(100), archived: false },
		{ id: 's4', subjectId: 'french', chapterId: 'verbs', updatedAt: at(100), archived: false }
	];
	const progress = new Map<string, SheetProgress>([
		['s1', { openedAt: at(200), readAt: at(200) }],
		['s2', { openedAt: at(200), readAt: at(200) }],
		['s3', { openedAt: at(200), acquiredAt: at(250) }],
		['s4', { acquiredAt: at(250) }]
	]);

	it('counts read (acquired included), fresh (new or updated) and acquired sheets', () => {
		expect(tally(sheets, progress)).toEqual({ total: 4, read: 3, fresh: 1, acquired: 2 });
	});

	it('counts per subject and per chapter', () => {
		const bySubject = tallyBy(sheets, 'subjectId', progress);
		expect(bySubject.get('maths')).toEqual({ total: 3, read: 2, fresh: 1, acquired: 1 });
		expect(bySubject.get('french')).toEqual({ total: 1, read: 1, fresh: 0, acquired: 1 });
		expect(tallyBy(sheets, 'chapterId', progress).get('powers')).toEqual({
			total: 1,
			read: 1,
			fresh: 0,
			acquired: 1
		});
	});

	it('only reaches active sheets of active chapters', () => {
		const chapters = [
			{ id: 'fractions', archived: false },
			{ id: 'powers', archived: true }
		];
		const archived = { ...sheets[1], archived: true };
		expect(reachableSheets([sheets[0], archived, sheets[2]], chapters).map((s) => s.id)).toEqual([
			's1'
		]);
	});
});

describe('nextUnread', () => {
	const chapters = [
		{ id: 'b', title: 'B', order: 1 },
		{ id: 'a', title: 'A', order: 0 }
	];
	const sheet = (id: string, chapterId: string, order: number) => ({
		id,
		chapterId,
		order,
		title: id,
		updatedAt: at(1)
	});
	const sheets = [sheet('b1', 'b', 0), sheet('a2', 'a', 1), sheet('a1', 'a', 0)];

	it('follows the chapter order, then the sheet order', () => {
		expect(nextUnread(chapters, sheets, new Map())?.id).toBe('a1');
		const read = { openedAt: at(2), readAt: at(2) };
		expect(nextUnread(chapters, sheets, new Map([['a1', read]]))?.id).toBe('a2');
		expect(
			nextUnread(
				chapters,
				sheets,
				new Map([
					['a1', read],
					['a2', read],
					['b1', read]
				])
			)
		).toBeNull();
	});

	it('skips the sheets stamped as acquired, read or not', () => {
		const acquired = { acquiredAt: at(2) };
		expect(nextUnread(chapters, sheets, new Map([['a1', acquired]]))?.id).toBe('a2');
	});
});

describe('freeColor', () => {
	it('picks the first unused colour, then cycles', () => {
		expect(freeColor([])).toBe('amber');
		expect(freeColor([{ color: 'amber' }, { color: 'emerald' }])).toBe('blue');
	});
});

describe('childSheets', () => {
	it('keeps the active sheets of visible subjects and active chapters, with their place', () => {
		const subjects = [
			subject('maths', '3e', 0),
			subject('french', '6e', 0),
			subject('art', '6e', 1)
		];
		const chapters = [
			{ id: 'ch', archived: false },
			{ id: 'hidden', archived: true }
		];
		const sheet = (id: string, subjectId: string, chapterId = 'ch', archived = false) => ({
			id,
			subjectId,
			chapterId,
			archived
		});
		const sheets = [
			sheet('a', 'maths'),
			sheet('b', 'french'),
			sheet('c', 'maths', 'hidden'),
			sheet('d', 'maths', 'ch', true),
			sheet('e', 'art')
		];
		const view = { grade: '3e' as Grade, extraSubjects: ['art'] };
		expect(
			childSheets({ subjects, chapters, sheets }, view).map((p) => [
				p.sheet.id,
				p.subject.id,
				p.chapter.id
			])
		).toEqual([
			['a', 'maths', 'ch'],
			['e', 'art', 'ch']
		]);
	});
});

describe('sheetsInBinderOrder', () => {
	it('lists the active sheets of active chapters, chapter after chapter, each in its order', () => {
		const chapters = [
			{ id: 'c2', title: 'B', order: 1, archived: false },
			{ id: 'c1', title: 'A', order: 0, archived: false },
			{ id: 'c3', title: 'C', order: 2, archived: true }
		];
		const sheet = (id: string, chapterId: string, order: number, archived = false) => ({
			id,
			chapterId,
			title: id,
			order,
			archived
		});
		const sheets = [
			sheet('s4', 'c2', 0),
			sheet('s2', 'c1', 1),
			sheet('s1', 'c1', 0),
			sheet('s5', 'c3', 0),
			sheet('s3', 'c1', 2, true)
		];
		expect(sheetsInBinderOrder(sheets, chapters).map((s) => s.id)).toEqual(['s1', 's2', 's4']);
	});
});

describe('sheetPosition', () => {
	const sheet = (id: string, order: number, archived = false) => ({
		id,
		title: id,
		order,
		archived
	});
	const chapter = [sheet('c', 2), sheet('a', 0), sheet('x', 1, true), sheet('b', 1)];

	it('gives the place of a sheet among the active sheets of its chapter, and the next one', () => {
		expect(sheetPosition(chapter, 'a')).toMatchObject({ position: 1, total: 3, next: { id: 'b' } });
		expect(sheetPosition(chapter, 'b')).toMatchObject({ position: 2, total: 3, next: { id: 'c' } });
		expect(sheetPosition(chapter, 'c')).toMatchObject({ position: 3, total: 3, next: null });
	});

	it('has no place for a hidden or unknown sheet', () => {
		expect(sheetPosition(chapter, 'x')).toBeNull();
		expect(sheetPosition(chapter, 'nope')).toBeNull();
	});
});

describe('prerequisiteSheets', () => {
	const sheet = (id: string, archived = false) => ({ id, title: id, archived });
	const sheets = [sheet('a'), sheet('b'), sheet('hidden', true), sheet('self')];

	it('keeps the AI order, drops unknown, hidden, repeated ids and the sheet itself', () => {
		const ids = ['b', 'unknown', 'hidden', 'a', 'b', 'self'];
		expect(prerequisiteSheets(ids, 'self', sheets).map((s) => s.id)).toEqual(['b', 'a']);
		expect(prerequisiteSheets(undefined, 'self', sheets)).toEqual([]);
	});
});
