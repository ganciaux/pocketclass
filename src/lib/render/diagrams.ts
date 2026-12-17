import { fr } from '#lib/i18n/fr.ts';
import { purify } from './sanitize.ts';

/**
 * Draws the diagrams of the page: the `[data-diagram]` blocks that `renderMarkdown` makes from a
 * ```mermaid fence (UML classes, sequences, states, activities…). Mermaid is big, so it is only
 * loaded the first time a page shows a diagram (it is in the offline cache like the rest).
 * One watcher for the whole app (root layout): content rendered with {@html} anywhere — sheet,
 * exercise, correction, import preview — is drawn without each component knowing about it.
 *
 * States of a block (`data-diagram`): "" = to draw, "drawing", "drawn", "failed" (the source
 * stays shown as code, with a short message).
 */

type Mermaid = (typeof import('mermaid'))['default'];

let loading: Promise<Mermaid> | null = null;
let theme: 'neutral' | 'dark' | null = null;
let count = 0;

function load(): Promise<Mermaid> {
	loading ??= import('mermaid').then(
		(module) => module.default,
		(error: unknown) => {
			loading = null; // offline before the cache was filled: try again on the next page
			throw error;
		}
	);
	return loading;
}

/** The theme the page shows: forced by « Mon profil », else the phone's. */
function currentTheme(): 'neutral' | 'dark' {
	const forced = document.documentElement.dataset.theme;
	const dark = forced
		? forced.endsWith('dark')
		: matchMedia('(prefers-color-scheme: dark)').matches;
	return dark ? 'dark' : 'neutral';
}

function configure(mermaid: Mermaid): void {
	const wanted = currentTheme();
	if (wanted === theme) return;
	theme = wanted;
	// Natural size: a wide diagram scrolls inside its block instead of shrinking to tiny text.
	const size = { useMaxWidth: false };
	mermaid.initialize({
		startOnLoad: false,
		securityLevel: 'strict', // no click handlers, labels sanitised by Mermaid
		suppressErrorRendering: true, // no « Syntax error » bomb drawn in the page
		// Labels as SVG text, never HTML: an AI label like « <img src=…> » stays text (with HTML
		// labels Mermaid built it in the page to measure it, and the image was fetched).
		htmlLabels: false,
		theme: wanted,
		// Mermaid 12 lays out with ELK by default; dagre (its classic engine) is bundled anyway
		// and ELK is left out of the build (see diagramStub.ts).
		layout: 'dagre',
		fontFamily: getComputedStyle(document.body).fontFamily,
		flowchart: size,
		class: size,
		sequence: size,
		state: size,
		er: size
	});
}

async function draw(block: HTMLElement): Promise<void> {
	block.dataset.diagram = 'drawing';
	const source = block.textContent ?? '';
	const id = `diagram-${++count}`;
	try {
		const mermaid = await load();
		configure(mermaid);
		const { svg } = await mermaid.render(id, source);
		// Defence in depth: the SVG is made from AI text, sanitise it like any other HTML.
		block.innerHTML = purify.sanitize(svg, {
			USE_PROFILES: { svg: true, svgFilters: true },
			ADD_TAGS: ['style'] // Mermaid's own styles, scoped to the diagram's id
		});
		block.dataset.diagram = 'drawn';
	} catch {
		// Mermaid may leave its scratch element behind on a syntax error.
		document.getElementById(id)?.remove();
		document.getElementById(`d${id}`)?.remove();
		block.dataset.diagram = 'failed';
		const note = document.createElement('p');
		note.className = 'diagram-error';
		note.textContent = fr.diagram.failed;
		block.append(note);
	}
}

/** Draws the diagrams already there and those added later; returns the stop function. */
export function watchDiagrams(root: HTMLElement = document.body): () => void {
	const drawPending = () => {
		for (const block of root.querySelectorAll<HTMLElement>('[data-diagram=""]')) void draw(block);
	};
	drawPending();
	const observer = new MutationObserver(drawPending);
	observer.observe(root, { childList: true, subtree: true });
	return () => observer.disconnect();
}
