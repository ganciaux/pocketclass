<script lang="ts">
	import PictureStrip from '#lib/components/PictureStrip.svelte';
	import ResourceList from '#lib/components/ResourceList.svelte';
	import SheetView from '#lib/components/SheetView.svelte';
	import {
		addSectionImage,
		deleteSectionImage,
		MAX_SECTION_IMAGES,
		MAX_SECTIONS_WITH_IMAGES,
		watchSectionImages
	} from '#lib/data/sectionImages.ts';
	import RevisionHourglass from '#lib/components/RevisionHourglass.svelte';
	import ExportButton from '#lib/components/ExportButton.svelte';
	import NextSheetLink from '#lib/components/NextSheetLink.svelte';
	import { exportSheet } from '#lib/data/catalogExport.ts';
	import { exportFileName } from '#lib/import/catalogExport.ts';
	import {
		isAcquired,
		isRead as readOf,
		prerequisiteSheets,
		sheetPosition
	} from '#lib/binder/binder.ts';
	import AcquiredStamp from '#lib/components/AcquiredStamp.svelte';
	import AcquiredStamps from '#lib/components/AcquiredStamps.svelte';
	import BackLink from '#lib/components/BackLink.svelte';
	import FailedStamp from '#lib/components/FailedStamp.svelte';
	import AssessmentSettings from '#lib/components/AssessmentSettings.svelte';
	import { assessmentStatus } from '#lib/practice/assessment.ts';
	import { session } from '#lib/auth.svelte.ts';
	import LoadState from '#lib/components/LoadState.svelte';
	import NoteForm from '#lib/components/NoteForm.svelte';
	import NoteList from '#lib/components/NoteList.svelte';
	import { watchNotes } from '#lib/data/notes.ts';
	import QuoteHighlighter from '#lib/components/QuoteHighlighter.svelte';
	import SaveToggle from '#lib/components/SaveToggle.svelte';
	import { saveBlock, unsaveBlock, watchNotebook } from '#lib/data/notebook.ts';
	import { pictureTarget, quoteTarget, savedId, type SavedTarget } from '#lib/notebook/notebook.ts';
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import { SUBJECT_TEXT } from '#lib/binder/colors.ts';
	import Icon from '#lib/components/Icon.svelte';
	import SubjectBadge from '#lib/components/SubjectBadge.svelte';
	import {
		watchChapter,
		watchConcept,
		watchSheetsOf,
		watchSheetsOfSubject,
		watchSubject
	} from '#lib/data/catalog.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import {
		markOpened,
		setAcquired,
		setConceptRead,
		watchConceptProgress,
		watchProgress
	} from '#lib/data/progress.ts';
	import type { ConceptRecord, SubjectColor, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { renderInline } from '#lib/render/markdown.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	const t = fr.concept;
	const conceptId = $derived(page.params.id ?? '');
	const conceptLive = live(
		() => session.familyId && conceptId && watchConcept(session.familyId, conceptId)
	);

	// Whose progress and notes: a signed-in child, or the parent testing as a child.
	const profileId = $derived(session.ownerId);
	// Pictures of the sections (parent's): one listener for the whole sheet.
	const sectionImagesLive = live(
		() => session.familyId && conceptId && watchSectionImages(session.familyId, conceptId)
	);
	/** The parent edits pictures in the parent view (not while testing as a child). */
	const editsPictures = $derived(session.isAdmin && !session.childView);
	const readLive = live(
		() =>
			session.familyId &&
			profileId &&
			conceptId &&
			watchConceptProgress(session.familyId, profileId, conceptId)
	);
	// An acquired sheet counts as read (no need to mark it by hand).
	const isRead = $derived(readOf(readLive.data ?? undefined));
	// The parent's « Acquise » stamp (a parent testing as a child stamps their own profile).
	const acquired = $derived(isAcquired(readLive.data ?? undefined));
	const practiceBest = $derived(readLive.data?.practiceBest);
	const practiceLast = $derived(readLive.data?.practiceLast);
	const challengeBest = $derived(readLive.data?.challengeBest);
	const assessment = $derived(assessmentStatus(readLive.data));

	// Opening the sheet clears its "new" / "updated" badge (again if it is re-imported while open).
	// The visit is counted once per sheet shown (statistics), not on each catalogue update.
	let counted = '';
	$effect(() => {
		const sheet = conceptLive.data;
		if (!session.familyId || !profileId || !sheet) return;
		const visit = `${profileId}/${sheet.id}`;
		markOpened(session.familyId, profileId, sheet, visit !== counted);
		counted = visit;
	});

	// Opened from « Mon carnet » (`#section-n`): the sheet arrives after the page, so the browser
	// cannot scroll to the section by itself. Once per sheet and anchor.
	let scrolledTo = '';
	$effect(() => {
		const hash = page.url.hash;
		if (!conceptLive.data || !hash.startsWith('#section-')) return;
		const key = `${conceptId}${hash}`;
		if (key === scrolledTo) return;
		scrolledTo = key;
		requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
	});

	// Back link and heading: chapter title, subject name, picture and colour.
	const chapterId = $derived(conceptLive.data?.chapterId);
	const chapterLive = live(
		() => session.familyId && chapterId && watchChapter(session.familyId, chapterId)
	);
	// Place in the chapter (« 3 / 6 ») and the next sheet.
	const chapterSheetsLive = live(
		() => session.familyId && chapterId && watchSheetsOf(session.familyId, chapterId)
	);
	const place = $derived(
		chapterSheetsLive.data ? sheetPosition(chapterSheetsLive.data, conceptId) : null
	);
	const subjectId = $derived(conceptLive.data?.subjectId);
	const subjectLive = live(
		() => session.familyId && subjectId && watchSubject(session.familyId, subjectId)
	);
	const color = $derived<SubjectColor>(subjectLive.data?.color ?? 'amber');

	// « À lire avant »: the sheets this one builds on (the AI's `prerequisites`, in the subject),
	// ticked once read. Opened with `?from=` so that sheet offers the way back here.
	const subjectSheetsLive = live(
		() => session.familyId && subjectId && watchSheetsOfSubject(session.familyId, subjectId)
	);
	const progressLive = live(
		() => session.familyId && profileId && watchProgress(session.familyId, profileId)
	);
	const prerequisites = $derived(
		prerequisiteSheets(conceptLive.data?.prerequisites, conceptId, subjectSheetsLive.data ?? [])
	);
	const readIds = $derived(
		new Set((progressLive.data ?? []).filter((p) => readOf(p)).map((p) => p.id))
	);
	/** The sheet that sent here through « À lire avant » (`?from=`), for « Revenir à … ». */
	const cameFrom = $derived.by(() => {
		const from = page.url.searchParams.get('from');
		if (!from || from === conceptId) return null;
		return (subjectSheetsLive.data ?? []).find((s) => s.id === from && !s.archived) ?? null;
	});

	// The profile's notes, filtered to this sheet (one listener, cached for "My notes" too).
	const notesLive = live(
		() => session.familyId && profileId && watchNotes(session.familyId, profileId)
	);
	const conceptNotes = $derived(
		(notesLive.data ?? []).filter((n) => n.conceptId === conceptId && !n.exerciseId)
	);

	// « Mon carnet »: which blocks of this sheet are already put aside (one listener, shared with
	// the notebook page).
	const notebookLive = live(
		() => session.familyId && profileId && watchNotebook(session.familyId, profileId)
	);
	const savedIds = $derived(new Set((notebookLive.data ?? []).map((item) => item.id)));
	const quotes = $derived(
		(notebookLive.data ?? []).filter(
			(item) => item.kind === 'quote' && item.conceptId === conceptId
		)
	);
	/** « Carnet »: every block shows its bookmark (otherwise only the kept ones, as a mark). */
	let notebookMode = $state(false);
	const isSaved = (target: SavedTarget) => savedIds.has(savedId(conceptId, target));
	let sheetRoot = $state<HTMLElement>();

	function toggleSaved(concept: WithId<ConceptRecord>, target: SavedTarget) {
		if (!session.familyId || !profileId) return;
		const id = savedId(concept.id, target);
		if (savedIds.has(id)) unsaveBlock(session.familyId, profileId, id);
		else saveBlock(session.familyId, profileId, concept, target);
	}

	function markRead(concept: WithId<ConceptRecord>, read: boolean) {
		if (session.familyId && profileId) setConceptRead(session.familyId, profileId, concept, read);
	}

	function stampTest(concept: WithId<ConceptRecord>) {
		if (session.familyId && profileId) setAcquired(session.familyId, profileId, concept, !acquired);
	}
</script>

<svelte:head>
	{#if conceptLive.data}<title>{conceptLive.data.title} · {fr.app.name}</title>{/if}
</svelte:head>

<main>
	<LoadState source={conceptLive} notFound={t.notFound} failed={t.loadFailed}>
		{#snippet children(concept)}
			<div class="flex items-center justify-between gap-3">
				<BackLink
					href={resolve('/chapter/[id]', { id: concept.chapterId })}
					label={chapterLive.data?.title ?? fr.binder.chapter}
				/>
				{#if place}
					<!-- Where this sheet stands in its chapter, as a ring in the subject's ink. -->
					<div
						class={[
							'radial-progress shrink-0 bg-base-100 text-xs font-bold shadow-[inset_0_0_0_4px_var(--color-base-300)]',
							SUBJECT_TEXT[color]
						]}
						style:--value={(place.position / place.total) * 100}
						style:--size="2.75rem"
						style:--thickness="4px"
						role="img"
						aria-label={t.position(place.position, place.total)}
						title={t.position(place.position, place.total)}
					>
						<span class="text-base-content">{place.position}/{place.total}</span>
					</div>
				{/if}
			</div>
			{#if cameFrom}
				<!-- Back to the sheet that sent here (« À lire avant »), besides the chapter. -->
				<a
					class="btn btn-soft btn-primary btn-sm self-start"
					href={resolve('/concept/[id]', { id: cameFrom.id })}
				>
					<Icon paths={UI_ICONS.chevronLeft} class="size-4" />
					{t.backTo(cameFrom.title)}
				</a>
			{/if}
			<header class="flex flex-col gap-1">
				{#if subjectLive.data}
					<span class="flex min-w-0 items-center gap-2 text-sm font-bold text-base-content/60">
						<a
							class="link-icon"
							href={resolve('/subject/[id]', { id: subjectLive.data.id })}
							title={subjectLive.data.name}
							aria-label={subjectLive.data.name}
						>
							<SubjectBadge subject={subjectLive.data} size={1.75} />
						</a>
						<span class="truncate">
							{subjectLive.data.name}
							{#if chapterLive.data}<span aria-hidden="true">·</span> {chapterLive.data.title}{/if}
						</span>
					</span>
				{/if}
				<h1>{@html renderInline(concept.title)}</h1>
				{#if concept.tags?.length}
					<!-- Keywords; in child view each one searches « Mes fiches vues ». -->
					<ul class="flex flex-wrap gap-1.5" aria-label={t.tags}>
						{#each concept.tags as tag (tag)}
							<li>
								{#if session.childView}
									<a
										class="badge badge-outline hover:badge-primary"
										href="{resolve('/me/sheets')}?q={encodeURIComponent(tag)}"
										title={t.searchTag(tag)}
									>
										{tag}
									</a>
								{:else}
									<span class="badge badge-outline">{tag}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if prerequisites.length > 0}
					<nav
						class="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-1 text-sm"
						aria-label={t.prerequisites}
					>
						<span class="font-bold text-base-content/60">{t.prerequisites} :</span>
						{#each prerequisites as sheet (sheet.id)}
							<a
								class="link-text inline-flex items-center gap-1"
								href="{resolve('/concept/[id]', { id: sheet.id })}?from={encodeURIComponent(
									conceptId
								)}"
							>
								{#if readIds.has(sheet.id)}
									<Icon paths={UI_ICONS.check} class="size-4 text-success" />
								{/if}
								{@html renderInline(sheet.title)}
								{#if readIds.has(sheet.id)}<span class="sr-only">{t.prerequisiteRead}</span>{/if}
							</a>
						{/each}
					</nav>
				{/if}
				{#if profileId && (acquired || assessment.failed || session.childView?.testing)}
					<div class="flex flex-wrap items-center gap-3 pt-1">
						{#if acquired}<AcquiredStamp />{/if}
						{#if assessment.failed}<FailedStamp />{/if}
						{#if session.childView?.testing}
							<button class="btn btn-ghost btn-xs" onclick={() => stampTest(concept)}>
								{acquired ? fr.stamp.testClear : fr.stamp.testSet}
							</button>
						{/if}
					</div>
				{/if}
			</header>

			<!-- « Mon carnet »: in « Carnet » mode, the bookmark of each block (filled when kept);
			     otherwise only a small mark on the blocks already kept (not a button: a stray tap
			     never removes one). -->
			{#snippet bookmark(target: SavedTarget, block: string)}
				{#if notebookMode}
					<SaveToggle
						saved={isSaved(target)}
						{block}
						ontoggle={() => toggleSaved(concept, target)}
					/>
				{:else if isSaved(target)}
					<span
						class="grid size-8 shrink-0 place-items-center text-primary"
						title={fr.notebook.inNotebook(block)}
					>
						<Icon paths={UI_ICONS.bookmark} class="size-4 fill-current" />
						<span class="sr-only">{fr.notebook.inNotebook(block)}</span>
					</span>
				{/if}
			{/snippet}
			{#snippet notebookTool()}
				{@const label = notebookMode ? fr.notebook.modeOff : fr.notebook.modeOn}
				<button
					class={['btn btn-sm shrink-0', notebookMode ? 'btn-soft btn-primary' : 'btn-ghost']}
					aria-pressed={notebookMode}
					aria-label={label}
					title={label}
					onclick={() => (notebookMode = !notebookMode)}
				>
					<Icon paths={UI_ICONS.bookmark} class="size-4" />{fr.notebook.mode}
				</button>
			{/snippet}
			{#snippet notebookNote()}
				{#if notebookMode}
					<p role="status" class="text-sm text-base-content/70">{fr.notebook.modeNote}</p>
				{/if}
			{/snippet}
			<div class="contents" bind:this={sheetRoot}>
				<SheetView
					keyPoints={concept.keyPoints}
					sheet={concept.sheet}
					figures={concept.figures}
					{color}
					saveAction={profileId ? bookmark : undefined}
					saveShows={(target) => notebookMode || isSaved(target)}
					tools={profileId ? notebookTool : undefined}
					toolsNote={profileId ? notebookNote : undefined}
				>
					{#snippet sectionEnd(section)}
						{@const images = (sectionImagesLive.data ?? [])
							.filter((image) => image.section === section)
							.sort((a, b) => a.order - b.order)}
						{@const canEdit = editsPictures && section <= MAX_SECTIONS_WITH_IMAGES}
						{#snippet pictureBookmark(image: { id: string }, n: number)}
							{@render bookmark(pictureTarget(section, image.id), fr.notebook.picture(section, n))}
						{/snippet}
						{#if session.familyId && (images.length > 0 || canEdit)}
							{@const familyId = session.familyId}
							<PictureStrip
								{images}
								max={MAX_SECTION_IMAGES}
								{canEdit}
								addLabel={t.addSectionImage}
								alt={(n) => t.sectionImageAlt(section, n)}
								deleteTitle={fr.mindMap.deleteImage}
								onadd={(dataUrl) =>
									addSectionImage(
										familyId,
										concept.id,
										section,
										images.map((i) => i.id),
										dataUrl
									)}
								ondelete={(id) => deleteSectionImage(familyId, concept.id, id)}
								imageAction={profileId ? pictureBookmark : undefined}
							/>
						{/if}
					{/snippet}
				</SheetView>
			</div>
			{#if profileId && session.familyId}
				{@const familyId = session.familyId}
				<QuoteHighlighter
					root={sheetRoot}
					{quotes}
					onsave={(section, text, offset) =>
						saveBlock(familyId, profileId, concept, quoteTarget(section, offset), text)}
					onremove={(id) => unsaveBlock(familyId, profileId, id)}
				/>
			{/if}

			{#if session.familyId}
				<ResourceList
					familyId={session.familyId}
					conceptId={concept.id}
					resources={concept.resources}
					canEdit={editsPictures}
				/>
			{/if}

			<!-- The end of the sheet: « J'ai lu cette fiche », and on to the next one of the chapter. -->
			{#if profileId || place?.next}
				<div class="flex flex-col items-center gap-2">
					{#if profileId && isRead}
						<p role="status" class="alert alert-success alert-soft w-full justify-center">
							<Icon paths={UI_ICONS.check} />
							<strong>{t.isRead}</strong>
						</p>
					{/if}
					<div class="flex flex-wrap items-center justify-center gap-2">
						{#if profileId && !isRead}
							<button class="btn btn-primary" onclick={() => markRead(concept, true)}>
								<Icon paths={UI_ICONS.check} />
								{t.markRead}
							</button>
						{:else if profileId && !acquired}
							<button class="btn btn-ghost btn-sm" onclick={() => markRead(concept, false)}>
								{t.markUnread}
							</button>
						{/if}
						{#if session.familyId}
							<NextSheetLink
								familyId={session.familyId}
								chapterId={concept.chapterId}
								sheetId={concept.id}
							/>
						{/if}
					</div>
				</div>
			{/if}

			{#if profileId && session.familyId}
				<section class="card card-border bg-base-100">
					<div class="card-body gap-3">
						<h2 class="card-title">{fr.notes.formTitle}</h2>
						<NoteForm
							familyId={session.familyId}
							{profileId}
							target={{
								conceptId: concept.id,
								chapterId: concept.chapterId,
								subjectId: concept.subjectId
							}}
						/>
						{#if conceptNotes.length > 0}
							<NoteList familyId={session.familyId} {profileId} notes={conceptNotes} mode="child" />
						{/if}
					</div>
				</section>
			{/if}

			<!-- Parent: stamp the sheet « Acquise » for each child, after checking with them. -->
			{#if session.isAdmin && !session.childView && session.familyId}
				<AcquiredStamps familyId={session.familyId} sheet={concept} />
				<AssessmentSettings familyId={session.familyId} sheet={concept} />
				{@const familyId = session.familyId}
				<div class="flex flex-wrap gap-2">
					{#if concept.chapterId}
						<a
							class="btn btn-ghost btn-sm"
							href={`${resolve('/parent/chapters/[id]', { id: concept.chapterId })}?update=${encodeURIComponent(concept.id)}#ai`}
						>
							<Icon paths={UI_ICONS.pencil} class="size-4" />{fr.import.updateWithAi}
						</a>
					{/if}
					<ExportButton
						label={fr.export.sheet}
						fileName={exportFileName('fiche', concept.title)}
						load={() => exportSheet(familyId, concept.id)}
					/>
				</div>
			{/if}

			<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				<a
					class="btn btn-soft btn-primary h-auto min-h-12 flex-col gap-0 py-1"
					href={resolve('/concept/[id]/map', { id: concept.id })}
				>
					<span class="flex items-center gap-1.5">
						<Icon paths={UI_ICONS.map} class="size-4" />{fr.mindMap.open}
					</span>
				</a>
				<a
					class="btn btn-soft btn-primary h-auto min-h-12 flex-col gap-0 py-1"
					href={resolve('/concept/[id]/cards', { id: concept.id })}
				>
					<span class="flex items-center gap-1.5">
						<Icon paths={UI_ICONS.cards} class="size-4" />{fr.cards.open}
					</span>
				</a>
				<a
					class="btn btn-soft btn-primary h-auto min-h-12 flex-col gap-0 py-1"
					href={resolve('/concept/[id]/practice', { id: concept.id })}
				>
					<span class="flex items-center gap-1.5">
						<Icon paths={UI_ICONS.play} class="size-4" />{t.practice}
					</span>
					{#if practiceBest && practiceLast}
						<small class="font-normal opacity-80">
							{fr.practice.last(fr.practice.score(practiceLast.correct, practiceLast.total))} ·
							{fr.practice.best(fr.practice.score(practiceBest.correct, practiceBest.total))}
						</small>
					{/if}
				</a>
				<a
					class="btn btn-soft btn-primary h-auto min-h-12 flex-col gap-0 py-1"
					href={resolve('/concept/[id]/challenge', { id: concept.id })}
				>
					<span>{fr.challenge.title}</span>
					{#if challengeBest !== undefined}
						<small class="font-normal opacity-80">
							{fr.practice.challengeRecord(challengeBest)}
						</small>
					{/if}
				</a>
				<a
					class="btn btn-primary col-span-2 h-auto min-h-12 flex-col gap-0 py-1 sm:col-span-4"
					href={resolve('/concept/[id]/assessment', { id: concept.id })}
				>
					<span class="flex items-center gap-1.5">
						<Icon paths={UI_ICONS.clipboard} class="size-4" />{t.assessment}
					</span>
					{#if assessment.locked}
						<small class="font-normal opacity-80">{fr.assessment.sheetLocked}</small>
					{:else if assessment.best}
						<small class="font-normal opacity-80">
							{fr.assessment.sheetBest(assessment.best.correct, assessment.best.total)}
						</small>
					{/if}
				</a>
			</div>
			{#if profileId}
				<!-- Acquired sheet: a series at 70 % earns revision points, then the hourglass. -->
				<RevisionHourglass progress={readLive.data} keyPointCount={concept.keyPoints.length} />
			{/if}
		{/snippet}
	</LoadState>
</main>
