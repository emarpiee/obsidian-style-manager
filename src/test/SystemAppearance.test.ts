import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StorageKeys } from '../constants';
import { Platform } from './obsidian-mock';

import { IsolateModeService } from '../application/IsolateModeService';
import { ThemeService } from '../application/ThemeService';
import { ObsidianBridge } from '../infrastructure/bridge/ObsidianBridge';

describe('system appearance mode', () => {
	let config: Record<string, unknown>;
	let appearance: string;
	let vault: {
		getConfig: (key: string) => unknown;
		setConfig: (key: string, value: unknown) => void;
	};
	let bridge: ObsidianBridge;
	let themes: ThemeService;
	const setOs = (media: boolean, electron: boolean) => {
		vi.stubGlobal('matchMedia', () => ({ matches: media }));
		vi.stubGlobal('electron', {
			remote: { nativeTheme: { shouldUseDarkColors: electron } },
		});
	};

	beforeEach(() => {
		Platform.isLinux = true;
		config = {};
		appearance = 'system';
		vault = {
			getConfig: (key: string) => config[key],
			setConfig: (key: string, value: unknown) => {
				config[key] = value;
			},
		};
		bridge = new ObsidianBridge({ vault } as never);
		themes = new ThemeService({
			bridge,
			isIsolateMode: () => false,
			getSetting: (key: string) =>
				key === StorageKeys.APPEARANCE ? appearance : undefined,
			setSetting: vi.fn(),
			triggerEvent: vi.fn(),
		} as never);
		setOs(false, false);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		document.body.className = '';
	});

	it.each([
		['system', 'system'],
		['light', 'moonstone'],
		['dark', 'obsidian'],
	])('saves %s as "%s", the value Obsidian expects', (mode, native) => {
		themes.applyAppearance(mode, true);
		expect(config.theme).toBe(native);
	});

	it('reports the old blank value to Obsidian as system', () => {
		config.theme = '';
		themes.installPatches();
		expect(vault.getConfig('theme')).toBe('system');
	});

	it('follows Electron on Linux and the media query elsewhere', () => {
		setOs(false, true);
		themes.applyAppearance('system', true);
		expect(document.body.className).toBe('theme-dark');

		Platform.isLinux = false;
		themes.applyAppearance('system', true);
		expect(document.body.className).toBe('theme-light');
	});

	it('keeps system mode going into and out of Isolate Mode', async () => {
		config.theme = 'system';
		bridge.getEnabledSnippets = () => [];
		const isolate = new IsolateModeService({
			bridge,
			themeService: themes,
			sharedSettings: {},
			getSharedSettings: () => ({}),
			save: vi.fn(),
			updateMerged: vi.fn(),
			setSharedSettings: vi.fn(),
			triggerGlobal: vi.fn(),
			plugin: {
				settingsService: {
					refreshService: { trigger: vi.fn() },
					notifications: { isolate: vi.fn() },
				},
			},
		} as never);

		await isolate.resetIsolateSettings();
		expect(isolate.isolateSettings[StorageKeys.APPEARANCE]).toBe('system');

		config.theme = 'obsidian';
		await isolate.pushToShared();
		expect(config.theme).toBe('system');
	});
});
