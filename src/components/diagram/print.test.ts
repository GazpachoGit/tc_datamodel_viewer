import { describe, expect, it } from 'vitest';
import { fitToPage } from './print';

describe('fitToPage (UI18)', () => {
  it('puts a wide image on a landscape page, centered within the margins', () => {
    const p = fitToPage(4000, 1000);
    expect(p.orientation).toBe('landscape');
    expect([p.pageWidth, p.pageHeight]).toEqual([297, 210]);
    expect(p.width).toBeCloseTo(277);
    expect(p.height).toBeCloseTo(277 / 4);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo((210 - 277 / 4) / 2);
  });

  it('puts a tall image on a portrait page, limited by the height', () => {
    const p = fitToPage(500, 2000);
    expect(p.orientation).toBe('portrait');
    expect(p.height).toBeCloseTo(277);
    expect(p.width / p.height).toBeCloseTo(0.25);
    expect(p.x).toBeGreaterThanOrEqual(10);
    expect(p.y).toBeCloseTo(10);
  });
});
