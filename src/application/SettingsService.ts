import { Events } from 'obsidian';

import {
	FONTS_SECTION_ID,
	FONT_KEYS,
	PreferencesKeys,
	StorageKeys,
	isFontKey,
} from '../constants';
import type StyleManagerPlugin from '../main';
import {
	ParsedCSSSettings,
	RefreshLevel,
	SettingValue,
	StyleManagerSettings,
} from '../types';
import { IdentityService } from './IdentityService';
import { IsolateModeService } from './IsolateModeService';
import { NotificationService } from './NotificationService';
import { PersistenceService } from './PersistenceService';
import { SharedStateService } from './SharedStateService';
import { SnippetService } from './SnippetService';
import { StatsService } from './StatsService';
import { ThemeBuilderService } from './ThemeBuilderService';
import { ThemeService } from './ThemeService';

import { StyleSheetManager } from '../core/css/StyleSheetManager';
import { RefreshService } from '../core/style/RefreshService';
import { StyleGenerator } from '../core/style/StyleGenerator';
import { ObsidianBridge } from '../infrastructure/bridge/ObsidianBridge';
import { DeviceBucketStore } from '../infrastructure/storage/DeviceBucketStore';
import { SharedStore } from '../infrastructure/storage/SharedStore';
import { ViewManager } from '../ui/ViewManager';
import { DataUtils } from '../utils/CommonUtils';
import { Logger } from '../utils/Logger';

export class SettingsService extends Events {
	public sharedSettings: StyleManagerSettings = {};
	private _mergedSettings: StyleManagerSettings = {};

	public identity: IdentityService;
	public styleGenerator: StyleGenerator;
	public styleSheetManager: StyleSheetManager;
	public isolateModeService: IsolateModeService;
	public viewManager: ViewManager;
	public bridge: ObsidianBridge;
	private sharedStore: SharedStore;
	private deviceStore: DeviceBucketStore;
	private themeService: ThemeService;

	public get isSafeToSave(): boolean {
		return this.persistenceService?.isSafeToSave || false;
	}
	private hasPerformedInitialBackup: boolean = false;
	private sharedStateService: SharedStateService;
	public notifications: NotificationService;
	public snippetService: SnippetService;
	public refreshService: RefreshService;
	public persistenceService: PersistenceService;
	public statsService: StatsService;
	public themeBuilderService: ThemeBuilderService;

	public get deviceId(): string {
		return this.identity.deviceId;
	}
	public get deviceName(): string {
		return this.identity.deviceName;
	}
	public get isNewIdentity(): boolean {
		return this.identity.isNewIdentity;
	}
	public get settings(): StyleManagerSettings {
		return this._mergedSettings;
	}
	public get isApplyingTheme(): boolean {
		return this.themeService.isApplyingTheme;
	}

	constructor(public plugin: StyleManagerPlugin) {
		super();
		this.bridge = new ObsidianBridge(plugin.app);
		this.sharedStore = new SharedStore(plugin);
		this.styleSheetManager = new StyleSheetManager(this.bridge);
		this.styleGenerator = new StyleGenerator(
			this.plugin,
			this.bridge,
			() => this.settings
		);

		this.viewManager = new ViewManager(plugin.app);
		this.sharedStateService = new SharedStateService();
		this.notifications = new NotificationService(() => this.settings);

		this.themeService = new ThemeService({
			bridge: this.bridge,
			isIsolateMode: (): boolean => this.isolateModeService.isIsolateMode(),
			getSetting: (key): unknown => this.settings[key],
			setSetting: (key, val): void => {
				void this.setMetaSetting(key, val);
			},
			triggerEvent: (name): void => this.bridge.triggerEvent(name),
			notifications: this.notifications,
		});

		this.isolateModeService = new IsolateModeService({
			getSharedSettings: (): typeof this.sharedSettings => this.sharedSettings,
			setSharedSettings: (s): void => {
				this.sharedSettings = s;
			},
			save: (opts): Promise<void> => this.save(opts),
			updateMerged: (): void => this.updateMerged(),
			applyTheme: (t, p): Promise<void> => this.applyTheme(t, p),
			applyAppearance: (m, p): void => this.applyAppearance(m, p),
			applyAccentColor: (c, p): void => this.applyAccentColor(c, p),
			triggerGlobal: (evt: string): void => {
				this.trigger(evt);
			},
			themeService: this.themeService,
			bridge: this.bridge,
			styleGenerator: this.styleGenerator,
			viewManager: this.viewManager,
			plugin: this.plugin,
		});

		this.identity = new IdentityService({
			getDevices: (): typeof this.sharedSettings.__devices =>
				this.sharedSettings.__devices,
			loadLocalStorage: (key): unknown => this.plugin.app.loadLocalStorage(key),
			saveLocalStorage: (key, data): void =>
				this.plugin.app.saveLocalStorage(key, data),
			setDevices: (devices): void => {
				this.sharedSettings.__devices = devices;
			},
			clearIsolateSettings: (): void => {
				this.isolateModeService.isolateSettings = {};
			},
			save: (): Promise<void> => this.save(),
			reload: (): Promise<void> => this.reload(),
			updateMerged: (): void => this.updateMerged(),
			rerenderAll: (): void => {
				void this.refreshService.trigger(RefreshLevel.UI_ONLY);
			},
			trigger: (event: string): void => {
				this.trigger(event);
			},
			getPlugin: (): typeof this.plugin => this.plugin,
		});

		this.refreshService = new RefreshService(
			this.styleGenerator,
			this.viewManager
		);

		this.statsService = new StatsService({
			getSettings: (): StyleManagerSettings => this.settings,
			getSharedSettings: (): typeof this.sharedSettings => this.sharedSettings,
			isolateModeService: this.isolateModeService,
			styleGenerator: this.styleGenerator,
			styleSheetManager: this.styleSheetManager,
			getSettingsList: (): ParsedCSSSettings[] => this.plugin.settingsList,
		});

		this.persistenceService = new PersistenceService({
			sharedStore: this.sharedStore,
			sharedStateService: this.sharedStateService,
			notifications: this.notifications,
			getDeviceId: (): string => this.deviceId,
			getDeviceName: (): string => this.deviceName,
			getSharedSettings: (): typeof this.sharedSettings => this.sharedSettings,
			setSharedSettings: (s): void => {
				this.sharedSettings = s;
			},
			getIsolateSettings: (): StyleManagerSettings =>
				this.isolateModeService.isolateSettings,
			getIsIsolateMode: (): boolean => this.isolateModeService.isIsolateMode(),
			onDataLoaded: async (data, isShared, force): Promise<void> => {
				await this.onDataLoaded(data, isShared, force);
			},
		});

		this.snippetService = new SnippetService({
			plugin: this.plugin,
			bridge: this.bridge,
			viewManager: this.viewManager,
			getIsolateMode: (): boolean => this.isolateModeService.isIsolateMode(),
			getLockerSettings: (): string[] =>
				this.isolateModeService.isIsolateMode()
					? (this.isolateModeService.isolateSettings[
							StorageKeys.SNIPPETS
						] as string[]) || []
					: (this.sharedSettings[StorageKeys.SNIPPETS] as string[]) || [],
			setLockerSettings: async (snippets): Promise<void> => {
				this.sharedSettings[StorageKeys.SNIPPETS] = snippets;
				this.updateMerged();
				await this.save({ silent: true });
			},
		});

		this.themeBuilderService = new ThemeBuilderService(
			this.plugin.app,
			this.bridge,
			this.notifications
		);

		this.deviceStore = new DeviceBucketStore(this.sharedStore, this.deviceId);
	}

	public getModifiedCount(sectionId: string): number {
		return this.statsService.getModifiedCount(sectionId);
	}

	public getTotalModifiedCount(): number {
		return this.statsService.getTotalModifiedCount();
	}

	public getCSSVar(
		id: string
	): { light: string; dark: string; current: string } | undefined {
		return this.styleSheetManager.getCSSVar(id);
	}

	public async save(options?: {
		silent?: boolean;
		skipMerge?: boolean;
		force?: boolean;
	}): Promise<void> {
		return this.persistenceService.save(options);
	}

	public setSafeToSave(safe: boolean): void {
		this.persistenceService.setSafeToSave(safe);
	}

	public async load(forcePull: boolean = false): Promise<void> {
		return this.persistenceService.load(forcePull);
	}

	public async onDataLoaded(
		loadedData: StyleManagerSettings | null,
		isExternalShared: boolean,
		forcePull: boolean
	): Promise<void> {
		const oldDevices = DataUtils.getCanonicalString(
			this.sharedSettings.__devices || {}
		);
		const oldTheme = this.sharedSettings[StorageKeys.THEME];
		const oldApp = this.sharedSettings[StorageKeys.APPEARANCE];
		const oldAccent = this.sharedSettings[StorageKeys.ACCENT_COLOR];
		const oldVersion = Number(this.sharedSettings.__shared_version) || 0;

		if (loadedData === null && !(await this.sharedStore.hasBackup())) {
			this.sharedSettings = {};
			this.identity.isNewIdentity = true;
		} else if (loadedData !== null) {
			this.sharedSettings = loadedData || {};
		}

		const newDevices = DataUtils.getCanonicalString(
			this.sharedSettings.__devices || {}
		);
		const rawBucket = this.sharedSettings.__devices?.[this.deviceId];
		const bucket = rawBucket
			? {
					isIsolateMode: rawBucket.isIsolateMode || false,
					isolateSettings: { ...rawBucket.isolateSettings },
				}
			: { isIsolateMode: false, isolateSettings: {} };
		this.isolateModeService.loadState(
			bucket.isIsolateMode,
			bucket.isolateSettings
		);
		this.identity.syncDeviceName();

		const wasAdopted =
			forcePull || isExternalShared
				? false
				: this.themeService.adoptNativeSettings(
						(key) => this.sharedSettings[key],
						(key, val) => {
							this.sharedSettings[key] = val;
						}
					);

		this.updateMerged();

		// Trigger loudest refresh after data is fully merged and ready for the UI
		const newVersion = Number(this.sharedSettings.__shared_version) || 0;
		if (
			(isExternalShared ||
				forcePull ||
				(newVersion !== oldVersion && newVersion > 0)) &&
			this.isSafeToSave
		) {
			const newTheme = this.sharedSettings[StorageKeys.THEME];
			const newApp = this.sharedSettings[StorageKeys.APPEARANCE];
			const newAccent = this.sharedSettings[StorageKeys.ACCENT_COLOR];

			if (
				oldTheme !== newTheme ||
				oldApp !== newApp ||
				oldAccent !== newAccent ||
				oldVersion !== newVersion
			) {
				Logger.log(
					`Style Manager | Sync detected: v${oldVersion} -> v${newVersion}`
				);
				this.notifications.shared(
					`Style Manager: Styles shared (${newVersion})`
				);
				this.trigger('shared-update-detected', { skipAdopt: true });
			}
		}

		if (oldDevices !== newDevices) {
			this.trigger('device-lockers-updated');
		}

		this.installPatches();

		const theme = this.settings[StorageKeys.THEME];
		if (theme) {
			const shouldPersist =
				!this.isolateModeService.isIsolateMode() && !wasAdopted;
			void this.applyTheme(theme as string, shouldPersist);
		}

		this.applyAppearance(this.settings[StorageKeys.APPEARANCE] as string);

		const persistAccent = !this.isolateModeService.isIsolateMode();
		this.applyAccentColor(
			this.settings[StorageKeys.ACCENT_COLOR] as string,
			persistAccent
		);
		this.applyFonts(this.settings, persistAccent);

		if (wasAdopted && this.isSafeToSave) {
			void this.save({ silent: true });
		}
	}

	private updateMerged(): void {
		const isIsolate = this.isolateModeService.isIsolateMode();
		const merged = { ...this.sharedSettings };
		delete merged.__devices;

		if (isIsolate) {
			Object.keys(merged).forEach((key) => {
				if (
					key.includes('@@') ||
					key === StorageKeys.THEME ||
					key === StorageKeys.APPEARANCE ||
					key === StorageKeys.ACCENT_COLOR ||
					key === StorageKeys.SNIPPETS ||
					isFontKey(key)
				) {
					delete merged[key];
				}
			});
			// Only merge valid style settings from isolateSettings to avoid stale preferences
			const validIsolateSettings: Record<string, unknown> = {};
			Object.keys(this.isolateModeService.isolateSettings).forEach((key) => {
				if (
					key.includes('@@') ||
					key === StorageKeys.THEME ||
					key === StorageKeys.APPEARANCE ||
					key === StorageKeys.ACCENT_COLOR ||
					key === StorageKeys.SNIPPETS ||
					isFontKey(key) ||
					key === '_manager_presets' ||
					key === '_manager_schedules'
				) {
					validIsolateSettings[key] =
						this.isolateModeService.isolateSettings[key];
				}
			});
			Object.assign(merged, validIsolateSettings);
		}

		this._mergedSettings = merged;
		this.trigger('settings-changed');
		Logger.setEnabled(
			this._mergedSettings[PreferencesKeys.ENABLE_CONSOLE_LOGGING] === true
		);
	}

	async applyTheme(themeName: string, persist: boolean): Promise<void> {
		await this.themeService.applyTheme(themeName, persist);
	}

	applyAppearance(mode: string, persist: boolean = false): void {
		this.themeService.applyAppearance(mode, persist);
	}

	applyAccentColor(color: string, persist: boolean = false): void {
		this.themeService.applyAccentColor(color, persist);
	}

	/** Applies the font keys present in `fonts` (see ThemeService.applyFonts). */
	applyFonts(fonts: Record<string, unknown>, persist: boolean = false): void {
		this.themeService.applyFonts(fonts, persist);
	}

	/**
	 * Visually applies a list of enabled snippets to Obsidian.
	 * In isolate mode, it overrides memory only. In shared mode, it writes to disk.
	 */
	public async applySnippets(
		snippetList: string[],
		isIsolate: boolean
	): Promise<void> {
		return this.snippetService.applySnippets(snippetList, isIsolate);
	}

	private installPatches(): void {
		this.themeService.installPatches();
	}

	private uninstallPatches(): void {
		this.themeService.uninstallPatches();
	}

	async reload(): Promise<void> {
		await this.load(true);
		void this.refreshService.trigger(RefreshLevel.STYLES_ONLY);
	}

	public async checkForExternalChanges(): Promise<boolean | undefined> {
		return this.persistenceService.checkForExternalChanges();
	}

	/**
	 * Reconciles Obsidian's in-memory snippet state with the appearance.json file on disk.
	 * This fixes the issue where Sync updates the file but core doesn't apply the changes.
	 */
	public async syncSnippetState(options?: {
		skipAdopt?: boolean;
	}): Promise<void> {
		return this.snippetService.syncSnippetState(options);
	}

	async applySettingsOverlay(
		settings: Record<string, unknown>,
		isIsolate: boolean
	): Promise<void> {
		void this.isolateModeService.setIsolateMode(isIsolate);
		await this.applySettingsUpdate(settings, {
			persistNative: !isIsolate,
			silentUI: true,
		});

		await this.refreshService.trigger(RefreshLevel.PARSE_CSS);

		this.trigger('isolate-mode-changed');
		this.trigger('device-lockers-updated');
	}

	isIsolateMode(): boolean {
		return this.isolateModeService.isIsolateMode();
	}
	getIsolateSettings(): StyleManagerSettings {
		return { ...this.isolateModeService.isolateSettings };
	}

	public getEffectiveLockerSettings(deviceId: string): Record<string, unknown> {
		const locker = this.identity.getLockerData(deviceId);
		if (!locker) return {};

		const data: Record<string, unknown> = {};

		// 1. Capture Style Settings (@@) from shared
		for (const key of Object.keys(this.sharedSettings)) {
			if (key.includes('@@')) {
				data[key] = this.sharedSettings[key];
			}
		}

		// 2. Capture core settings from shared
		const coreKeys = [
			StorageKeys.THEME,
			StorageKeys.APPEARANCE,
			StorageKeys.SNIPPETS,
			StorageKeys.ACCENT_COLOR,
			...FONT_KEYS,
		];
		for (const key of coreKeys) {
			if (this.sharedSettings[key] !== undefined) {
				data[key] = this.sharedSettings[key];
			}
		}

		// 3. Merge isolated settings over shared
		// CRITICAL: Use the live isolateSettings if this is the current device,
		// as sharedSettings.__devices might be stale until the next save cycle.
		const isolateSettings =
			deviceId === this.deviceId
				? this.isolateModeService.isolateSettings
				: locker.isolateSettings;

		const filteredIsolateSettings = { ...isolateSettings };
		delete filteredIsolateSettings._manager_presets;
		delete filteredIsolateSettings._manager_schedules;

		Object.assign(data, filteredIsolateSettings);

		// 4. Fallback for core settings if still missing
		// This ensures the preset is "complete" even if some keys weren't explicitly set.
		if (data[StorageKeys.THEME] === undefined) {
			data[StorageKeys.THEME] =
				this.bridge.getNativeConfig('cssTheme') || 'default';
		}
		if (data[StorageKeys.APPEARANCE] === undefined) {
			const nativeApp = this.bridge.getNativeConfig('theme');
			data[StorageKeys.APPEARANCE] =
				nativeApp === 'moonstone'
					? 'light'
					: nativeApp === 'obsidian'
					? 'dark'
					: 'system';
		}
		if (data[StorageKeys.ACCENT_COLOR] === undefined) {
			data[StorageKeys.ACCENT_COLOR] =
				this.bridge.getNativeConfig('accentColor') || '';
		}
		if (data[StorageKeys.SNIPPETS] === undefined) {
			data[StorageKeys.SNIPPETS] = this.bridge.getEnabledSnippets();
		}

		return data;
	}

	async setIsolateMode(
		enabled: boolean,
		options?: { skipSave?: boolean }
	): Promise<void> {
		return this.isolateModeService.setIsolateMode(enabled, options);
	}

	async resetIsolateSettings(): Promise<void> {
		return this.isolateModeService.resetIsolateSettings();
	}

	async pushToShared(): Promise<void> {
		return this.isolateModeService.pushToShared();
	}

	public hasIsolateSetting(key: string): boolean {
		return this.isolateModeService.isolateSettings[key] !== undefined;
	}

	public async resetAllStyleSettings(isIsolate: boolean): Promise<void> {
		const targetBuffer = isIsolate
			? this.isolateModeService.isolateSettings
			: this.sharedSettings;

		Object.keys(targetBuffer).forEach((key) => {
			if (this.isStyleSetting(key)) {
				delete targetBuffer[key];
			}
		});

		targetBuffer[StorageKeys.THEME] = 'default';
		targetBuffer[StorageKeys.APPEARANCE] = 'light';
		targetBuffer[StorageKeys.ACCENT_COLOR] = '#8a5cf5';
		targetBuffer[StorageKeys.SNIPPETS] = [];

		this.updateMerged();
		this.styleSheetManager.clearCache();
		void this.refreshService.trigger(RefreshLevel.FULL_VISUAL);
		this.trigger('refresh-status-bar');

		await this.save();
	}

	private isStyleSetting(key: string): boolean {
		return (
			key.includes('@@') ||
			key === StorageKeys.THEME ||
			key === StorageKeys.APPEARANCE ||
			key === StorageKeys.ACCENT_COLOR ||
			key === StorageKeys.SNIPPETS ||
			key === PreferencesKeys.STICKY_HEADING
		);
	}

	getSetting(sectionId: string, settingId?: string): SettingValue {
		if (settingId === undefined) {
			return this.settings[sectionId];
		}
		if (sectionId === StorageKeys.THEME)
			return this.settings[StorageKeys.THEME];
		if (sectionId === StorageKeys.APPEARANCE)
			return this.settings[StorageKeys.APPEARANCE];
		if (sectionId === StorageKeys.ACCENT_COLOR)
			return this.settings[StorageKeys.ACCENT_COLOR];
		return this.settings[`${sectionId}@@${settingId}`];
	}

	getSettings(sectionId: string, ids: string[]): Record<string, SettingValue> {
		const prefix = `${sectionId}@@`;
		const currentSettings = this.settings;

		return ids.reduce<Record<string, SettingValue>>((acc, id) => {
			const fullId = `${prefix}${id}`;

			Object.keys(currentSettings).forEach((key) => {
				if (key === fullId || key.startsWith(`${fullId}@@`)) {
					acc[key] = currentSettings[key];
				}
			});

			return acc;
		}, {});
	}

	async setMetaSetting(
		key: string,
		value: SettingValue,
		options?: {
			persistNative?: boolean;
			silentUI?: boolean;
			skipSave?: boolean;
			target?: 'shared' | 'isolate';
		}
	): Promise<void> {
		return this.applySettingsUpdate({ [key]: value }, options);
	}

	async setSectionSetting(
		sectionId: string,
		settingId: string,
		value: SettingValue,
		options?: {
			persistNative?: boolean;
			silentUI?: boolean;
			skipSave?: boolean;
			target?: 'shared' | 'isolate';
		}
	): Promise<void> {
		return this.applySettingsUpdate(
			{ [`${sectionId}@@${settingId}`]: value },
			options
		);
	}

	async setSetting(
		sectionOrKey: string,
		keyOrValue: SettingValue,
		valueOrOptions?: SettingValue,
		options?: {
			persistNative?: boolean;
			silentUI?: boolean;
			skipSave?: boolean;
			target?: 'shared' | 'isolate';
		}
	): Promise<void> {
		let section: string | null = null;
		let key: string;
		let val: SettingValue;
		let opts = options;

		if (
			typeof valueOrOptions === 'undefined' ||
			(typeof valueOrOptions === 'object' &&
				valueOrOptions !== null &&
				!Array.isArray(valueOrOptions) &&
				!options)
		) {
			key = sectionOrKey;
			val = keyOrValue;
			opts = valueOrOptions;
		} else {
			section = sectionOrKey;
			key = keyOrValue as string;
			val = valueOrOptions;
		}

		if (section) {
			return this.setSectionSetting(section, key, val, opts);
		}
		return this.setMetaSetting(key, val, opts);
	}

	async setSettings(
		settings: Record<string, SettingValue>,
		options?: {
			persistNative?: boolean;
			silentUI?: boolean;
			skipSave?: boolean;
			target?: 'shared' | 'isolate';
		}
	): Promise<void> {
		return this.applySettingsUpdate(settings, options);
	}

	private async applySettingsUpdate(
		updates: Record<string, SettingValue>,
		options?: {
			persistNative?: boolean;
			silentUI?: boolean;
			skipSave?: boolean;
			target?: 'shared' | 'isolate';
		}
	): Promise<void> {
		const isIsolate = this.isolateModeService.isIsolateMode();
		let targetBuffer;
		if (options?.target === 'isolate') {
			targetBuffer = this.isolateModeService.isolateSettings;
		} else if (options?.target === 'shared') {
			targetBuffer = this.sharedSettings;
		} else {
			targetBuffer = isIsolate
				? this.isolateModeService.isolateSettings
				: this.sharedSettings;
		}

		Object.assign(targetBuffer, updates);

		const persist = !isIsolate && options?.persistNative !== false;

		if (updates[StorageKeys.THEME]) {
			await this.applyTheme(updates[StorageKeys.THEME] as string, persist);
		}
		if (updates[StorageKeys.APPEARANCE]) {
			this.applyAppearance(updates[StorageKeys.APPEARANCE] as string, persist);
		}
		if (updates[StorageKeys.ACCENT_COLOR]) {
			this.applyAccentColor(
				updates[StorageKeys.ACCENT_COLOR] as string,
				persist
			);
		}
		if (updates[StorageKeys.SNIPPETS]) {
			await this.applySnippets(
				updates[StorageKeys.SNIPPETS] as string[],
				isIsolate
			);
		}

		this.updateMerged();

		// Fonts are applied after updateMerged(): Obsidian re-reads them through the
		// patched vault.getConfig, which serves the merged settings.
		if (Object.keys(updates).some(isFontKey)) {
			this.applyFonts(updates, persist);
		}

		const hasStyleChange = Object.keys(updates).some((key) =>
			this.isStyleSetting(key)
		);
		const isSnippetOnly =
			updates[StorageKeys.SNIPPETS] !== undefined &&
			!Object.keys(updates).some(
				(key) => key !== StorageKeys.SNIPPETS && this.isStyleSetting(key)
			);

		if (hasStyleChange && !isSnippetOnly) {
			this.styleSheetManager.clearCache();
			void this.refreshService.trigger(RefreshLevel.STYLES_ONLY);
		}

		if (!options?.silentUI && !isSnippetOnly) {
			void this.refreshService.trigger(RefreshLevel.UI_ONLY);
		}

		if (hasStyleChange && !isSnippetOnly) {
			this.trigger('refresh-status-bar');
		}

		if (updates[PreferencesKeys.SHOW_STATUS_BAR] !== undefined) {
			this.trigger('refresh-status-bar');
		}

		if (options?.skipSave) return;
		return this.save({ silent: options?.persistNative === false });
	}

	async clearSetting(
		sectionId: string,
		settingId: string,
		options?: { silentUI?: boolean; skipSave?: boolean }
	): Promise<void> {
		let key: string;
		if (
			!sectionId ||
			sectionId === StorageKeys.THEME ||
			sectionId === StorageKeys.APPEARANCE ||
			sectionId === StorageKeys.ACCENT_COLOR ||
			sectionId === StorageKeys.SNIPPETS ||
			isFontKey(sectionId)
		) {
			key = settingId;
		} else {
			key = `${sectionId}@@${settingId}`;
		}

		if (this.isolateModeService.isIsolateMode()) {
			delete this.isolateModeService.isolateSettings[key];
		} else {
			delete this.sharedSettings[key];
		}

		this.updateMerged();
		if (!options?.skipSave) {
			await this.save();
		}

		const keyMatched = (key: string): boolean =>
			key === StorageKeys.THEME ||
			key === StorageKeys.APPEARANCE ||
			key === StorageKeys.ACCENT_COLOR ||
			key === StorageKeys.SNIPPETS ||
			isFontKey(key);
		const isIsolate = this.isolateModeService.isIsolateMode();

		if (keyMatched(key)) {
			if (key === StorageKeys.THEME)
				await this.applyTheme('default', !isIsolate);
			else if (key === StorageKeys.APPEARANCE)
				this.applyAppearance('light', !isIsolate);
			else if (key === StorageKeys.ACCENT_COLOR)
				this.applyAccentColor('#8a5cf5', !isIsolate);
			else if (key === StorageKeys.SNIPPETS)
				await this.applySnippets([], isIsolate);
			else if (isFontKey(key)) this.applyFonts({ [key]: '' }, !isIsolate);
		}

		if (options?.silentUI) {
			this.styleSheetManager.clearCache();
			void this.refreshService.trigger(RefreshLevel.STYLES_ONLY);
			if (this.isStyleSetting(key)) {
				this.trigger('refresh-status-bar');
			}
		} else {
			this.styleSheetManager.clearCache();
			void this.refreshService.trigger(RefreshLevel.FULL_VISUAL);
		}
	}

	async clearSection(
		sectionId: string,
		skipSave: boolean = false,
		options?: { silentUI?: boolean }
	): Promise<void> {
		await this.clearSections([sectionId], skipSave, options);
	}

	async clearSections(
		sectionIds: string[],
		skipSave: boolean = false,
		options?: { silentUI?: boolean }
	): Promise<void> {
		let modified = false;
		const isIsolate = this.isolateModeService.isIsolateMode();
		const targetBuffer = isIsolate
			? this.isolateModeService.isolateSettings
			: this.sharedSettings;

		Object.keys(targetBuffer).forEach((key) => {
			const [section] = key.split('@@');
			if (sectionIds.includes(section)) {
				delete targetBuffer[key];
				modified = true;
			}
		});

		// Explicit handle for core settings to match requested defaults
		if (sectionIds.includes('__theme')) {
			targetBuffer[StorageKeys.THEME] = 'default';
			modified = true;
		}
		if (sectionIds.includes('__appearance')) {
			targetBuffer[StorageKeys.APPEARANCE] = 'light';
			modified = true;
		}
		if (sectionIds.includes('__accentColor')) {
			targetBuffer[StorageKeys.ACCENT_COLOR] = '#8a5cf5';
			modified = true;
		}
		if (sectionIds.includes('__snippets')) {
			targetBuffer[StorageKeys.SNIPPETS] = [];
			modified = true;
		}
		if (sectionIds.includes(FONTS_SECTION_ID)) {
			// '' = Obsidian's default font
			FONT_KEYS.forEach((key) => (targetBuffer[key] = ''));
			modified = true;
		}

		if (modified && !skipSave) {
			this.updateMerged();
			await this.save();

			if (sectionIds.includes('__theme'))
				await this.applyTheme('default', !isIsolate);
			if (sectionIds.includes('__appearance'))
				this.applyAppearance('light', !isIsolate);
			if (sectionIds.includes('__accentColor'))
				this.applyAccentColor('#8a5cf5', !isIsolate);
			if (sectionIds.includes('__snippets'))
				await this.applySnippets([], isIsolate);
			if (sectionIds.includes(FONTS_SECTION_ID))
				this.applyFonts(
					Object.fromEntries(FONT_KEYS.map((key) => [key, ''])),
					!isIsolate
				);

			if (options?.silentUI) {
				void this.refreshService.trigger(RefreshLevel.STYLES_ONLY);
				this.trigger('refresh-status-bar');
			} else {
				void this.refreshService.trigger(RefreshLevel.FULL_VISUAL);
			}

			const coreMapping: Record<string, string> = {
				__theme: 'active theme',
				__appearance: 'appearance',
				__accentColor: 'color accent',
				__snippets: 'snippets',
				[FONTS_SECTION_ID]: 'fonts',
			};
			const resetCoreItems = sectionIds
				.filter((id) => id in coreMapping)
				.map((id) => coreMapping[id]);

			if (resetCoreItems.length > 0) {
				const mode = isIsolate ? 'isolate' : 'shared';
				this.notifications.notify(
					`Reset ${resetCoreItems.join(', ')} to default in ${mode} mode.`
				);
			}
		}
	}

	getRawSettingsSections(): Array<{
		id: string;
		name: string;
		count: number;
		isActive: boolean;
		isIsolate: boolean;
		isShared: boolean;
	}> {
		return this.statsService.getRawSettingsSections();
	}

	public countUniqueSettings(keys: string[]): number {
		return this.statsService.countUniqueSettings(keys);
	}

	public countModifiedEntries(settings: Record<string, unknown>): number {
		return this.statsService.countModifiedEntries(settings);
	}

	async resetSettings(
		sectionId: string,
		ids: string[],
		options?: { silentUI?: boolean }
	): Promise<void> {
		const isIsolate = this.isolateModeService.isIsolateMode();
		const targetBuffer = isIsolate
			? this.isolateModeService.isolateSettings
			: this.sharedSettings;

		let modified = false;

		for (const id of ids) {
			const fullId = `${sectionId}@@${id}`;

			Object.keys(targetBuffer).forEach((key) => {
				if (key === fullId || key.startsWith(`${fullId}@@`)) {
					delete targetBuffer[key];
					modified = true;
				}
			});
		}

		if (modified) {
			this.updateMerged();
			await this.save();

			const keyMatched = (key: string): boolean =>
				key === StorageKeys.THEME ||
				key === StorageKeys.APPEARANCE ||
				key === StorageKeys.ACCENT_COLOR ||
				key === StorageKeys.SNIPPETS ||
				isFontKey(key);

			if (keyMatched(sectionId)) {
				if (sectionId === StorageKeys.THEME)
					await this.applyTheme('default', !isIsolate);
				else if (sectionId === StorageKeys.APPEARANCE)
					this.applyAppearance('light', !isIsolate);
				else if (sectionId === StorageKeys.ACCENT_COLOR)
					this.applyAccentColor('#8a5cf5', !isIsolate);
				else if (sectionId === StorageKeys.SNIPPETS)
					await this.applySnippets([], isIsolate);
				else if (isFontKey(sectionId))
					this.applyFonts({ [sectionId]: '' }, !isIsolate);
			}

			if (options?.silentUI) {
				this.styleSheetManager.clearCache();
				void this.refreshService.trigger(RefreshLevel.STYLES_ONLY);
				this.trigger('refresh-status-bar');
			} else {
				this.styleSheetManager.clearCache();
				void this.refreshService.trigger(RefreshLevel.FULL_VISUAL);
			}
		}
	}

	cleanup(): void {
		try {
			this.themeService.cleanup();
			this.styleGenerator.destroy();
		} catch (e) {
			Logger.error('Style Manager | Error during settings manager cleanup', e);
		}
	}
}
