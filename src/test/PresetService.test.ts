import { expect, it } from 'vitest';

import { FONTS_SECTION_ID } from '../constants';

import { PresetService } from '../application/PresetService';

it('shows fonts as active and settings of an unused theme as inactive', () => {
	const section = (id: string, isActive: boolean) => ({
		id,
		name: id,
		count: 1,
		isActive,
	});
	const plugin = {
		settingsList: [{ id: 'current-theme', name: 'Current theme' }],
		settingsService: {
			settings: {},
			getRawSettingsSections: () => [
				section(FONTS_SECTION_ID, true),
				section('current-theme', true),
				section('old-theme', false),
			],
		},
	};

	const rows = PresetService.prototype.getPrefixesMetadata.call({ plugin });
	expect(Object.fromEntries(rows.map((r) => [r.id, r.isActive]))).toEqual({
		[FONTS_SECTION_ID]: true,
		'current-theme': true,
		'old-theme': false,
	});
});
