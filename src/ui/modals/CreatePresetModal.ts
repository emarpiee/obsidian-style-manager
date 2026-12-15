import { App, Modal, Setting, setIcon } from 'obsidian';

import { PresetNamePromptModal } from './PresetNamePromptModal';
import { ConfirmModal } from './ConfirmModal';
import { PresetSuggestModal } from './PresetSuggestModal';

import { PresetService } from '../../application/PresetService';
import { FONTS_SECTION_ID } from '../../constants';
import { PrefixMetadata, Preset } from '../../types';
import {
	renderAccentBadge,
	renderAppearanceBadge,
	renderSnippetBadge,
	renderThemeBadge,
} from '../components/BadgeUtils';

export class CreatePresetModal extends Modal {
	service: PresetService;
	prefixes: PrefixMetadata[];
	selectedPrefixes: Set<string>;
	onSave: () => void;

	constructor(
		app: App,
		service: PresetService,
		prefixes: PrefixMetadata[],
		onSave: () => void
	) {
		super(app);
		this.service = service;
		this.prefixes = prefixes;
		this.selectedPrefixes = new Set();
		this.onSave = onSave;

		// Auto-select theme choice by default
		if (this.prefixes.some((p) => p.id === '__theme')) {
			this.selectedPrefixes.add('__theme');
		}

		if (this.prefixes.some((p) => p.id === '__appearance')) {
			this.selectedPrefixes.add('__appearance');
		}

		if (this.prefixes.some((p) => p.id === '__snippets')) {
			this.selectedPrefixes.add('__snippets');
		}

		if (this.prefixes.some((p) => p.id === '__accentColor')) {
			this.selectedPrefixes.add('__accentColor');
		}

		if (this.prefixes.some((p) => p.id === FONTS_SECTION_ID)) {
			this.selectedPrefixes.add(FONTS_SECTION_ID);
		}
	}

	onOpen(): void {
		const { contentEl, modalEl } = this;
		modalEl.addClass('style-manager-plugin');
		modalEl.addClass('modal-style-manager');
		modalEl.addClass('style-manager-save-preset-modal');

		this.setTitle('Create preset');

		contentEl.createEl('p', {
			text: 'Select which theme, snippet or plugin styles to include in this snapshot.',
			cls: 'style-manager-modal-description',
		});

		const controlsEl = contentEl.createDiv('style-manager-modal-controls');

		const selectAllBtn = controlsEl.createEl('button', {
			text: 'Select all',
			cls: 'style-manager-modal-button',
		});
		const selectModifiedBtn = controlsEl.createEl('button', {
			text: 'Select modified',
			cls: 'style-manager-modal-button',
		});
		const deselectAllBtn = controlsEl.createEl('button', {
			text: 'Deselect all',
			cls: 'style-manager-modal-button',
		});

		const togglesContainer = contentEl.createDiv(
			'style-manager-modal-toggles-container'
		);

		selectAllBtn.onclick = (): void => {
			this.selectedPrefixes = new Set(this.prefixes.map((p) => p.id));
			this.renderToggles(togglesContainer);
		};

		selectModifiedBtn.onclick = (): void => {
			this.selectedPrefixes.clear();
			for (const p of this.prefixes) {
				if (p.count > 0) {
					this.selectedPrefixes.add(p.id);
				}
			}
			this.renderToggles(togglesContainer);
		};

		deselectAllBtn.onclick = (): void => {
			this.selectedPrefixes.clear();
			this.renderToggles(togglesContainer);
		};

		this.renderToggles(togglesContainer);

		const buttonSetting = new Setting(contentEl)
			.setClass('style-manager-modal-buttons')
			.addButton((btn) =>
				btn.setButtonText('Cancel').onClick(() => this.close())
			);

		buttonSetting
			.addButton((btn) =>
				btn
					.setButtonText('Save to existing preset')
					.onClick(() => {
						const check = this.getSaveDataAndOrphanedKeys();
						if (check.hasError) return;

						new SaveToExistingSuggestModal(
							this.app,
							this.service,
							(preset): void => {
								this.promptSaveToPreset(preset, check.savedPrefixes);
							}
						).open();
					})
			)
			.addButton((btn) =>
				btn
					.setButtonText('Save preset')
					.setCta()
					.onClick(async () => {
						const check = this.getSaveDataAndOrphanedKeys();
						if (check.hasError) return;

						const saveNewPreset = async (discard: boolean): Promise<void> => {
							const presetName = await this.promptForName();
							if (!presetName) return;

							await this.service.saveCurrentSettingsAsPreset(
								presetName,
								check.savedPrefixes,
								discard
							);
							this.onSave();
							this.close();
						};

						if (check.orphanedKeys.length > 0) {
							new ConfirmModal(
								this.app,
								'Orphaned settings detected',
								`This preset contains ${check.orphanedKeys.length} settings key(s) that are no longer active in your current style settings config. Do you want to keep these orphaned settings in the new preset, or discard them?`,
								'Discard',
								true, // isWarning
								() => {
									void saveNewPreset(true);
								},
								'Keep',
								() => {
									void saveNewPreset(false);
								},
								check.orphanedKeys
							).open();
						} else {
							await saveNewPreset(false);
						}
					})
			);
	}

	private getSaveDataAndOrphanedKeys(): {
		savedPrefixes: string[];
		orphanedKeys: string[];
		hasError: boolean;
	} {
		if (this.selectedPrefixes.size === 0) {
			this.service.plugin.settingsService.notifications.preset(
				'You must select at least one setting to save.'
			);
			return { savedPrefixes: [], orphanedKeys: [], hasError: true };
		}

		// Calculate total captured settings
		let totalSettingsCount = 0;
		for (const prefix of this.prefixes) {
			if (this.selectedPrefixes.has(prefix.id)) {
				totalSettingsCount += prefix.count;
			}
		}

		if (totalSettingsCount === 0) {
			this.service.plugin.settingsService.notifications.preset(
				'No modified settings found in the selected categories.'
			);
			return { savedPrefixes: [], orphanedKeys: [], hasError: true };
		}

		const isAll = this.selectedPrefixes.size === this.prefixes.length;
		const savedPrefixes = isAll ? ['All'] : Array.from(this.selectedPrefixes);

		// Gather keys to save and check for orphaned ones
		const data = this.service.getSettingsData();
		const orphanedKeys: string[] = [];
		for (const key of Object.keys(data)) {
			if (key.includes('@@')) {
				const prefix = key.split('@@')[0];
				if (isAll || savedPrefixes.includes(prefix)) {
					const parts = key.split('@@');
					const sectionId = parts[0];
					const settingId = parts[1];
					const isActive = this.service.plugin.settingsList.some((section) =>
						section.id === sectionId &&
						section.settings.some((setting) => setting.id === settingId)
					);
					if (!isActive) {
						orphanedKeys.push(key);
					}
				}
			}
		}

		return { savedPrefixes, orphanedKeys, hasError: false };
	}

	renderToggles(container: HTMLElement): void {
		container.empty();
		container.addClass('style-manager-reset-list');

		const themeItem = this.prefixes.find((p) => p.id === '__theme');
		const appearanceItem = this.prefixes.find((p) => p.id === '__appearance');
		const snippetItem = this.prefixes.find((p) => p.id === '__snippets');
		const accentItem = this.prefixes.find((p) => p.id === '__accentColor');
		const fontsItem = this.prefixes.find((p) => p.id === FONTS_SECTION_ID);
		const otherPrefixes = this.prefixes.filter(
			(p) =>
				p.id !== '__theme' &&
				p.id !== '__appearance' &&
				p.id !== '__snippets' &&
				p.id !== '__accentColor' &&
				p.id !== FONTS_SECTION_ID
		);

		const sortedPrefixes = [];
		if (themeItem) sortedPrefixes.push(themeItem);
		if (appearanceItem) sortedPrefixes.push(appearanceItem);
		if (accentItem) sortedPrefixes.push(accentItem);
		if (fontsItem) sortedPrefixes.push(fontsItem);
		if (snippetItem) sortedPrefixes.push(snippetItem);
		sortedPrefixes.push(...otherPrefixes);

		for (const prefix of sortedPrefixes) {
			const isTheme = prefix.id === '__theme';
			const isAppearance = prefix.id === '__appearance';
			const isSnippets = prefix.id === '__snippets';
			const isAccent = prefix.id === '__accentColor';
			const item = container.createDiv({
				cls: `style-manager-reset-item ${isTheme ? 'is-theme-item' : ''} ${isAppearance ? 'is-appearance-item' : ''} ${isSnippets ? 'is-snippets-item' : ''} ${isAccent ? 'is-accent-item' : ''} ${prefix.id === FONTS_SECTION_ID ? 'is-fonts-item' : ''}`,
			});

			const checkbox = item.createEl('input', { type: 'checkbox' });
			checkbox.checked = this.selectedPrefixes.has(prefix.id);

			checkbox.onchange = (): void => {
				if (checkbox.checked) {
					this.selectedPrefixes.add(prefix.id);
				} else {
					this.selectedPrefixes.delete(prefix.id);
				}
			};

			const textContainer = item.createDiv('style-manager-reset-item-text');
			const nameEl = textContainer.createSpan({
				cls: 'style-manager-reset-item-name',
				text: isTheme
					? 'Active theme'
					: isAppearance
						? 'Appearance'
						: isSnippets
							? 'Snippets'
							: isAccent
								? 'Accent color'
								: prefix.name,
			});

			if (isTheme) {
				const iconContainer = activeWindow.createSpan();
				iconContainer.className = 'style-manager-theme-icon';
				setIcon(iconContainer, 'palette');
				nameEl.prepend(iconContainer);
			} else if (isAppearance) {
				const iconContainer = activeWindow.createSpan();
				iconContainer.className = 'style-manager-appearance-icon';
				const appearance = prefix.value;
				setIcon(iconContainer, appearance === 'dark' ? 'moon' : 'sun');
				nameEl.prepend(iconContainer);
			} else if (isSnippets) {
				const iconContainer = activeWindow.createSpan();
				iconContainer.className = 'style-manager-snippets-icon';
				setIcon(iconContainer, 'file-code');
				nameEl.prepend(iconContainer);
			} else if (isAccent) {
				const iconContainer = activeWindow.createSpan();
				iconContainer.className = 'style-manager-accent-icon';
				// Make the bucket icon match the actual accent color
				iconContainer.style.setProperty(
					'--sm-icon-dynamic-color',
					prefix.value as string
				);
				setIcon(iconContainer, 'paint-bucket');
				nameEl.prepend(iconContainer);
			} else if (prefix.id === FONTS_SECTION_ID) {
				const iconContainer = activeWindow.createSpan();
				iconContainer.className = 'style-manager-fonts-icon';
				setIcon(iconContainer, 'type');
				nameEl.prepend(iconContainer);
			}

			const badgesContainer = textContainer.createDiv(
				'style-manager-badge-container'
			);

			if (isTheme || isAppearance || isSnippets || isAccent) {
				const accentPrefix = sortedPrefixes.find(
					(p) => p.id === '__accentColor'
				);
				const currentAccent = accentPrefix?.value as string;

				if (isTheme) {
					renderThemeBadge(
						badgesContainer,
						this.service.plugin,
						prefix.value as string,
						currentAccent
					);
				} else if (isAppearance) {
					renderAppearanceBadge(badgesContainer, prefix.value as string);
				} else if (isAccent) {
					renderAccentBadge(badgesContainer, prefix.value as string);
				} else if (isSnippets) {
					renderSnippetBadge(
						badgesContainer,
						this.service.plugin,
						prefix.value
					);
				}

				item.onclick = (e: MouseEvent): void => {
					if (e.target !== checkbox) {
						checkbox.click();
					}
				};
				continue;
			}

			if (prefix.isActive) {
				badgesContainer.createSpan({
					cls: 'style-manager-badge-secondary active',
					text: 'Active',
				});
			} else {
				badgesContainer.createSpan({
					cls: 'style-manager-badge-secondary inactive',
					text: 'Inactive',
				});
			}

			// Count Badge
			badgesContainer.createSpan({
				cls: 'style-manager-badge-primary count',
				text: `${prefix.count}`,
			});

			item.onclick = (e: MouseEvent): void => {
				if (e.target !== checkbox) {
					checkbox.click();
				}
			};
		}
	}

	private promptSaveToPreset(preset: Preset, savedPrefixes: string[]): void {
		const diff = this.service.getPresetDiffSummary(preset, savedPrefixes);

		const message = `Your current settings will overwrite "${preset.name}".`;

		const proceedSave = async (discardOrphaned: boolean): Promise<void> => {
			await this.service.mergeCurrentSettingsIntoPreset(
				preset.id,
				savedPrefixes,
				discardOrphaned,
				'overwrite'
			);
			this.onSave();
			this.close();
		};

		const handleOrphans = (): void => {
			if (diff.orphanedKeys.length > 0) {
				new ConfirmModal(
					this.app,
					'Inactive settings detected',
					`This preset contains ${diff.orphanedKeys.length} setting(s) that are no longer active in your current stylesheets. Do you want to keep or discard them?`,
					'Discard',
					true,
					() => {
						void proceedSave(true);
					},
					'Keep',
					() => {
						void proceedSave(false);
					},
					diff.orphanedKeys
				).open();
			} else {
				void proceedSave(false);
			}
		};

		new ConfirmModal(
			this.app,
			`Save to "${preset.name}"`,
			message,
			'Save',
			false,
			() => {
				handleOrphans();
			},
			undefined,
			undefined,
			undefined,
			diff,
			this.service.plugin
		).open();
	}

	private promptForName(): Promise<string | null> {
		return new Promise((resolve) => {
			new PresetNamePromptModal(this.app, resolve).open();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

class SaveToExistingSuggestModal extends PresetSuggestModal {
	onSelect: (preset: Preset) => void;

	constructor(app: App, presetService: PresetService, onSelect: (preset: Preset) => void) {
		super(app, presetService, 'Select preset to merge into...');
		this.onSelect = onSelect;
	}

	onChooseSuggestion(preset: Preset, _evt: MouseEvent | KeyboardEvent): void {
		this.onSelect(preset);
	}
}
