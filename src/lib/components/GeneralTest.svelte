<script lang="ts">
	import { session } from '#lib/auth.svelte.ts';
	import { groupChapters } from '#lib/binder/binder.ts';
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import AnswerFeedback from '#lib/components/exercises/AnswerFeedback.svelte';
	import ExercisePlayer from '#lib/components/exercises/ExercisePlayer.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LoadState from '#lib/components/LoadState.svelte';
	import { watchExercisesOf } from '#lib/data/general.ts';
	import { live } from '#lib/data/live.svelte.ts';
	import { saveGeneral } from '#lib/data/mistakes.ts';
	import type { Chapter, ConceptRecord, WithId } from '#lib/data/types.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { correctionOf, exercisePrompt, resultOf } from '#lib/practice/answers.ts';
	import { assessmentPool } from '#lib/practice/assessment.ts';
	import {
		adviceMinutes,
		buildGeneral,
		chapterReport,
		GENERAL_SIZES,
		generalShares,
		sheetCapacity,
		type GeneralQuestion,
		type GeneralSheet
	} from '#lib/practice/general.ts';
	import { scoreOf, type Result } from '#lib/practice/series.ts';
	import { renderInline, renderMarkdown } from '#lib/render/markdown.ts';
	import { resolve } from '$app/paths';

	/**
	 * The general test of a binder: the child ticks chapters and a number of questions, then
	 * answers control questions drawn from the sheets of those chapters (correction at the end).
	 * Saved as one `general` run per sheet (history and « Mes erreurs à revoir »); no points,
	 * no stamp. The parent outside test mode plays without saving.
	 */
	let {
		familyId,
		subjectId,
		chapters,
		sheets
	}: {
		familyId: string;
		subjectId: string;
		chapters: WithId<Chapter>[];
		sheets: WithId<ConceptRecord>[];
	} = $props();

	const t = fr.general;
	const profileId = $derived(session.ownerId);
	const sheetIdsKey = $derived(sheets.map((s) => s.id).join('|'));
	const exercisesLive = live(() => {
		const ids = sheetIdsKey ? sheetIdsKey.split('|') : [];
		return watchExercisesOf(familyId, ids);
	});

	/** Chapters left unticked (everything is ticked by default: the whole binder). */
	let unticked = $state(new Set<string>());
	let size = $state<number>(20);

	let phase = $state<'setup' | 'playing' | 'done'>('setup');
	let questions = $state<GeneralQuestion[]>([]);
	let results = $state<Result[]>([]);
	let index = $state(0);
	let startedAt = $state(0);
	let minutes = $state(0);
	const score = $derived(scoreOf(results));
	const sheetOf = $derived(new Map(sheets.map((s) => [s.id, s])));
	const chapterOf = $derived(new Map(chapters.map((c) => [c.id, c])));

	function toggle(chapterId: string) {
		const next = new Set(unticked);
		if (!next.delete(chapterId)) next.add(chapterId);
		unticked = next;
	}

	function start(chosen: GeneralSheet[], count: number) {
		questions = buildGeneral(chosen, count);
		results = [];
		index = 0;
		startedAt = Date.now();
		phase = 'playing';
		scrollTo({ top: 0 });
	}

	function answer(correct: boolean, given: string[]) {
		results.push(resultOf(questions[index].exercise, correct, given));
		if (index + 1 < questions.length) {
			index++;
			return;
		}
		minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
		phase = 'done';
		scrollTo({ top: 0 });
		if (!profileId) return;
		saveGeneral(
			familyId,
			profileId,
			$state.snapshot(results).flatMap((result, i) => {
				const sheet = sheetOf.get(questions[i].sheetId);
				return sheet ? [{ ...result, sheet }] : [];
			})
		);
	}

	const percent = (correct: number, total: number) => Math.round((correct * 100) / total);
</script>

<LoadState source={exercisesLive} failed={t.loadFailed}>
	{#snippet children(exercises)}
		{@const general = sheets.map((s): GeneralSheet => ({
			id: s.id,
			chapterId: s.chapterId,
			keyPoints: s.keyPoints.map((kp) => kp.id),
			pool: assessmentPool(exercises.get(s.id) ?? [])
		}))}
		{@const capacity = new Map(general.map((s) => [s.id, sheetCapacity(s)]))}
		{#if phase === 'playing'}
			{@const current = questions[index]}
			{@const sheet = sheetOf.get(current.sheetId)}
			<section class="card card-border bg-base-100">
				<div class="card-body gap-4">
					<div class="flex flex-col gap-2">
						<span class="text-sm font-bold text-base-content/60">
							{t.progress(index + 1, questions.length)}
						</span>
						<progress
							class="progress progress-primary w-full"
							aria-label={t.progress(index + 1, questions.length)}
							value={index}
							max={questions.length}
						></progress>
					</div>
					{#key index}
						<ExercisePlayer
							exercise={current.exercise}
							figures={sheet?.figures}
							onanswer={answer}
							feedback={false}
						/>
					{/key}
				</div>
			</section>
		{:else if phase === 'done'}
			{@const report = chapterReport(questions, results)}
			<section class="card card-border bg-base-100">
				<div class="card-body items-center gap-3 text-center" role="status">
					<p class="text-5xl font-bold text-primary">{t.score(score.correct, score.total)}</p>
					<p class="text-lg">{fr.practice.cheer(score.correct / score.total)}</p>
					<p class="text-sm text-base-content/70">{t.took(minutes)}</p>
					{#if !profileId}
						<p class="text-sm text-base-content/60">{fr.practice.notSaved}</p>
					{:else}
						<p class="text-sm text-base-content/60">{t.mistakesHint}</p>
					{/if}
					<div class="flex w-full flex-col gap-2 pt-2">
						<button class="btn btn-primary" onclick={() => (phase = 'setup')}>{t.restart}</button>
						<a
							class="btn btn-soft btn-primary font-display font-normal"
							href={resolve('/subject/[id]', { id: subjectId })}
						>
							{t.back}
						</a>
					</div>
				</div>
			</section>

			<section class="flex flex-col gap-2">
				<h2>{t.report}</h2>
				{#each report as row (row.chapterId)}
					{@const rate = percent(row.correct, row.total)}
					{@const weak = rate < 70}
					<div class="card card-border bg-base-100">
						<div class="card-body gap-2 p-4">
							<div class="flex flex-wrap items-center gap-2">
								<strong class="min-w-0 flex-1">{chapterOf.get(row.chapterId)?.title}</strong>
								<span
									class={[
										'badge font-bold',
										weak ? 'badge-error badge-soft' : 'badge-success badge-soft'
									]}
								>
									{weak ? t.toRevise : t.good}
								</span>
								<span class="font-bold">{t.score(row.correct, row.total)}</span>
							</div>
							<progress
								class={['progress w-full', weak ? 'progress-error' : 'progress-success']}
								value={row.correct}
								max={row.total}
								aria-label={`${rate} %`}
							></progress>
							{#if weak && chapterOf.has(row.chapterId)}
								<a
									class="btn btn-soft btn-primary btn-sm self-start"
									href={resolve('/chapter/[id]', { id: row.chapterId })}
								>
									{t.revise}
								</a>
							{/if}
						</div>
					</div>
				{/each}
			</section>

			<section class="flex flex-col gap-3">
				<h2>{t.correction}</h2>
				{#each questions as question, i (i)}
					{@const correct = results[i]?.correct ?? false}
					{@const prompt = exercisePrompt(question.exercise)}
					{@const sheet = sheetOf.get(question.sheetId)}
					<article class="card card-border bg-base-100">
						<div class="card-body gap-2">
							<h3 class="flex items-center gap-2 text-sm font-bold">
								<Icon
									paths={correct ? UI_ICONS.check : UI_ICONS.x}
									class="size-4 {correct ? 'text-success' : 'text-error'}"
								/>
								{t.question(i + 1)} · {correct ? t.right : t.wrong}
								{#if sheet}
									<span class="min-w-0 flex-1 truncate text-end font-normal text-base-content/60">
										{@html renderInline(sheet.title)}
									</span>
								{/if}
							</h3>
							{#if prompt}<div class="prose">{@html renderMarkdown(prompt)}</div>{/if}
							<AnswerFeedback
								correct={correct ? null : false}
								solution={correctionOf(question.exercise)}
								given={results[i]?.miss?.given}
								explanation={question.exercise.explanation}
							/>
						</div>
					</article>
				{/each}
			</section>
		{:else}
			{@const ticked = chapters.filter((c) => !unticked.has(c.id))}
			{@const tickedIds = new Set(ticked.map((c) => c.id))}
			{@const chosen = general.filter((s) => tickedIds.has(s.chapterId) && capacity.get(s.id)! > 0)}
			{@const missing = general.filter(
				(s) => tickedIds.has(s.chapterId) && capacity.get(s.id) === 0
			).length}
			{@const available = Math.min(
				100,
				chosen.reduce((sum, s) => sum + capacity.get(s.id)!, 0)
			)}
			{@const sizes = GENERAL_SIZES.filter((n) => n <= available)}
			{@const count = Math.min(size, available)}
			{@const shares = generalShares(chosen, count)}
			{@const perChapter = ticked
				.map((c) => ({
					chapter: c,
					n: chosen
						.filter((s) => s.chapterId === c.id)
						.reduce((sum, s) => sum + (shares.get(s.id) ?? 0), 0)
				}))
				.filter((row) => row.n > 0)}
			<p class="text-base-content/70">{t.intro}</p>

			<section class="card card-border bg-base-100">
				<div class="card-body gap-3">
					<div class="flex flex-wrap items-center gap-2">
						<h2 class="card-title flex-1 text-base">{t.chapters}</h2>
						<button class="btn btn-ghost btn-sm" onclick={() => (unticked = new Set())}>
							{t.all}
						</button>
						<button
							class="btn btn-ghost btn-sm"
							onclick={() => (unticked = new Set(chapters.map((c) => c.id)))}
						>
							{t.none}
						</button>
					</div>
					{#each groupChapters(chapters) as { group, chapters: list } (group)}
						<div class="flex flex-col gap-1">
							{#if group}
								<h3 class="text-sm font-bold text-base-content/60">{group}</h3>
							{/if}
							{#each list as chapter (chapter.id)}
								{@const chapterSheets = general.filter((s) => s.chapterId === chapter.id)}
								{@const questionsHere = chapterSheets.reduce(
									(sum, s) => sum + capacity.get(s.id)!,
									0
								)}
								<label
									class="flex cursor-pointer items-center gap-3 rounded-box p-2 hover:bg-primary/15"
								>
									<input
										type="checkbox"
										class="checkbox checkbox-primary"
										checked={!unticked.has(chapter.id)}
										onchange={() => toggle(chapter.id)}
									/>
									<span class="min-w-0 flex-1 font-bold">{chapter.title}</span>
									<span class="text-sm text-base-content/60">
										{t.chapterQuestions(questionsHere)}
									</span>
								</label>
							{/each}
						</div>
					{:else}
						<p class="text-base-content/70">{t.noChapters}</p>
					{/each}
				</div>
			</section>

			{#if available === 0}
				<p class="alert alert-info alert-soft">{t.nothing}</p>
			{:else}
				<section class="card card-border bg-base-100">
					<div class="card-body gap-3">
						<h2 class="card-title text-base">{t.size}</h2>
						<div class="join" role="group" aria-label={t.size}>
							{#each sizes.length > 0 ? sizes : [available] as n (n)}
								<button
									class={['btn join-item', count === n ? 'btn-primary' : 'btn-soft btn-primary']}
									aria-pressed={count === n}
									onclick={() => (size = n)}
								>
									{t.sizeOption(n)}
								</button>
							{/each}
						</div>
						{#if size > available}
							<p class="text-sm text-base-content/70">{t.only(available)}</p>
						{/if}
						<div>
							<h3 class="text-sm font-bold text-base-content/60">{t.split}</h3>
							<ul class="text-sm">
								{#each perChapter as row (row.chapter.id)}
									<li>{t.shareLine(row.chapter.title, row.n)}</li>
								{/each}
							</ul>
						</div>
						{#if missing > 0}
							<p class="text-sm text-base-content/60">{t.missing(missing)}</p>
						{/if}
						<p class="text-sm font-bold">{t.advice(adviceMinutes(count))}</p>
						<button class="btn btn-primary btn-lg" onclick={() => start(chosen, count)}>
							{t.start(count)}
						</button>
					</div>
				</section>
			{/if}
		{/if}
	{/snippet}
</LoadState>
