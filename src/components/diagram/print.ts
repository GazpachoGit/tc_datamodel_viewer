import { getNodesBounds, getViewportForBounds, type ReactFlowInstance } from '@xyflow/react';
import type { ClassNode } from '../../layout/layout';

type Flow = ReactFlowInstance<ClassNode>;

/** Snapshot resolution: pixels per diagram unit, limited by MAX_IMAGE_SIDE. */
const IMAGE_SCALE = 2;
/** Larger canvases are not rendered by every browser (Safari). */
const MAX_IMAGE_SIDE = 8000;
const IMAGE_PADDING = 20;
/** One CSS pixel (1/96 inch) in millimetres: the diagram's size on screen at 100 %. */
const MM_PER_PX = 25.4 / 96;
/** PDF limit for a page side: 14 400 pt (200 inches). */
export const MAX_PAGE_SIDE_MM = 200 * 25.4;

/** A PDF page in millimetres. */
export interface DiagramPage {
  orientation: 'portrait' | 'landscape';
  width: number;
  height: number;
}

/**
 * UI18: a page with the size of the diagram (CSS pixels at 1/96 inch),
 * scaled down proportionally when a side exceeds the PDF limit.
 */
export function pageForDiagram(contentWidth: number, contentHeight: number): DiagramPage {
  const shrink = Math.min(
    1,
    MAX_PAGE_SIDE_MM / (contentWidth * MM_PER_PX),
    MAX_PAGE_SIDE_MM / (contentHeight * MM_PER_PX),
  );
  return {
    orientation: contentWidth > contentHeight ? 'landscape' : 'portrait',
    width: contentWidth * MM_PER_PX * shrink,
    height: contentHeight * MM_PER_PX * shrink,
  };
}

/**
 * UI18 "Print image": renders every node of the diagram, in its current
 * state, into a PNG and saves it as a one-page PDF sized to the diagram.
 */
export async function exportImage(flow: Flow, viewport: HTMLElement, fileName: string) {
  const bounds = getNodesBounds(flow.getNodes());
  const contentWidth = bounds.width + 2 * IMAGE_PADDING;
  const contentHeight = bounds.height + 2 * IMAGE_PADDING;
  const scale = Math.min(
    IMAGE_SCALE,
    MAX_IMAGE_SIDE / contentWidth,
    MAX_IMAGE_SIDE / contentHeight,
  );
  const width = Math.round(contentWidth * scale);
  const height = Math.round(contentHeight * scale);
  const transform = getViewportForBounds(
    bounds,
    width,
    height,
    scale,
    scale,
    `${IMAGE_PADDING * scale}px`,
  );

  // The export libraries are loaded on first use, keeping the main bundle small.
  const [{ toPng }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  const dataUrl = await toPng(viewport, {
    backgroundColor: '#ffffff',
    width,
    height,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.zoom})`,
    },
  });

  const page = pageForDiagram(contentWidth, contentHeight);
  const pdf = new jsPDF({
    orientation: page.orientation,
    unit: 'mm',
    format: [page.width, page.height],
  });
  pdf.addImage(dataUrl, 'PNG', 0, 0, page.width, page.height);
  pdf.save(fileName);
}

/**
 * UI18 "Print": shows only the diagram, fits all of it into the print area,
 * opens the browser print dialog, then restores the previous view.
 */
export async function printSystem(flow: Flow): Promise<void> {
  const previous = flow.getViewport();
  document.body.classList.add('printing');
  try {
    // Let the diagram take its print size before fitting it.
    await nextFrame();
    await nextFrame();
    await flow.fitView({ padding: 0.05, duration: 0 });
    await nextFrame();
    await new Promise<void>((resolve) => {
      window.addEventListener('afterprint', () => resolve(), { once: true });
      window.print();
    });
  } finally {
    document.body.classList.remove('printing');
    await nextFrame();
    await flow.setViewport(previous, { duration: 0 });
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
