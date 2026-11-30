import { readPreference, writePreference } from './preferences.ts';

/**
 * Text size of the whole app: « normal », « large » (112.5 %) or « xlarge » (125 %) of the root
 * font size, so text, buttons and spacing (all in rem) grow together. Set with `data-text-size`
 * on <html> (sizes in `app.css`), remembered on the device; `app.html` applies it before the
 * first paint (same key and values: keep them in sync). One shared state, so « Mon profil » and
 * the sheet's « Aa » button always agree.
 */
export const TEXT_SIZES = ['normal', 'large', 'xlarge'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

const KEY = 'textSize';

/** The size after this one, back to « normal » after the biggest (the sheet's « Aa »). */
export function nextTextSize(size: TextSize): TextSize {
	return TEXT_SIZES[(TEXT_SIZES.indexOf(size) + 1) % TEXT_SIZES.length];
}

function readTextSize(): TextSize {
	const stored = readPreference(KEY);
	return TEXT_SIZES.find((size) => size === stored) ?? 'normal';
}

class TextSizeState {
	current = $state<TextSize>(readTextSize());

	set(size: TextSize): void {
		this.current = size;
		writePreference(KEY, size);
		const root = document.documentElement;
		if (size === 'normal') delete root.dataset.textSize;
		else root.dataset.textSize = size;
	}
}

export const textSize = new TextSizeState();
