import { defineConfig } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';
import { DEFAULT_BRANDS } from 'eslint-plugin-obsidianmd/dist/lib/rules/ui/brands.js';
import { DEFAULT_ACRONYMS } from 'eslint-plugin-obsidianmd/dist/lib/rules/ui/acronyms.js';

export default defineConfig([
	// Same type-aware rules as Obsidian Workflows v1.2.3 (8167cae).
	// Retain the recommended rules even where the hosted run relaxes them.
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
		linterOptions: { noInlineConfig: true },
	},
	...obsidianmd.configs.recommended,
	{
		files: ['src/**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx}'],
		rules: {
			'no-eval': 'error',
			'no-implied-eval': 'error',
			'no-unsanitized/method': 'error',
			'no-unsanitized/property': 'error',
			'obsidianmd/regex-lookbehind': 'error',
			'obsidianmd/no-forbidden-elements': 'error',
			'obsidianmd/settings-tab/no-manual-html-headings': 'error',
			'obsidianmd/settings-tab/no-problematic-settings-headings': 'error',
			'obsidianmd/sample-names': 'error',
			'obsidianmd/no-sample-code': 'error',
			'obsidianmd/platform': 'error',
			'obsidianmd/no-plugin-as-component': 'error',
			'obsidianmd/detach-leaves': 'error',
			'obsidianmd/no-static-styles-assignment': 'error',
			'obsidianmd/no-view-references-in-plugin': 'error',
			'obsidianmd/no-unsupported-api': 'error',
			// The rule replaces its defaults. Extend them only with proper names and acronyms.
			'obsidianmd/ui/sentence-case': ['error', {
				brands: [
					...DEFAULT_BRANDS,
					'Storyteller', 'Storyteller Suite', 'Ko-fi', 'Leaflet',
					'Gregorian', 'Map Ink', 'Partylog', 'Lorelog', 'GeoJSON', 'January',
				],
				acronyms: [
					...DEFAULT_ACRONYMS,
					'AH', 'CE', 'BCE', 'BC', 'AD', 'ACW', 'AF',
					'DM', 'HP', 'NPC', 'GPX',
				],
			}],
		},
	},
]);
