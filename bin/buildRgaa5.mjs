import {readFile, readdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

// Génère les fichiers de données de l'extension pour le RGAA 5
// à partir des sources officielles du dépôt DISIC/teleservice-conformite.
//
// Usage : node bin/buildRgaa5.mjs [chemin-du-dossier-rgaa]
// Le dossier source est celui du dépôt DISIC (rgaa/), contenant
// data/5/criteres.json et content/criteres/.

const sourceDir = process.argv[2] || '/tmp/rgaa5/tsc/rgaa';
const outDir = path.resolve(import.meta.dirname, '..', 'data');

const escapeHtml = (text) =>
	text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const inlineMarkdown = (text) => {
	const codes = [];
	let html = escapeHtml(text).replaceAll(/`([^`]+)`/g, (match, code) => {
		codes.push(code);
		return `\uE000${codes.length - 1}\uE000`;
	});

	html = html
		.replaceAll(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
		.replaceAll(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		.replaceAll(/\*([^*]+)\*/g, '<em>$1</em>');

	return html.replaceAll(
		/\uE000(\d+)\uE000/g,
		(match, i) => `<code>${codes[i]}</code>`
	);
};

// Conversion Markdown -> HTML volontairement minimale : paragraphes,
// listes, titres et éléments en ligne utilisés par les sources RGAA 5.
const markdownToHtml = (markdown) => {
	const blocks = markdown.split(/\n{2,}/);
	const html = [];

	for (const block of blocks) {
		const trimmed = block.trim();
		if (!trimmed) {
			continue;
		}

		if (/^#{1,6}\s/.test(trimmed)) {
			const level = trimmed.match(/^#+/)[0].length;
			const text = trimmed.replace(/^#+\s*/, '');
			html.push(
				`<h${Math.min(level + 2, 6)}>${inlineMarkdown(text)}</h${Math.min(level + 2, 6)}>`
			);
			continue;
		}

		const lines = trimmed.split('\n');

		if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
			const items = lines
				.map(
					(line) =>
						`<li>${inlineMarkdown(line.replace(/^\s*[-*]\s+/, ''))}</li>`
				)
				.join('\n');
			html.push(`<ul>\n${items}\n</ul>`);
			continue;
		}

		if (lines.every((line) => /^\s*\d+[.)]\s+/.test(line))) {
			const items = lines
				.map(
					(line) =>
						`<li>${inlineMarkdown(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>`
				)
				.join('\n');
			html.push(`<ol>\n${items}\n</ol>`);
			continue;
		}

		html.push(`<p>${inlineMarkdown(trimmed)}</p>`);
	}

	return html.join('\n');
};

const paragraph = (text) => `<p>${inlineMarkdown(text)}</p>\n`;

const testTitle = (test) => {
	let html = paragraph(test.title);

	if (test.conditions?.length) {
		const items = test.conditions
			.map((condition) => `<li>${inlineMarkdown(condition)}</li>`)
			.join('\n');
		html += `<ul>\n${items}\n</ul>\n`;
	}

	return html;
};

const criterionLevel = (criterion) => {
	const levels = new Set(
		(criterion.referentiels.web.appendix?.references || []).map(
			(reference) => reference.level
		)
	);

	return levels.size === 1 ? [...levels][0] : undefined;
};

const wcagReferences = (criterion) => {
	const appendix = criterion.referentiels.web.appendix || {};
	const references = {};

	if (appendix.references?.length) {
		const items = appendix.references
			.map(
				(reference) =>
					`<li>${reference.reference} (${reference.level}) ${escapeHtml(reference.title)}</li>`
			)
			.join('\n');
		references.criteria = `<ul>\n${items}\n</ul>`;
	}

	if (appendix.techniques?.length) {
		const items = appendix.techniques
			.map((technique) => `<li>${escapeHtml(technique)}</li>`)
			.join('\n');
		references.techniques = `<ul>\n${items}\n</ul>`;
	}

	return Object.keys(references).length ? {wcag: references} : undefined;
};

const buildReference = (data) => ({
	name: 'RGAA 5.0 (travaux en cours)',
	version: '5',
	themes: data.topics.map((topic) => ({
		id: String(topic.number),
		title: `${topic.number}. ${topic.title}`,
		criteria: topic.criteria.map((criterion) => {
			const level = criterionLevel(criterion);
			const references = wcagReferences(criterion);
			const notes = criterion.referentiels.web.appendix?.technicalNotes;

			return {
				id: criterion.number,
				title: paragraph(criterion.title),
				...(level ? {level} : {}),
				tests: criterion.referentiels.web.tests.map((test) => ({
					id: test.number,
					title: testTitle(test)
				})),
				...(notes ? {technicalNotes: markdownToHtml(notes)} : {}),
				...(references ? {references} : {})
			};
		})
	}))
});

// Les méthodologies de test sont rédigées dans le corps des fichiers
// Markdown content/criteres/<critère>/web/tests/<n>.md.
const buildInstructions = async (data) => {
	const instructions = {};

	for (const topic of data.topics) {
		for (const criterion of topic.criteria) {
			for (const test of criterion.referentiels.web.tests) {
				const testNumber = test.number.split('.').pop();
				const file = path.join(
					sourceDir,
					'content',
					'criteres',
					criterion.number,
					'web',
					'tests',
					`${testNumber}.md`
				);

				let markdown;
				try {
					markdown = await readFile(file, 'utf8');
				} catch {
					continue;
				}

				const body = markdown.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();
				if (body) {
					instructions[test.number] = {rgaa: markdownToHtml(body)};
				}
			}
		}
	}

	return instructions;
};

const data = JSON.parse(
	await readFile(path.join(sourceDir, 'data', '5', 'criteres.json'), 'utf8')
);

const reference = buildReference(data);
const instructions = await buildInstructions(data);

await writeFile(
	path.join(outDir, 'references', '5.json'),
	`${JSON.stringify(reference, null, '\t')}\n`
);
await writeFile(
	path.join(outDir, 'instructions', '5.json'),
	`${JSON.stringify(instructions, null, '\t')}\n`
);

const testCount = reference.themes.reduce(
	(total, theme) =>
		total +
		theme.criteria.reduce((sum, criterion) => sum + criterion.tests.length, 0),
	0
);

console.log(
	`references/5.json : ${reference.themes.length} thématiques, ` +
		`${reference.themes.reduce((total, theme) => total + theme.criteria.length, 0)} critères, ${testCount} tests.`
);
console.log(
	`instructions/5.json : ${Object.keys(instructions).length} méthodologies de test rédigées.`
);
