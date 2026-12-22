import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chapterSchema } from '#lib/schemas/chapter.ts';
import { SHEET_FORMAT, SVG_MAX_LENGTH } from '#lib/schemas/sheet.ts';
import {
	coursePrompt,
	fixPrompt,
	idPrefix,
	sheetPrompt,
	updatePrompt,
	type CourseContext,
	type UpdateSource,
	type PromptContext
} from './sheetPrompt.ts';

const course: CourseContext = {
	subject: 'Anglais',
	grade: '4e',
	request: 'voir les 6 photos jointes',
	existingChapters: [{ title: 'Present simple', group: 'Grammaire' }],
	usedIds: ['anglais-4e-present']
};

const ctx: PromptContext = {
	subject: 'Mathématiques',
	grade: '3e',
	chapter: 'Calcul numérique',
	group: 'Nombres et calculs',
	request: 'Les puissances de 10',
	existingTitles: ['Fractions'],
	usedIds: ['mathematiques-3e-fractions']
};

describe('prompts', () => {
	it('suggests an id prefix from the subject and grade', () => {
		expect(idPrefix('Mathématiques', '3e')).toBe('mathematiques-3e-');
		expect(idPrefix('Histoire-Géo', '6e')).toBe('histoire-6e-');
	});

	it('fills the sheet prompt with the chapter context', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"pocketclass/sheet@1"');
		expect(prompt).toContain('Chapitre : Calcul numérique (partie « Nombres et calculs »).');
		expect(prompt).toContain('Sujet de la fiche : Les puissances de 10.');
		expect(prompt).toContain('Fiches déjà présentes dans ce chapitre : Fractions.');
		expect(prompt).toContain('(à ne pas reprendre) : mathematiques-3e-fractions.');
		expect(prompt).toContain('commence par "mathematiques-3e-"');
	});

	it('asks for a mind map with short leaves per key point', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"mindMap"');
		expect(prompt).toContain('1 à 4 feuilles');
	});

	it('asks for revision cards with a few pitfalls, checked before writing', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"flashcards"');
		expect(prompt).toContain('2 ou 3 cartes "pitfall"');
		expect(prompt).toContain("Vérifie l'exactitude");
	});

	it('asks for tags a pupil would type', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"tags"');
		expect(prompt).toContain('3 à 8 mots-clés');
	});

	it('asks for enough varied practice, true/false items and explanations', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain(
			'environ 4 exercices d\'entraînement ("usage": "practice") par point-clé'
		);
		expect(prompt).toContain('8 à 10 "true_false"');
		expect(prompt).toContain('"explanation"');
		for (const type of ['"match"', '"true_false"', '"categorize"']) expect(prompt).toContain(type);
	});

	it('asks for geometry figures described, never drawn', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"figures" (facultatif, pour la géométrie)');
		expect(prompt).toContain('ne la dessine jamais en SVG');
		expect(prompt).toContain('"rightAngles": ["BAC"]');
		expect(prompt).toContain('"figure": "fig-…"');
	});

	it('asks for simple SVG drawings in a block, following the theme, never in answers', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('Dessins : un bloc ```svg');
		expect(prompt).toContain("N'hésite pas à illustrer");
		expect(prompt).toContain('"currentColor"');
		expect(prompt).toContain(`${SVG_MAX_LENGTH} caractères au plus`);
		expect(prompt).toContain('Attributs entre apostrophes');
		expect(prompt).toContain('jamais dans les choix');
		// A geometry figure with lengths stays described for the app to draw it.
		expect(prompt).toContain(
			'Jamais pour une figure de géométrie avec des mesures : utilise "figures"'
		);
	});

	it('lists the generators of the grade, with their params', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain('"type": "generator"');
		expect(prompt).toContain('"algebra.identities"');
		expect(prompt).toContain('"units.length" : convertir des longueurs');
		expect(prompt).toContain('"units" : liste d\'au moins 2 unités parmi km');
		expect(coursePrompt({ ...course, subject: 'Mathématiques', grade: '3e' })).toContain(
			'"geometry.pythagoras"'
		);
		const sixth = sheetPrompt({ ...ctx, grade: '6e' });
		expect(sixth).toContain('"units.duration"');
		expect(sixth).not.toContain('"algebra.identities"');
		expect(sheetPrompt({ ...ctx, grade: 'CP' })).not.toContain('"type": "generator"');
	});

	it('leaves a placeholder when the request is empty and skips empty lists', () => {
		const prompt = sheetPrompt({
			...ctx,
			request: ' ',
			group: null,
			existingTitles: [],
			usedIds: []
		});
		expect(prompt).toContain('<précise ici la notion à réviser>');
		expect(prompt).toContain('Chapitre : Calcul numérique.');
		expect(prompt).not.toContain('déjà');
	});

	it('asks for a course split into chapters, one per big theme, none too thin', () => {
		const prompt = coursePrompt(course);
		expect(prompt).toContain('"format": "pocketclass/chapters@1", "chapters": [');
		expect(prompt).toContain('Un chapitre = un grand thème du cours');
		expect(prompt).toContain('« Thème 1 + Thème 2 »');
		expect(prompt).toContain('au moins 2 fiches par chapitre');
		expect(prompt).toContain('12 chapitres au plus');
		expect(prompt).toContain('Contenu du cours : voir les 6 photos jointes.');
	});

	it('gives the course prompt the chapters, parts and ids already there', () => {
		const prompt = coursePrompt(course);
		expect(prompt).toContain('à ne pas refaire) : Present simple (Grammaire).');
		expect(prompt).toContain('Parties déjà utilisées pour "group" : Grammaire.');
		expect(prompt).toContain('anglais-4e-present');
		expect(prompt).toContain('commencent par "anglais-4e-"');
		const empty = coursePrompt({ ...course, request: '', existingChapters: [], usedIds: [] });
		expect(empty).toContain('<précise ici les thèmes et notions, ou joins les photos du cours>');
		expect(empty).not.toContain('déjà');
	});

	it('asks the AI to fix only the errors found and send the whole JSON again', () => {
		const prompt = fixPrompt([
			'chapters[0].sheets[2].mindMap[0].leaves[1] : Trop grand',
			'format : Valeur invalide'
		]);
		expect(prompt).toContain('- chapters[0].sheets[2].mindMap[0].leaves[1] : Trop grand\n- format');
		expect(prompt).toContain('commencent à 0');
		expect(prompt).toContain('Corrige uniquement ces points');
		expect(prompt).toContain('renvoie le JSON complet');
	});

	it('asks for mind map leaves shorter than the import accepts', () => {
		expect(sheetPrompt(ctx)).toContain('(60 caractères au plus');
	});

	describe('for an adult learner (level « Formation »)', () => {
		const training: PromptContext = { ...ctx, subject: 'Design patterns', grade: 'Formation' };

		it('speaks to a professional, with no pupil wording left', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('pour un apprenant adulte (développeur confirmé)');
			expect(prompt).toContain('Niveau professionnel');
			// Each of these once slipped through a rewording (forAdult replaces literal strings).
			for (const word of ['élève', 'cahier', 'photos']) expect(prompt).not.toContain(word);
			expect(prompt).toContain('commence par "design-formation-"');
		});

		it('asks for short tagged code blocks, only for adults', () => {
			expect(sheetPrompt(training)).toContain('Code : de courts extraits');
			expect(sheetPrompt(ctx)).not.toContain('Code : de courts extraits');
		});

		it('asks for https links only and never invented ones, only for adults', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('"resources" (facultatif, 0 à 8)');
			expect(prompt).toContain("N'invente jamais d'URL");
			expect(sheetPrompt(ctx)).not.toContain('"resources"');
		});

		it('teaches a notion to discover, not a reminder of a lesson seen in class', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('Tu prépares une fiche de cours');
			expect(prompt).toContain('un cours pour découvrir la notion, pas des rappels');
			expect(prompt).toContain('10 à 15 minutes');
			expect(prompt).toContain('10 à 30 lignes');
			expect(prompt).toContain("N'utilise jamais une notion avant de l'avoir expliquée");
			expect(prompt).toContain('résolus étape par étape');
			expect(prompt).not.toContain('pas un cours');
			expect(prompt).not.toContain('fiche de révision');
			// The sheet shape too: its text is a lesson, not a reminder.
			expect(prompt).toContain('"text": "<explication en Markdown');
			expect(prompt).not.toContain('<rappel');
			expect(sheetPrompt(ctx)).toContain('"text": "<rappel en Markdown');
		});

		it('rewords the pupil without breaking French', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain("ceux que l'apprenant taperait");
			expect(prompt).not.toContain("qu'l'");
		});

		it('asks fewer exercises, harder step by step, only on what the sheet explains', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain(
				'2 à 3 exercices d\'entraînement ("usage": "practice") par point-clé'
			);
			expect(prompt).toContain('par difficulté croissante');
			expect(prompt).toContain('uniquement sur ce que la fiche explique');
			expect(prompt).toContain('4 à 6 "true_false"');
			expect(prompt).toContain('"explanation" de 2 ou 3 phrases');
			expect(prompt).not.toContain('8 à 10 "true_false"');
			// The exercise types are still listed.
			expect(prompt).toContain('"categorize" : "instruction" (facultatif)');
		});

		it('asks for Mermaid diagrams (UML), only for adults', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('Diagrammes : un bloc ```mermaid');
			for (const kind of ['classDiagram', 'sequenceDiagram', 'stateDiagram-v2', 'flowchart'])
				expect(prompt).toContain(kind);
			expect(prompt).toContain('jamais dans les choix');
			expect(sheetPrompt(ctx)).not.toContain('mermaid');
		});

		it('keeps Mermaid for structures, SVG for the other drawings', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('Dessins : un bloc ```svg');
			expect(prompt).toContain(
				'classes, une séquence, des états ou un enchaînement, utilise Mermaid'
			);
			expect(prompt).not.toContain("n'écris jamais de SVG");
		});

		it('asks fewer revision cards', () => {
			expect(sheetPrompt(training)).toContain('"flashcards" : 5 à 8 cartes');
			expect(sheetPrompt(training)).not.toContain('8 à 15 cartes');
		});

		it('asks the sheets to read before, by id', () => {
			expect(sheetPrompt(training)).toContain('"prerequisites" : les identifiants des fiches');
			expect(sheetPrompt(ctx)).not.toContain('"prerequisites" : les identifiants');
		});

		it('asks fair choices, explained terms and a final self-check', () => {
			const prompt = sheetPrompt(training);
			for (const rule of [
				'ne se reconnaît pas à sa forme',
				'propres à la notion',
				'est expliqué dans une partie',
				'produis moins de fiches',
				'Avant de répondre, vérifie pour chaque fiche'
			]) {
				expect(prompt).toContain(rule);
				expect(sheetPrompt(ctx)).not.toContain(rule);
			}
		});

		it('puts clarity before brevity, and rereads as a beginner', () => {
			const prompt = sheetPrompt(training);
			for (const rule of [
				'Clarté (prioritaire sur la concision)',
				"Raconte avant d'analyser",
				'Énoncés autonomes',
				"qu'il sait coder, pas qu'il connaît déjà la notion",
				"relis chaque fiche à la place d'un débutant"
			]) {
				expect(prompt).toContain(rule);
				expect(sheetPrompt(ctx)).not.toContain(rule);
			}
			expect(prompt).not.toContain('sans simplification scolaire');
			// The clarity block comes just before the exercises rule.
			expect(prompt.indexOf('Clarté (prioritaire')).toBeLessThan(
				prompt.indexOf('- Exercices ("exercises")')
			);
		});

		it('builds each chapter of a course as a path, from the basics up', () => {
			const prompt = coursePrompt({ ...course, subject: 'Sécurité', grade: 'Formation' });
			expect(prompt).toContain('Tu prépares des fiches de cours');
			expect(prompt).toContain('des bases vers les notions avancées');
			expect(prompt).toContain("dans l'ordre où l'apprenant doit les découvrir");
			expect(prompt).not.toContain('fiche de révision');
			expect(prompt).not.toContain('fiches de révision');
		});

		it('offers the UML generators, no maths one', () => {
			const prompt = sheetPrompt(training);
			expect(prompt).toContain('"uml.diagramToCode"');
			expect(prompt).not.toContain('"fractions.add"');
		});

		it('cuts a course from documents, not from an exercise book', () => {
			const prompt = coursePrompt({ ...course, subject: 'Sécurité', grade: 'Formation' });
			expect(prompt).toContain("d'un cours ou d'une documentation");
			expect(prompt).not.toContain('élève');
			expect(prompt).not.toContain('cahier');
			// The example shown when the request is empty must not talk about photos either.
			const empty = coursePrompt({
				...course,
				request: '',
				subject: 'Sécurité',
				grade: 'Formation'
			});
			expect(empty).not.toContain('photos');
		});

		it('keeps the pupil wording for a school grade', () => {
			expect(sheetPrompt(ctx)).toContain('pour un élève de 3e');
			expect(sheetPrompt(ctx)).not.toContain('Niveau professionnel');
		});
	});
});

describe('update prompt', () => {
	const chapter = chapterSchema.parse(
		JSON.parse(readFileSync('static/samples/maths-3e-revisions.json', 'utf8'))
	);
	const [first, second] = chapter.sheets;
	const sheet: UpdateSource = { format: SHEET_FORMAT, ...first };
	const update: PromptContext = {
		...ctx,
		request: '',
		existingTitles: chapter.sheets.map((s) => s.title),
		usedIds: [...chapter.sheets.map((s) => s.id), 'other-chapter-sheet']
	};

	it('sends the current sheet and asks the same format back', () => {
		const prompt = updatePrompt(update, sheet);
		expect(prompt).toContain('Tu mets à jour une fiche de révision');
		expect(prompt).toContain('au format JSON "pocketclass/sheet@1"');
		expect(prompt).toContain(`"id": "${first.id}"`);
		expect(prompt).toContain('au même format ("pocketclass/sheet@1")');
		expect(prompt).toContain('"keyPoints"');
	});

	it('keeps the ids of the sheets and of the exercises it keeps', () => {
		const prompt = updatePrompt(update, sheet);
		expect(prompt).toContain('Garde exactement les mêmes "id" de fiches');
		expect(prompt).toContain('Garde l\'"id" d\'un exercice que tu conserves ou améliores');
		expect(prompt).toContain('Garde "assessment" tel quel');
	});

	it('never lists the sheets being updated as ids or titles not to reuse', () => {
		const prompt = updatePrompt(update, sheet);
		expect(prompt).toContain('(à ne pas reprendre) : ' + second.id);
		expect(prompt).not.toMatch(new RegExp(`à ne pas reprendre\\) :[^\\n]*\\b${first.id}\\b`));
		expect(prompt).toContain('other-chapter-sheet');
		expect(prompt).toContain(`Autres fiches de ce chapitre : ${second.title}`);
	});

	it('updates a whole chapter, which may gain a sheet', () => {
		const prompt = updatePrompt(update, { ...chapter });
		expect(prompt).toContain('Tu mets à jour les fiches de ce chapitre');
		expect(prompt).toContain('au même format ("pocketclass/chapter@1")');
		expect(prompt).toContain("Garde l'ordre des fiches");
		expect(prompt).toContain('commence par "mathematiques-3e-"');
		expect(prompt).not.toContain('Autres fiches de ce chapitre');
		expect(prompt).toContain('(à ne pas reprendre) : other-chapter-sheet.');
	});

	it('says what to change, or to apply the rules when nothing is asked', () => {
		expect(updatePrompt({ ...update, request: 'ajoute des schémas' }, sheet)).toContain(
			"Ce qu'il faut changer : ajoute des schémas."
		);
		expect(updatePrompt(update, sheet)).toContain(
			"Ce qu'il faut changer : réécris la fiche en appliquant toutes les règles ci-dessous."
		);
	});

	it('speaks to an adult and asks for a lesson at the « Formation » level', () => {
		const prompt = updatePrompt({ ...update, grade: 'Formation' }, sheet);
		expect(prompt).toContain('Tu mets à jour une fiche de cours pour un apprenant adulte');
		expect(prompt).toContain('un cours pour découvrir la notion');
		expect(prompt).toContain('```mermaid');
	});

	it('says where the import refuses « -> », where "warnings" goes and how Mermaid marks static and abstract', () => {
		const prompt = sheetPrompt(ctx);
		expect(prompt).toContain("La suite « -> » est refusée à l'import");
		expect(prompt).toContain('"warnings" se place à la racine du JSON');
		expect(coursePrompt(course)).toContain('"warnings" se place à la racine du JSON');
		expect(sheetPrompt({ ...ctx, grade: 'Formation' })).toContain('« +area() number* »');
	});

	it('gives every prompt of a subject its « fil rouge » of examples', () => {
		const exampleDomain = 'boutique en ligne : Order, Payment, Customer';
		const rule = `Fil rouge de cette matière : ${exampleDomain}. Il sert à la compréhension`;
		expect(sheetPrompt({ ...ctx, exampleDomain })).toContain(rule);
		expect(coursePrompt({ ...course, exampleDomain })).toContain(rule);
		expect(sheetPrompt({ ...ctx, exampleDomain })).toContain(
			'« Nouveaux objets du fil rouge : … »'
		);
		// Without one: an adult course keeps one domain and names it; a school sheet says nothing.
		const adult = coursePrompt({ ...course, grade: 'Formation' });
		expect(adult).toContain('propre à la matière ou au cours joint');
		expect(adult).toContain('« Fil rouge : … »');
		expect(adult).not.toContain('boutique en ligne');
		expect(sheetPrompt(ctx)).not.toContain('Fil rouge');
	});

	it('keeps every name the same everywhere, code names exact', () => {
		expect(sheetPrompt(ctx)).toContain('Cohérence des noms');
		const training = sheetPrompt({ ...ctx, grade: 'Formation' });
		expect(training).toContain('Cohérence des noms');
		expect(training).toContain('Noms du code exacts');
		expect(training).toContain('« participant o as o : Order »');
		expect(training).toContain('les mêmes noms de classes et de méthodes');
		expect(sheetPrompt(ctx)).not.toContain('participant');
		expect(sheetPrompt(ctx)).not.toContain('Noms du code exacts');
	});

	it('never lets the AI teach the Mermaid syntax as text', () => {
		const training = sheetPrompt({ ...ctx, grade: 'Formation' });
		expect(training).toContain("Mermaid n'est qu'un outil de dessin");
		expect(training).toContain('« losange plein du côté du tout »');
		expect(sheetPrompt(ctx)).not.toContain('Mermaid');
	});
});
