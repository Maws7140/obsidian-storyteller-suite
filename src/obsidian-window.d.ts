// Obsidian installs its global DOM helpers on each workspace window. Its API
// declarations expose the globals and Node.win, but omit these Window members.
interface Window {
    createEl: typeof createEl;
    createDiv: typeof createDiv;
    createSpan: typeof createSpan;
}
