import type { ButtonComponent } from 'obsidian';

/**
 * Style a button as destructive, on every Obsidian version we support.
 *
 * `ButtonComponent.setWarning()` is deprecated in favour of `setDestructive()`,
 * but `setDestructive()` only exists from Obsidian 1.13.0 and this plugin's
 * `minAppVersion` is 1.7.2, so calling it directly would throw for anyone on an
 * older build. Feature-detect instead, and fall back to the class the old method
 * applied. Written against a local structural type so that neither the
 * deprecated method nor a version guard comment is needed: suppressing
 * `@typescript-eslint/no-deprecated` is rejected by the Obsidian review
 * preflight.
 */
export function setButtonDestructive(button: ButtonComponent): ButtonComponent {
    const modern = button as ButtonComponent & { setDestructive?: () => ButtonComponent };
    if (typeof modern.setDestructive === 'function') {
        return modern.setDestructive();
    }
    button.buttonEl.addClass('mod-warning');
    return button;
}
