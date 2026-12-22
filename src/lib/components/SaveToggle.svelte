<script lang="ts">
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Icon from '#lib/components/Icon.svelte';
	import { fr } from '#lib/i18n/fr.ts';

	/**
	 * The bookmark of a block of a sheet (« Mon carnet »): filled when the block is already put
	 * aside, outlined otherwise (the icon shows the state, like the eye; the label names the action).
	 */
	let {
		saved,
		block,
		ontoggle
	}: {
		saved: boolean;
		/** What the block is (« Partie 2 »), for the label. */
		block: string;
		ontoggle: () => void;
	} = $props();

	const label = $derived(saved ? fr.notebook.unsave(block) : fr.notebook.save(block));
</script>

<button
	class={[
		'btn btn-square btn-ghost btn-sm relative shrink-0 after:absolute after:-inset-1.5',
		saved && 'text-primary'
	]}
	aria-label={label}
	aria-pressed={saved}
	title={label}
	onclick={ontoggle}
>
	<Icon
		paths={UI_ICONS.bookmark}
		class={['size-5', saved && 'fill-current'].filter(Boolean).join(' ')}
	/>
</button>
