import { describe, expect, it } from 'vitest';
import { MAX_PAGE_SIDE_MM, pageForDiagram } from './print';

describe('pageForDiagram (UI18)', () => {
  it('sizes the page like the diagram on screen at 100 % (96 px per inch)', () => {
    const page = pageForDiagram(960, 480);
    expect(page.orientation).toBe('landscape');
    expect(page.width).toBeCloseTo(254);
    expect(page.height).toBeCloseTo(127);
  });

  it('uses portrait for a tall diagram', () => {
    expect(pageForDiagram(300, 900).orientation).toBe('portrait');
  });

  it('shrinks a very large diagram to the PDF page limit, keeping proportions', () => {
    const page = pageForDiagram(40000, 10000);
    expect(page.width).toBeCloseTo(MAX_PAGE_SIDE_MM);
    expect(page.width / page.height).toBeCloseTo(4);
  });
});
