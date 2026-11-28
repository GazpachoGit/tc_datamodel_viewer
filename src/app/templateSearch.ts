import type { TemplateClass, TemplateListItem } from '../model/types';

/** One visible template of the templates panel (UI10, UI16). */
export interface TemplateMatch {
  item: TemplateListItem;
  /** Classes to list under the template. */
  classes: TemplateClass[];
  /**
   * Forced state of the class list while searching: expanded when classes
   * matched, collapsed when only the template matched. Undefined without a
   * search: the user decides.
   */
  expanded?: boolean;
}

/** `Display Name (name)`, or the name alone without a display name (UI10). */
export function classLabel(templateClass: TemplateClass): string {
  return templateClass.displayName
    ? `${templateClass.displayName} (${templateClass.name})`
    : templateClass.name;
}

/**
 * UI16: case-insensitive search in template names and display names and in
 * the names and display names of their classes. A template is shown when it
 * or one of its classes matches; matching classes expand and filter its list.
 */
export function searchTemplates(items: TemplateListItem[], query: string): TemplateMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return items.map((item) => ({ item, classes: item.classes }));
  }
  const matches = (text: string | undefined) => text?.toLowerCase().includes(needle) ?? false;

  const result: TemplateMatch[] = [];
  for (const item of items) {
    const classes = item.classes.filter((c) => matches(c.name) || matches(c.displayName));
    if (classes.length > 0) {
      result.push({ item, classes, expanded: true });
    } else if (matches(item.name) || matches(item.displayName)) {
      result.push({ item, classes: item.classes, expanded: false });
    }
  }
  return result;
}
