import { useState } from 'react';
import { classLabel, searchTemplates } from '../../app/templateSearch';
import type { TemplateListItem } from '../../model/types';
import { Chevron } from '../common/Chevron';

interface TemplatesPanelProps {
  templates: TemplateListItem[];
  /** Name of the template of the active tab, if any (UI10, UI19). */
  selected: string | null;
  onSelect: (template: TemplateListItem) => void;
  /** UI20: a class of a template was picked. */
  onSelectClass: (template: TemplateListItem, className: string) => void;
}

/**
 * Content of the templates panel (UI10, UI16): a search field and the
 * templates, each with a collapsible list of the classes it declares.
 */
export function TemplatesPanel({
  templates,
  selected,
  onSelect,
  onSelectClass,
}: TemplatesPanelProps) {
  const [query, setQuery] = useState('');
  // Class lists opened by the user; a search decides on its own (UI16).
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const matches = searchTemplates(templates, query);

  const toggle = (name: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(name)) {
        next.add(name);
      }
      return next;
    });

  return (
    <div className="templates-panel">
      <div className="templates-panel__search-bar">
        <input
          type="search"
          className="templates-panel__search"
          placeholder="Search templates and classes"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {templates.length === 0 ? (
        <p className="templates-panel__empty">No templates found.</p>
      ) : matches.length === 0 ? (
        <p className="templates-panel__empty">No matches.</p>
      ) : (
        <ul className="templates-panel__list">
          {matches.map(({ item, classes, expanded: forced }) => {
            const open = forced ?? expanded.has(item.name);
            return (
              <li key={item.name}>
                <div
                  className={
                    'templates-panel__item' +
                    (item.name === selected ? ' templates-panel__item--selected' : '')
                  }
                >
                  {item.classes.length > 0 ? (
                    <button
                      type="button"
                      className="icon-button templates-panel__toggle"
                      title={open ? 'Hide classes' : 'Show classes'}
                      onClick={() => toggle(item.name)}
                    >
                      <Chevron direction={open ? 'down' : 'right'} />
                    </button>
                  ) : (
                    <span className="templates-panel__toggle" />
                  )}
                  <button
                    type="button"
                    title={item.name}
                    className="templates-panel__name"
                    onClick={() => onSelect(item)}
                  >
                    {item.displayName}
                  </button>
                </div>
                {open && (
                  <ul className="templates-panel__classes">
                    {classes.map((templateClass) => {
                      const label = classLabel(templateClass);
                      return (
                        <li key={templateClass.name}>
                          <button
                            type="button"
                            className="templates-panel__class"
                            title={label}
                            onClick={() => onSelectClass(item, templateClass.name)}
                          >
                            {label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
