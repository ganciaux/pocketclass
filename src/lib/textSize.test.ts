import { describe, expect, it } from 'vitest';
import { nextTextSize } from './textSize.svelte.ts';

describe('nextTextSize', () => {
	it('grows one step per tap, then goes back to normal', () => {
		expect(nextTextSize('normal')).toBe('large');
		expect(nextTextSize('large')).toBe('xlarge');
		expect(nextTextSize('xlarge')).toBe('normal');
	});
});
