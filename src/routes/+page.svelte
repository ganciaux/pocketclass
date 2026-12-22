<script lang="ts">
	import { session } from '#lib/auth.svelte.ts';
	import { UI_ICONS, type IconPath } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import InviteBanner from '#lib/components/InviteBanner.svelte';
	import PointsStar from '#lib/components/PointsStar.svelte';
	import SubjectCards from '#lib/components/SubjectCards.svelte';
	import { watchBinder } from '#lib/data/catalog.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import { ticking } from '#lib/clock.svelte.ts';
	import { binderRevisions, revisionPoints } from '#lib/practice/revision.ts';
	import TodayCard from '#lib/components/TodayCard.svelte';
	import {
		activeOnly,
		nextUnread,
		progressById,
		reachableSheets,
		visibleSubjects
	} from '#lib/binder/binder.ts';
	import { streak } from '#lib/stats/streak.ts';
	import { watchReview } from '#lib/data/mistakes.ts';
	import { dueMistakes, mistakes, reviewable } from '#lib/practice/mistakes.ts';
	import { watchNotes } from '#lib/data/notes.ts';
	import { openCount, unresolvedCount } from '#lib/notes/notes.ts';
	import { watchChildProfiles } from '#lib/data/family.ts';
	import { combine } from '#lib/data/sources.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { displayName } from '#lib/profile/display.ts';
	import { resolve } from '$app/paths';

	// Parents see every subject of the family; children (or a parent testing as a child) see
	// their binder with their progress.
	const ownerId = $derived(session.ownerId);
	const notesLive = live(
		() => session.familyId && ownerId && watchNotes(session.familyId, ownerId)
	);
	// Sheets ready to revise (count on « Mes révisions »).
	const binderLive = live(
		() => session.childView && session.familyId && watchBinder(session.familyId, ownerId)
	);
	const reviewLive = live(
		() => session.childView && session.familyId && ownerId && watchReview(session.familyId, ownerId)
	);
	const clock = ticking();
	// Questions to review today (count on « Mes erreurs à revoir »).
	const dueCount = $derived.by(() => {
		const review = reviewLive.data;
		if (!review) return 0;
		const open = reviewable(mistakes(review.attempts, clock.now), review.exercises);
		return dueMistakes(open, clock.now).due.length;
	});
	const ready = $derived(
		binderLive.data && session.childView
			? binderRevisions(binderLive.data, session.childView, clock.now).filter(
					(e) => e.status.kind === 'ready'
				)
			: []
	);
	const readyRevisions = $derived(ready.length);

	/** « Aujourd'hui »: the days in a row with a finished run, and the next sheet to read. */
	const today = $derived.by(() => {
		const binder = binderLive.data;
		const review = reviewLive.data;
		const view = session.childView;
		if (!binder || !review || !view) return null;
		const now = clock.now;
		const progress = progressById(binder.progress);
		const sheets = reachableSheets(binder.sheets, binder.chapters);
		const chapters = activeOnly(binder.chapters);
		let nextSheet = null;
		for (const subject of visibleSubjects(binder.subjects, view)) {
			nextSheet = nextUnread(
				chapters.filter((c) => c.subjectId === subject.id),
				sheets.filter((s) => s.subjectId === subject.id),
				progress
			);
			if (nextSheet) break;
		}
		const first = ready[0]?.sheet;
		return {
			streak: streak(
				review.attempts.map((a) => a.createdAt?.toMillis() ?? now),
				now
			),
			revision: first
				? { id: first.id, title: first.title, points: revisionPoints(first.keyPoints.length) }
				: null,
			nextSheet
		};
	});

	/** The other parent pages, beside « Classeurs » (each with its icon). */
	// Parent: the children's notes still to handle, on the « Remarques » button.
	const childrenLive = live(
		() =>
			session.isAdmin &&
			!session.childView &&
			session.familyId &&
			watchChildProfiles(session.familyId)
	);
	const childIds = $derived((childrenLive.data ?? []).map((c) => c.id).join(','));
	const childNotesLive = live(() => {
		const familyId = session.familyId;
		if (!familyId || !childIds) return null;
		const ids = childIds.split(',');
		return combine(Object.fromEntries(ids.map((id) => [id, watchNotes(familyId, id)])));
	});
	const toHandle = $derived(unresolvedCount(Object.values(childNotesLive.data ?? {}).flat()));

	const parentLinks = $derived([
		{ href: resolve('/parent/profiles'), icon: UI_ICONS.users, label: fr.home.manageProfiles },
		{
			href: resolve('/parent/notes'),
			icon: UI_ICONS.message,
			label: fr.home.childrenNotes,
			badge: toHandle.open
				? { text: fr.home.notesOpen(toHandle.open), tone: 'badge-warning' }
				: toHandle.seen
					? { text: fr.home.notesSeen(toHandle.seen), tone: 'badge-ghost' }
					: null
		},
		{ href: resolve('/parent/stats'), icon: UI_ICONS.chart, label: fr.home.stats }
	]);
</script>

<svelte:head><title>{fr.app.name}</title></svelte:head>

<main class="doodles">
	<div class="flex items-center justify-between gap-3">
		<h1 class="font-display font-normal">
			{fr.auth.hello(
				session.childView?.name ?? (session.profile ? displayName(session.profile) : '')
			)}
		</h1>
		{#if session.childView && session.profile}
			<!-- Points earned (the owner's profile, also in test mode): a big star sticker. -->
			<PointsStar points={session.profile.points ?? 0} size="lg" class="-rotate-6" />
		{/if}
	</div>
	{#if session.childView && session.profile}
		{#if today}
			<TodayCard
				streak={today.streak}
				dueMistakes={dueCount}
				revision={today.revision}
				nextSheet={today.nextSheet}
			/>
		{/if}
	{/if}

	{#if session.isAdmin && !session.childView}
		<InviteBanner />
		<section class="card bg-neutral text-neutral-content">
			<div class="card-body gap-3">
				<h2 class="card-title font-display font-normal">{fr.home.parentSection}</h2>
				<div class="flex flex-wrap gap-2">
					<a class="btn btn-primary" href={resolve('/parent/subjects')}>
						<Icon paths={UI_ICONS.binders} class="size-5" />
						{fr.home.manageBinder}
					</a>
					<button
						class="btn btn-outline border-neutral-content/40 text-neutral-content"
						onclick={() => session.startOwnSpace()}
					>
						<Icon paths={UI_ICONS.book} class="size-5" />
						{fr.ownSpace.open}
					</button>
					<!-- Outline buttons take the page text colour: set the strip's own (readable on slate). -->
					{#each parentLinks as link (link.href)}
						<a
							class="btn btn-outline border-neutral-content/40 text-neutral-content"
							href={link.href}
						>
							<Icon paths={link.icon} class="size-5" />
							{link.label}
							{#if 'badge' in link && link.badge}
								<span class={['badge badge-sm', link.badge.tone]}>{link.badge.text}</span>
							{/if}
						</a>
					{/each}
				</div>
			</div>
		</section>
	{/if}

	{#if session.familyId && session.profile}
		<section class="flex flex-col gap-2">
			<h2 class="font-display font-normal">
				{session.childView ? fr.home.myBinder : fr.home.familyBinder}
			</h2>
			<SubjectCards familyId={session.familyId} view={session.childView} {ownerId} />
		</section>
	{/if}

	{#if session.childView}
		{@const open = openCount(notesLive.data ?? [])}
		<div class="grid gap-3 sm:grid-cols-2">
			{@render homeLink(
				resolve('/me/revisions'),
				UI_ICONS.hourglass,
				fr.revision.title,
				fr.revision.hint,
				readyRevisions > 0 ? fr.revision.readyCount(readyRevisions) : null
			)}
			{@render homeLink(
				resolve('/me/mistakes'),
				UI_ICONS.refresh,
				fr.mistakes.title,
				fr.mistakes.hint,
				dueCount > 0 ? fr.mistakes.dueCount(dueCount) : null
			)}
			{@render homeLink(
				resolve('/me/activity'),
				UI_ICONS.chart,
				fr.activity.title,
				fr.activity.hint
			)}
			{@render homeLink(resolve('/me/sheets'), UI_ICONS.book, fr.home.seenTitle, fr.home.seenHint)}
			{@render homeLink(
				resolve('/me/notebook'),
				UI_ICONS.bookmark,
				fr.notebook.title,
				fr.notebook.hint
			)}
			{@render homeLink(
				resolve('/me/notes'),
				UI_ICONS.message,
				fr.home.notesTitle,
				fr.home.notesHint,
				open > 0 ? fr.home.notesOpen(open) : null
			)}
		</div>
	{/if}

	<!-- A big tappable row: icon, title, one line of help, optional count, chevron. -->
	{#snippet homeLink(
		href: string,
		icon: IconPath[],
		title: string,
		hint: string,
		badge: string | null = null
	)}
		<a class="link-card card card-border bg-base-100" {href}>
			<div class="card-body flex-row items-center gap-3 p-4">
				<span
					class="link-lead grid size-11 shrink-0 place-items-center rounded-full bg-secondary/15"
				>
					<Icon paths={icon} class="size-5 text-secondary" />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="flex items-center gap-2 text-base font-bold">
						{title}
						{#if badge}<span class="badge badge-warning badge-sm">{badge}</span>{/if}
					</span>
					<span class="text-sm text-base-content/70">{hint}</span>
				</span>
				<Icon paths={UI_ICONS.chevronRight} class="size-5 text-base-content/40" />
			</div>
		</a>
	{/snippet}
</main>
