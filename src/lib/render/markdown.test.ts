// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderInline, renderMarkdown, renderStatement } from './markdown.ts';

function toDom(html: string): HTMLElement {
	const div = document.createElement('div');
	div.innerHTML = html;
	return div;
}

describe('renderMarkdown', () => {
	it('renders Markdown', () => {
		const html = renderMarkdown('Un **mot** important.\n\n- a\n- b');
		expect(html).toContain('<strong>mot</strong>');
		expect(html).toContain('<li>a</li>');
	});

	it('renders inline and display math with KaTeX, untouched by Markdown', () => {
		const html = renderMarkdown('On a $a_1 * b_2$ et\n\n$$\\frac{12}{18} = \\frac{2}{3}$$');
		expect(html).toContain('class="katex"');
		expect(html).toContain('katex-display');
		expect(html).not.toContain('<em>');
		expect(html).not.toContain('KATEXPLACEHOLDER');
	});

	it('does not throw on invalid LaTeX', () => {
		expect(() => renderMarkdown('$\\frac{1}{$')).not.toThrow();
	});

	it('removes scripts, event handlers and javascript: links', () => {
		const dom = toDom(
			renderMarkdown(
				'<script>alert(1)</script><img src=x onerror="alert(1)">\n\n[lien](javascript:alert(1))\n\n<a href="javascript:alert(1)">a</a>'
			)
		);
		expect(dom.querySelector('script')).toBeNull();
		expect(dom.querySelector('[onerror]')).toBeNull();
		const hrefs = [...dom.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
		expect(hrefs.some((h) => h.startsWith('javascript:'))).toBe(false);
	});

	it('keeps HTML smuggled inside math as inert text', () => {
		const dom = toDom(renderMarkdown('$\\text{<img src=x onerror=alert(1)>}$'));
		expect(dom.querySelector('img')).toBeNull();
		expect(dom.querySelector('[onerror]')).toBeNull();
	});
});

describe('renderInline', () => {
	it('does not wrap in a paragraph', () => {
		const html = renderInline('$\\frac{2}{3}$');
		expect(html.startsWith('<p>')).toBe(false);
		expect(html).toContain('katex');
	});
});

const fence = (lang: string, code: string) => '```' + lang + '\n' + code + '\n```';

describe('code', () => {
	it('colours a fenced block of a known language', () => {
		const dom = toDom(renderMarkdown(fence('ts', 'const total: number = 1;')));
		expect(dom.querySelector('pre > code.hljs.language-ts')).not.toBeNull();
		expect(dom.querySelector('.hljs-keyword')?.textContent).toBe('const');
	});

	it('knows the usual aliases (sh, py, js, html)', () => {
		for (const lang of ['sh', 'py', 'js', 'html', 'cs', 'yml']) {
			expect(toDom(renderMarkdown(fence(lang, 'x'))).querySelector('code.hljs')).not.toBeNull();
		}
	});

	it('colours French pseudo-code, accented keywords included', () => {
		const code = 'tant que n > 0 faire\n  écrire "fini" // fin\n  répéter x ← vrai\nfin si';
		for (const lang of ['pseudocode', 'pseudo-code', 'algo']) {
			const dom = toDom(renderMarkdown(fence(lang, code)));
			const keywords = [...dom.querySelectorAll('.hljs-keyword')].map((k) => k.textContent);
			expect(keywords).toEqual(['tant que', 'faire', 'écrire', 'répéter', 'fin', 'si']);
			expect(dom.querySelector('.hljs-literal')?.textContent).toBe('vrai');
			expect(dom.querySelector('.hljs-comment')?.textContent).toBe('// fin');
			expect(dom.querySelector('.hljs-string')?.textContent).toBe('"fini"');
		}
		// A keyword inside a word is not one: « sinusoïde », « finir ».
		const dom = toDom(renderMarkdown(fence('pseudocode', 'sinusoïde finir')));
		expect(dom.querySelector('.hljs-keyword')).toBeNull();
	});

	it('shows an unknown language as plain text, escaped', () => {
		const dom = toDom(renderMarkdown(fence('cobol', '<b>a</b> & "b"')));
		expect(dom.querySelector('code')?.textContent).toBe('<b>a</b> & "b"');
		expect(dom.querySelector('b')).toBeNull();
		expect(dom.querySelector('.hljs-keyword')).toBeNull();
	});

	it('never lets code run: a script in a snippet stays text', () => {
		const dom = toDom(renderMarkdown(fence('html', '<script>alert(1)</script>')));
		expect(dom.querySelector('script')).toBeNull();
		expect(dom.querySelector('code')?.textContent).toBe('<script>alert(1)</script>');
	});

	it('does not turn a $ in code into a formula', () => {
		const block = toDom(renderMarkdown(fence('bash', 'echo $HOME and $USER')));
		expect(block.querySelector('.katex')).toBeNull();
		expect(block.querySelector('code')?.textContent).toBe('echo $HOME and $USER');
		const inline = toDom(renderMarkdown('Tape `echo $HOME` puis `cd $DIR` ici.'));
		expect(inline.querySelector('.katex')).toBeNull();
		expect(inline.querySelectorAll('code')).toHaveLength(2);
		expect(inline.textContent).not.toContain('PLACEHOLDER');
	});

	it('still renders formulas next to code', () => {
		const html = renderMarkdown('Coût $O(n^2)$ pour `for $i`.');
		expect(html).toContain('class="katex"');
		expect(html).toContain('<code>for $i</code>');
	});

	it('renders a statement with a snippet as blocks, one without as a line', () => {
		expect(renderStatement('Que fait ce code ?\n\n' + fence('js', 'f()'))).toContain('<pre>');
		expect(renderStatement('Un **mot**')).toBe(renderInline('Un **mot**'));
	});
});

describe('diagrams', () => {
	const uml = 'classDiagram\n  Animal <|-- Chien\n  Animal : +crier() void';

	it('marks a mermaid block to be drawn, its source kept as plain text', () => {
		const dom = toDom(renderMarkdown('Avant\n\n' + fence('mermaid', uml)));
		const block = dom.querySelector('[data-diagram]');
		expect(block).not.toBeNull();
		expect(block?.querySelector('code')?.textContent).toBe(uml);
		expect(block?.querySelector('.hljs')).toBeNull();
	});

	it('never lets a diagram source inject HTML', () => {
		const dom = toDom(
			renderMarkdown(fence('mermaid', 'flowchart LR\n  A["<img src=x onerror=alert(1)>"]'))
		);
		expect(dom.querySelector('img')).toBeNull();
		expect(dom.querySelector('[data-diagram] code')?.textContent).toContain('<img');
	});

	it('draws a diagram in a statement or an explanation too', () => {
		expect(renderStatement('Quelle relation ?\n\n' + fence('mermaid', uml))).toContain(
			'data-diagram'
		);
	});
});
