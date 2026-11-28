import { describe, expect, it } from 'vitest';
import type { TemplateListItem } from '../model/types';
import { classLabel, searchTemplates } from './templateSearch';

const item = (
  name: string,
  displayName: string,
  classes: TemplateListItem['classes'],
): TemplateListItem => ({
  name,
  displayName,
  dependencyFile: `${name}_dependency.xml`,
  templateFile: `${name}_template.xml`,
  includes: [],
  classes,
});

const items = [
  item('issuemgmt', 'Issue Management', [
    { name: 'IssueReport', displayName: 'Issue Report' },
    { name: 'IssueReportRevision', displayName: 'Issue Report Revision' },
    { name: 'IsM0Helper' },
  ]),
  item('cm', 'Change Management', [{ name: 'ChangeItem', displayName: 'Change' }]),
];

const view = (query: string) =>
  searchTemplates(items, query).map((m) => ({
    name: m.item.name,
    classes: m.classes.map((c) => c.name),
    expanded: m.expanded,
  }));

describe('searchTemplates (UI16)', () => {
  it('shows everything, collapsed by the user, without a query', () => {
    expect(view('  ')).toEqual([
      { name: 'issuemgmt', classes: ['IssueReport', 'IssueReportRevision', 'IsM0Helper'], expanded: undefined },
      { name: 'cm', classes: ['ChangeItem'], expanded: undefined },
    ]);
  });

  it('shows a matching template collapsed with all its classes', () => {
    expect(view('nothing like this')).toEqual([]);
    expect(view('management')).toEqual([
      { name: 'issuemgmt', classes: ['IssueReport', 'IssueReportRevision', 'IsM0Helper'], expanded: false },
      { name: 'cm', classes: ['ChangeItem'], expanded: false },
    ]);
  });

  it('expands and filters classes matching by display name or name, ignoring case', () => {
    expect(view('report revision')).toEqual([
      { name: 'issuemgmt', classes: ['IssueReportRevision'], expanded: true },
    ]);
    expect(view('ism0')).toEqual([{ name: 'issuemgmt', classes: ['IsM0Helper'], expanded: true }]);
  });

  it('labels classes with the display name and the name', () => {
    expect(classLabel({ name: 'IssueReport', displayName: 'Issue Report' })).toBe(
      'Issue Report (IssueReport)',
    );
    expect(classLabel({ name: 'IsM0Helper' })).toBe('IsM0Helper');
  });
});
