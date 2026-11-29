<script lang="ts">
	import 'katex/dist/katex.min.css';
	import '../app.css';
	import { session } from '#lib/auth.svelte.ts';
	import { UI_ICONS } from '#lib/binder/icons.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import NoteFab from '#lib/components/NoteFab.svelte';
	import ScrollTop from '#lib/components/ScrollTop.svelte';
	import TestModeBanner from '#lib/components/TestModeBanner.svelte';
	import SessionGate from '#lib/components/SessionGate.svelte';
	import UpdateToast from '#lib/components/UpdateToast.svelte';
	import WriteErrorToast from '#lib/components/WriteErrorToast.svelte';
	import { fr } from '#lib/i18n/fr.ts';
	import { connectivity } from '#lib/online.svelte.ts';
	import { watchDiagrams } from '#lib/render/diagrams.ts';
	import { appUpdate } from '#lib/update.svelte.ts';
	import { onNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	session.start();
	// Service worker (app shell cache); new versions are offered by <UpdateToast>.
	appUpdate.start();
	// Diagrams (```mermaid in sheet content), wherever the page shows them.
	$effect(() => watchDiagrams());

	// Page transitions (animation in app.css). Skipped where the API is missing, and within a
	// page (query or hash changes).
	onNavigate((navigation) => {
		if (!document.startViewTransition) return;
		if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<title>{fr.app.name}</title>
</svelte:head>

<!-- Slate strip in both themes, lettered like the logo. -->
<header
	class="navbar sticky top-0 z-10 min-h-14 gap-2 bg-neutral px-4 pt-[max(0.5rem,env(safe-area-inset-top))] text-neutral-content"
>
	<a class="flex-1 font-display text-2xl leading-none" href={resolve('/')} aria-label={fr.app.name}>
		Pocket<span class="text-primary">Class</span>
	</a>
	{#if !connectivity.online}
		<span class="badge badge-warning badge-sm" role="status">{fr.app.offline}</span>
	{/if}
	{#if session.status === 'ready' && session.profile}
		<a class="rounded-full" href={resolve('/me')} aria-label={fr.me.title} title={fr.me.title}>
			<Avatar profile={session.profile} size={2} />
		</a>
	{/if}
	<!-- Children (anonymous accounts) never sign out: the account would be lost. See /me. -->
	{#if session.user && !session.user.isAnonymous}
		<button
			class="btn btn-ghost btn-square btn-sm text-neutral-content"
			title={fr.auth.signOut}
			aria-label={fr.auth.signOut}
			onclick={() => session.signOut()}
		>
			<Icon paths={UI_ICONS.signOut} class="size-5" />
		</button>
	{/if}
</header>
<TestModeBanner />

<SessionGate>
	{@render children()}
	<NoteFab />
	<ScrollTop />
</SessionGate>

<UpdateToast />
<WriteErrorToast />
