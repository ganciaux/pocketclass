import type { StoredExercise } from '#lib/practice/generated.ts';
import { exercisesCol } from './refs.ts';
import { querySource, type Subscribe } from './sources.ts';

// The general test (practice/general.ts) draws from the exercises of many sheets at once: one
// live listener per sheet (cache first, so it works offline), emitted when every sheet answered.

/** Exercises by sheet id, once every sheet of `sheetIds` has loaded. */
export function watchExercisesOf(
	familyId: string,
	sheetIds: string[]
): Subscribe<Map<string, StoredExercise[]>> {
	return (onData, onError) => {
		const exercises = new Map<string, StoredExercise[]>();
		if (sheetIds.length === 0) {
			onData(exercises);
			return () => {};
		}
		const stops = sheetIds.map((id) =>
			querySource(exercisesCol(familyId, id))((docs) => {
				exercises.set(id, docs as StoredExercise[]);
				if (exercises.size === sheetIds.length) onData(new Map(exercises));
			}, onError)
		);
		return () => stops.forEach((stop) => stop());
	};
}
