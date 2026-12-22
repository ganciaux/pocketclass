<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/data/live.svelte.ts';
	import { setSavedNote, unsaveBlock, watchSavedPicture } from '#lib/data/notebook.ts';
	import type { SavedRecord, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { SAVED_NOTE_MAX } from '#lib/notebook/notebook.ts';
	import { renderInline, renderMarkdown } from '#lib/render/markdown.ts';
	import { resolve } from '$app/paths';

	/**
	 * One block of « Mon carnet », folded: what it is, then its copy (a picture is read from the
	 * sheet, only once unfolded), the learner's own words, the way back to the sheet, « Retirer ».
	 */
	let {
		familyId,
		profileId,
		item
	}: { familyId: string; profileId: string; item: WithId<SavedRecord> } = $props();

	const t = fr.notebook;
	let open = $state(false);
	let editing = $state(false);
	let draft = $state('');
	let removing = $state(false);

	const label = $derived.by(() => {
		switch (item.kind) {
			case 'section':
				return t.section(item.section ?? 0);
			case 'example':
				return t.example(item.section ?? 0, item.index ?? 0);
			case 'pitfall':
				return t.pitfall(item.index ?? 0);
			case 'picture':
				return t.pictureOf(item.section ?? 0);
			case 'quote':
				return t.quoteOf(item.section ?? 0);
		}
	});
	/** Back to the block's section on the sheet (pitfalls are at the end of the sheet). */
	const href = $derived(
		`${resolve('/concept/[id]', { id: item.conceptId })}${item.section ? `#section-${item.section}` : ''}`
	);

	const pictureLive = live(
		() =>
			open &&
			item.kind === 'picture' &&
			item.imageId &&
			watchSavedPicture(familyId, item.conceptId, item.imageId)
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

<li class="rounded-box border border-base-300 bg-base-100">
	<details class="collapse-arrow collapse" bind:open>
		<summary class="collapse-title flex flex-col gap-0.5 py-3">
			<span class="flex items-center gap-1.5 text-sm font-bold text-base-content/60">
				<Icon paths={UI_ICONS.bookmark} class="size-4 fill-current text-primary" />
				{label}
			</span>
			{#if item.kind === 'pitfall'}
				<span>{@html renderInline(item.text)}</span>
			{:else if item.kind === 'quote'}
				<!-- The passage as highlighted on the sheet (plain text: what was selected). -->
				<span class="self-start rounded-sm bg-primary/45 px-1 box-decoration-clone">
					{item.text}
				</span>
			{:else if item.title}
				<span class="font-bold">{@html renderInline(item.title)}</span>
			{/if}
			{#if item.note && !editing}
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
			{:else if item.kind === 'quote'}
				<p class="text-sm text-base-content/60">{@html renderInline(item.title)}</p>
			{:else if item.kind !== 'pitfall'}
				<div class="prose">{@html renderMarkdown(item.text)}</div>
			{/if}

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
		</div>
	</details>
</li>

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
