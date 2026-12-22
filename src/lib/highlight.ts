import { findQuote } from '#lib/notebook/notebook.ts';

// « Mon carnet »: passages highlighted on a sheet, painted with the CSS Custom Highlight API
// (nothing is added to the sheet's HTML). Where it is missing (iOS < 17.2), passages are still
// kept, only not painted.

/** Text that is not read: KaTeX's hidden MathML copy, drawings. */
const SKIP = '.katex-mathml, svg, script, style';

/** The text of an element as read, with where each text node starts in it. */
export interface TextIndex {
	text: string;
	nodes: { node: Text; start: number }[];
}

export function textIndex(root: Element): TextIndex {
	const nodes: TextIndex['nodes'] = [];
	let text = '';
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
		acceptNode: (node) =>
			node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
	});
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		nodes.push({ node: node as Text, start: text.length });
		text += node.textContent ?? '';
	}
	return { text, nodes };
}

/** Where a boundary of a selection falls in the index (a skipped node counts as nothing). */
export function offsetOf(index: TextIndex, container: Node, offset: number): number {
	const point = document.createRange();
	point.setStart(container, offset);
	for (const { node, start } of index.nodes) {
		if (node === container) return start + offset;
		// The first text node after the boundary: the boundary is at its start.
		if (point.comparePoint(node, 0) === 1) return start;
	}
	return index.text.length;
}

/** The DOM range of [start, end[ in the index. */
function rangeOf(index: TextIndex, start: number, end: number): Range | null {
	const at = (offset: number, isEnd: boolean) => {
		for (const { node, start: from } of index.nodes) {
			const length = node.textContent?.length ?? 0;
			if (offset < from + length || (isEnd && offset === from + length)) {
				return { node, offset: offset - from };
			}
		}
		return null;
	};
	const a = at(start, false);
	const b = at(end, true);
	if (!a || !b) return null;
	const range = document.createRange();
	range.setStart(a.node, a.offset);
	range.setEnd(b.node, b.offset);
	return range;
}

/** A passage found in its section: offsets in the section's index and its DOM range. */
export interface PaintedQuote {
	id: string;
	section: number;
	start: number;
	end: number;
	range: Range;
}

export const canPaint = () => typeof CSS !== 'undefined' && 'highlights' in CSS;

/** The section text a passage belongs to (`data-quote-section` on its prose block). */
export const sectionText = (root: Element, section: number) =>
	root.querySelector(`[data-quote-section="${section}"]`);

/** Finds the passages in the sheet as shown and paints them (those not shown are skipped). */
export function paintQuotes(
	root: Element,
	quotes: { id: string; section: number | null; text: string }[]
): PaintedQuote[] {
	const painted: PaintedQuote[] = [];
	const indexes = new Map<number, TextIndex | null>();
	for (const quote of quotes) {
		if (quote.section === null) continue;
		if (!indexes.has(quote.section)) {
			const element = sectionText(root, quote.section);
			indexes.set(quote.section, element ? textIndex(element) : null);
		}
		const index = indexes.get(quote.section);
		const found = index && findQuote(index.text, quote.text);
		const range = found && rangeOf(index, found.start, found.end);
		if (found && range) painted.push({ id: quote.id, section: quote.section, ...found, range });
	}
	if (canPaint()) {
		if (painted.length > 0) {
			CSS.highlights.set(HIGHLIGHT, new Highlight(...painted.map((q) => q.range)));
		} else CSS.highlights.delete(HIGHLIGHT);
	}
	return painted;
}

/** Name used in `::highlight()` (app.css). */
export const HIGHLIGHT = 'notebook-quote';

export function clearQuotes() {
	if (canPaint()) CSS.highlights.delete(HIGHLIGHT);
}
