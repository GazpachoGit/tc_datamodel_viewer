import { getNodesBounds, getViewportForBounds, type ReactFlowInstance } from '@xyflow/react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import type { ClassNode } from '../../layout/layout';

type Flow = ReactFlowInstance<ClassNode>;

/** A4 in millimetres, portrait. */
const A4 = { width: 210, height: 297 };
const PAGE_MARGIN_MM = 10;
/** Snapshot resolution: pixels per diagram unit, limited by MAX_IMAGE_SIDE. */
const IMAGE_SCALE = 2;
const MAX_IMAGE_SIDE = 8000;
const IMAGE_PADDING = 20;

/** Where an image goes on a page, in page units. */
export interface PagePlacement {
  orientation: 'portrait' | 'landscape';
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fits an image onto an A4-like page (given in portrait), choosing the
 * orientation that matches the image, keeping its aspect ratio, centering it
 * inside the margins.
 */
export function fitToPage(
  imageWidth: number,
  imageHeight: number,
  page: { width: number; height: number } = A4,
  margin = PAGE_MARGIN_MM,
): PagePlacement {
  const landscape = imageWidth > imageHeight;
  const pageWidth = landscape ? page.height : page.width;
  const pageHeight = landscape ? page.width : page.height;
  const scale = Math.min(
    (pageWidth - 2 * margin) / imageWidth,
    (pageHeight - 2 * margin) / imageHeight,
  );
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    orientation: landscape ? 'landscape' : 'portrait',
    pageWidth,
    pageHeight,
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

/**
 * UI18 "Print image": renders every node of the diagram, in its current
 * state, into a PNG and saves it as a one-page A4 PDF.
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

  const placement = fitToPage(width, height);
  const pdf = new jsPDF({ orientation: placement.orientation, unit: 'mm', format: 'a4' });
  pdf.addImage(dataUrl, 'PNG', placement.x, placement.y, placement.width, placement.height);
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
