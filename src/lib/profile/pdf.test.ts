import { describe, expect, it } from 'vitest';
import { RESOURCE_FILE_MAX_BYTES } from '#lib/schemas/sheet.ts';
import { pdfProblem } from './pdf.ts';

describe('pdfProblem', () => {
	it('accepts a small PDF, by type or by extension', () => {
		expect(pdfProblem({ name: 'owasp.pdf', type: 'application/pdf', size: 1000 })).toBeNull();
		expect(pdfProblem({ name: 'OWASP.PDF', type: '', size: 1000 })).toBeNull();
	});

	it('refuses anything that is not a PDF', () => {
		expect(pdfProblem({ name: 'photo.png', type: 'image/png', size: 10 })).toBe('notPdf');
	});

	it('refuses a PDF over the limit, accepts one exactly at it', () => {
		const at = (size: number) => pdfProblem({ name: 'a.pdf', type: 'application/pdf', size });
		expect(at(RESOURCE_FILE_MAX_BYTES)).toBeNull();
		expect(at(RESOURCE_FILE_MAX_BYTES + 1)).toBe('tooLarge');
	});

	it('fits a data URL in one Firestore document at the size limit', () => {
		// base64 is 4/3 of the bytes, plus the « data:application/pdf;base64, » prefix.
		const length =
			'data:application/pdf;base64,'.length + Math.ceil(RESOURCE_FILE_MAX_BYTES / 3) * 4;
		expect(length).toBeLessThanOrEqual(700_000);
	});
});
