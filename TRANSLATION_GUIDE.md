# Translation Guide for Storyteller Suite

Thank you for helping translate Storyteller Suite. This guide covers what is safe
to translate, where the text lives, and how to check your work before opening a
pull request.

## What is translated, and what stays English

Storyteller Suite splits user-facing text into two groups.

**Interface text is translated.** Buttons, tab names, settings labels and
descriptions, notices, empty states, column headers and tooltips are read from
`src/i18n/locales/{code}.json` and never written into a note.

A group of older screens still build their labels directly in TypeScript. Those
show English whatever language you choose, and moving them into `en.json` is an
open code task, not a translation gap. `docs`-level detail is in the section
[Reporting an untranslated string](#reporting-an-untranslated-string).

**Stored data stays English.** Notes written to your vault keep English keys and
headings, no matter which interface language you use:

- Frontmatter property names: `story`, `entityType`, `relationships`, `mapmarkers`
- Fixed note headings: `## Description`, `## Backstory`, `## History`, `## Beats`
- Relationship identifiers on disk: `parent`, `loves`, `loyal-to`, `secret`
- Entity identifiers in filenames, folder placeholders and templates

This is deliberate, not an oversight. Those values are the data contract. Bases
queries, Dataview queries, templates, custom fields and the relationship graph all
read them by exact name, and every vault written before this version already has
them. Translating them would break existing notes and every query built on them.

So the label you read is translated while the value on disk is not: the interface
shows 父母 and the note stores `parent`. If you find an interface string that
still shows English, that is a bug in the plugin code rather than a translation
gap, and it is worth an issue.

## Quick start

1. Copy `src/i18n/locales/en.json` to `src/i18n/locales/{your-language-code}.json`
2. Translate the values and leave every key exactly as it is
3. Register the file in `src/i18n/strings.ts` (see below)
4. Run `npm test -- test/i18n` to check the file
5. Run the plugin, switch to your language, and read through the main screens
6. Open a pull request

## Language codes

Use ISO 639-1 two-letter codes, or a script suffix when two variants differ:
`es`, `fr`, `de`, `pt`, `ja`, `ko`, `zh` for Simplified Chinese, `zh-Hant` for
Traditional Chinese.

## Where the files live

```
src/i18n/locales/
├── en.json   English, the reference. Every key starts here.
├── de.json   German
├── es.json   Spanish
├── fr.json   French
└── zh.json   Chinese (Simplified)
```

## Rules

### Keep the keys

Copy keys from `en.json` verbatim. Do not add, rename or reorder them, and do not
translate a key. A key that English does not define fails the test suite, and a
duplicated key is silently dropped by the JSON parser, so the suite checks that
too.

### Order matches English

Write the file in the same order as `en.json`. It makes review and future updates
much easier, and `scripts/i18n-report.mjs` prints missing keys in that order.

### Keep placeholders

`{0}`, `{1}` and `{2}` are filled in at runtime in the order the code passes its
arguments. Keep the exact tokens. You may move them to fit your grammar.

```json
"storyCreated": "Story \"{0}\" created and activated."
```

```json
"storyCreated": "故事 \"{0}\" 已创建并启用。"
```

Some strings describe folder templates and contain `{storyName}`, `{storySlug}`,
`{storyId}`, `{bookName}` or `{story*}`. Those are literal text the reader types
into a settings field, so copy them unchanged.

Never invent a placeholder that English does not use. The test suite compares
placeholder sets and fails on invented tokens.

### Escape what JSON needs

`\"` for a double quote inside a string, `\\n` for a newline, `\\` for a
backslash. Save as UTF-8. Two-space indentation, as in `en.json`.

### Missing keys are allowed, wrong keys are not

A language may leave keys out; the interface falls back to English for those. A
partly translated language is welcome and safe to ship. What it must not do is
define keys that English no longer has, because those are dead weight from a
renamed feature.

Chinese is the one language kept complete: `zh.json` must contain every English
key, so the suite fails if a new English string arrives without its Chinese text.

### Plurals

Three count strings handle plurals in code: `showingXNodes`, `showingXEdges` and
`foundXTemplates`. English appends an `s` when the count is not 1; every other
language gets its translated string exactly as written. Write those three so they
read correctly for any number, which Chinese does naturally (共 3 个节点).

## Registering the language

Add an import and one registry line in `src/i18n/strings.ts`:

```typescript
import enJson from './locales/en.json';
import zhJson from './locales/zh.json';
import ptJson from './locales/pt.json';

const languageRegistry: Record<string, Record<string, string>> = {
  en: enJson,
  zh: zhJson,
  pt: ptJson,
};
```

The dropdown reads from the registry and from `languageNames`, so add a display
name if your code is not there yet:

```typescript
pt: 'Portuguese (Português)',
```

The test suite fails if the registry and the files in `src/i18n/locales/`
disagree, so you cannot register a file that is missing or forget to register one
you added.

## Checking your work

| Command | What it does |
| --- | --- |
| `npm run i18n:report` | Coverage of every language |
| `node scripts/i18n-report.mjs pt` | Lists the keys `pt` is still missing |
| `npm test -- test/i18n` | Runs the locale checks: stale keys, placeholders, duplicates, registry, README table |
| `npm run lint:obsidian` | Style rules the plugin must satisfy |

Then load the plugin in a test vault, set the language, and walk the screens:
dashboard tabs, settings tab, an entity modal, the relationship editor, writing
and compile, maps, and the calendar.

## Reporting an untranslated string

If a screen shows English while the interface is set to your language, note the
screen and the text. Either the string is missing from the JSON file, or the
plugin still hardcodes it in a `.ts` file. Both are worth an issue, and the second
one is a code change rather than a translation change.

## Getting help

- Read `en.json` next to your file; it is the reference for meaning and context
- Ask in an issue if a string is ambiguous; some are short and depend on context
- Include the file and the code change in your pull request, plus a short note on
  anything you were unsure about
