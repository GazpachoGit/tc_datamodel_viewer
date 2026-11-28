import { useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { selectedName, useSelection, type SelectedProperty } from '../../app/selection';
import {
  attributeLabel,
  compoundLabel,
  displayNameLabel,
  type ClassNode,
  type NodeSection,
} from '../../layout/layout';
import type { AttributeChange } from '../../model/selection';
import { Chevron } from '../common/Chevron';

/** UI13: tooltip of a changed attribute row. */
const CHANGE_TITLES: Record<AttributeChange, string> = {
  added: 'Added by this template',
  lov: 'LOV attached by this template',
};

/**
 * UML-style class node: name header plus one row per attribute and compound
 * property (UI3), each with its display name in brackets when localized.
 * Relation class nodes are colored and selectable (UI7, AR3). Classes from
 * dependency templates show the template name (UI12). Rows collapse with the
 * header arrow, or per section for a split dependency class (UI14);
 * attributes changed by the main template are highlighted (UI13).
 */
export function ClassNodeView({ data }: NodeProps<ClassNode>) {
  const { selected, select } = useSelection();
  // UI15: the initial state comes from the layout; toggling does not re-layout.
  const [expanded, setExpanded] = useState(() => data.sections.map((s) => s.initiallyExpanded));
  const toggle = (index: number) =>
    setExpanded((value) => value.map((open, i) => (i === index ? !open : open)));

  const split = data.sections.length > 1;
  const hasRows = data.sections.some((s) => s.attributes.length + s.compounds.length > 0);

  const isSelected = (name: string) =>
    selected !== null && selected.className === data.className && selectedName(selected) === name;
  const isClassSelected =
    selected?.kind === 'relationClass' && selected.className === data.className;

  const row = (
    name: string,
    label: string,
    displayName: string | undefined,
    selection: SelectedProperty,
    change?: AttributeChange,
  ) => (
    <li
      key={name}
      className={
        'uml-attr' +
        (change ? ' uml-attr--changed' : '') +
        (isSelected(name) ? ' uml-attr--selected' : '')
      }
      title={change ? CHANGE_TITLES[change] : undefined}
      onClick={(event) => {
        event.stopPropagation();
        select(selection);
      }}
    >
      {label}
      {displayName && <div className="uml-display-name">{displayNameLabel(displayName)}</div>}
    </li>
  );

  const rows = (section: NodeSection) => (
    <ul className="uml-class__attrs">
      {section.attributes.map((attr) =>
        row(
          attr.name,
          attributeLabel(attr),
          attr.displayName,
          { className: data.className, kind: 'attribute', attribute: attr },
          data.changes[attr.name],
        ),
      )}
      {section.compounds.map((compound) =>
        row(compound.name, compoundLabel(compound), compound.displayName, {
          className: data.className,
          kind: 'compound',
          compound,
        }),
      )}
    </ul>
  );

  const classNames = [
    'uml-class',
    data.isDependency ? 'uml-class--dependency' : '',
    data.isRelationClass ? 'uml-class--relation' : '',
    isClassSelected ? 'uml-class--selected' : '',
    !split && !expanded[0] ? 'uml-class--collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classNames}
      onClick={
        data.isRelationClass
          ? () =>
              select({
                kind: 'relationClass',
                className: data.className,
                displayName: data.displayName,
                description: data.description,
                grmRules: data.grmRules,
              })
          : undefined
      }
    >
      <Handle type="source" position={Position.Top} className="uml-handle" isConnectable={false} />
      <div className="uml-class__name">
        {!split && hasRows && (
          <button
            type="button"
            className="icon-button uml-class__toggle nodrag"
            title={expanded[0] ? 'Collapse attributes' : 'Expand attributes'}
            onClick={(event) => {
              event.stopPropagation();
              toggle(0);
            }}
          >
            <Chevron direction={expanded[0] ? 'down' : 'right'} />
          </button>
        )}
        {data.className}
        {data.displayName && (
          <div className="uml-display-name">{displayNameLabel(data.displayName)}</div>
        )}
        {data.templateLabel && (
          <div className="uml-class__template">{data.templateLabel}</div>
        )}
      </div>
      {split
        ? data.sections.map((section, index) => (
            <div key={index} className="uml-section">
              <button
                type="button"
                className="uml-section__bar nodrag"
                title={
                  (expanded[index] ? 'Collapse ' : 'Expand ') +
                  (index === 0 ? 'changed attributes' : 'original attributes')
                }
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(index);
                }}
              >
                <Chevron direction={expanded[index] ? 'down' : 'right'} />
              </button>
              {expanded[index] && rows(section)}
            </div>
          ))
        : expanded[0] && rows(data.sections[0])}
      <Handle
        type="target"
        position={Position.Bottom}
        className="uml-handle"
        isConnectable={false}
      />
    </div>
  );
}
