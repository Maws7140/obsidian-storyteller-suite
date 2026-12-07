/** Remove only a matching object from a frontmatter list, keeping other entries intact. */
export function removeFrontmatterEntryById(
    frontmatter: Record<string, unknown>,
    field: string,
    id: string | undefined,
    key = 'id',
): void {
    const entries: unknown = frontmatter[field];
    if (id === undefined || !Array.isArray(entries)) return;
    frontmatter[field] = entries.filter((entry: unknown) =>
        typeof entry !== 'object' || entry === null || (entry as Record<string, unknown>)[key] !== id,
    );
}
