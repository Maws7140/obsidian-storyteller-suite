# Contributing to Storyteller Suite

Thank you for your interest in contributing to Storyteller Suite! This document provides guidelines for contributing.

## Translation Contributions

We welcome translations for Storyteller Suite! This is one of the easiest ways to contribute and help make the plugin accessible to more users.

### Quick Start

1. Read the [Translation Guide](TRANSLATION_GUIDE.md) for the rules and the checking commands
2. Copy `src/i18n/locales/en.json` to `src/i18n/locales/{your-language-code}.json`
3. Translate the values and leave the keys as they are
4. Register the file in `src/i18n/strings.ts` (see the guide)
5. Run `npm test -- test/i18n` to check the file
6. Load the plugin, switch language, and read through the main screens
7. Submit a pull request

Run `node scripts/i18n-report.mjs` to see how complete each language currently is, or
`node scripts/i18n-report.mjs <code>` to list the keys one language is missing.
There is no template file to keep in step: `en.json` is the reference, and the test
suite keeps every translation aligned with it.

Interface text is translated; frontmatter property names, fixed note headings and
relationship identifiers stay in English on disk because existing notes and queries
depend on them. The guide explains this in full.

## Code Contributions

### Development Setup

1. Clone the repository
2. Install dependencies: `npm install`
3. Run development build: `npm run dev`
4. Make your changes
5. Test thoroughly
6. Submit a pull request

### Code Style

- Follow existing code patterns
- Use TypeScript for type safety
- Add comments for complex logic
- Keep functions focused and small

## Reporting Issues

When reporting bugs or requesting features:

1. Check if the issue already exists
2. Provide clear steps to reproduce
3. Include relevant error messages
4. Specify your environment (OS, Obsidian version, plugin version)

## Pull Request Process

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Update documentation if needed
6. Submit a pull request with a clear description

## Questions?

- Open an issue on GitHub
- Check existing documentation
- Review the Translation Guide for translation-specific questions

Thank you for contributing!

