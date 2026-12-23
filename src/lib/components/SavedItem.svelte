<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import SavedActions from '#lib/components/SavedActions.svelte';
	import { live } from '#lib/data/live.svelte.ts';
	import { watchSavedPicture } from '#lib/data/notebook.ts';
	import type { SavedRecord, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { renderInline, renderMarkdown } from '#lib/render/markdown.ts';

	/**
	 * A whole block of « Mon carnet », folded, under its part's title: what it is (« Toute la
	 * partie », « Exemple 2 », a pitfall's text), then its copy (a picture is read from the sheet,
	 * only once unfolded), the learner's own words and the actions.
	 */
	let {
		familyId,
		profileId,
		item
	}: { familyId: string; profileId: string; item: WithId<SavedRecord> } = $props();

	const t = fr.notebook;
	let open = $state(false);

	const label = $derived.by(() => {
		switch (item.kind) {
			case 'example':
				return t.exampleShort(item.index ?? 0);
			case 'pitfall':
				return t.pitfall(item.index ?? 0);
			case 'picture':
				return t.pictureShort;
			default:
				return t.wholeSection;
		}
	});

	const pictureLive = live(
		() =>
			open &&
			item.kind === 'picture' &&
			item.imageId &&
			watchSavedPicture(familyId, item.conceptId, item.imageId)
	);
</script>

<li class="rounded-box border border-base-300 bg-base-100">
	<details class="collapse-arrow collapse" bind:open>
		<summary class="collapse-title flex flex-col gap-0.5 py-3">
			<span class="flex items-center gap-1.5 text-sm font-bold text-base-content/60">
				<Icon paths={UI_ICONS.bookmark} class="size-4 fill-current text-primary" />
				{label}
			</span>
			{#if item.kind === 'pitfall'}
				<span>{@html renderInline(item.text)}</span>
			{/if}
			{#if item.note}
				<!-- The learner's own words: the pupil's blue. -->
				<span class="text-secondary">« {item.note} »</span>
			{/if}
		</summary>
		<div class="collapse-content flex flex-col gap-3">
			{#if item.kind === 'picture'}
				{#if pictureLive.data}
					<img
						src={pictureLive.data.dataUrl}
						alt={label}
						class="w-full rounded-box border border-base-300"
					/>
				{:else if pictureLive.status === 'missing'}
					<p class="text-base-content/70">{t.pictureGone}</p>
				{/if}
			{:else if item.kind !== 'pitfall'}
				<div class="prose">{@html renderMarkdown(item.text)}</div>
			{/if}
			<SavedActions {familyId} {profileId} {item} />
		</div>
	</details>
</li>
