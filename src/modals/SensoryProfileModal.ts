import { App, Setting, Notice } from 'obsidian';
import type {
    AmbientSound,
    ColorPalette,
    LocationSensoryProfile,
    SoundProfile,
    TimeVariation
} from '../types';
import type StorytellerSuitePlugin from '../main';
import { ResponsiveModal } from './ResponsiveModal';
import { t } from '../i18n/strings';

export type SensoryProfileModalSubmitCallback = (profile: LocationSensoryProfile) => Promise<void>;

type ColorTemperature = NonNullable<ColorPalette['temperature']>;
type SoundLevel = NonNullable<SoundProfile['soundLevel']>;
type AmbientVolume = NonNullable<AmbientSound['volume']>;
type AmbientFrequency = NonNullable<AmbientSound['frequency']>;
type TimeOfDay = TimeVariation['timeOfDay'];

/**
 * Modal for editing sensory profiles for locations
 * Provides rich sensory descriptions including sight, sound, smell, touch, taste
 * Also includes atmosphere, mood, colors, and time/seasonal variations
 */
export class SensoryProfileModal extends ResponsiveModal {
    profile: LocationSensoryProfile;
    plugin: StorytellerSuitePlugin;
    onSubmit: SensoryProfileModalSubmitCallback;
    locationId: string;
    locationName: string;

    constructor(
        app: App,
        plugin: StorytellerSuitePlugin,
        locationId: string,
        locationName: string,
        profile: LocationSensoryProfile | null,
        onSubmit: SensoryProfileModalSubmitCallback
    ) {
        super(app);
        this.plugin = plugin;
        this.locationId = locationId;
        this.locationName = locationName;
        this.onSubmit = onSubmit;

        this.profile = profile || {
            locationId,
            locationName,
            sensoryDetails: {},
            atmosphere: { mood: '', intensity: 5 },
            mood: { primary: '', intensity: 5 },
            colors: { dominant: [], accent: [], temperature: 'neutral' },
            sounds: { ambient: [], soundLevel: 'moderate' },
            timeVariations: [],
            seasonalVariations: [],
            notes: ''
        };

        this.modalEl.addClass('storyteller-sensory-modal');
    }

    onOpen(): void {
        super.onOpen();

        const { contentEl } = this;
        contentEl.empty();

        contentEl.createEl('h2', {
            text: t('sensoryProfileModalSensoryProfile0', this.locationName)
        });

        // Tabs for different sections
        const tabsContainer = contentEl.createDiv('storyteller-sensory-tabs');
        const tabContent = contentEl.createDiv('storyteller-sensory-tab-content');

        const tabs = [
            { id: 'senses', label: t('sensoryProfileModalFiveSenses2'), render: () => this.renderSensoryDetails(tabContent) },
            { id: 'atmosphere', label: t('sensoryProfileModalAtmosphereMood3'), render: () => this.renderAtmosphere(tabContent) },
            { id: 'colors', label: t('groupModalColors'), render: () => this.renderColors(tabContent) },
            { id: 'sounds', label: t('sensoryProfileModalSounds'), render: () => this.renderSounds(tabContent) },
            { id: 'time', label: t('sensoryProfileModalTimeVariations'), render: () => this.renderTimeVariations(tabContent) },
            { id: 'seasonal', label: t('sensoryProfileModalSeasonal'), render: () => this.renderSeasonalVariations(tabContent) }
        ];

        // Create tab buttons
        tabs.forEach((tab, index) => {
            const button = tabsContainer.createEl('button', {
                text: tab.label,
                cls: index === 0 ? 'storyteller-tab-active' : ''
            });
            button.addEventListener('click', () => {
                tabsContainer.querySelectorAll('button').forEach(b => b.removeClass('storyteller-tab-active'));
                button.addClass('storyteller-tab-active');
                tab.render();
            });
        });

        // Render first tab
        tabs[0].render();

        // Save button
        new Setting(contentEl)
            .addButton(button => button
                .setButtonText(t('save'))
                .setCta()
                .onClick(async () => {
                    await this.onSubmit(this.profile);
                    this.close();
                    new Notice(t('sensoryProfileModalSensoryProfileSaved'));
                }))
            .addButton(button => button
                .setButtonText(t('cancel'))
                .onClick(() => this.close()));
    }

    renderSensoryDetails(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalFiveSenses') });

        if (!this.profile.sensoryDetails) {
            this.profile.sensoryDetails = {};
        }

        // Sight
        new Setting(container)
            .setName(t('sensoryProfileModalSight'))
            .setDesc(t('sensoryProfileModalVisualDetailsColorsLightingWhat'))
            .addTextArea(text => {
                text.setValue(this.profile.sensoryDetails?.sight || '')
                    .onChange(value => {
                        if (!this.profile.sensoryDetails) this.profile.sensoryDetails = {};
                        this.profile.sensoryDetails.sight = value;
                    });
                text.inputEl.rows = 3;
            });

        // Sound
        new Setting(container)
            .setName(t('sensoryProfileModalSound'))
            .setDesc(t('sensoryProfileModalWhatCanBeHeardAmbient'))
            .addTextArea(text => {
                text.setValue(this.profile.sensoryDetails?.sound || '')
                    .onChange(value => {
                        if (!this.profile.sensoryDetails) this.profile.sensoryDetails = {};
                        this.profile.sensoryDetails.sound = value;
                    });
                text.inputEl.rows = 3;
            });

        // Smell
        new Setting(container)
            .setName(t('sensoryProfileModalSmell'))
            .setDesc(t('sensoryProfileModalScentsOdorsFragrancesInThe'))
            .addTextArea(text => {
                text.setValue(this.profile.sensoryDetails?.smell || '')
                    .onChange(value => {
                        if (!this.profile.sensoryDetails) this.profile.sensoryDetails = {};
                        this.profile.sensoryDetails.smell = value;
                    });
                text.inputEl.rows = 3;
            });

        // Touch
        new Setting(container)
            .setName(t('sensoryProfileModalTouch'))
            .setDesc(t('sensoryProfileModalTexturesTemperaturePhysicalSensations'))
            .addTextArea(text => {
                text.setValue(this.profile.sensoryDetails?.touch || '')
                    .onChange(value => {
                        if (!this.profile.sensoryDetails) this.profile.sensoryDetails = {};
                        this.profile.sensoryDetails.touch = value;
                    });
                text.inputEl.rows = 3;
            });

        // Taste
        new Setting(container)
            .setName(t('sensoryProfileModalTaste'))
            .setDesc(t('sensoryProfileModalFlavorsInTheAirTastes'))
            .addTextArea(text => {
                text.setValue(this.profile.sensoryDetails?.taste || '')
                    .onChange(value => {
                        if (!this.profile.sensoryDetails) this.profile.sensoryDetails = {};
                        this.profile.sensoryDetails.taste = value;
                    });
                text.inputEl.rows = 3;
            });
    }

    renderAtmosphere(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalAtmosphereMood') });

        if (!this.profile.atmosphere) {
            this.profile.atmosphere = { mood: '', intensity: 5 };
        }
        if (!this.profile.mood) {
            this.profile.mood = { primary: '', intensity: 5 };
        }

        // Atmosphere mood
        new Setting(container)
            .setName(t('sensoryProfileModalAtmosphereMood2'))
            .setDesc(t('sensoryProfileModalOverallFeelingOfThePlace'))
            .addText(text => text
                .setValue(this.profile.atmosphere?.mood || '')
                .setPlaceholder(t('sensoryProfileModalEGMysteriousPeacefulTense'))
                .onChange(value => {
                    if (!this.profile.atmosphere) this.profile.atmosphere = { mood: '', intensity: 5 };
                    this.profile.atmosphere.mood = value;
                }));

        // Atmosphere emotion
        new Setting(container)
            .setName(t('sensoryProfileModalDominantEmotion'))
            .setDesc(t('sensoryProfileModalPrimaryEmotionEvoked'))
            .addText(text => text
                .setValue(this.profile.atmosphere?.emotion || '')
                .setPlaceholder(t('sensoryProfileModalEGFearWonderNostalgia'))
                .onChange(value => {
                    if (!this.profile.atmosphere) this.profile.atmosphere = { mood: '', intensity: 5 };
                    this.profile.atmosphere.emotion = value;
                }));

        // Atmosphere intensity
        new Setting(container)
            .setName(t('sensoryProfileModalAtmosphereIntensity'))
            .setDesc(t('sensoryProfileModalHowStrongIsTheAtmosphere'))
            .addSlider(slider => slider
                .setLimits(1, 10, 1)
                .setValue(this.profile.atmosphere?.intensity || 5)
                .onChange(value => {
                    if (!this.profile.atmosphere) this.profile.atmosphere = { mood: '', intensity: 5 };
                    this.profile.atmosphere.intensity = value;
                }));

        // Mood primary
        new Setting(container)
            .setName(t('sensoryProfileModalPrimaryMood'))
            .setDesc(t('sensoryProfileModalMainMoodOfTheLocation'))
            .addText(text => text
                .setValue(this.profile.mood?.primary || '')
                .setPlaceholder(t('sensoryProfileModalEGSomberCheerfulOppressive'))
                .onChange(value => {
                    if (!this.profile.mood) this.profile.mood = { primary: '', intensity: 5 };
                    this.profile.mood.primary = value;
                }));

        // Mood secondary
        new Setting(container)
            .setName(t('sensoryProfileModalSecondaryMood'))
            .setDesc(t('sensoryProfileModalSecondaryMoodOptional'))
            .addText(text => text
                .setValue(this.profile.mood?.secondary || '')
                .setPlaceholder(t('sensoryProfileModalEGHopefulMelancholic'))
                .onChange(value => {
                    if (!this.profile.mood) this.profile.mood = { primary: '', intensity: 5 };
                    this.profile.mood.secondary = value;
                }));

        // Mood intensity
        new Setting(container)
            .setName(t('sensoryProfileModalMoodIntensity'))
            .setDesc(t('sensoryProfileModalHowStrongIsTheMood'))
            .addSlider(slider => slider
                .setLimits(1, 10, 1)
                .setValue(this.profile.mood?.intensity || 5)
                .onChange(value => {
                    if (!this.profile.mood) this.profile.mood = { primary: '', intensity: 5 };
                    this.profile.mood.intensity = value;
                }));
    }

    renderColors(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalColorPalette') });

        if (!this.profile.colors) {
            this.profile.colors = { dominant: [], accent: [], temperature: 'neutral' };
        }

        // Dominant colors
        new Setting(container)
            .setName(t('sensoryProfileModalDominantColors'))
            .setDesc(t('sensoryProfileModalMainColorsCommaSeparated'))
            .addText(text => text
                .setValue(this.profile.colors?.dominant?.join(', ') || '')
                .setPlaceholder(t('sensoryProfileModalEGDeepBlueSilver'))
                .onChange(value => {
                    if (!this.profile.colors) this.profile.colors = { dominant: [], accent: [], temperature: 'neutral' };
                    this.profile.colors.dominant = value.split(',').map(c => c.trim()).filter(c => c);
                }));

        // Accent colors
        new Setting(container)
            .setName(t('sensoryProfileModalAccentColors'))
            .setDesc(t('sensoryProfileModalSecondaryHighlightColorsCommaSeparated'))
            .addText(text => text
                .setValue(this.profile.colors?.accent?.join(', ') || '')
                .setPlaceholder(t('sensoryProfileModalEGGoldCrimson'))
                .onChange(value => {
                    if (!this.profile.colors) this.profile.colors = { dominant: [], accent: [], temperature: 'neutral' };
                    this.profile.colors.accent = value.split(',').map(c => c.trim()).filter(c => c);
                }));

        // Color temperature
        new Setting(container)
            .setName(t('sensoryProfileModalColorTemperature'))
            .setDesc(t('sensoryProfileModalOverallWarmthOrCoolness'))
            .addDropdown(dropdown => dropdown
                .addOption('warm', t('sensoryProfileModalWarmRedsOrangesYellows'))
                .addOption('cool', t('sensoryProfileModalCoolBluesGreensPurples'))
                .addOption('neutral', t('sensoryProfileModalNeutralGraysBrowns'))
                .setValue(this.profile.colors?.temperature || 'neutral')
                .onChange(value => {
                    if (!this.profile.colors) this.profile.colors = { dominant: [], accent: [], temperature: 'neutral' };
                    this.profile.colors.temperature = value as ColorTemperature;
                }));
    }

    renderSounds(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalSoundProfile') });

        if (!this.profile.sounds) {
            this.profile.sounds = { ambient: [], soundLevel: 'moderate' };
        }

        // Sound level
        new Setting(container)
            .setName(t('sensoryProfileModalOverallSoundLevel'))
            .setDesc(t('sensoryProfileModalHowLoudIsThisPlace'))
            .addDropdown(dropdown => dropdown
                .addOption('silent', t('sensoryProfileModalSilent'))
                .addOption('quiet', t('sensoryProfileModalQuiet'))
                .addOption('moderate', t('sensoryProfileModalModerate'))
                .addOption('noisy', t('sensoryProfileModalNoisy'))
                .addOption('deafening', t('sensoryProfileModalDeafening'))
                .setValue(this.profile.sounds?.soundLevel || 'moderate')
                .onChange(value => {
                    if (!this.profile.sounds) this.profile.sounds = { ambient: [], soundLevel: 'moderate' };
                    this.profile.sounds.soundLevel = value as SoundLevel;
                }));

        // Ambient sounds section
        container.createEl('h4', { text: t('sensoryProfileModalAmbientSounds') });

        const soundsList = container.createDiv('storyteller-sounds-list');
        this.renderSoundsList(soundsList);

        // Add sound button
        new Setting(container)
            .addButton(button => button
                .setButtonText(t('sensoryProfileModalAddAmbientSound'))
                .setCta()
                .onClick(() => {
                    if (!this.profile.sounds) this.profile.sounds = { ambient: [], soundLevel: 'moderate' };
                    if (!this.profile.sounds.ambient) this.profile.sounds.ambient = [];
                    this.profile.sounds.ambient.push({ name: '', volume: 'moderate', frequency: 'constant' });
                    this.renderSoundsList(soundsList);
                }));
    }

    renderSoundsList(container: HTMLElement): void {
        container.empty();

        if (!this.profile.sounds?.ambient || this.profile.sounds.ambient.length === 0) {
            container.createEl('p', { text: t('sensoryProfileModalNoAmbientSoundsYet'), cls: 'storyteller-empty-message' });
            return;
        }

        this.profile.sounds.ambient.forEach((sound, index) => {
            const soundItem = container.createDiv('storyteller-sound-item');

            new Setting(soundItem)
                .setName(t('sensoryProfileModalSound0', index + 1))
                .addText(text => text
                    .setValue(sound.name)
                    .setPlaceholder(t('sensoryProfileModalEGDistantThunderChirping'))
                    .onChange(value => {
                        if (this.profile.sounds?.ambient) {
                            this.profile.sounds.ambient[index].name = value;
                        }
                    }));

            new Setting(soundItem)
                .setName(t('sensoryProfileModalVolume'))
                .addDropdown(dropdown => dropdown
                    .addOption('quiet', t('sensoryProfileModalQuiet'))
                    .addOption('moderate', t('sensoryProfileModalModerate'))
                    .addOption('loud', t('sensoryProfileModalLoud'))
                    .setValue(sound.volume || 'moderate')
                    .onChange(value => {
                        if (this.profile.sounds?.ambient) {
                            this.profile.sounds.ambient[index].volume = value as AmbientVolume;
                        }
                    }))
                .addExtraButton(button => button
                    .setIcon('trash')
                    .setTooltip(t('campaignRemove'))
                    .onClick(() => {
                        if (this.profile.sounds?.ambient) {
                            this.profile.sounds.ambient.splice(index, 1);
                            this.renderSoundsList(container);
                        }
                    }));

            new Setting(soundItem)
                .setName(t('sensoryProfileModalFrequency'))
                .addDropdown(dropdown => dropdown
                    .addOption('constant', t('sensoryProfileModalConstant'))
                    .addOption('intermittent', t('sensoryProfileModalIntermittent'))
                    .addOption('rare', t('sensoryProfileModalRare'))
                    .setValue(sound.frequency || 'constant')
                    .onChange(value => {
                        if (this.profile.sounds?.ambient) {
                            this.profile.sounds.ambient[index].frequency = value as AmbientFrequency;
                        }
                    }));
        });
    }

    renderTimeVariations(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalTimeOfDayVariations') });
        container.createEl('p', { text: t('sensoryProfileModalHowDoesThisLocationChange'), cls: 'setting-item-description' });

        if (!this.profile.timeVariations) {
            this.profile.timeVariations = [];
        }

        const timeList = container.createDiv('storyteller-time-list');
        this.renderTimeList(timeList);

        // Add time variation button
        new Setting(container)
            .addButton(button => button
                .setButtonText(t('sensoryProfileModalAddTimeVariation'))
                .setCta()
                .onClick(() => {
                    if (!this.profile.timeVariations) this.profile.timeVariations = [];
                    this.profile.timeVariations.push({
                        timeOfDay: 'morning',
                        changes: {},
                        mood: ''
                    });
                    this.renderTimeList(timeList);
                }));
    }

    renderTimeList(container: HTMLElement): void {
        container.empty();

        if (!this.profile.timeVariations || this.profile.timeVariations.length === 0) {
            container.createEl('p', { text: t('sensoryProfileModalNoTimeVariationsYet'), cls: 'storyteller-empty-message' });
            return;
        }

        this.profile.timeVariations.forEach((timeVar, index) => {
            const timeItem = container.createDiv('storyteller-time-item');

            new Setting(timeItem)
                .setName(t('sensoryProfileModalTimePeriod0', index + 1))
                .addDropdown(dropdown => dropdown
                    .addOption('dawn', t('sensoryProfileModalDawn'))
                    .addOption('morning', t('sensoryProfileModalMorning'))
                    .addOption('noon', t('sensoryProfileModalNoon'))
                    .addOption('afternoon', t('sensoryProfileModalAfternoon'))
                    .addOption('evening', t('sensoryProfileModalEvening'))
                    .addOption('dusk', t('sensoryProfileModalDusk'))
                    .addOption('night', t('sensoryProfileModalNight'))
                    .addOption('midnight', t('sensoryProfileModalMidnight'))
                    .setValue(timeVar.timeOfDay)
                    .onChange(value => {
                        if (this.profile.timeVariations) {
                            this.profile.timeVariations[index].timeOfDay = value as TimeOfDay;
                        }
                    }))
                .addExtraButton(button => button
                    .setIcon('trash')
                    .setTooltip(t('campaignRemove'))
                    .onClick(() => {
                        if (this.profile.timeVariations) {
                            this.profile.timeVariations.splice(index, 1);
                            this.renderTimeList(container);
                        }
                    }));

            new Setting(timeItem)
                .setName(t('sensoryProfileModalMoodChange'))
                .addText(text => text
                    .setValue(timeVar.mood || '')
                    .setPlaceholder(t('sensoryProfileModalEGEerieTranquil'))
                    .onChange(value => {
                        if (this.profile.timeVariations) {
                            this.profile.timeVariations[index].mood = value;
                        }
                    }));

            new Setting(timeItem)
                .setName(t('sensoryProfileModalVisualChanges'))
                .addTextArea(text => {
                    if (!timeVar.changes) timeVar.changes = {};
                    text.setValue(timeVar.changes.sight || '')
                        .setPlaceholder(t('sensoryProfileModalHowDoesItLookDifferent'))
                        .onChange(value => {
                            if (this.profile.timeVariations && this.profile.timeVariations[index].changes) {
                                this.profile.timeVariations[index].changes!.sight = value;
                            }
                        });
                    text.inputEl.rows = 2;
                });
        });
    }

    renderSeasonalVariations(container: HTMLElement): void {
        container.empty();
        container.createEl('h3', { text: t('sensoryProfileModalSeasonalVariations') });
        container.createEl('p', { text: t('sensoryProfileModalHowDoesThisLocationChange2'), cls: 'setting-item-description' });

        if (!this.profile.seasonalVariations) {
            this.profile.seasonalVariations = [];
        }

        const seasonList = container.createDiv('storyteller-season-list');
        this.renderSeasonList(seasonList);

        // Add seasonal variation button
        new Setting(container)
            .addButton(button => button
                .setButtonText(t('sensoryProfileModalAddSeasonalVariation'))
                .setCta()
                .onClick(() => {
                    if (!this.profile.seasonalVariations) this.profile.seasonalVariations = [];
                    this.profile.seasonalVariations.push({
                        season: '',
                        changes: {},
                        mood: ''
                    });
                    this.renderSeasonList(seasonList);
                }));
    }

    renderSeasonList(container: HTMLElement): void {
        container.empty();

        if (!this.profile.seasonalVariations || this.profile.seasonalVariations.length === 0) {
            container.createEl('p', { text: t('sensoryProfileModalNoSeasonalVariationsYet'), cls: 'storyteller-empty-message' });
            return;
        }

        this.profile.seasonalVariations.forEach((seasonVar, index) => {
            const seasonItem = container.createDiv('storyteller-season-item');

            new Setting(seasonItem)
                .setName(t('sensoryProfileModalSeason0', index + 1))
                .addText(text => text
                    .setValue(seasonVar.season)
                    .setPlaceholder(t('sensoryProfileModalEGWinterSummerMonsoon'))
                    .onChange(value => {
                        if (this.profile.seasonalVariations) {
                            this.profile.seasonalVariations[index].season = value;
                        }
                    }))
                .addExtraButton(button => button
                    .setIcon('trash')
                    .setTooltip(t('campaignRemove'))
                    .onClick(() => {
                        if (this.profile.seasonalVariations) {
                            this.profile.seasonalVariations.splice(index, 1);
                            this.renderSeasonList(container);
                        }
                    }));

            new Setting(seasonItem)
                .setName(t('sensoryProfileModalMoodChange'))
                .addText(text => text
                    .setValue(seasonVar.mood || '')
                    .setPlaceholder(t('sensoryProfileModalEGBleakVibrant'))
                    .onChange(value => {
                        if (this.profile.seasonalVariations) {
                            this.profile.seasonalVariations[index].mood = value;
                        }
                    }));

            new Setting(seasonItem)
                .setName(t('sensoryProfileModalChanges'))
                .addTextArea(text => {
                    if (!seasonVar.changes) seasonVar.changes = {};
                    const desc = [
                        seasonVar.changes.sight ? `Sight: ${seasonVar.changes.sight}` : '',
                        seasonVar.changes.sound ? `Sound: ${seasonVar.changes.sound}` : '',
                        seasonVar.changes.smell ? `Smell: ${seasonVar.changes.smell}` : ''
                    ].filter(Boolean).join('\n');

                    text.setValue(desc)
                        .setPlaceholder(t('sensoryProfileModalDescribeSeasonalChanges'))
                        .onChange(value => {
                            // Store as sight for simplicity
                            if (this.profile.seasonalVariations && this.profile.seasonalVariations[index].changes) {
                                this.profile.seasonalVariations[index].changes!.sight = value;
                            }
                        });
                    text.inputEl.rows = 3;
                });
        });
    }

    onClose(): void {
        this.contentEl.empty();
    }
}
