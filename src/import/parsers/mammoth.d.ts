// Optional DOCX converter. The importer handles an unavailable module at runtime.
declare module 'mammoth' {
    export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<{
        value: string;
        messages: Array<{ message?: string; type?: string }>;
    }>;
}
