import type { PlayableExercise } from './answers.ts';
import { generatedDraw } from './generated.ts';
import { MAX_ASSESSMENT_QUESTIONS, type AssessmentPool } from './assessment.ts';
import { shuffle, type Random, type Result } from './series.ts';

/**
 * The general test (« Contrôle général »): questions drawn from the assessments of many sheets
 * (chosen chapters of a binder), shared evenly between the sheets. Pure module (unit-tested).
 */

/** Numbers of questions offered before starting (the rules accept at most 100 answers). */
export const GENERAL_SIZES = [10, 20, 30, 50] as const;
/** A generator makes endless questions: a key point offers at most this many to a test. */
const GENERATED_PER_KEY_POINT = 5;

/** A sheet taking part in a general test. */
export interface GeneralSheet {
	id: string;
	chapterId: string;
	keyPoints: string[];
	pool: AssessmentPool;
}

export interface GeneralQuestion {
	sheetId: string;
	chapterId: string;
	exercise: PlayableExercise;
}

/** What one key point can offer: generated questions (new each time), else its written ones. */
function keyPointSupply(pool: AssessmentPool, keyPoint: string) {
	const generators = pool.generators.filter((g) => g.keyPoint === keyPoint);
	const written = pool.written.filter((e) => e.keyPoint === keyPoint);
	return {
		generators,
		written,
		count: generators.length > 0 ? GENERATED_PER_KEY_POINT : written.length
	};
}

/** How many questions a sheet can offer (0: nothing the app can mark). */
export const sheetCapacity = (sheet: GeneralSheet): number =>
	sheet.keyPoints.reduce((sum, kp) => sum + keyPointSupply(sheet.pool, kp).count, 0);

/**
 * Shares `size` questions between sheets with the given capacities, one at a time in turn, so
 * a small sheet is never emptied first and nobody gets twice another's share. Never more than
 * the capacities hold, nor `MAX_ASSESSMENT_QUESTIONS`.
 */
export function allocate(capacities: number[], size: number): number[] {
	const shares = capacities.map(() => 0);
	let left = Math.min(
		size,
		MAX_ASSESSMENT_QUESTIONS,
		capacities.reduce((a, b) => a + b, 0)
	);
	while (left > 0) {
		for (let i = 0; i < shares.length && left > 0; i++) {
			if (shares[i] < capacities[i]) {
				shares[i]++;
				left--;
			}
		}
	}
	return shares;
}

/** Questions per sheet id for a test of `size` questions (announced before starting). */
export function generalShares(sheets: GeneralSheet[], size: number): Map<string, number> {
	const shares = allocate(sheets.map(sheetCapacity), size);
	return new Map(sheets.map((s, i) => [s.id, shares[i]]));
}

/** `count` questions of one sheet, its key points in turn (no question text twice). */
function drawSheet(sheet: GeneralSheet, count: number, random: Random): PlayableExercise[] {
	const draw = generatedDraw(random);
	const seen = new Set<string>();
	const queues = sheet.keyPoints.map((kp) => {
		const supply = keyPointSupply(sheet.pool, kp);
		const generators = shuffle(supply.generators, random);
		const written = shuffle(supply.written, random);
		let n = 0;
		return (): PlayableExercise | undefined =>
			generators.length > 0
				? n++ < GENERATED_PER_KEY_POINT
					? draw(generators[(n - 1) % generators.length], seen)
					: undefined
				: written.shift();
	});
	const questions: PlayableExercise[] = [];
	while (questions.length < count) {
		let added = false;
		for (const next of queues) {
			const question = questions.length < count ? next() : undefined;
			if (question) {
				questions.push(question);
				added = true;
			}
		}
		if (!added) break;
	}
	return questions;
}

/** The test: each sheet's share of questions, everything shuffled together. */
export function buildGeneral(
	sheets: GeneralSheet[],
	size: number,
	random: Random = Math.random
): GeneralQuestion[] {
	const shares = generalShares(sheets, size);
	const questions = sheets.flatMap((sheet) =>
		drawSheet(sheet, shares.get(sheet.id) ?? 0, random).map((exercise) => ({
			sheetId: sheet.id,
			chapterId: sheet.chapterId,
			exercise
		}))
	);
	return shuffle(questions, random);
}

export interface ChapterReport {
	chapterId: string;
	correct: number;
	total: number;
}

/** The score of each chapter, the weakest first (the ones to revise). */
export function chapterReport(questions: GeneralQuestion[], results: Result[]): ChapterReport[] {
	const reports = new Map<string, ChapterReport>();
	questions.forEach((question, i) => {
		const report = reports.get(question.chapterId) ?? {
			chapterId: question.chapterId,
			correct: 0,
			total: 0
		};
		report.total++;
		if (results[i]?.correct) report.correct++;
		reports.set(question.chapterId, report);
	});
	return [...reports.values()].sort((a, b) => a.correct / a.total - b.correct / b.total);
}

/** Advised duration in minutes: about one per question, by steps of five. */
export const adviceMinutes = (questions: number) => Math.max(5, Math.ceil(questions / 5) * 5);
