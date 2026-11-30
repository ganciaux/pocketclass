<script lang="ts">
	import { STATUS_CHIP } from '#lib/binder/colors.ts';
	import { fr } from '#lib/i18n/fr.ts';
	import { TEXT_SIZES, textSize } from '#lib/textSize.svelte.ts';
	import { readTheme, setTheme, THEME_CHOICES, type ThemeChoice } from '#lib/theme.ts';

	/** « Mon profil »: day / night (or follow the phone) and text size, this device only. */
	const t = fr.theme;
	let current = $state<ThemeChoice>(readTheme());

	function choose(choice: ThemeChoice) {
		current = choice;
		setTheme(choice);
	}
</script>

<section class="card card-border bg-base-100">
	<div class="card-body gap-3">
		<h2 class="card-title">{t.title}</h2>
		<div class="join self-start" role="group" aria-label={t.title}>
			{#each THEME_CHOICES as choice (choice)}
				<button
					class={[
						'join-item btn btn-sm',
						current === choice ? STATUS_CHIP.all.on : STATUS_CHIP.all.off
					]}
					aria-pressed={current === choice}
					onclick={() => choose(choice)}
				>
					{t.choice[choice]}
				</button>
			{/each}
		</div>
		<p class="text-sm text-base-content/60">{t.help}</p>
		<h3 class="font-bold">{t.textSizeTitle}</h3>
		<div class="join self-start" role="group" aria-label={t.textSizeTitle}>
			{#each TEXT_SIZES as size, i (size)}
				<button
					class={[
						'join-item btn btn-sm',
						['text-sm', 'text-base', 'text-lg'][i],
						textSize.current === size ? STATUS_CHIP.all.on : STATUS_CHIP.all.off
					]}
					aria-pressed={textSize.current === size}
					onclick={() => textSize.set(size)}
				>
					{t.textSize[size]}
				</button>
			{/each}
		</div>
		<p class="text-sm text-base-content/60">{t.textSizeHelp}</p>
	</div>
</section>
