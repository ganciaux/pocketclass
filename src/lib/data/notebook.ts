import { deleteDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { savedId, savedRecord, type SavedTarget } from '#lib/notebook/notebook.ts';
import { watchActiveConcepts, watchChapters, watchSubjects } from './catalog.ts';
import { combine, docSource, querySource, type Subscribe } from './sources.ts';
import { savedCol, savedRef, sectionImageRef } from './refs.ts';
import type { ConceptRecord, SavedRecord, SectionImageRecord, WithId } from './types.ts';
import { inBackground } from './writes.ts';

// « Mon carnet »: blocks of sheets a learner put aside (offline-friendly, like notes).

/** The profile's whole notebook (one listener: the sheet page and « Mon carnet » share it). */
export const watchNotebook = (
	familyId: string,
	profileId: string
): Subscribe<WithId<SavedRecord>[]> => querySource(savedCol(familyId, profileId));

/**
 * Puts a block aside (a copy of it), or a highlighted passage (`quote`: its words); nothing when
 * the sheet no longer has the block.
 */
export function saveBlock(
	familyId: string,
	profileId: string,
	sheet: WithId<ConceptRecord>,
	target: SavedTarget,
	quote = ''
) {
	const record = savedRecord(sheet, target, quote);
	if (!record) return;
	inBackground(
		setDoc(savedRef(familyId, profileId, savedId(sheet.id, target, record.text)), {
			...record,
			createdAt: serverTimestamp(),
			updatedAt: serverTimestamp()
		}),
		'save block'
	);
}

export function unsaveBlock(familyId: string, profileId: string, id: string) {
	inBackground(deleteDoc(savedRef(familyId, profileId, id)), 'unsave block');
}

/** The learner's own words on a block (empty removes them). */
export function setSavedNote(familyId: string, profileId: string, id: string, note: string) {
	inBackground(
		updateDoc(savedRef(familyId, profileId, id), { note, updatedAt: serverTimestamp() }),
		'saved note'
	);
}

/** A section picture kept by reference (null once the parent deleted it). */
export const watchSavedPicture = (
	familyId: string,
	conceptId: string,
	imageId: string
): Subscribe<WithId<SectionImageRecord> | null> =>
	docSource(sectionImageRef(familyId, conceptId, imageId));

/** « Mon carnet »: the blocks with the binder that names and orders them. */
export const watchNotebookPage = (familyId: string, profileId: string) =>
	combine({
		items: watchNotebook(familyId, profileId),
		subjects: watchSubjects(familyId),
		chapters: watchChapters(familyId),
		sheets: watchActiveConcepts(familyId)
	});
