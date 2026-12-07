import { App, Modal, Setting, ButtonComponent } from 'obsidian';
import { PlatformUtils } from '../utils/PlatformUtils';
import { singleFlight } from '../utils/SingleFlight';
import { setButtonDestructive } from '../utils/ButtonStyles';

/**
 * Base class for mobile-responsive modals
 * Provides common mobile adaptations and responsive behavior
 */
export abstract class ResponsiveModal extends Modal {
    protected isFullScreen = false;

    protected createStructuredModalLayout(): {
        rootEl: HTMLElement;
        contentEl: HTMLElement;
        footerEl: HTMLElement;
    } {
        const rootEl = this.contentEl;
        rootEl.empty();
        rootEl.addClass('storyteller-structured-modal-content');
        rootEl.setCssStyles({ display: 'flex' });
        rootEl.setCssStyles({ flexDirection: 'column' });
        rootEl.setCssStyles({ overflow: 'hidden' });
        rootEl.setCssStyles({ paddingBottom: '0' });
        rootEl.setCssStyles({ maxHeight: this.isFullScreen ? '100%' : '80vh' });

        const contentEl = rootEl.createDiv('storyteller-structured-modal-scroll');
        contentEl.setCssStyles({ flex: '1 1 auto' });
        contentEl.setCssStyles({ minHeight: '0' });
        if (!this.isFullScreen) contentEl.setCssStyles({ maxHeight: '75vh' });
        contentEl.setCssStyles({ overflowY: 'auto' });
        contentEl.setCssStyles({ overflowX: 'hidden' });

        const footerEl = rootEl.createDiv('storyteller-modal-footer');
        footerEl.setCssStyles({ flex: '0 0 auto' });
        return { rootEl, contentEl, footerEl };
    }

    protected createFooterButton(
        footerEl: HTMLElement,
        text: string,
        onClick: () => void | Promise<void>,
        options?: { cta?: boolean; warning?: boolean; title?: string }
    ): HTMLButtonElement {
        const button = new ButtonComponent(footerEl);
        button.setButtonText(text);
        button.buttonEl.addClass('storyteller-modal-btn');
        button.buttonEl.setAttr('type', 'button');
        if (options?.cta) button.setCta();
        if (options?.warning) setButtonDestructive(button);
        if (options?.title) button.buttonEl.setAttr('title', options.title);
        // A busy button ignores repeat clicks, so Save or Create cannot run twice.
        button.onClick(singleFlight(
            async () => { await onClick(); },
            busy => { button.setDisabled(busy); }
        ));
        return button.buttonEl;
    }

    constructor(app: App) {
        super(app);
        this.setupMobileAdaptations();
    }

    /**
     * Sets up mobile-specific adaptations for the modal
     */
    private setupMobileAdaptations(): void {
        // Apply mobile CSS classes
        const mobileClasses = PlatformUtils.getMobileCssClasses();
        mobileClasses.forEach(className => {
            this.modalEl.addClass(className);
        });

        // Add responsive modal class
        this.modalEl.addClass('storyteller-responsive-modal');

        // Set up full-screen modal for mobile
        if (PlatformUtils.shouldUseFullScreenModals()) {
            this.isFullScreen = true;
            this.modalEl.addClass('mobile-fullscreen');
        }

        // Add platform-specific classes
        if (PlatformUtils.isMobile()) {
            this.modalEl.addClass('mobile-optimized');
        }

        if (PlatformUtils.isTablet()) {
            this.modalEl.addClass('tablet-optimized');
        }

        // Set up pointer event handlers for stylus support (S-Pen, Apple Pencil, etc.)
        this.setupPointerEvents();
    }

    /**
     * Sets up pointer event handlers for stylus support
     * Handles both touch and stylus input (S-Pen, Apple Pencil, etc.)
     */
    private setupPointerEvents(): void {
        if (!PlatformUtils.isMobile()) return;

        // Handle pointer down for stylus-specific interactions
        this.modalEl.addEventListener('pointerdown', (evt: PointerEvent) => {
            // Check if this is a stylus/pen input
            if (evt.pointerType === 'pen') {
                // Trigger lighter haptic feedback for stylus
                this.triggerHapticFeedback('light');
            }
        });

        // Handle pointer move for stylus hover states (S-Pen supports hover)
        this.modalEl.addEventListener('pointermove', (evt: PointerEvent) => {
            if (evt.pointerType === 'pen') {
                // Stylus is hovering - we could add visual feedback here if needed
                // S-Pen supports hover detection without contact
            }
        });

        // Prevent default touch behaviors that might interfere with stylus
        this.modalEl.addEventListener('touchstart', (evt: TouchEvent) => {
            // Allow stylus to work smoothly
            if (evt.touches.length === 1) {
                // Single touch/stylus - don't prevent default to allow native behavior
                return;
            }
        }, { passive: true });
    }

    /**
     * Enhanced onOpen method with mobile optimizations
     */
    onOpen(): void {
        this.setupMobileLayout();
        void super.onOpen();
    }

    /**
     * Sets up mobile-specific layout optimizations
     */
    private setupMobileLayout(): void {
        const { contentEl } = this;
        
        // Apply mobile padding
        if (PlatformUtils.isMobile()) {
            contentEl.setCssStyles({ padding: PlatformUtils.getModalPadding() });
        }

        // Add touch-friendly scrolling
        if (PlatformUtils.isMobile()) {
            contentEl.setCssStyles({ overflowY: 'auto' });
        }

        // Handle safe areas on iOS
        if (PlatformUtils.isIOS()) {
            contentEl.setCssStyles({ paddingTop: 'env(safe-area-inset-top, 0)' });
            contentEl.setCssStyles({ paddingBottom: 'env(safe-area-inset-bottom, 0)' });
        }
    }

    /**
     * Creates a mobile-optimized setting with proper touch targets
     * @param container Container element
     * @param name Setting name
     * @param desc Setting description
     * @returns Setting instance
     */
    protected createMobileSetting(container: HTMLElement, name: string, desc: string): Setting {
        const setting = new Setting(container)
            .setName(name)
            .setDesc(desc);

        // Add mobile-friendly styling
        if (PlatformUtils.isMobile()) {
            setting.settingEl.addClass('mobile-setting');
            
            // Ensure minimum touch target size
            const touchTargetSize = PlatformUtils.getTouchTargetSize();
            setting.settingEl.setCssStyles({ minHeight: `${touchTargetSize}px` });
        }

        return setting;
    }

    /**
     * Creates a mobile-optimized button with proper sizing
     * @param text Button text
     * @param callback Click callback
     * @param isPrimary Whether this is a primary action button
     * @returns ButtonComponent
     */
    protected createMobileButton(text: string, callback: () => void, isPrimary = false): ButtonComponent {
        const button = new ButtonComponent(createEl('button'))
            .setButtonText(text)
            .onClick(callback);

        // Mobile-specific styling
        if (PlatformUtils.isMobile()) {
            const touchTargetSize = PlatformUtils.getTouchTargetSize();
            button.buttonEl.setCssStyles({ minHeight: `${touchTargetSize}px` });
            button.buttonEl.setCssStyles({ minWidth: `${touchTargetSize}px` });
            button.buttonEl.setCssStyles({ fontSize: `${1.1 * PlatformUtils.getFontScaling()}rem` });
            button.buttonEl.addClass('mobile-button');
            
            if (isPrimary) {
                button.buttonEl.addClass('mobile-button-primary');
            }
        }

        return button;
    }

    /**
     * Creates a mobile-optimized text area with proper sizing
     * @param container Container element
     * @param placeholder Placeholder text
     * @param value Initial value
     * @param onChange Change callback
     * @returns HTMLTextAreaElement
     */
    protected createMobileTextArea(
        container: HTMLElement, 
        placeholder: string, 
        value: string, 
        onChange: (value: string) => void
    ): HTMLTextAreaElement {
        const textarea = container.createEl('textarea', {
            attr: { placeholder },
            value
        });

        // Mobile optimizations
        if (PlatformUtils.isMobile()) {
            textarea.addClass('mobile-textarea');
            textarea.setCssStyles({ fontSize: `${1.1 * PlatformUtils.getFontScaling()}rem` });
            textarea.setCssStyles({ minHeight: '120px' }); // Taller for mobile
            textarea.setCssStyles({ padding: '12px' }); // Larger padding
            
            // Enable better mobile editing
            textarea.setAttribute('autocapitalize', 'sentences');
            textarea.setAttribute('spellcheck', 'true');
        }

        textarea.addEventListener('input', () => onChange(textarea.value));
        return textarea;
    }

    /**
     * Creates a mobile-optimized input field
     * @param container Container element
     * @param type Input type
     * @param placeholder Placeholder text
     * @param value Initial value
     * @param onChange Change callback
     * @returns HTMLInputElement
     */
    protected createMobileInput(
        container: HTMLElement,
        type: string,
        placeholder: string,
        value: string,
        onChange: (value: string) => void
    ): HTMLInputElement {
        const input = container.createEl('input', {
            type,
            attr: { placeholder },
            value
        });

        // Mobile optimizations
        if (PlatformUtils.isMobile()) {
            input.addClass('mobile-input');
            const touchTargetSize = PlatformUtils.getTouchTargetSize();
            input.setCssStyles({ minHeight: `${touchTargetSize}px` });
            input.setCssStyles({ fontSize: `${1.1 * PlatformUtils.getFontScaling()}rem` });
            input.setCssStyles({ padding: '12px' });
        }

        input.addEventListener('input', () => onChange(input.value));
        return input;
    }

    /**
     * Creates a mobile-friendly button bar at the bottom of the modal
     * @param buttons Array of button configurations
     */
    protected createMobileButtonBar(buttons: Array<{
        text: string;
        callback: () => void;
        isPrimary?: boolean;
        isDestructive?: boolean;
    }>): HTMLElement {
        const buttonBar = this.contentEl.createEl('div', { cls: 'mobile-button-bar' });

        // On mobile, stack buttons vertically or use horizontal layout for tablets
        if (PlatformUtils.isMobile() && !PlatformUtils.isTablet()) {
            buttonBar.addClass('vertical-button-bar');
        } else {
            buttonBar.addClass('horizontal-button-bar');
        }

        buttons.forEach(buttonConfig => {
            const button = this.createMobileButton(
                buttonConfig.text, 
                buttonConfig.callback,
                buttonConfig.isPrimary
            );

            if (buttonConfig.isDestructive) {
                button.buttonEl.addClass('mod-warning');
            }

            buttonBar.appendChild(button.buttonEl);
        });

        return buttonBar;
    }

    /**
     * Triggers haptic feedback if available and appropriate
     * @param type Type of haptic feedback ('light', 'medium', 'heavy')
     */
    protected triggerHapticFeedback(type: 'light' | 'medium' | 'heavy' = 'light'): void {
        if (!PlatformUtils.shouldUseHapticFeedback()) return;

        // Use the navigator.vibrate API if available (Android)
        if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
            const duration = type === 'light' ? 10 : type === 'medium' ? 20 : 50;
            navigator.vibrate(duration);
        }
    }

    /**
     * Handles mobile-specific keyboard events
     * @param evt Keyboard event
     */
    protected handleMobileKeyboard(evt: KeyboardEvent): void {
        // On mobile, Enter key might behave differently
        if (PlatformUtils.isMobile() && evt.key === 'Enter') {
            // Prevent default behavior in some cases
            if (evt.target instanceof HTMLTextAreaElement) {
                // Allow normal behavior in text areas
                return;
            }
            
            // For other inputs, trigger haptic feedback
            this.triggerHapticFeedback('light');
        }
    }

    /**
     * Shows a mobile-friendly loading state
     * @param show Whether to show loading state
     */
    protected showMobileLoading(show: boolean): void {
        if (show) {
            this.contentEl.addClass('mobile-loading');
            // Could add a spinner or loading animation here
        } else {
            this.contentEl.removeClass('mobile-loading');
        }
    }
}
