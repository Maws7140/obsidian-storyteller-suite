import tsparser from '@typescript-eslint/parser';
import { defineConfig } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';
// The rule replaces its defaults when options are supplied. Extend the lists
// from the locked Obsidian ESLint package rather than losing its vocabulary.
import { DEFAULT_BRANDS } from 'eslint-plugin-obsidianmd/dist/lib/rules/ui/brands.js';
import { DEFAULT_ACRONYMS } from 'eslint-plugin-obsidianmd/dist/lib/rules/ui/acronyms.js';

export default defineConfig([
	{
		ignores: [
			'dist/**',
			'node_modules/**',
			'main.js',
			'main.css',
			'styles.css',
			'styles.css.backup',
			'**/*.backup.ts',
			'src/vendor/**',
			'Obsidian/**',
			'StorytellerSuite/**',
			'screenshots/**',
		],
	},
	...obsidianmd.configs.recommended,
	{
		// Obsidian asks for sentence case in UI text, which is right, but the rule
		// cannot tell a proper noun from a capitalised word. Without this it asks
		// for "storyteller suite", "ko-fi" and "335 bce", which are all wrong.
		// Names and acronyms that genuinely belong capitalised are declared here so
		// the rule can stay on as an error everywhere else.
		files: ['src/**/*.ts', '*.ts'],
		rules: {
			'obsidianmd/ui/sentence-case': ['error', {
				// Product and third-party names only. Do not add ordinary nouns such
				// as "timeline" or "month" here: the rule would then demand they be
				// capitalised everywhere, which is the opposite of sentence case.
				brands: [
					...DEFAULT_BRANDS,
					'Storyteller', 'Storyteller Suite', 'Ko-fi', 'Leaflet',
					'Gregorian', 'Map Ink', 'Partylog', 'Lorelog', 'GeoJSON', 'January',
				],
				// Era and domain abbreviations that are always written capitalised.
				acronyms: [
					...DEFAULT_ACRONYMS,
					'AH', 'CE', 'BCE', 'BC', 'AD', 'ACW', 'AF',
					'DM', 'HP', 'NPC', 'GPX',
				],
			}],
		},
		languageOptions: {
			parser: tsparser,
			parserOptions: {
				project: './tsconfig.json',
				tsconfigRootDir: import.meta.dirname,
				sourceType: 'module',
			},
		},
	},
]);
