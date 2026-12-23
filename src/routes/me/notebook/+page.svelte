<script lang="ts">
	import { session } from '#lib/auth.svelte.ts';
	import BackLink from '#lib/components/BackLink.svelte';
	import LoadState from '#lib/components/LoadState.svelte';
	import SavedItem from '#lib/components/SavedItem.svelte';
	import SavedQuote from '#lib/components/SavedQuote.svelte';
	import SubjectBadge from '#lib/components/SubjectBadge.svelte';
	import { live } from '#lib/data/live.svelte.ts';
	import { watchNotebookPage } from '#lib/data/notebook.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { groupNotebook, searchNotebook } from '#lib/notebook/notebook.ts';
	import { renderInline } from '#lib/render/markdown.ts';
	import { resolve } from '$app/paths';

	// « Mon carnet »: what the learner put aside in the sheets, by subject, chapter and sheet.
	const t = fr.notebook;
	const ownerId = $derived(session.ownerId);
	const notebookLive = live(
		() => session.familyId && ownerId && watchNotebookPage(session.familyId, ownerId)
	);
	let query = $state('');
</script>

<svelte:head><title>{t.title} · {fr.app.name}</title></svelte:head>

<main>
	<BackLink href={resolve('/')} label={fr.app.home} />
	<h1>{t.title}</h1>
	{#if session.familyId && ownerId}
		{@const familyId = session.familyId}
		{@const profileId = ownerId}
		<LoadState source={notebookLive} failed={t.loadFailed}>
			{#snippet children(notebook)}
				{#if notebook.items.length === 0}
					<p class="text-base-content/70">{t.empty}</p>
				{:else}
					{@const shown = searchNotebook(notebook.items, query)}
					<input
						type="search"
						class="input w-full"
						placeholder={t.search}
						aria-label={t.search}
						bind:value={query}
					/>
					<p class="text-sm text-base-content/70">{t.count(shown.length)}</p>
					{#if shown.length === 0}
						<p class="text-base-content/70">{t.noMatch}</p>
					{/if}
					{#each groupNotebook(shown, notebook) as group (group.id)}
						<section class="card card-border bg-base-100">
							<div class="card-body gap-4">
								<h2 class="card-title">
									{#if group.subject}<SubjectBadge subject={group.subject} size={2} />{/if}
									{group.subject?.name ?? t.hiddenSubject}
								</h2>
								{#each group.chapters as chapter (chapter.id)}
									<div class="flex flex-col gap-3">
										<h3 class="font-bold text-base-content/70">
											{chapter.title ?? t.hiddenChapter}
										</h3>
										{#each chapter.sheets as sheet (sheet.conceptId)}
											<!-- A summary sheet: what was kept, part by part, under each part's title. -->
											<div class="flex flex-col gap-3">
												<h4 class="font-bold">
													<a
														class="link-text"
														href={resolve('/concept/[id]', { id: sheet.conceptId })}
													>
														{@html renderInline(sheet.title)}
													</a>
												</h4>
												{#each sheet.parts as part (part.section)}
													<div class="flex flex-col gap-2 border-s-2 border-primary/40 ps-3">
														<h5 class="text-sm font-bold text-base-content/70">
															{#if part.title}{@html renderInline(
																	part.title
																)}{:else}{t.pitfalls}{/if}
														</h5>
														<ul class="flex flex-col gap-2">
															{#each part.items as item (item.id)}
																{#if item.kind === 'quote'}
																	<SavedQuote {familyId} {profileId} {item} />
																{:else}
																	<SavedItem {familyId} {profileId} {item} />
																{/if}
															{/each}
														</ul>
													</div>
												{/each}
											</div>
										{/each}
									</div>
								{/each}
							</div>
						</section>
					{/each}
				{/if}
			{/snippet}
		</LoadState>
	{/if}
</main>
