import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Chevron } from './Chevron';

interface SidePanelProps {
  /** Screen edge the panel is attached to. */
  side: 'left' | 'right';
  title: string;
  open: boolean;
  onToggle: () => void;
  /** Optional row of actions above the header (UI18). */
  toolbar?: ReactNode;
  /** UI21: the panel width can be dragged at its inner edge, within these bounds. */
  resizable?: { initial: number; min: number; max: number };
  children: ReactNode;
}

/**
 * UI17: a collapsible side panel. Open, its header has an arrow pointing to
 * its edge that collapses it; collapsed, only a tab with the title remains,
 * and clicking the tab opens the panel again.
 */
export function SidePanel({
  side,
  title,
  open,
  onToggle,
  toolbar,
  resizable,
  children,
}: SidePanelProps) {
  const [width, setWidth] = useState(resizable?.initial);

  // UI21: drag the inner edge; the width follows the pointer within bounds.
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizable || width === undefined) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = width;
    const onMove = (move: PointerEvent) => {
      const delta = side === 'left' ? move.clientX - startX : startX - move.clientX;
      setWidth(Math.min(resizable.max, Math.max(resizable.min, startWidth + delta)));
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('resizing');
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
    document.body.classList.add('resizing');
  };

  if (!open) {
    return (
      <button
        type="button"
        className={`side-tab side-tab--${side}`}
        title={`Show ${title.toLowerCase()}`}
        onClick={onToggle}
      >
        <Chevron direction={side === 'left' ? 'right' : 'left'} />
        <span className="side-tab__label">{title}</span>
      </button>
    );
  }
  return (
    <aside
      className={`side-panel side-panel--${side}`}
      style={width === undefined ? undefined : { width }}
    >
      {resizable && (
        <div
          className="side-panel__resizer"
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize"
          onPointerDown={startResize}
        />
      )}
      {toolbar && <div className="side-panel__toolbar">{toolbar}</div>}
      <div className="side-panel__header">
        <h2 className="side-panel__title">{title}</h2>
        <button
          type="button"
          className="icon-button"
          title={`Hide ${title.toLowerCase()}`}
          onClick={onToggle}
        >
          <Chevron direction={side} />
        </button>
      </div>
      <div className="side-panel__body">{children}</div>
    </aside>
  );
}
