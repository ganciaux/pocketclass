// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { offsetOf, paintQuotes, textIndex } from './highlight.ts';

function sheet() {
	document.body.innerHTML = `
		<div id="root">
			<div data-quote-section="1"><p>On <strong>divise</strong> par le
			PGCD <span class="katex"><span class="katex-mathml">a/b</span><span>ab</span></span>.</p></div>
			<div data-quote-section="2"><p>Autre partie.</p></div>
		</div>`;
	return document.getElementById('root')!;
}

describe('highlight', () => {
	it('reads the text as shown, without the hidden MathML copy', () => {
		const root = sheet();
		const index = textIndex(root.querySelector('[data-quote-section="1"]')!);
		expect(index.text.replace(/\s+/g, ' ')).toBe('On divise par le PGCD ab.');
	});

	it('maps a selection boundary to its place in the text', () => {
		const root = sheet();
		const block = root.querySelector('[data-quote-section="1"]')!;
		const index = textIndex(block);
		const strong = block.querySelector('strong')!;
		expect(offsetOf(index, strong.firstChild!, 2)).toBe(5);
		// A boundary on an element: the start of its first text.
		expect(offsetOf(index, strong, 0)).toBe(3);
	});

	it('finds the saved passages of the sections shown, across tags and line breaks', () => {
		const root = sheet();
		const painted = paintQuotes(root, [
			{ id: 'a', section: 1, text: 'divise par le PGCD' },
			{ id: 'b', section: 2, text: 'introuvable' },
			{ id: 'c', section: 3, text: 'Autre' }
		]);
		expect(painted.map((q) => q.id)).toEqual(['a']);
		expect(painted[0].range.toString().replace(/\s+/g, ' ')).toBe('divise par le PGCD');
	});
});
