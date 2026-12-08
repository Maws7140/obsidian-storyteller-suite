import { requireApiVersion, type ButtonComponent } from 'obsidian';

/** Use the modern API where supported and preserve the destructive style on older hosts. */
export function setButtonDestructive(button: ButtonComponent): ButtonComponent {
    if (requireApiVersion('1.13.0')) {
        if (typeof button.setDestructive === 'function') return button.setDestructive();
    }
    button.buttonEl.addClass('mod-warning');
    return button;
}
