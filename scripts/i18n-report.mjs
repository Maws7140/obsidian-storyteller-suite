import { coverage, localeCodes, readLocale } from './i18n-locales.mjs';

const english = readLocale('en');
const rows = localeCodes().map(code => {
    const stats = coverage(english, readLocale(code));
    return { code, ...stats };
});

for (const row of rows) {
    console.log(`${row.code.padEnd(4)} ${String(row.translated).padStart(5)}/${row.total} ${String(row.percent).padStart(4)}% translated, ${row.missing.length} missing`);
}

const target = process.argv[2];
if (target) {
    const row = rows.find(entry => entry.code === target);
    if (!row) throw new Error(`Unknown locale: ${target}. Available: ${rows.map(entry => entry.code).join(', ')}`);
    if (row.missing.length === 0) console.log(`\n${target}: nothing missing.`);
    else console.log(`\n${target} is missing ${row.missing.length} keys:\n${row.missing.join('\n')}`);
}
