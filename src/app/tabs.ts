import type { TemplateInfo } from '../model/types';

/** One open template tab (UI19), with any per-tab state. */
export interface Tab<State> {
  template: TemplateInfo;
  state: State;
}

export interface TabsState<State> {
  tabs: Tab<State>[];
  /** `name` of the active tab; null when no tab is open (UI9). */
  activeName: string | null;
}

/**
 * UI19: activates the template's tab, or appends a new tab with
 * `initialState` and activates it. `opened` tells whether a tab was added.
 */
export function openTab<State>(
  current: TabsState<State>,
  template: TemplateInfo,
  initialState: State,
): TabsState<State> & { opened: boolean } {
  if (current.tabs.some((tab) => tab.template.name === template.name)) {
    return { ...current, activeName: template.name, opened: false };
  }
  return {
    tabs: [...current.tabs, { template, state: initialState }],
    activeName: template.name,
    opened: true,
  };
}

/**
 * UI19: closes a tab. Closing the active tab activates its right
 * neighbour, otherwise its left one; closing the last tab leaves none.
 */
export function closeTab<State>(current: TabsState<State>, name: string): TabsState<State> {
  const index = current.tabs.findIndex((tab) => tab.template.name === name);
  if (index === -1) {
    return current;
  }
  const tabs = current.tabs.filter((_, i) => i !== index);
  if (current.activeName !== name) {
    return { tabs, activeName: current.activeName };
  }
  const next = tabs[index] ?? tabs[index - 1];
  return { tabs, activeName: next ? next.template.name : null };
}

/** Replaces the state of an open tab; a closed tab is left closed. */
export function updateTab<State>(
  current: TabsState<State>,
  name: string,
  state: State,
): TabsState<State> {
  if (!current.tabs.some((tab) => tab.template.name === name)) {
    return current;
  }
  return {
    ...current,
    tabs: current.tabs.map((tab) => (tab.template.name === name ? { ...tab, state } : tab)),
  };
}
