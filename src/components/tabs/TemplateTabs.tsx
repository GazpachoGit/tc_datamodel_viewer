import type { TabState } from '../../app/App';
import type { Tab } from '../../app/tabs';

interface TemplateTabsProps {
  tabs: Tab<TabState>[];
  activeName: string | null;
  onSelect: (name: string) => void;
  onClose: (name: string) => void;
}

/**
 * UI19: browser-like tabs of the open templates above the diagram.
 * Fixed width, display name truncated, tooltip with the display name and
 * the name, close button; a middle click also closes a tab.
 */
export function TemplateTabs({ tabs, activeName, onSelect, onClose }: TemplateTabsProps) {
  if (tabs.length === 0) {
    return null;
  }
  return (
    <div className="template-tabs" role="tablist">
      {tabs.map(({ template, state }) => {
        const active = template.name === activeName;
        return (
          <div
            key={template.name}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={
              'template-tab' +
              (active ? ' template-tab--active' : '') +
              (state.kind === 'error' ? ' template-tab--error' : '')
            }
            title={`${template.displayName} (${template.name})`}
            onClick={() => onSelect(template.name)}
            onMouseDown={(event) => {
              // Keep the middle-click autoscroll cursor from appearing.
              if (event.button === 1) {
                event.preventDefault();
              }
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                onClose(template.name);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Delete') {
                onClose(template.name);
              }
            }}
          >
            {state.kind === 'loading' && <span className="template-tab__spinner" aria-hidden />}
            <span className="template-tab__label">{template.displayName}</span>
            <button
              type="button"
              className="template-tab__close"
              title={`Close ${template.displayName}`}
              aria-label={`Close ${template.displayName}`}
              onClick={(event) => {
                event.stopPropagation();
                onClose(template.name);
              }}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
