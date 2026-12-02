import type { HLJSApi, Language } from 'highlight.js';

/**
 * French pseudo-code for highlight.js (```pseudocode, alias pseudo-code / algo): the keywords of
 * a school or course algorithm, comments (// and #), strings and numbers. Keywords may hold
 * accents (« répéter », « jusqu'à »), hence the Unicode word boundaries.
 */
const KEYWORDS = [
	'algorithme',
	'fonction',
	'procédure',
	'début',
	'fin',
	'si',
	'alors',
	'sinon',
	'pour',
	'chaque',
	'dans',
	'de',
	'à',
	'pas',
	'tant que',
	'faire',
	'répéter',
	"jusqu'à",
	'retourner',
	'renvoyer',
	'lire',
	'écrire',
	'afficher',
	'variable',
	'constante',
	'et',
	'ou',
	'non'
];

const word = (words: string[]) =>
	new RegExp(`(?<![\\p{L}\\p{N}_'])(?:${words.join('|')})(?![\\p{L}\\p{N}_'])`, 'u');

export function pseudocode(hljs: HLJSApi): Language {
	return {
		name: 'Pseudo-code',
		aliases: ['pseudo-code', 'pseudo', 'algo'],
		case_insensitive: true,
		unicodeRegex: true,
		contains: [
			hljs.C_LINE_COMMENT_MODE,
			hljs.HASH_COMMENT_MODE,
			hljs.QUOTE_STRING_MODE,
			hljs.C_NUMBER_MODE,
			// Longest first, so « tant que » and « jusqu'à » win over shorter words.
			{ scope: 'keyword', match: word([...KEYWORDS].sort((a, b) => b.length - a.length)) },
			{ scope: 'literal', match: word(['vrai', 'faux', 'nul', 'rien']) },
			{ scope: 'operator', match: /←|<-|≠|≤|≥/ }
		]
	};
}
