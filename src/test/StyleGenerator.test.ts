import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { StyleManagerSettings } from '../types';

import { StyleGenerator } from '../core/style/StyleGenerator';
import { SettingType } from '../ui/components/base/types';

const schema = (settings: unknown[]) =>
	[{ id: 'theme', name: 'Theme', settings }] as Parameters<
		StyleGenerator['setConfig']
	>[0];

describe('StyleGenerator defaults', () => {
	let settings: StyleManagerSettings;
	let generator: StyleGenerator;
	const css = () => document.getElementById('style-manager-css')?.textContent;

	beforeEach(() => {
		settings = {};
		generator = new StyleGenerator(null, null, () => settings);
	});
	afterEach(() => generator.destroy());

	const everyType = [
		{ id: 'num', type: SettingType.VARIABLE_NUMBER, default: 4 },
		{ id: 'slider', type: SettingType.VARIABLE_NUMBER_SLIDER, default: 4 },
		{ id: 'text', type: SettingType.VARIABLE_TEXT, default: 'Some Font' },
		{ id: 'select', type: SettingType.VARIABLE_SELECT, default: 'solid' },
		{
			id: 'color',
			type: SettingType.VARIABLE_COLOR,
			format: 'hex',
			default: '#aabbcc',
		},
		{
			id: 'themed',
			type: SettingType.VARIABLE_THEMED_COLOR,
			format: 'hex',
			'default-light': '#aabbcc',
			'default-dark': '#00000000',
		},
	];

	it('never sends the default of a setting the user has not changed', () => {
		generator.setConfig(schema(everyType));
		for (const { id } of everyType) expect(css()).not.toContain(`--${id}:`);
	});

	it('sends only what the user changed, even if it is transparent', () => {
		settings['theme@@num'] = 8;
		settings['theme@@color'] = '#00000000';
		settings['theme@@themed@@dark'] = '#112233';
		generator.setConfig(schema(everyType));

		expect(css()).toContain('--num: 8 !important;');
		expect(css()).toContain('--color: #00000000 !important;');
		expect(css()).toMatch(
			/body\.theme-dark[^{]*\{ --themed: #112233 !important;/
		);
		expect(css()?.match(/--themed:/g)).toHaveLength(1);
		expect(css()).not.toContain('--text:');
	});

	it('builds a gradient only once the user changes one of its colors', () => {
		const color = (id: string, value: string) => ({
			id,
			type: SettingType.VARIABLE_COLOR,
			format: 'hex',
			default: value,
		});
		generator.setConfig(
			schema([
				color('start', '#000000'),
				color('end', '#ffffff'),
				{
					id: 'ramp',
					type: SettingType.COLOR_GRADIENT,
					format: 'hex',
					from: 'start',
					to: 'end',
					step: 50,
				},
			])
		);
		expect(css()).not.toContain('--ramp-');

		settings['theme@@start'] = '#ff0000';
		generator.setCSSVariables();
		expect(css()).toMatch(/--ramp-100: rgb\(255 255 255\) !important;/);
		expect(css()).not.toContain('--end:');
	});
});
