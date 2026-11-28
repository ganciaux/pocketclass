import { deleteDoc, setDoc } from 'firebase/firestore';
import { RESOURCE_FILE_SLOTS } from '#lib/import/sheetPlan.ts';
import { resourceFileRef, resourceFilesCol } from './refs.ts';
import { querySource } from './sources.ts';
import { inBackground } from './writes.ts';

// PDFs attached to a sheet (parent): at most MAX_RESOURCE_FILES, ids `file-1`… One document
// each (a PDF is large): the sheet page reads them with one listener.

export { MAX_RESOURCE_FILES } from '#lib/schemas/sheet.ts';

export const watchResourceFiles = (familyId: string, conceptId: string) =>
	querySource(resourceFilesCol(familyId, conceptId));

/** Adds a PDF in the first free slot (none when full). Works offline. */
export function addResourceFile(
	familyId: string,
	conceptId: string,
	usedIds: string[],
	file: { name: string; dataUrl: string }
): void {
	const slot = RESOURCE_FILE_SLOTS.findIndex((id) => !usedIds.includes(id));
	if (slot < 0) return;
	inBackground(
		setDoc(resourceFileRef(familyId, conceptId, RESOURCE_FILE_SLOTS[slot]), {
			name: file.name,
			dataUrl: file.dataUrl,
			order: slot + 1
		}),
		'resource file added'
	);
}

export function deleteResourceFile(familyId: string, conceptId: string, fileId: string): void {
	inBackground(deleteDoc(resourceFileRef(familyId, conceptId, fileId)), 'resource file deleted');
}
