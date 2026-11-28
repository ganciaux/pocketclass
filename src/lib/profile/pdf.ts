import { RESOURCE_FILE_MAX_BYTES } from '#lib/schemas/sheet.ts';

/** What a PDF picked by the parent may be refused for (the sheet keeps small PDFs only). */
export type PdfProblem = 'notPdf' | 'tooLarge';

export class PdfRefusedError extends Error {
	constructor(readonly problem: PdfProblem) {
		super(`PDF refused: ${problem}`);
	}
}

/** `null` when the file can be attached: a PDF of at most RESOURCE_FILE_MAX_BYTES. */
export function pdfProblem(file: Pick<File, 'name' | 'type' | 'size'>): PdfProblem | null {
	const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
	if (!isPdf) return 'notPdf';
	return file.size > RESOURCE_FILE_MAX_BYTES ? 'tooLarge' : null;
}

/** The file as a `data:application/pdf;base64,…` URL (throws `PdfRefusedError` if refused). */
export function pdfFileToDataUrl(file: File): Promise<string> {
	const problem = pdfProblem(file);
	if (problem) return Promise.reject(new PdfRefusedError(problem));
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(reader.error ?? new Error('PDF unreadable'));
		reader.onload = () => {
			const raw = String(reader.result);
			// Some browsers leave the type empty: state it, the schema and the rules expect a PDF.
			resolve(raw.replace(/^data:[^;,]*/, 'data:application/pdf'));
		};
		reader.readAsDataURL(file);
	});
}

/** A temporary `blob:` URL of the PDF, to open in a new tab (the caller revokes it). */
export function pdfBlobUrl(dataUrl: string): string {
	const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
	return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}
