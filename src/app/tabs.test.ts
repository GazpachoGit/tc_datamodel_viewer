import { describe, expect, it } from 'vitest';
import type { TemplateInfo } from '../model/types';
import { closeTab, openTab, updateTab, type TabsState } from './tabs';

const info = (name: string): TemplateInfo => ({
  name,
  displayName: name.toUpperCase(),
  dependencyFile: `${name}_dependency.xml`,
  templateFile: `${name}_template.xml`,
  includes: [],
});

const names = (s: TabsState<string>) => s.tabs.map((t) => t.template.name);

function threeTabs(active: string): TabsState<string> {
  let s: TabsState<string> = { tabs: [], activeName: null };
  for (const n of ['a', 'b', 'c']) {
    s = openTab(s, info(n), 'loading');
  }
  return { ...s, activeName: active };
}

describe('template tabs (UI19)', () => {
  it('appends and activates a new tab, re-activates an open one', () => {
    const first = openTab({ tabs: [], activeName: null }, info('a'), 'loading');
    expect(first.opened).toBe(true);
    const second = openTab(first, info('b'), 'loading');
    expect(names(second)).toEqual(['a', 'b']);
    expect(second.activeName).toBe('b');
    const again = openTab(second, info('a'), 'ignored');
    expect(again.opened).toBe(false);
    expect(names(again)).toEqual(['a', 'b']);
    expect(again.activeName).toBe('a');
    expect(again.tabs[0].state).toBe('loading');
  });

  it('activates the right neighbour, otherwise the left one, when closing the active tab', () => {
    expect(closeTab(threeTabs('b'), 'b').activeName).toBe('c');
    expect(closeTab(threeTabs('c'), 'c').activeName).toBe('b');
  });

  it('keeps the active tab when closing another one', () => {
    const s = closeTab(threeTabs('a'), 'c');
    expect(names(s)).toEqual(['a', 'b']);
    expect(s.activeName).toBe('a');
  });

  it('leaves no active tab after closing the last one', () => {
    const one = openTab({ tabs: [], activeName: null }, info('a'), 'loading');
    expect(closeTab(one, 'a')).toEqual({ tabs: [], activeName: null });
  });

  it('updates an open tab and ignores a closed one', () => {
    const s = updateTab(threeTabs('a'), 'b', 'ready');
    expect(s.tabs.map((t) => t.state)).toEqual(['loading', 'ready', 'loading']);
    const closed = closeTab(s, 'b');
    expect(updateTab(closed, 'b', 'ready')).toBe(closed);
  });
});
