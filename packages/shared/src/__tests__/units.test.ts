import { describe, expect, it } from 'vitest';
import { formatArea, formatLength, metersToMm, mmToMeters, parseLength } from '../units.js';

describe('units', () => {
  it('converts between mm and meters accurately', () => {
    expect(mmToMeters(2700)).toBe(2.7);
    expect(metersToMm(2.7)).toBe(2700);
    expect(metersToMm(1.2346)).toBe(1235);
  });

  it('formats lengths across metric and imperial systems', () => {
    expect(formatLength(2700, 'cm')).toBe('270 cm');
    expect(formatLength(2705, 'cm')).toBe('270.5 cm');
    expect(formatLength(2700, 'm')).toBe('2.70 m');
    expect(formatLength(2700, 'mm')).toBe('2700 mm');
    expect(formatLength(3048, 'imperial')).toBe('10\' 0"');
    expect(formatLength(914, 'imperial')).toBe('3\' 0"');
    expect(formatLength(254, 'imperial')).toBe('10"');
  });

  it('formats areas in square meters and square feet', () => {
    expect(formatArea(20_000_000, 'cm')).toBe('20.0 m²');
    expect(formatArea(38_420_000, 'm')).toBe('38.4 m²');
    expect(formatArea(9_290_304, 'imperial')).toBe('100.0 sq ft');
  });

  it('parses metric and imperial length strings into exact integer mm', () => {
    expect(parseLength('420', 'cm')).toBe(4200);
    expect(parseLength('420 cm', 'm')).toBe(4200);
    expect(parseLength('4.2m', 'cm')).toBe(4200);
    expect(parseLength('4200mm', 'cm')).toBe(4200);
    expect(parseLength("13' 9.5\"", 'cm')).toBe(4204);
    expect(parseLength('10ft 0in', 'cm')).toBe(3048);
    expect(parseLength('36"', 'cm')).toBe(914);
    expect(parseLength('36in', 'cm')).toBe(914);
    expect(parseLength('12', 'imperial')).toBe(305);
    expect(parseLength('-50', 'cm')).toBe(-500);
    expect(parseLength('', 'cm')).toBeNull();
    expect(parseLength('abc', 'cm')).toBeNull();
  });
});
