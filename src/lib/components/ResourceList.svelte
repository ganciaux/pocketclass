<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { live } from '#lib/data/live.svelte.ts';
	import {
		addResourceFile,
		deleteResourceFile,
		MAX_RESOURCE_FILES,
		watchResourceFiles
	} from '#lib/data/resourceFiles.ts';
	import type { ConceptRecord } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { PdfRefusedError, pdfBlobUrl, pdfFileToDataUrl } from '#lib/profile/pdf.ts';

	/**
	 * « Pour aller plus loin »: the links written by the AI (https, new tab) and the small PDFs the
	 * parent (`canEdit`) attaches, readable offline. Nothing shown when empty and not editable.
	 */
	let {
		familyId,
		conceptId,
		resources,
		canEdit
	}: {
		familyId: string;
		conceptId: string;
		resources: ConceptRecord['resources'];
		canEdit: boolean;
	} = $props();

	const t = fr.resources;
	const filesLive = live(() => watchResourceFiles(familyId, conceptId));
	const files = $derived([...(filesLive.data ?? [])].sort((a, b) => a.order - b.order));
	const links = $derived(resources ?? []);

	// One temporary blob: URL per PDF so the row is a real link (a new tab opened from a click).
	let blobUrls = $state<Record<string, string>>({});
	$effect(() => {
		const made: Record<string, string> = {};
		for (const file of files) {
			try {
				made[file.id] = pdfBlobUrl(file.dataUrl);
			} catch (error) {
				console.error('[resource file]', error);
			}
		}
		blobUrls = made;
		return () => Object.values(made).forEach((url) => URL.revokeObjectURL(url));
	});

	let busy = $state(false);
	let error = $state<string | null>(null);
	let deletingId = $state<string | null>(null);

	async function pick(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		busy = true;
		error = null;
		try {
			const dataUrl = await pdfFileToDataUrl(file);
			addResourceFile(
				familyId,
				conceptId,
				files.map((f) => f.id),
				{ name: file.name, dataUrl }
			);
		} catch (failure) {
			console.error('[resource file]', failure);
			error =
				failure instanceof PdfRefusedError
					? failure.problem === 'tooLarge'
						? t.tooLarge
						: t.notPdf
					: t.failed;
		} finally {
			busy = false;
		}
	}
</script>

{#if links.length > 0 || files.length > 0 || canEdit}
	<section class="card card-border bg-base-100">
		<div class="card-body gap-3">
			<h2 class="card-title">{t.title}</h2>
			{#if links.length > 0 || files.length > 0}
				<ul class="flex flex-col gap-2">
					{#each links as link (link.url)}
						<li>
							<a
								class="btn btn-soft btn-primary h-auto min-h-11 w-full justify-start py-2 text-start"
								href={link.url}
								target="_blank"
								rel="noopener noreferrer"
								title={t.opensNewTab}
							>
								<span class="min-w-0 flex-1 break-words">{link.title}</span>
								<Icon paths={UI_ICONS.chevronRight} class="size-4 shrink-0" />
							</a>
						</li>
					{/each}
					{#each files as file (file.id)}
						<li class="flex items-center gap-2">
							{#if blobUrls[file.id]}
								<a
									class="btn btn-soft btn-primary h-auto min-h-11 flex-1 justify-start py-2 text-start"
									href={blobUrls[file.id]}
									target="_blank"
									rel="noopener"
									title={t.opensNewTab}
								>
									<Icon paths={UI_ICONS.download} class="size-4 shrink-0" />
									<span class="min-w-0 flex-1 break-words">{file.name}</span>
								</a>
							{:else}
								<span class="flex-1 break-words">{file.name}</span>
							{/if}
							{#if canEdit}
								<button
									class="btn btn-soft btn-error btn-sm"
									onclick={() => (deletingId = file.id)}
									aria-label={fr.common.delete}
									title={fr.common.delete}
								>
									<Icon paths={UI_ICONS.trash} class="size-4" />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if canEdit && files.length < MAX_RESOURCE_FILES}
				<label
					class={[
						'btn btn-ghost btn-sm self-start focus-within:outline-2 focus-within:outline-offset-2',
						busy && 'btn-disabled'
					]}
				>
					{#if busy}<span class="loading loading-spinner loading-sm"></span>
					{:else}<Icon paths={UI_ICONS.upload} class="size-4" />{/if}
					{t.addFile}
					<input
						class="sr-only"
						type="file"
						accept="application/pdf,.pdf"
						onchange={pick}
						disabled={busy}
					/>
				</label>
			{/if}
			{#if canEdit}
				<p class="text-sm text-base-content/60">{t.fileHelp(MAX_RESOURCE_FILES)}</p>
			{/if}
			{#if error}<p role="alert" class="alert alert-error alert-soft">{error}</p>{/if}
		</div>
	</section>
{/if}

{#if deletingId}
	{@const fileId = deletingId}
	<ConfirmDialog
		title={t.deleteFile}
		confirmLabel={fr.common.delete}
		danger
		onconfirm={() => deleteResourceFile(familyId, conceptId, fileId)}
		onclose={() => (deletingId = null)}
	/>
{/if}
