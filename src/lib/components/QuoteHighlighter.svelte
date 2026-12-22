<script lang="ts">
	import { onDestroy } from 'svelte';
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import {
		clearQuotes,
		offsetOf,
		paintQuotes,
		textIndex,
		type PaintedQuote
	} from '#lib/highlight.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { QUOTE_MAX, QUOTE_MIN, squash, wholeWords } from '#lib/notebook/notebook.ts';

	/**
	 * « Mon carnet »: highlighting on a sheet. Paints the saved passages over the sheet (again
	 * whenever its text changes: « Détails | Résumé », a diagram drawn) and, while some words of a
	 * section's text are selected, offers « Surligner » (or « Retirer le surlignage » on a passage
	 * already kept) in a bar at the bottom: the phone's own menu sits above the selection.
	 */
	let {
		root,
		quotes,
		onsave,
		onremove
	}: {
		/** The element holding the sheet (`<SheetView>`). */
		root: HTMLElement | undefined;
		quotes: { id: string; section: number | null; text: string }[];
		onsave: (section: number, text: string, offset: number) => void;
		onremove: (id: string) => void;
	} = $props();

	const t = fr.notebook;
	let painted: PaintedQuote[] = [];
	type Pending =
		| { mode: 'add'; section: number; text: string; offset: number }
		| { mode: 'remove'; id: string }
		| { mode: 'tooLong' };
	let pending = $state<Pending | null>(null);

	// Painting: when the passages change, and when the sheet's text does.
	$effect(() => {
		const element = root;
		const list = quotes;
		if (!element) return;
		let frame = 0;
		const paint = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => (painted = paintQuotes(element, list)));
		};
		paint();
		const observer = new MutationObserver(paint);
		observer.observe(element, { childList: true, subtree: true, characterData: true });
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
		};
	});
	onDestroy(clearQuotes);

	/** What the selection allows, or null when it is not words of one section's text. */
	function read(): Pending | null {
		const selection = getSelection();
		if (!root || !selection || selection.isCollapsed || selection.rangeCount === 0) return null;
		const range = selection.getRangeAt(0);
		const startElement =
			range.startContainer instanceof Element
				? range.startContainer
				: range.startContainer.parentElement;
		const block = startElement?.closest<HTMLElement>('[data-quote-section]');
		if (!block || !root.contains(block)) return null;
		const section = Number(block.dataset.quoteSection);
		const index = textIndex(block);
		const from = offsetOf(index, range.startContainer, range.startOffset);
		// A selection running into the next section stops at the end of this one.
		const to = block.contains(range.endContainer)
			? offsetOf(index, range.endContainer, range.endOffset)
			: index.text.length;
		const { start, end } = wholeWords(index.text, from, to);
		const overlap = painted.find((q) => q.section === section && q.start < end && start < q.end);
		if (overlap) return { mode: 'remove', id: overlap.id };
		const raw = index.text.slice(start, end);
		const text = squash(raw);
		if (text.length < QUOTE_MIN) return null;
		if (text.length > QUOTE_MAX) return { mode: 'tooLong' };
		// Where the words start (the selection may begin on spaces).
		return { mode: 'add', section, text, offset: start + raw.length - raw.trimStart().length };
	}

	// A tap on the bar clears the selection on a phone before the click arrives: the bar stays a
	// moment after the selection goes, and keeps what was selected.
	let hideTimer = 0;
	function onSelectionChange() {
		const next = read();
		clearTimeout(hideTimer);
		if (next) pending = next;
		else hideTimer = window.setTimeout(() => (pending = null), 400);
	}
	$effect(() => {
		document.addEventListener('selectionchange', onSelectionChange);
		return () => {
			document.removeEventListener('selectionchange', onSelectionChange);
			clearTimeout(hideTimer);
		};
	});

	function act() {
		if (!pending) return;
		if (pending.mode === 'add') onsave(pending.section, pending.text, pending.offset);
		else if (pending.mode === 'remove') onremove(pending.id);
		else return;
		getSelection()?.removeAllRanges();
		pending = null;
	}
</script>

{#if pending}
	<!-- Keeps the selection on a computer: the button never takes the focus from it. -->
	<div
		class="fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4"
	>
		{#if pending.mode === 'tooLong'}
			<p role="status" class="alert alert-warning alert-soft shadow-lg">{t.quoteTooLong}</p>
		{:else}
			<button
				class={['btn shadow-lg', pending.mode === 'add' ? 'btn-primary' : 'btn-soft btn-error']}
				onpointerdown={(event) => event.preventDefault()}
				onclick={act}
			>
				<Icon paths={pending.mode === 'add' ? UI_ICONS.pencil : UI_ICONS.x} class="size-4" />
				{pending.mode === 'add' ? t.highlight : t.unhighlight}
			</button>
		{/if}
	</div>
{/if}
