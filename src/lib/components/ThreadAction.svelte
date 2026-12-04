<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { updateSubject } from '#lib/data/catalogEdit.ts';
	import type { Subject, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { threadUpdate } from '#lib/prompts/thread.ts';

	/**
	 * Under an AI warning about the subject's « fil rouge » (« Fil rouge : … », « Nouveaux objets du
	 * fil rouge : … »): saves it on the subject in one tap. Nothing for any other warning. The
	 * subject is live, so once saved the button turns into « Dans le fil rouge ».
	 */
	let {
		familyId,
		subject,
		warning
	}: { familyId: string; subject: WithId<Subject>; warning: string } = $props();

	const t = fr.import;
	const update = $derived(threadUpdate(warning, subject.exampleDomain));

	function save() {
		if (update?.status !== 'ready') return;
		updateSubject(familyId, subject.id, { exampleDomain: update.domain });
	}
</script>

{#if update?.status === 'ready'}
	<button class="btn btn-ghost btn-xs mt-1 h-auto min-h-6 py-1 text-left" onclick={save}>
		<Icon paths={UI_ICONS.check} class="size-4 shrink-0" />
		{update.kind === 'add' ? t.threadAdd(update.added.join(', ')) : t.threadSet}
	</button>
{:else if update?.status === 'done'}
	<span class="mt-1 flex items-center gap-1 text-sm text-success">
		<Icon paths={UI_ICONS.check} class="size-4" />{t.threadDone}
	</span>
{:else if update?.status === 'tooLong'}
	<span class="mt-1 block text-sm">{t.threadTooLong}</span>
{/if}
