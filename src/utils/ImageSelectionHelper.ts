/**
 * ImageSelectionHelper - Reusable helper for image selection across all modals
 * Provides two options: Gallery selection and File upload from computer
 */

import { App, Setting, Notice } from 'obsidian';
import StorytellerSuitePlugin from '../main';
import { GalleryImageSuggestModal } from '../modals/GalleryImageSuggestModal';
import { t } from '../i18n/strings';

export interface ImageSelectionOptions {
    /** Current image path to display */
    currentPath?: string;
    /** Callback when image is selected */
    onSelect: (imagePath: string | undefined) => void;
    /** Description element to update with current path */
    descriptionEl?: HTMLElement;
    /** Whether to trigger tile generation for uploaded images (for map images only) */
    enableTileGeneration?: boolean;
}

/**
 * Add image selection buttons to a Setting
 * Provides Gallery and Upload options
 */
export function addImageSelectionButtons(
    setting: Setting,
    app: App,
    plugin: StorytellerSuitePlugin,
    options: ImageSelectionOptions
): void {
    const { onSelect, descriptionEl, enableTileGeneration = false } = options;

    // Gallery selection button
    setting.addButton(button => button
        .setButtonText(t('select'))
        .setTooltip(t('selectFromGallery'))
        .onClick(() => {
            new GalleryImageSuggestModal(app, plugin, (selectedImage) => { void (async () => {
                const path = selectedImage ? selectedImage.filePath : '';
                onSelect(path || undefined);
                if (descriptionEl) {
                    descriptionEl.setText(t('currentValue', path || t('none')));
                }
                
                // Trigger tile generation for map images if enabled
                // For map images, always force tile generation regardless of size threshold
                if (enableTileGeneration && path) {
                    try {
                        
                        const imageData = await app.vault.adapter.readBinary(path);
                        plugin.maybeTriggerTileGeneration(path, imageData, true).catch((error) => {
                            
                            new Notice(t('imageSelectionHelperWarningFailedToStartTile'));
                        });
                    } catch {
                        
                        new Notice(t('imageSelectionHelperWarningCouldNotReadImage'));
                    }
                }
            })(); }).open();
        }));

    // File upload button (from computer)
    setting.addButton(button => button
        .setButtonText(t('upload'))
        .setTooltip(t('uploadImage'))
        .onClick(async () => {
            const fileInput = createEl('input');
            fileInput.type = 'file';
            fileInput.accept = 'image/*';
            fileInput.onchange = async () => {
                const file = fileInput.files?.[0];
                if (file) {
                    try {
                        // Ensure upload folder exists
                        await plugin.ensureFolder(plugin.settings.galleryUploadFolder);
                        
                        // Create unique filename
                        const timestamp = Date.now();
                        const sanitizedName = file.name.replace(/[^\w\s.-]/g, '').replace(/\s+/g, '_');
                        const fileName = `${timestamp}_${sanitizedName}`;
                        const filePath = `${plugin.settings.galleryUploadFolder}/${fileName}`;
                        
                        // Read file as array buffer
                        const arrayBuffer = await file.arrayBuffer();

                        // Save to vault
                        await app.vault.createBinary(filePath, arrayBuffer);

                        // Register uploaded image in gallery so it appears in future selections
                        const imageTitle = sanitizedName.replace(/\.[^/.]+$/, ''); // Remove extension for title
                        await plugin.addGalleryImage({ filePath: filePath, title: imageTitle });

                        // Trigger tile generation for map images if enabled
                        // For map images, always force tile generation regardless of size threshold
                        if (enableTileGeneration) {
                            
                            plugin.maybeTriggerTileGeneration(filePath, arrayBuffer, true).catch((error) => {
                                
                                new Notice(t('imageSelectionHelperWarningFailedToStartTile'));
                            });
                        } else {
                        	// intentional
                            
                        }

                        // Call callback with new path
                        onSelect(filePath);
                        if (descriptionEl) {
                            descriptionEl.setText(t('currentValue', filePath));
                        }
                        
                        new Notice(t('imageUploaded', fileName));
                    } catch {
                        
                        new Notice(t('errorUploadingImage'));
                    }
                }
            };
            fileInput.click();
        }));
}

