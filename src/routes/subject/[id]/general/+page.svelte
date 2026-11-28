<script lang="ts">
	import { session } from '#lib/auth.svelte.ts';
	import { activeOnly, reachableSheets } from '#lib/binder/binder.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import GeneralTest from '#lib/components/GeneralTest.svelte';
	import LoadState from '#lib/components/LoadState.svelte';
	import { watchSubject, watchSubjectContent } from '#lib/data/catalog.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';

	/** General test of a binder (child pages: a child, or a parent testing as a child). */
	const subjectId = $derived(page.params.id ?? '');
	const subjectLive = live(
		() => session.familyId && subjectId && watchSubject(session.familyId, subjectId)
	);
	const contentLive = live(
		() =>
			session.familyId &&
			subjectId &&
			watchSubjectContent(session.familyId, subjectId, session.ownerId)
	);
</script>

<svelte:head>
	{#if subjectLive.data}
		<title>{fr.general.title} · {subjectLive.data.name} · {fr.app.name}</title>
	{/if}
</svelte:head>

<main>
	<LoadState
		source={subjectLive}
		notFound={fr.binder.subjectNotFound}
		failed={fr.general.loadFailed}
	>
		{#snippet children(subject)}
			<BackLink href={resolve('/subject/[id]', { id: subject.id })} label={subject.name} />
			<header class="flex flex-col gap-1">
				<span class="text-sm font-bold text-base-content/60">{subject.name}</span>
				<h1>{fr.general.title}</h1>
			</header>
			<LoadState source={contentLive} failed={fr.general.loadFailed}>
				{#snippet children(content)}
					{#if session.familyId}
						<GeneralTest
							familyId={session.familyId}
							subjectId={subject.id}
							chapters={activeOnly(content.chapters)}
							sheets={reachableSheets(content.sheets, content.chapters)}
						/>
					{/if}
				{/snippet}
			</LoadState>
		{/snippet}
	</LoadState>
</main>
