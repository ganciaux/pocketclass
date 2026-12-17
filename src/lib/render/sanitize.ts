import DOMPurify from 'dompurify';
import { SVG_MAX_LENGTH } from '#lib/schemas/sheet.ts';

/**
 * The one DOMPurify of the app, with a rule on top of its defaults: content written by an AI
 * never points outside itself. A picture, a style, an SVG `<image>` or `<use>` that named a web
 * address would be fetched each time the sheet opens (useless offline, and the site would see
 * every visit), so such references are removed. Allowed: same-document anchors (`#id`, SVG
 * markers and gradients) and pictures embedded as `data:` URLs. Links (`<a href>`) stay: they only
 * open when tapped. A picture left without its file shows its description (`alt`) as text.
 */

const LOCAL_REFERENCE = /^\s*(#|data:image\/(png|jpe?g|gif|webp)[;,])/i;
const REFERENCE_ATTRIBUTES = [
	'src',
	'srcset',
	'href',
	'xlink:href',
	'action',
	'formaction',
	'poster',
	'background'
];
/** A CSS `url(…)` that is not a same-document anchor. */
const OUTSIDE_CSS_URL = /url\s*\(\s*(?!['"]?\s*#)/i;

// Without a DOM (unit tests in Node) DOMPurify has no API at all: nothing to hook.
DOMPurify.addHook?.('afterSanitizeAttributes', (current) => {
	if (current.nodeType !== 1) return;
	const node = current as Element;
	const tag = node.tagName.toLowerCase();
	for (const name of REFERENCE_ATTRIBUTES) {
		const value = node.getAttribute(name);
		if (value === null || (name === 'href' && tag === 'a')) continue;
		if (!LOCAL_REFERENCE.test(value)) node.removeAttribute(name);
	}
	const style = node.getAttribute('style');
	if (style && OUTSIDE_CSS_URL.test(style)) node.removeAttribute('style');
	if (tag === 'img' && !node.hasAttribute('src')) {
		node.replaceWith(node.ownerDocument.createTextNode(node.getAttribute('alt') ?? ''));
	}
});

export const purify = DOMPurify;

/** No animation, link, foreign HTML, reused or outside file, style sheet in a drawing. */
const SVG_FORBIDDEN = [
	'a',
	'animate',
	'animatemotion',
	'animatetransform',
	'set',
	'foreignobject',
	'image',
	'use',
	'feimage',
	'style',
	'script'
];

const size = (value: string | null) => {
	const number = Number.parseFloat(value ?? '');
	return Number.isFinite(number) && number > 0 ? number : null;
};

/**
 * The source of a ```svg block as one safe `<svg>` that scales with the column, or null when it
 * is not exactly one drawing (or too long). Needs a DOM (browser, jsdom in tests).
 */
export function sanitizeSvg(source: string): string | null {
	if (source.length > SVG_MAX_LENGTH) return null;
	const fragment = purify.sanitize(source, {
		USE_PROFILES: { svg: true },
		FORBID_TAGS: SVG_FORBIDDEN,
		RETURN_DOM_FRAGMENT: true
	});
	const [svg, ...others] = fragment.children;
	if (!svg || others.length > 0 || svg.tagName.toLowerCase() !== 'svg') return null;
	const width = size(svg.getAttribute('width'));
	const height = size(svg.getAttribute('height'));
	if (!svg.hasAttribute('viewBox') && width && height) {
		svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
	}
	svg.removeAttribute('width');
	svg.removeAttribute('height');
	svg.setAttribute('role', 'img');
	return svg.outerHTML;
}
