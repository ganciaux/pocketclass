<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { renderInline, renderStatement } from '#lib/render/markdown.ts';

	/**
	 * After an answer: right or wrong, the right answer when it was wrong, and the explanation.
	 * `correct` null: self-assessed, only the explanation is shown. `given`: what the child
	 * answered, for a correction page where the question is no longer on screen.
	 */
	let {
		correct,
		solution,
		explanation,
		given = []
	}: {
		correct: boolean | null;
		solution: string[];
		explanation?: string;
		given?: string[];
	} = $props();
</script>

{#snippet lines(label: string, list: string[])}
	{#if list.length > 0}
		<div>
			<span class="text-sm font-bold">{label} :</span>
			{#if list.length === 1 && list[0].includes('```')}
				<!-- A block answer (code, a diagram): drawn under its label. -->
				<div class="prose mt-1 max-w-full overflow-x-auto">{@html renderStatement(list[0])}</div>
			{:else if list.length === 1}
				<span>{@html renderInline(list[0])}</span>
			{:else}
				<ul class="mt-1 flex flex-col gap-0.5">
					{#each list as line, i (i)}<li>{@html renderStatement(line)}</li>{/each}
				</ul>
			{/if}
		</div>
	{/if}
{/snippet}

{#if correct !== null || explanation}
	<div
		role="status"
		class={[
			'alert alert-soft flex flex-col items-start gap-2',
			correct === true && 'alert-success',
			correct === false && 'alert-error',
			correct === null && 'alert-info'
		]}
	>
		{#if correct !== null}
			<strong class="flex items-center gap-2 text-base">
				<Icon paths={correct ? UI_ICONS.check : UI_ICONS.x} />
				{correct ? fr.practice.correct : fr.practice.wrong}
			</strong>
		{/if}
		{#if correct === false}
			{@render lines(fr.practice.given, given)}
			{@render lines(fr.practice.expected, solution)}
		{/if}
		{#if explanation}
			<!-- A div: an explanation may hold a block (code, diagram), which a <p> cannot. -->
			<div class="flex w-full gap-2">
				<Icon paths={UI_ICONS.lightbulb} class="mt-0.5 size-4 shrink-0" />
				<div class={['min-w-0 flex-1', explanation.includes('```') && 'prose']}>
					<span class="sr-only">{fr.practice.why} :</span>{@html renderStatement(explanation)}
				</div>
			</div>
		{/if}
	</div>
{/if}
