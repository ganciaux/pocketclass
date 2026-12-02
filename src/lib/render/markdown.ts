import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import csharp from 'highlight.js/lib/languages/csharp';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import katex from 'katex';
import { marked } from 'marked';
import { pseudocode } from './pseudocode.ts';

/**
 * Renders sheet content (Markdown + KaTeX) to SAFE HTML.
 * Content comes from an external AI: the final HTML is always sanitised with DOMPurify,
 * so the result can be used with {@html}.
 *
 * Math is cut out before Markdown (marked would mangle `_`, `*` and `\`), replaced by
 * alphanumeric placeholders, then rendered by KaTeX and put back. Code (fenced blocks and
 * `inline`) is set aside first: a `$HOME` or `$total` in a snippet is not a formula.
 * Fenced blocks are coloured by highlight.js (a few languages, no auto-detection). A ```mermaid
 * block is a diagram: its source stays escaped text in a `[data-diagram]` block, drawn later in
 * the browser by `render/diagrams.ts` (shown as code until then, or if it cannot be drawn).
 */
for (const [name, language] of Object.entries({
	bash,
	csharp,
	dockerfile,
	go,
	java,
	javascript,
	json,
	pseudocode,
	python,
	sql,
	typescript,
	xml,
	yaml
})) {
	hljs.registerLanguage(name, language);
}

const escapeHtml = (code: string) =>
	code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

marked.use({
	renderer: {
		code({ text, lang }) {
			const language = (lang ?? '').trim().split(/\s+/)[0].toLowerCase();
			if (language === 'mermaid') {
				return `<div class="diagram" data-diagram><pre><code>${escapeHtml(text)}</code></pre></div>\n`;
			}
			const known = hljs.getLanguage(language) !== undefined;
			const body = known ? hljs.highlight(text, { language }).value : escapeHtml(text);
			return `<pre><code class="hljs${known ? ` language-${language}` : ''}">${body}</code></pre>\n`;
		}
	}
});

const MATH = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
const placeholder = (i: number) => `KATEXPLACEHOLDER${i}END`;
const PLACEHOLDER = /KATEXPLACEHOLDER(\d+)END/g;
const CODE = /```[\s\S]*?```|`[^`\n]+`/g;
const codePlaceholder = (i: number) => `CODEPLACEHOLDER${i}END`;
const CODE_PLACEHOLDER = /CODEPLACEHOLDER(\d+)END/g;

function renderMath(source: string, displayMode: boolean): string {
	return katex.renderToString(source.trim(), { displayMode, throwOnError: false, output: 'html' });
}

function render(text: string, inline: boolean): string {
	const codes: string[] = [];
	const withoutCode = text.replace(CODE, (code) => {
		codes.push(code);
		return codePlaceholder(codes.length - 1);
	});
	const formulas: string[] = [];
	const withMathPlaceholders = withoutCode.replace(
		MATH,
		(_, display?: string, inlineMath?: string) => {
			formulas.push(
				display !== undefined ? renderMath(display, true) : renderMath(inlineMath!, false)
			);
			return placeholder(formulas.length - 1);
		}
	);
	const withPlaceholders = withMathPlaceholders.replace(
		CODE_PLACEHOLDER,
		(_, i: string) => codes[Number(i)]
	);

	const html = inline
		? marked.parseInline(withPlaceholders, { async: false })
		: marked.parse(withPlaceholders, { async: false });

	return DOMPurify.sanitize(html.replace(PLACEHOLDER, (_, i: string) => formulas[Number(i)]));
}

/** Block content: paragraphs, lists, display math. */
export const renderMarkdown = (text: string) => render(text, false);

/** Short content (a label, an MCQ answer): no wrapping <p>. */
export const renderInline = (text: string) => render(text, true);

/**
 * A statement shown inline, or as blocks when it holds a code snippet (a fenced block cannot
 * live inside a line).
 */
export const renderStatement = (text: string) =>
	text.includes('```') ? renderMarkdown(text) : renderInline(text);
