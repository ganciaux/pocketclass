<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { setSavedNote, unsaveBlock } from '#lib/data/notebook.ts';
	import type { SavedRecord, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { SAVED_NOTE_MAX } from '#lib/notebook/notebook.ts';
	import { resolve } from '$app/paths';

	/**
	 * What can be done with an item of « Mon carnet » (a block or a passage): back to it on the
	 * sheet, the learner's own words, « Retirer » (confirmed).
	 */
	let {
		familyId,
		profileId,
		item
	}: { familyId: string; profileId: string; item: WithId<SavedRecord> } = $props();

	const t = fr.notebook;
	let editing = $state(false);
	let draft = $state('');
	let removing = $state(false);

	/** Back to the item's section on the sheet (pitfalls are at the end of the sheet). */
	const href = $derived(
		`${resolve('/concept/[id]', { id: item.conceptId })}${item.section ? `#section-${item.section}` : ''}`
	);

	function startEditing() {
		draft = item.note;
		editing = true;
	}

	function saveNote() {
		setSavedNote(familyId, profileId, item.id, draft.trim().slice(0, SAVED_NOTE_MAX));
		editing = false;
	}
</script>

{#if editing}
	<label class="fieldset">
		<span class="fieldset-legend">{t.noteLabel}</span>
		<textarea
			class="textarea w-full"
			rows="2"
			maxlength={SAVED_NOTE_MAX}
			placeholder={t.notePlaceholder}
			bind:value={draft}></textarea>
	</label>
	<div class="flex gap-2">
		<button class="btn btn-secondary btn-sm" onclick={saveNote}>{fr.common.save}</button>
		<button class="btn btn-ghost btn-sm" onclick={() => (editing = false)}>
			{fr.common.cancel}
		</button>
	</div>
{/if}

<div class="flex flex-wrap items-center gap-2">
	<a class="btn btn-soft btn-primary btn-sm" {href}>{t.open}</a>
	{#if !editing}
		<button class="btn btn-ghost btn-sm" onclick={startEditing}>
			<Icon paths={UI_ICONS.pencil} class="size-4" />
			{item.note ? t.editNote : t.addNote}
		</button>
	{/if}
	<button class="btn btn-soft btn-error btn-sm ms-auto" onclick={() => (removing = true)}>
		<Icon paths={UI_ICONS.trash} class="size-4" />
		{t.remove}
	</button>
</div>

{#if removing}
	<ConfirmDialog
		title={t.removeConfirm}
		message={t.removeMessage}
		confirmLabel={t.remove}
		danger
		onconfirm={() => unsaveBlock(familyId, profileId, item.id)}
		onclose={() => (removing = false)}
	/>
{/if}
