<script lang="ts">
	import SavedActions from '#lib/components/SavedActions.svelte';
	import type { SavedRecord, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';

	/**
	 * A highlighted passage in « Mon carnet », shown open as in a summary sheet: the passage in
	 * highlighter yellow, the learner's own words under it; a tap on it shows what can be done.
	 */
	let {
		familyId,
		profileId,
		item
	}: { familyId: string; profileId: string; item: WithId<SavedRecord> } = $props();

	let open = $state(false);
</script>

<li class="flex flex-col gap-2">
	<button
		class="cursor-pointer rounded-sm text-start leading-relaxed outline-offset-2"
		aria-expanded={open}
		title={fr.notebook.quoteActions}
		onclick={() => (open = !open)}
	>
		<!-- The passage as highlighted on the sheet (plain text: what was selected). -->
		<span
			class={[
				'rounded-sm px-1 box-decoration-clone transition-colors',
				open ? 'bg-primary/70' : 'bg-primary/45 hover:bg-primary/60'
			]}
		>
			{item.text}
		</span>
	</button>
	{#if item.note}
		<!-- The learner's own words: the pupil's blue. -->
		<p class="ps-1 text-sm text-secondary">« {item.note} »</p>
	{/if}
	{#if open}
		<div class="flex flex-col gap-2 ps-1">
			<SavedActions {familyId} {profileId} {item} />
		</div>
	{/if}
</li>
