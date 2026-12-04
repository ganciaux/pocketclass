import { EXAMPLE_DOMAIN_MAX } from '#lib/data/types.ts';

/**
 * The AI names the subject's « fil rouge » in its "warnings" (see `domainRule` in
 * `sheetPrompt.ts`): « Fil rouge : … » when the subject has none, « Nouveaux objets du fil rouge :
 * … » when it added objects to it. `threadUpdate` turns such a warning into the new
 * `Subject.exampleDomain`, so the parent saves it in one tap from the import preview.
 */

export type ThreadUpdate =
	/** Save this text as the subject's thread (`label` tells the button which action it is). */
	| { status: 'ready'; kind: 'set' | 'add'; domain: string; added: string[] }
	/** Everything the warning names is already in the thread. */
	| { status: 'done' }
	/** The thread would exceed `EXAMPLE_DOMAIN_MAX`: the parent edits it in the settings. */
	| { status: 'tooLong' };

const NEW_OBJECTS = /^nouveaux objets du fil rouge\s*:\s*(.+)$/i;
const THREAD = /^fil rouge\s*:\s*(.+)$/i;

/** Quotes, spaces and a final full stop around the AI's text. */
function clean(text: string): string {
	return text
		.trim()
		.replace(/^[«"“\s]+/, '')
		.replace(/[»"”.\s]+$/, '')
		.trim();
}

/** True when `name` appears as a whole word in `domain` (case ignored). */
function mentions(domain: string, name: string): boolean {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'iu').test(domain);
}

/** The thread update a warning asks for, or null when the warning is about something else. */
export function threadUpdate(warning: string, current: string | undefined): ThreadUpdate | null {
	const text = clean(warning);
	const domain = current?.trim() ?? '';
	const fits = (next: string): ThreadUpdate | null =>
		next.length > EXAMPLE_DOMAIN_MAX ? { status: 'tooLong' } : null;

	const objects = NEW_OBJECTS.exec(text)?.[1];
	if (objects) {
		const names = [
			...new Set(
				objects
					.split(/[,;]|\s+et\s+/)
					.map(clean)
					.filter(Boolean)
			)
		];
		const added = names.filter((name) => !mentions(domain, name));
		if (!added.length) return { status: 'done' };
		const next = domain ? `${domain} ; ${added.join(', ')}` : added.join(', ');
		return fits(next) ?? { status: 'ready', kind: 'add', domain: next, added };
	}

	const thread = THREAD.exec(text)?.[1];
	if (thread) {
		const next = clean(thread);
		if (domain === next) return { status: 'done' };
		// Never overwrite a thread the parent wrote: only a subject without one takes it.
		if (domain) return null;
		return fits(next) ?? { status: 'ready', kind: 'set', domain: next, added: [] };
	}
	return null;
}
