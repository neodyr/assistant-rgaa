import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

// Porte les helpers et les méthodologies du RGAA 4.1.2 vers les tests
// RGAA 5 dont l'intitulé est identique ou quasi identique.
// Produit data/helpers/5.json, complète data/instructions/5.json et
// écrit un rapport de correspondance dans doc/rgaa5-mapping.json.

const dataDir = path.resolve(import.meta.dirname, '..', 'data');

const reference4 = JSON.parse(
	await readFile(path.join(dataDir, 'references', '4-2023.json'), 'utf8')
);
const reference5 = JSON.parse(
	await readFile(path.join(dataDir, 'references', '5.json'), 'utf8')
);
const helpers4 = JSON.parse(
	await readFile(path.join(dataDir, 'helpers', '4-2023.json'), 'utf8')
);
const instructions4 = JSON.parse(
	await readFile(path.join(dataDir, 'instructions', '4-2023.json'), 'utf8')
);
const instructions5 = JSON.parse(
	await readFile(path.join(dataDir, 'instructions', '5.json'), 'utf8')
);

const normalize = (html) =>
	html
		.replaceAll(/<[^>]+>/g, ' ')
		.replaceAll(/&[a-z]+;/g, ' ')
		.normalize('NFD')
		.replaceAll(/\p{M}/gu, '')
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, ' ')
		.trim();

const bigrams = (text) => {
	const grams = new Set();
	for (let i = 0; i < text.length - 1; i++) {
		grams.add(text.slice(i, i + 2));
	}
	return grams;
};

const similarity = (a, b) => {
	const gramsA = bigrams(a);
	const gramsB = bigrams(b);
	let intersection = 0;
	for (const gram of gramsA) {
		if (gramsB.has(gram)) {
			intersection++;
		}
	}
	return (2 * intersection) / (gramsA.size + gramsB.size);
};

const tests4 = reference4.themes.flatMap((theme) =>
	theme.criteria.flatMap((criterion) => criterion.tests)
);
const tests5 = reference5.themes.flatMap((theme) =>
	theme.criteria.flatMap((criterion) => criterion.tests)
);

const normalized4 = tests4.map((test) => ({
	id: test.id,
	normalized: normalize(test.title)
}));

const helpers5 = {};
const mapping = [];
let exactMatches = 0;
let fuzzyMatches = 0;

for (const test of tests5) {
	const normalized = normalize(test.title);
	let match = normalized4.find(
		(candidate) => candidate.normalized === normalized
	);
	let score = 1;

	if (!match) {
		const scored = normalized4
			.map((candidate) => ({
				candidate,
				score: similarity(normalized, candidate.normalized)
			}))
			.sort((a, b) => b.score - a.score);

		// Correspondance floue acceptée uniquement si le meilleur candidat
		// est nettement au-dessus du seuil et devance clairement le second.
		if (scored[0].score >= 0.9 && scored[0].score - scored[1].score >= 0.02) {
			match = scored[0].candidate;
			score = scored[0].score;
			fuzzyMatches++;
		}
	} else {
		exactMatches++;
	}

	mapping.push({
		rgaa5: test.id,
		rgaa4: match ? match.id : null,
		score: match ? Number(score.toFixed(3)) : null
	});

	if (match) {
		if (helpers4[match.id]?.length) {
			helpers5[test.id] = helpers4[match.id];
		}

		if (instructions4[match.id] && !instructions5[test.id]) {
			instructions5[test.id] = instructions4[match.id];
		}
	}
}

await writeFile(
	path.join(dataDir, 'helpers', '5.json'),
	`${JSON.stringify(helpers5, null, '\t')}\n`
);
await writeFile(
	path.join(dataDir, 'instructions', '5.json'),
	`${JSON.stringify(instructions5, null, '\t')}\n`
);
await writeFile(
	path.resolve(import.meta.dirname, '..', 'doc', 'rgaa5-mapping.json'),
	`${JSON.stringify(mapping, null, '\t')}\n`
);

console.log(
	`Tests RGAA 5 : ${tests5.length}. ` +
		`Correspondances exactes : ${exactMatches}, floues : ${fuzzyMatches}.`
);
console.log(
	`helpers/5.json : ${Object.keys(helpers5).length} tests avec helpers.`
);
console.log(
	`instructions/5.json : ${Object.keys(instructions5).length} tests avec méthodologie.`
);
console.log('Rapport : doc/rgaa5-mapping.json');
