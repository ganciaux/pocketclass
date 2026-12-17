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

describe('svg drawings', () => {
	const drawing =
		"<svg viewBox='0 0 100 60'><title>Circuit</title><circle cx='30' cy='30' r='20' stroke='currentColor' fill='none'/><text x='60' y='35'>Pile</text></svg>";

	it('draws a ```svg block as a figure, not as code', () => {
		const dom = toDom(renderMarkdown('Le circuit :\n\n' + fence('svg', drawing)));
		const svg = dom.querySelector('figure.drawing > svg');
		expect(svg?.getAttribute('viewBox')).toBe('0 0 100 60');
		expect(svg?.querySelector('circle')).not.toBeNull();
		expect(svg?.querySelector('text')?.textContent).toBe('Pile');
		expect(dom.querySelector('pre')).toBeNull();
	});

	it('keeps no script, handler, link, style sheet, foreign HTML nor outside file', () => {
		const evil =
			"<svg viewBox='0 0 10 10' onload='alert(1)'><script>alert(2)</script><style>body{display:none}</style>" +
			"<a href='https://evil.example'><rect width='5' height='5'/></a>" +
			"<image href='https://evil.example/x.png'/><use href='https://evil.example/s.svg#a'/>" +
			"<foreignObject><div>html</div></foreignObject><animate attributeName='href' to='javascript:alert(3)'/>" +
			"<rect style=\"fill:url('https://evil.example/p')\" width='1' height='1'/></svg>";
		const html = renderMarkdown(fence('svg', evil));
		expect(html).toContain('<svg');
		for (const banned of [
			'onload',
			'script',
			'style',
			'evil.example',
			'foreignObject',
			'animate',
			'<a',
			'<use',
			'<image'
		])
			expect(html).not.toContain(banned);
	});

	it('scales a drawing given a fixed size: viewBox from its size, size removed', () => {
		const dom = toDom(
			renderMarkdown(
				fence('svg', "<svg width='200px' height='100'><rect width='10' height='10'/></svg>")
			)
		);
		const svg = dom.querySelector('figure.drawing > svg');
		expect(svg?.getAttribute('viewBox')).toBe('0 0 200 100');
		expect(svg?.hasAttribute('width')).toBe(false);
		expect(svg?.hasAttribute('height')).toBe(false);
	});

	it('says a block that is not one drawing cannot be shown, without its code', () => {
		for (const source of [
			'<rect width="1" height="1"/>',
			'pas un dessin',
			drawing + drawing,
			'<svg>' + ' '.repeat(20_000) + '</svg>'
		]) {
			const dom = toDom(renderMarkdown(fence('svg', source)));
			expect(dom.querySelector('svg')).toBeNull();
			expect(dom.querySelector('pre')).toBeNull();
			expect(dom.querySelector('.drawing-error')).not.toBeNull();
		}
	});

	it('drops a raw <svg> written in the text: drawings only come from a block', () => {
		const html = renderMarkdown('Avant ' + drawing + ' après');
		expect(html).not.toContain('<svg');
		expect(html).not.toContain('Pile');
		expect(html).toContain('Avant');
	});

	it('still draws the formulas KaTeX builds with SVG', () => {
		expect(renderMarkdown('$\\sqrt{2}$')).toContain('<svg');
	});
});

describe('outside files', () => {
	it('never loads a picture from the internet, shows its description instead', () => {
		const html = renderMarkdown(
			'![Un volcan](https://evil.example/v.png) <img src="https://evil.example/x.png" alt="x">'
		);
		expect(html).not.toContain('evil.example');
		expect(html).not.toContain('<img');
		expect(html).toContain('Un volcan');
	});

	it('keeps an embedded picture and the links to tap', () => {
		const dom = toDom(
			renderMarkdown('[la doc](https://example.org) ![p](data:image/png;base64,iVBORw0KGgo=)')
		);
		expect(dom.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
		expect(dom.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/png/);
	});

	it('drops style sheets and styles pointing outside', () => {
		const html = renderMarkdown(
			'<style>body{display:none}</style><span style="background:url(https://evil.example/t)">a</span>'
		);
		expect(html).not.toContain('display:none');
		expect(html).not.toContain('evil.example');
		expect(html).toContain('a');
	});
});
