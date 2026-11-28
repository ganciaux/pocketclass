import { describe, expect, it } from 'vitest';
import { seeded } from '#lib/generators/random.ts';
import { assessmentPool } from './assessment.ts';
import {
	adviceMinutes,
	allocate,
	buildGeneral,
	chapterReport,
	generalShares,
	sheetCapacity,
	type GeneralSheet
} from './general.ts';
import { storedGenerator, storedMcq } from './testing.ts';

const written = (id: string, keyPoint: string) => storedMcq(id, { usage: 'assessment', keyPoint });

const sheet = (
	id: string,
	chapterId: string,
	exercises: ReturnType<typeof written>[],
	keyPoints = ['kp1']
): GeneralSheet => ({ id, chapterId, keyPoints, pool: assessmentPool(exercises) });

const six = (prefix: string) => [1, 2, 3, 4, 5, 6].map((n) => written(`${prefix}${n}`, 'kp1'));

describe('allocate', () => {
	it('shares one at a time in turn, within each capacity', () => {
		expect(allocate([10, 10, 10], 7)).toEqual([3, 2, 2]);
		expect(allocate([1, 10, 10], 9)).toEqual([1, 4, 4]);
	});

	it('never exceeds what the sheets hold, nor 100', () => {
		expect(allocate([2, 3], 50)).toEqual([2, 3]);
		expect(allocate([80, 80], 150)).toEqual([50, 50]);
		expect(allocate([], 10)).toEqual([]);
	});
});

describe('sheetCapacity', () => {
	it('counts written questions, and a bounded number for a generator', () => {
		const s = sheet(
			's',
			'c',
			[written('a', 'kp1'), written('b', 'kp1'), storedGenerator('g', { keyPoint: 'kp2' })],
			['kp1', 'kp2', 'kp3']
		);
		expect(sheetCapacity(s)).toBe(2 + 5 + 0);
	});
});

describe('buildGeneral', () => {
	const sheets = [
		sheet('s1', 'c1', six('a')),
		sheet('s2', 'c1', six('b')),
		sheet('s3', 'c2', six('c'))
	];

	it('draws the announced share from each sheet, with no question twice', () => {
		const questions = buildGeneral(sheets, 10, seeded(1));
		expect(questions).toHaveLength(10);
		const shares = generalShares(sheets, 10);
		for (const s of sheets) {
			expect(questions.filter((q) => q.sheetId === s.id)).toHaveLength(shares.get(s.id)!);
		}
		expect(new Set(questions.map((q) => `${q.sheetId}/${q.exercise.id}`)).size).toBe(10);
		expect(questions.every((q) => (q.sheetId === 's3') === (q.chapterId === 'c2'))).toBe(true);
	});

	it('takes the key points of a sheet in turn', () => {
		const two = sheet(
			's',
			'c',
			[...six('a'), ...[1, 2, 3].map((n) => written(`b${n}`, 'kp2'))],
			['kp1', 'kp2']
		);
		const questions = buildGeneral([two], 4, seeded(3));
		const kps = questions.map((q) => (q.exercise as { keyPoint: string }).keyPoint);
		expect(kps.filter((k) => k === 'kp1')).toHaveLength(2);
		expect(kps.filter((k) => k === 'kp2')).toHaveLength(2);
	});

	it('makes new generated questions and skips sheets with nothing to ask', () => {
		const gen = sheet('g', 'c', [storedGenerator('gen', { keyPoint: 'kp1' }) as never]);
		const empty = sheet('e', 'c', []);
		const questions = buildGeneral([gen, empty], 5, seeded(2));
		expect(questions).toHaveLength(5);
		expect(questions.every((q) => q.sheetId === 'g')).toBe(true);
		expect(new Set(questions.map((q) => q.exercise.id)).size).toBe(5);
	});
});

describe('chapterReport', () => {
	it('scores each chapter, the weakest first', () => {
		const questions = ['c1', 'c1', 'c2', 'c2'].map((chapterId, i) => ({
			sheetId: `s${i}`,
			chapterId,
			exercise: written(`q${i}`, 'kp1') as never
		}));
		const results = [true, true, true, false].map((correct, i) => ({
			exerciseId: `q${i}`,
			correct
		}));
		expect(chapterReport(questions, results)).toEqual([
			{ chapterId: 'c2', correct: 1, total: 2 },
			{ chapterId: 'c1', correct: 2, total: 2 }
		]);
	});
});

describe('adviceMinutes', () => {
	it('is about a minute per question, by steps of five', () => {
		expect([3, 10, 12, 50].map(adviceMinutes)).toEqual([5, 10, 15, 50]);
	});
});
