<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import { sheetPosition } from '#lib/binder/binder.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { watchSheetsOf } from '#lib/data/catalog.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { renderInline } from '#lib/render/markdown.ts';
	import { resolve } from '$app/paths';

	/**
	 * « Fiche suivante »: the next sheet of the chapter (with its title), on the sheet page and at
	 * the end of a series, a challenge or an assessment. Nothing after the last sheet.
	 */
	let {
		familyId,
		chapterId,
		sheetId
	}: { familyId: string; chapterId: string | null | undefined; sheetId: string } = $props();

	const sheetsLive = live(() => chapterId && watchSheetsOf(familyId, chapterId));
	const next = $derived(sheetsLive.data ? sheetPosition(sheetsLive.data, sheetId)?.next : null);
</script>

{#if next}
	<a
		class="btn btn-soft btn-primary h-auto min-h-12 flex-col gap-0 py-1"
		href={resolve('/concept/[id]', { id: next.id })}
	>
		<span class="flex items-center gap-1.5">
			{fr.concept.nextSheet}<Icon paths={UI_ICONS.chevronRight} class="size-4" />
		</span>
		<small class="max-w-56 truncate font-normal opacity-80">{@html renderInline(next.title)}</small>
	</a>
{/if}
