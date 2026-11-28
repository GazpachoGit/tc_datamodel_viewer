import type { Edge, Node } from '@xyflow/react';
import { IMAN_RELATION } from '../model/builder';
import type { AttributeChange } from '../model/selection';
import type { GrmRule, UmlAttribute, UmlClass, UmlCompound } from '../model/types';

/** One group of property rows in a class node (UI14). */
export interface NodeSection {
  attributes: UmlAttribute[];
  compounds: UmlCompound[];
  /** UI15: whether the rows are shown on first render. */
  initiallyExpanded: boolean;
}

export interface ClassNodeData extends Record<string, unknown> {
  className: string;
  /** Class display name (UI3), if localized. */
  displayName?: string;
  /** Class description (NF13), shown for a selected relation class (AR3). */
  description?: string;
  /**
   * Property rows. One section for most classes (toggled from the header);
   * two for a dependency class changed by the main template (UI14): first
   * the changed properties, then the original ones, each with its own toggle.
   */
  sections: NodeSection[];
  /** True for relation classes: ImanRelation is among the ancestors (UI7). */
  isRelationClass: boolean;
  /** Display name of the dependency template declaring the class (UI12). */
  templateLabel?: string;
  grmRules: GrmRule[];
  /** True for classes not declared by the main template (UI3 color). */
  isDependency: boolean;
  /** UI13: attributes changed by the main template, by attribute name. */
  changes: Record<string, AttributeChange>;
}

export type ClassNode = Node<ClassNodeData, 'umlClass'>;

export interface DiagramData {
  nodes: ClassNode[];
  edges: Edge[];
}

export function attributeLabel(attr: UmlAttribute): string {
  return `${attr.name} : ${attr.type}${attr.isArray ? '[]' : ''}`;
}

export function compoundLabel(compound: UmlCompound): string {
  return `${compound.name} : ${compound.type}`;
}

/** `[display name]` line shown under a name (UI3). */
export function displayNameLabel(displayName: string): string {
  return `[${displayName}]`;
}
/** UI7: a relation class has ImanRelation among its ancestors. */
export function isRelationClass(umlClass: UmlClass): boolean {
  return umlClass.ancestors.includes(IMAN_RELATION);
}
