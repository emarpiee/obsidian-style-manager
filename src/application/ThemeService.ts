import { FONT_KEYS, FontNativeKeys, StorageKeys } from '../constants';
import { AppearanceMode, ThemeServiceDeps } from '../types';

import { Logger } from '../utils/Logger';

/** Obsidian's own names for the modes. It only follows the OS live on exactly `system`. */
export const toNativeAppearance = (mode: AppearanceMode): string =>
	mode === 'light' ? 'moonstone' : mode === 'dark' ? 'obsidian' : 'system';

/**
 * Manages theme and appearance lifecycle, including:
 * - Persistent theme application (writes to appearance.json)
 * - Session-only (Isolate Mode) theme injection via <style> tag
 * - Appearance mode (dark/light/system) application
 * - The native theme-css tag suppression/restoration
 * - The body class guard that strips rogue theme classes in Isolate Mode
 */
export class ThemeService {
	public isApplyingTheme: boolean = false;
	public isApplyingPersistentTheme: boolean = false;
	public isApplyingVisualTheme: boolean = false;

	private mediaQueryList: MediaQueryList | null = null;
	private mediaQueryListener: ((e: MediaQueryListEvent) => void) | null = null;

	constructor(private deps: ThemeServiceDeps) {}

	/**
	 * Applies the given theme visually using the session method for all devices.
	 * If persist=true, it ALSO writes the theme to appearance.json as the master locker,
	 * ensuring synced devices share the configuration.
	 */
	async applyTheme(themeName: string, persist: boolean): Promise<void> {
		if (this.isApplyingVisualTheme) return;

		this.isApplyingTheme = true;
		this.isApplyingPersistentTheme = persist;

		try {
			await this.applySessionTheme(themeName);

			if (persist) {
				const targetTheme =
					themeName === 'default' || !themeName ? '' : themeName;
				this.deps.bridge.setNativeConfig('cssTheme', targetTheme);
			}
		} finally {
			this.isApplyingPersistentTheme = false;
			this.isApplyingTheme = false;
		}
	}

	private async applySessionTheme(themeName: string): Promise<void> {
		this.isApplyingVisualTheme = true;
		try {
			this.deps.bridge.setNativeTheme(
				themeName === 'default' || !themeName ? '' : themeName
			);
		} finally {
			this.isApplyingVisualTheme = false;
		}

		const localTag = document.getElementById(
			'style-manager-session-theme'
		);
		if (localTag) localTag.remove();
	}

	applyAppearance(mode: AppearanceMode, persist: boolean = false): void {
		const isIsolate = this.deps.isIsolateMode();

		if (persist && !isIsolate) {
			this.isApplyingTheme = true;
			this.isApplyingPersistentTheme = true;
			try {
				this.deps.bridge.setNativeConfig('theme', toNativeAppearance(mode));
			} finally {
				this.isApplyingPersistentTheme = false;
				this.isApplyingTheme = false;
			}
		}

		const body = document.body;
		let targetMode = mode;
		const isFollowSync = mode === 'system' || !mode;

		if (isFollowSync) {
			if (!isIsolate) {
				body.classList.remove('theme-light', 'theme-dark');
			}
			const nativeTheme = this.deps.bridge.getNativeConfig('theme') as string;
			if (nativeTheme === 'moonstone') {
				targetMode = 'light';
			} else if (nativeTheme === 'obsidian') {
				targetMode = 'dark';
			} else {
				targetMode = this.deps.bridge.prefersDark() ? 'dark' : 'light';
			}
		}

		if (targetMode === 'dark') {
			body.classList.remove('theme-light');
			body.classList.add('theme-dark');
		} else if (targetMode === 'light') {
			body.classList.remove('theme-dark');
			body.classList.add('theme-light');
		}
	}

	applyAccentColor(color: string, persist: boolean = false): void {
		const isIsolate = this.deps.isIsolateMode();

		if (persist && !isIsolate) {
			this.isApplyingTheme = true;
			this.isApplyingPersistentTheme = true;
			try {
				this.deps.bridge.setNativeConfig('accentColor', color);
			} finally {
				this.isApplyingPersistentTheme = false;
				this.isApplyingTheme = false;
			}
		}

		// Remove old style tag if it exists from previous version
		const oldTag = document.getElementById(
			'style-manager-accent-overrides'
		);
		if (oldTag) oldTag.remove();

		const body = document.body;
		const vars = [
			'--accent-color',
			'--accent-h',
			'--accent-s',
			'--accent-l',
			'--interactive-accent',
			'--interactive-accent-rgb',
		];

		if (!color) {
			vars.forEach((v) => body.style.removeProperty(v));
			return;
		}

		const hsl = this.hexToHsl(color);
		const rgb = this.hexToRgb(color);

		body.style.setProperty('--accent-color', color);
		body.style.setProperty('--accent-h', `${hsl.h}`);
		body.style.setProperty('--accent-s', `${hsl.s}%`);
		body.style.setProperty('--accent-l', `${hsl.l}%`);
		body.style.setProperty('--interactive-accent', color);
		body.style.setProperty(
			'--interactive-accent-rgb',
			`${rgb.r}, ${rgb.g}, ${rgb.b}`
		);
	}

	/**
	 * Applies interface/text/monospace fonts. `fonts` maps Style Manager font keys
	 * (StorageKeys.FONT_*) to a font family string; '' means Obsidian's default and
	 * undefined leaves that font untouched. When persisting (Shared Mode), values are
	 * written to Obsidian's native config only if they differ, to avoid sync churn.
	 * Visuals are refreshed through Obsidian itself, which reads the patched config.
	 */
	applyFonts(fonts: Record<string, unknown>, persist: boolean = false): void {
		const isIsolate = this.deps.isIsolateMode();
		const nativeValues: Record<string, string> = {};

		for (const key of FONT_KEYS) {
			const value = fonts[key];
			if (typeof value !== 'string') continue;
			nativeValues[FontNativeKeys[key]] = value;
		}
		if (Object.keys(nativeValues).length === 0) return;

		if (persist && !isIsolate) {
			this.isApplyingTheme = true;
			this.isApplyingPersistentTheme = true;
			try {
				for (const [nativeKey, value] of Object.entries(nativeValues)) {
					const current =
						(this.deps.bridge.getNativeConfig(nativeKey) as string) || '';
					if (current !== value) {
						this.deps.bridge.setNativeConfig(nativeKey, value);
					}
				}
			} finally {
				this.isApplyingPersistentTheme = false;
				this.isApplyingTheme = false;
			}
		}

		this.deps.bridge.refreshNativeFonts(nativeValues);
	}

	private hexToHsl(hex: string): { h: number; s: number; l: number } {
		let r = 0,
			g = 0,
			b = 0;
		// Strip alpha if present
		if (hex.length >= 7) {
			r = parseInt(hex.slice(1, 3), 16);
			g = parseInt(hex.slice(3, 5), 16);
			b = parseInt(hex.slice(5, 7), 16);
		} else if (hex.length === 4) {
			r = parseInt(hex[1] + hex[1], 16);
			g = parseInt(hex[2] + hex[2], 16);
			b = parseInt(hex[3] + hex[3], 16);
		}
		r /= 255;
		g /= 255;
		b /= 255;
		const max = Math.max(r, g, b),
			min = Math.min(r, g, b);
		let h = 0,
			s = 0;
		const l = (max + min) / 2;
		if (max !== min) {
			const d = max - min;
			s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
			switch (max) {
				case r:
					h = (g - b) / d + (g < b ? 6 : 0);
					break;
				case g:
					h = (b - r) / d + 2;
					break;
				case b:
					h = (r - g) / d + 4;
					break;
			}
			h /= 6;
		}
		return {
			h: Math.round(h * 360),
			s: Math.round(s * 100),
			l: Math.round(l * 100),
		};
	}

	private hexToRgb(hex: string): { r: number; g: number; b: number } {
		let r = 0,
			g = 0,
			b = 0;
		if (hex.length >= 7) {
			r = parseInt(hex.slice(1, 3), 16);
			g = parseInt(hex.slice(3, 5), 16);
			b = parseInt(hex.slice(5, 7), 16);
		} else if (hex.length === 4) {
			r = parseInt(hex[1] + hex[1], 16);
			g = parseInt(hex[2] + hex[2], 16);
			b = parseInt(hex[3] + hex[3], 16);
		}
		return { r, g, b };
	}

	/**
	 * Adopts the Obsidian native theme and appearance into the settings buffer,
	 * avoiding redundant sync writes. Called during load() in Shared Mode.
	 *
	 * @returns true if any setting was adopted (signals a silent save is needed).
	 */
	adoptNativeSettings(
		getSettingValue: (key: string) => unknown,
		setSettingValue: (key: string, val: unknown) => void
	): boolean {
		if (this.deps.isIsolateMode()) return false;
		let modified = false;

		const rawNativeTheme = (this.deps.bridge.getActiveTheme() || '').trim();
		const nativeTheme = rawNativeTheme || 'default';
		const ourTheme =
			((getSettingValue(StorageKeys.THEME) as string) || '').trim() ||
			'default';

		// Blank-Native Guard: SM clears the native theme as part of its CSS injection strategy.
		// After that, getActiveTheme() returns 'default'. If we have a real stored preference,
		// comparing '' against it would produce a false mismatch and overwrite the stored preference.
		const nativeIsBlankBecauseSMCleared =
			!rawNativeTheme && ourTheme !== 'default';

		if (!nativeIsBlankBecauseSMCleared && nativeTheme !== ourTheme) {
			Logger.log(
				`Style Manager | Adopting native theme: ${nativeTheme} (was ${ourTheme})`
			);
			setSettingValue(StorageKeys.THEME, nativeTheme);
			modified = true;
		}

		const nativeAppearance = this.deps.bridge.getActiveAppearance();
		const ourAppearance = getSettingValue(StorageKeys.APPEARANCE);

		if (ourAppearance !== nativeAppearance) {
			Logger.log(
				`Style Manager | Adopting native appearance: ${nativeAppearance} (was ${ourAppearance as string})`
			);
			setSettingValue(StorageKeys.APPEARANCE, nativeAppearance);
			modified = true;
		}

		const nativeAccent = (
			(this.deps.bridge.getNativeConfig('accentColor') as string) || ''
		).toLowerCase();
		const ourAccent = (
			(getSettingValue(StorageKeys.ACCENT_COLOR) as string) || ''
		).toLowerCase();

		if (nativeAccent && ourAccent !== nativeAccent) {
			Logger.log(
				`Style Manager | Adopting native accent color: ${nativeAccent} (was ${ourAccent})`
			);
			setSettingValue(StorageKeys.ACCENT_COLOR, nativeAccent);
			modified = true;
		}

		for (const key of FONT_KEYS) {
			const nativeFont =
				(this.deps.bridge.getNativeConfig(FontNativeKeys[key]) as string) || '';
			const ourFont = getSettingValue(key) as string | undefined;
			// Adopt when we have nothing yet, or when native holds a real value that
			// differs. A blank native value never overwrites a stored font (it may just
			// be an unsynced appearance.json on this device).
			if (ourFont === undefined || (nativeFont && nativeFont !== ourFont)) {
				Logger.log(
					`Style Manager | Adopting native font ${FontNativeKeys[key]}: "${nativeFont}" (was "${ourFont ?? ''}")`
				);
				setSettingValue(key, nativeFont);
				modified = true;
			}
		}

		return modified;
	}

	/**
	 * Registers a listener for system color scheme changes (prefers-color-scheme: dark).
	 * Automatically re-applies the appearance when set to system mode.
	 */
	public setupSystemAppearanceListener(): void {
		if (typeof window === 'undefined' || !window.matchMedia) return;
		this.cleanupSystemAppearanceListener();

		try {
			this.mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
			this.mediaQueryListener = (e: MediaQueryListEvent): void => {
				const currentAppearance = this.deps.getSetting(
					StorageKeys.APPEARANCE
				) as string;
				const isFollowSync =
					!currentAppearance || currentAppearance === 'system';
				if (isFollowSync) {
					Logger.log(
						`Style Manager | System appearance changed to ${
							e.matches ? 'dark' : 'light'
						}. Updating theme.`
					);
					this.applyAppearance('system');
					this.deps.triggerEvent('system-appearance-changed');
				}
			};

			if (this.mediaQueryList.addEventListener) {
				this.mediaQueryList.addEventListener(
					'change',
					this.mediaQueryListener
				);
			} else if ('addListener' in this.mediaQueryList) {
				(
					this.mediaQueryList as unknown as {
						addListener: (cb: (e: MediaQueryListEvent) => void) => void;
					}
				).addListener(this.mediaQueryListener);
			}
		} catch (e) {
			Logger.error(
				'Style Manager | Error setting up system appearance listener:',
				e
			);
		}
	}

	/**
	 * Removes the system color scheme change listener.
	 */
	public cleanupSystemAppearanceListener(): void {
		if (this.mediaQueryList && this.mediaQueryListener) {
			try {
				if (this.mediaQueryList.removeEventListener) {
					this.mediaQueryList.removeEventListener(
						'change',
						this.mediaQueryListener
					);
				} else if ('removeListener' in this.mediaQueryList) {
					(
						this.mediaQueryList as unknown as {
							removeListener: (cb: (e: MediaQueryListEvent) => void) => void;
						}
					).removeListener(this.mediaQueryListener);
				}
			} catch (e) {
				Logger.error(
					'Style Manager | Error cleaning up system appearance listener:',
					e
				);
			}
		}
		this.mediaQueryList = null;
		this.mediaQueryListener = null;
	}

	/** Installs monkey-patches on vault.getConfig/setConfig and customCss.setTheme. */
	installPatches(): void {
		this.setupSystemAppearanceListener();
		this.deps.bridge.installPatches(
			() => (this.deps.getSetting(StorageKeys.THEME) as string) || '',
			(theme: string) =>
				this.deps.setSetting(StorageKeys.THEME, theme, { silentUI: true }),
			() => {
				const appearance = this.deps.getSetting(
					StorageKeys.APPEARANCE
				) as string;
				if (appearance && appearance !== 'system')
					return appearance === 'dark' ? 'obsidian' : 'moonstone';
				// Older versions of this plugin saved system mode as ''.
				return (
					(this.deps.bridge.getNativeConfig('theme') as string) || 'system'
				);
			},
			(appearance: string) => {
				const val =
					appearance === 'obsidian'
						? 'dark'
						: appearance === 'moonstone'
						? 'light'
						: 'system';
				this.deps.setSetting(StorageKeys.APPEARANCE, val, { silentUI: true });
				this.applyAppearance(val);
			},
			() => (this.deps.getSetting(StorageKeys.ACCENT_COLOR) as string) || '',
			(color: string) => {
				this.deps.setSetting(StorageKeys.ACCENT_COLOR, color, {
					silentUI: true,
				});
				this.applyAccentColor(color);
			},
			() => this.isApplyingPersistentTheme,
			() => this.isApplyingVisualTheme,
			{
				nativeKeys: Object.values(FontNativeKeys),
				get: (nativeKey: string): string | undefined => {
					const key = FONT_KEYS.find((k) => FontNativeKeys[k] === nativeKey);
					const value = key ? this.deps.getSetting(key) : undefined;
					return typeof value === 'string' ? value : undefined;
				},
				onIntercept: (nativeKey: string, value: string): void => {
					const key = FONT_KEYS.find((k) => FontNativeKeys[k] === nativeKey);
					if (key) this.deps.setSetting(key, value, { silentUI: true });
				},
			}
		);
	}

	/** Removes all monkey-patches. */
	uninstallPatches(): void {
		this.cleanupSystemAppearanceListener();
		this.deps.bridge.uninstallPatches();
	}

	/** Full cleanup: uninstall patches, remove session overrides. */
	cleanup(): void {
		this.cleanupSystemAppearanceListener();
		this.uninstallPatches();
		document.getElementById('style-manager-session-theme')?.remove();

		// After uninstalling patches, getNativeConfig returns the TRUE shared theme from disk.
		// We re-apply it so that Obsidian's visuals are restored from Isolate Mode.
		const sharedTheme = this.deps.bridge.getNativeConfig('cssTheme') as string;
		this.deps.bridge.setNativeTheme(sharedTheme);

		this.applyAppearance('system');
	}
}
