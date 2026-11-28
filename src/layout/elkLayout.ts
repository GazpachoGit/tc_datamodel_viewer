import ELK from 'elkjs/lib/elk.bundled.js';
import type { Edge } from '@xyflow/react';
import { IMAN_RELATION } from '../model/builder';
import { attributeChange, type AttributeChange } from '../model/selection';
import type { Model, UmlClass, UmlCompound } from '../model/types';
import {
  attributeLabel,
  compoundLabel,
  displayNameLabel,
  isRelationClass,
  type ClassNode,
  type ClassNodeData,
  type DiagramData,
  type NodeSection,
} from './layout';

/*
 * Layout of a template diagram with ELK (TL6). Runs on the server, next to
 * building the model, so the browser only renders the computed positions.
 * Node sizes are estimated from the text, not measured.
 */

const HEADER_HEIGHT = 34;
const TEMPLATE_LABEL_HEIGHT = 15;
const DISPLAY_NAME_HEIGHT = 15;
const TOGGLE_WIDTH = 22;
const ROW_HEIGHT = 22;
const SECTION_BAR_HEIGHT = 16;
const CHAR_WIDTH = 7.5;
const H_PADDING = 24;
const MIN_WIDTH = 140;


function nodeSize(data: ClassNodeData): { width: number; height: number } {
  const rows = data.sections.flatMap((s) => [...s.attributes, ...s.compounds]);
  const textLengths = [
    data.className.length + 2,
    data.displayName ? displayNameLabel(data.displayName).length : 0,
    ...data.sections.flatMap((s) => [
      ...s.attributes.map((a) => attributeLabel(a).length),
      ...s.compounds.map((c) => compoundLabel(c).length),
    ]),
    ...rows.map((r) => (r.displayName ? displayNameLabel(r.displayName).length : 0)),
  ];
  const width =
    Math.max(MIN_WIDTH, Math.max(...textLengths) * CHAR_WIDTH + H_PADDING) + TOGGLE_WIDTH;
  const header =
    HEADER_HEIGHT +
    (data.displayName ? DISPLAY_NAME_HEIGHT : 0) +
    (data.templateLabel ? TEMPLATE_LABEL_HEIGHT : 0);

  // UI15: the layout follows the initial state of each section.
  const split = data.sections.length > 1;
  let height = header;
  for (const section of data.sections) {
    if (split) {
      height += SECTION_BAR_HEIGHT;
    }
    if (section.initiallyExpanded) {
      const sectionRows = [...section.attributes, ...section.compounds];
      height += Math.max(1, sectionRows.length) * ROW_HEIGHT;
      height += sectionRows.filter((r) => r.displayName).length * DISPLAY_NAME_HEIGHT;
    }
  }
  return { width, height };
}

export interface LayoutOptions {
  /** Names of the classes to render (UI12); all classes when omitted. */
  visible?: Set<string>;
  /** Template display name shown in the node of a class (UI12). */
  templateLabel?: (umlClass: UmlClass) => string | undefined;
  /**
   * Name of the main template: its classes start expanded (UI15) and
   * changes to dependency attributes are marked (UI13). When omitted, every
   * class starts expanded and nothing is marked.
   */
  mainTemplate?: string;
}

/**
 * Converts the model into a graph and computes node positions with an
 * ELK layered layout (parents above children).
 */
export async function layoutModel(
  model: Model,
  options: LayoutOptions = {},
): Promise<DiagramData> {
  const elk = new ELK();

  // UI6: the ImanRelation class and all edges connected to it are hidden.
  // UI12: only visible classes are rendered.
  const shown = (name: string) =>
    name !== IMAN_RELATION && (options.visible?.has(name) ?? model.classes.has(name));
  const classes = Array.from(model.classes.values()).filter((c) => shown(c.name));

  const { mainTemplate } = options;
  const nodeData: ClassNodeData[] = classes.map((umlClass) => {
    const attributes = Array.from(umlClass.attributes.values());
    const compounds = Array.from(umlClass.compounds.values());
    const isMain = mainTemplate === undefined || umlClass.template === mainTemplate;
    const changes: Record<string, AttributeChange> = {};
    if (mainTemplate !== undefined) {
      for (const attribute of attributes) {
        const change = attributeChange(umlClass, attribute, mainTemplate);
        if (change) {
          changes[attribute.name] = change;
        }
      }
    }

    // UI14, UI15: a dependency class changed by the main template is split
    // into its changed properties (expanded) and the original ones (collapsed).
    const isAdded = (compound: UmlCompound) => compound.template === mainTemplate;
    const split = !isMain && Object.keys(changes).length > 0;
    const sections: NodeSection[] = split
      ? [
          {
            attributes: attributes.filter((a) => changes[a.name]),
            compounds: compounds.filter(isAdded),
            initiallyExpanded: true,
          },
          {
            attributes: attributes.filter((a) => !changes[a.name]),
            compounds: compounds.filter((c) => !isAdded(c)),
            initiallyExpanded: false,
          },
        ]
      : [{ attributes, compounds, initiallyExpanded: isMain }];

    return {
      className: umlClass.name,
      displayName: umlClass.displayName,
      description: umlClass.description,
      sections,
      isRelationClass: isRelationClass(umlClass),
      templateLabel: options.templateLabel?.(umlClass),
      grmRules: umlClass.grmRules,
      isDependency: !isMain,
      changes,
    };
  });

  // Inheritance edges (UI2) and relation edges (NF9), kept apart for styling;
  // only between rendered classes (UI12).
  const inheritanceEdges = classes
    .filter((c) => c.parent !== undefined && shown(c.parent))
    .map((c) => ({
      id: `${c.name}-inherits-${c.parent}`,
      sources: [c.name],
      targets: [c.parent as string],
    }));
  const relationEdges = classes.flatMap((c) =>
    Array.from(c.relations)
      .filter((relationName) => shown(relationName))
      .map((relationName) => ({
        id: `${c.name}-relation-${relationName}`,
        sources: [c.name],
        targets: [relationName],
      })),
  );

  const elkGraph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'UP',
      'elk.spacing.nodeNode': '40',
      'elk.layered.spacing.nodeNodeBetweenLayers': '60',
    },
    children: nodeData.map((data) => ({ id: data.className, ...nodeSize(data) })),
    edges: [...inheritanceEdges, ...relationEdges],
  };

  const laidOut = await elk.layout(elkGraph);
  const positions = new Map(
    (laidOut.children ?? []).map((child) => [child.id, { x: child.x ?? 0, y: child.y ?? 0 }]),
  );

  const nodes: ClassNode[] = nodeData.map((data) => ({
    id: data.className,
    type: 'umlClass',
    position: positions.get(data.className) ?? { x: 0, y: 0 },
    data,
    draggable: true,
    selectable: false,
  }));

  const edges: Edge[] = [
    ...inheritanceEdges.map((edge) => ({
      id: edge.id,
      source: edge.sources[0],
      target: edge.targets[0],
      type: 'straight',
      markerEnd: 'url(#uml-inheritance)',
    })),
    ...relationEdges.map((edge) => ({
      id: edge.id,
      source: edge.sources[0],
      target: edge.targets[0],
      type: 'straight',
      className: 'edge-relation',
      markerEnd: 'url(#uml-relation)',
    })),
  ];

  return { nodes, edges };
}
