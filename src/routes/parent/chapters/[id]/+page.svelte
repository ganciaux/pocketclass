<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import ExportButton from '#lib/components/ExportButton.svelte';
	import { exportChapter, exportSheet } from '#lib/data/catalogExport.ts';
	import { exportFileName } from '#lib/import/catalogExport.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import { session } from '#lib/auth.svelte.ts';
	import { activeOnly, groupNames, moveItem, placeItem } from '#lib/binder/binder.ts';
	import ChapterSettings from '#lib/components/ChapterSettings.svelte';
	import ConfirmDelete from '#lib/components/ConfirmDelete.svelte';
	import ConfirmDeleteDialog from '#lib/components/ConfirmDeleteDialog.svelte';
	import ImportPreview from '#lib/components/ImportPreview.svelte';
	import ImportResult from '#lib/components/ImportResult.svelte';
	import JsonPaste from '#lib/components/JsonPaste.svelte';
	import LoadState from '#lib/components/LoadState.svelte';
	import ChapterHeader from '#lib/components/ChapterHeader.svelte';
	import DragHandle from '#lib/components/DragHandle.svelte';
	import OrderActions from '#lib/components/OrderActions.svelte';
	import { sortable } from '#lib/sortable.ts';
	import PromptCopy from '#lib/components/PromptCopy.svelte';
	import ThreadAction from '#lib/components/ThreadAction.svelte';
	import {
		watchChapter,
		watchChaptersOf,
		watchSheetsOf,
		watchSheetsOfSubject,
		watchSubject
	} from '#lib/data/catalog.ts';
	import { deleteChapter, deleteSheet } from '#lib/data/catalogDelete.ts';
	import { saveOrder, setArchived } from '#lib/data/catalogEdit.ts';
	import { importSheets } from '#lib/data/importSheets.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import {
		TRAINING_GRADE,
		type Chapter,
		type ConceptRecord,
		type WithId
	} from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { reorder, row } from '#lib/motion.ts';
	import type { ImportPlan } from '#lib/import/sheetPlan.ts';
	import { sheetPrompt, updatePrompt, type UpdateSource } from '#lib/prompts/sheetPrompt.ts';
	import { renderInline } from '#lib/render/markdown.ts';
	import {
		CHAPTER_FORMAT,
		sheetOrChapterSchema,
		sheetsOf,
		type SheetOrChapterImport
	} from '#lib/schemas/chapter.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';

	const t = fr.manage;
	const ti = fr.import;
	const chapterId = $derived(page.params.id ?? '');
	const chapterLive = live(
		() => session.familyId && chapterId && watchChapter(session.familyId, chapterId, true)
	);
	const sheetsLive = live(
		() => session.familyId && chapterId && watchSheetsOf(session.familyId, chapterId)
	);
	const subjectId = $derived(chapterLive.data?.subjectId);
	const subjectLive = live(
		() => session.familyId && subjectId && watchSubject(session.familyId, subjectId, true)
	);
	const siblingsLive = live(
		() => session.familyId && subjectId && watchChaptersOf(session.familyId, subjectId)
	);
	const subjectSheetsLive = live(
		() => session.familyId && subjectId && watchSheetsOfSubject(session.familyId, subjectId)
	);

	function move(sheets: WithId<ConceptRecord>[], id: string, step: -1 | 1) {
		if (session.familyId) saveOrder(session.familyId, 'concepts', moveItem(sheets, id, step));
	}

	/** Drag and drop: the row at `from` goes to `to`. */
	function place(sheets: WithId<ConceptRecord>[], from: number, to: number) {
		if (session.familyId) {
			saveOrder(session.familyId, 'concepts', placeItem(sheets, sheets[from].id, to));
		}
	}

	/** Sheet whose deletion is being confirmed (modal). */
	let sheetToDelete = $state<WithId<ConceptRecord> | null>(null);

	async function removeChapter(familyId: string, chapter: WithId<Chapter>) {
		await deleteChapter(familyId, chapter.id);
		await goto(resolve('/parent/subjects/[id]', { id: chapter.subjectId }), { replace: true });
	}

	// Sheets with the AI (prompt + JSON): add one, or update the chapter or one of its sheets.
	/** The whole chapter in `target` (a sheet id never holds a « # »); '' = a new sheet. */
	const WHOLE = '#chapter';
	// The sheet page's « Mettre à jour avec l'IA » opens this page with `?update=<sheet id>`.
	let target = $state(page.url.searchParams.get('update') ?? '');
	let request = $state('');
	let json = $state('');
	let result = $state<ImportPlan | null>(null);

	const activeSheets = $derived(activeOnly(sheetsLive.data ?? []));
	/** The sheets the update sends, with their versions: after an import, the new one is read. */
	const updateKey = $derived.by(() => {
		if (!target) return '';
		const sent = target === WHOLE ? activeSheets : activeSheets.filter((s) => s.id === target);
		return sent.length > 0 ? `${target}|${sent.map((s) => `${s.id}@${s.version}`).join(',')}` : '';
	});

	/** The current version sent to the AI (export without pictures nor PDFs). */
	let current = $state<UpdateSource | null>(null);
	let currentFailed = $state(false);
	$effect(() => {
		const key = updateKey;
		const familyId = session.familyId;
		current = null;
		currentFailed = false;
		if (!key || !familyId) return;
		let cancelled = false;
		const sent = untrack(() => target);
		const load =
			sent === WHOLE
				? exportChapter(familyId, chapterId, { files: false })
				: exportSheet(familyId, sent, { files: false });
		load.then(
			(exported) => {
				if (!cancelled) current = exported;
			},
			(error: unknown) => {
				console.error('[update prompt]', error);
				if (!cancelled) currentFailed = true;
			}
		);
		return () => {
			cancelled = true;
		};
	});

	const prompt = $derived.by(() => {
		const chapter = chapterLive.data;
		const subject = subjectLive.data;
		if (!chapter || !subject) return '';
		const ctx = {
			subject: subject.name,
			grade: subject.grade,
			chapter: chapter.title,
			group: chapter.group,
			request,
			existingTitles: activeSheets.map((s) => s.title),
			usedIds: (subjectSheetsLive.data ?? []).map((s) => s.id),
			exampleDomain: subject.exampleDomain
		};
		if (!updateKey) return sheetPrompt(ctx);
		return current ? updatePrompt(ctx, current) : '';
	});

	/** Opened from a sheet (`#ai`): the AI card comes into view once the chapter is shown. */
	function showIfTargeted(node: HTMLElement) {
		if (page.url.hash === '#ai') node.scrollIntoView({ block: 'start' });
	}

	async function runImport(chapter: WithId<Chapter>, file: SheetOrChapterImport) {
		if (!session.familyId) return;
		result = await importSheets(session.familyId, chapter, sheetsOf(file));
		json = '';
		request = '';
	}
</script>

<svelte:head>
	{#if chapterLive.data}<title>{chapterLive.data.title} · {fr.app.name}</title>{/if}
</svelte:head>

<main>
	{#if session.familyId}
		{@const familyId = session.familyId}
		<LoadState
			source={chapterLive}
			notFound={fr.binder.chapterNotFound}
			failed={fr.binder.loadFailed}
		>
			{#snippet children(chapter)}
				<BackLink
					href={resolve('/parent/subjects/[id]', { id: chapter.subjectId })}
					label={subjectLive.data?.name ?? fr.binder.subject}
				/>
				<ChapterHeader
					title={chapter.title}
					group={chapter.group}
					subject={subjectLive.data ?? null}
					subjectHref={resolve('/parent/subjects/[id]', { id: chapter.subjectId })}
				>
					{#snippet action()}
						{@const training = subjectLive.data?.grade === TRAINING_GRADE}
						<a
							class="btn btn-soft btn-primary btn-sm"
							href={resolve('/chapter/[id]', { id: chapter.id })}
							onclick={() => (training ? session.startOwnSpace() : session.stopOwnSpace())}
						>
							<Icon paths={training ? UI_ICONS.book : UI_ICONS.eye} class="size-4" />{training
								? t.follow
								: t.view}
						</a>
					{/snippet}
				</ChapterHeader>
				<!-- Parent tools, under the header (as on the subject page). -->
				<div class="flex flex-wrap items-center gap-2">
					{#if chapter.archived}<span class="badge badge-ghost">{t.hidden}</span>{/if}
					<button
						class="btn btn-ghost btn-sm"
						onclick={() => setArchived(familyId, 'chapters', chapter.id, !chapter.archived)}
					>
						<Icon paths={chapter.archived ? UI_ICONS.eyeOff : UI_ICONS.eye} class="size-4" />
						{chapter.archived ? t.show : t.hide}
					</button>
				</div>

				<section class="card card-border bg-base-100">
					<div class="card-body gap-3">
						<h2 class="card-title">{t.sheets}</h2>
						<LoadState source={sheetsLive} failed={fr.binder.loadFailed}>
							{#snippet children(sheets)}
								<ul
									class="flex flex-col gap-1"
									use:sortable={{
										order: sheets.map((s) => s.id).join(','),
										onsort: (from, to) => place(sheets, from, to)
									}}
								>
									{#each sheets as sheet, i (sheet.id)}
										<li
											data-sort-item
											class={[
												'relative -mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-2',
												sheet.archived ? 'rounded-box border-2 border-transparent' : 'link-row'
											]}
											in:row
											out:row={{ exit: true }}
											animate:reorder
										>
											<DragHandle />
											<span
												class={[
													'flex min-w-0 flex-1 basis-48 flex-col',
													sheet.archived && 'text-base-content/50'
												]}
											>
												{#if sheet.archived}
													<strong>{@html renderInline(sheet.title)}</strong>
												{:else}
													<a
														class="font-bold after:absolute after:inset-0"
														href={resolve('/concept/[id]', { id: sheet.id })}
													>
														{@html renderInline(sheet.title)}
													</a>
												{/if}
												<span class="font-mono text-xs text-base-content/60">
													{sheet.id} · v{sheet.version}
												</span>
											</span>
											{#if sheet.archived}
												<span class="badge badge-ghost badge-sm">{t.hidden}</span>
											{/if}
											<OrderActions
												first={i === 0}
												last={i === sheets.length - 1}
												archived={sheet.archived}
												onmove={(step) => move(sheets, sheet.id, step)}
												onarchive={(archived) =>
													setArchived(familyId, 'concepts', sheet.id, archived)}
												ondelete={() => (sheetToDelete = sheet)}
											/>
										</li>
									{:else}
										<li class="py-2 text-base-content/70">{fr.binder.noSheets}</li>
									{/each}
								</ul>
								{#if sheetToDelete}
									{@const sheet = sheetToDelete}
									<ConfirmDeleteDialog
										title={t.deleteNamed(sheet.title)}
										help={t.deleteSheetHelp}
										action={t.delete}
										onconfirm={() => deleteSheet(familyId, sheet.id)}
										onclose={() => (sheetToDelete = null)}
									/>
								{/if}
							{/snippet}
						</LoadState>
					</div>
				</section>

				<section id="ai" class="card scroll-mt-20 card-border bg-base-100" use:showIfTargeted>
					<div class="card-body gap-3">
						<h2 class="card-title">{ti.aiTitle}</h2>
						{#if activeSheets.length > 0}
							<label class="fieldset">
								<span class="fieldset-legend">{ti.aiTarget}</span>
								<select class="select w-full" bind:value={target}>
									<option value="">{ti.targetNew}</option>
									<option value={WHOLE}>{ti.targetChapter}</option>
									{#each activeSheets as sheet (sheet.id)}
										<option value={sheet.id}>{ti.targetSheet(sheet.title)}</option>
									{/each}
								</select>
							</label>
						{/if}
						<p class="text-sm text-base-content/70">
							{updateKey ? ti.updateHelp : ti.addSheetHelp}
						</p>
						<label class="fieldset">
							<span class="fieldset-legend">{updateKey ? ti.changeRequest : ti.request}</span>
							<input
								class="input w-full"
								bind:value={request}
								placeholder={updateKey ? ti.changePlaceholder : ti.requestPlaceholder}
							/>
						</label>
						{#if prompt}
							<PromptCopy {prompt} />
						{:else if currentFailed}
							<p role="alert" class="alert alert-error alert-soft">{fr.export.failed}</p>
						{:else if updateKey}
							<p class="flex items-center gap-2 text-sm text-base-content/70" role="status">
								<span class="loading loading-spinner loading-sm"></span>{ti.loadingCurrent}
							</p>
						{/if}
						<JsonPaste
							schema={sheetOrChapterSchema}
							bind:value={json}
							placeholder={ti.sheetPlaceholder}
						>
							{#snippet warning(text)}
								{#if subjectLive.data}
									<ThreadAction {familyId} subject={subjectLive.data} warning={text} />
								{/if}
							{/snippet}
							{#snippet children(file)}
								<ImportPreview
									{familyId}
									sheets={sheetsOf(file)}
									chapterId={chapter.id}
									submitLabel={file.format === CHAPTER_FORMAT ? ti.submitSheets : ti.submitSheet}
									onimport={() => runImport(chapter, file)}
								/>
							{/snippet}
						</JsonPaste>
						{#if result}<ImportResult plan={result} />{/if}
					</div>
				</section>

				{#key chapter.id}
					<ChapterSettings {familyId} {chapter} groups={groupNames(siblingsLive.data ?? [])} />
					<ExportButton
						label={fr.export.chapter}
						fileName={exportFileName('chapitre', chapter.title)}
						load={() => exportChapter(familyId, chapter.id)}
					/>
				{/key}
				<ConfirmDelete
					title={t.deleteChapterTitle}
					help={t.deleteChapterHelp(sheetsLive.data?.length ?? 0)}
					action={t.delete}
					onconfirm={() => removeChapter(familyId, chapter)}
				/>
			{/snippet}
		</LoadState>
	{/if}
</main>
