import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useNodesInitialized,
  useReactFlow,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { pushDownOverlaps } from '../../layout/collisions';
import type { ClassNode, DiagramData } from '../../layout/layout';
import { ClassNodeView } from './ClassNode';
import { exportImage, printSystem } from './print';

const nodeTypes = { umlClass: ClassNodeView };

/** Vertical space kept between a grown node and the nodes it pushes (UI15). */
const PUSH_GAP = 24;

/** UI18: print actions of the displayed diagram. */
export interface DiagramHandle {
  /** Opens the browser print dialog with only the whole diagram. */
  print(): Promise<void>;
  /** Saves a PDF with a snapshot of the whole diagram. */
  exportImage(fileName: string): Promise<void>;
}

/**
 * The class diagram area (UI1, UI2). Classes are not selectable (UI4).
 * Node positions start from the layout and then live here: dragging moves
 * nodes, and a node that grows (UI14) pushes the nodes it overlaps down.
 */
/** UI20: center and highlight this class; a new `seq` repeats the request. */
export interface DiagramFocus {
  className: string;
  seq: number;
}

type DiagramProps = DiagramData & { focus?: DiagramFocus };

/** Duration of the centering animation (UI20). */
const FOCUS_DURATION_MS = 400;

export const Diagram = forwardRef<DiagramHandle, DiagramProps>(function Diagram(props, ref) {
  return (
    <ReactFlowProvider>
      <DiagramFlow {...props} handleRef={ref} />
    </ReactFlowProvider>
  );
});

function DiagramFlow({
  nodes: initialNodes,
  edges,
  focus,
  handleRef,
}: DiagramProps & { handleRef: Ref<DiagramHandle> }) {
  const [nodes, setNodes] = useState(initialNodes);
  const flow = useReactFlow<ClassNode>();
  const containerRef = useRef<HTMLDivElement>(null);

  // UI20: center a requested class once the nodes are measured, and highlight
  // it until the pane is clicked or another class is requested.
  const nodesInitialized = useNodesInitialized();
  // The focus request whose highlight the user dismissed by clicking the pane.
  const [dismissedSeq, setDismissedSeq] = useState(0);
  const focusedId = focus && focus.seq !== dismissedSeq ? focus.className : null;
  const handledSeq = useRef(0);
  useEffect(() => {
    if (!focus || !nodesInitialized || focus.seq === handledSeq.current) {
      return;
    }
    handledSeq.current = focus.seq;
    const node = flow.getNode(focus.className);
    if (!node) {
      return;
    }
    const x = node.position.x + (node.measured?.width ?? 0) / 2;
    const y = node.position.y + (node.measured?.height ?? 0) / 2;
    // After the initial fitView of a newly opened tab.
    const timer = setTimeout(() => {
      void flow.setCenter(x, y, {
        zoom: Math.max(flow.getZoom(), 1),
        duration: FOCUS_DURATION_MS,
      });
    }, 50);
    return () => clearTimeout(timer);
  }, [focus, nodesInitialized, flow]);

  const shownNodes = useMemo(
    () =>
      focusedId
        ? nodes.map((node) => (node.id === focusedId ? { ...node, className: 'node-focused' } : node))
        : nodes,
    [nodes, focusedId],
  );

  useImperativeHandle(
    handleRef,
    () => ({
      print: () => printSystem(flow),
      exportImage: (fileName: string) => {
        const viewport = containerRef.current?.querySelector<HTMLElement>('.react-flow__viewport');
        if (!viewport) {
          return Promise.reject(new Error('The diagram is not rendered'));
        }
        return exportImage(flow, viewport, fileName);
      },
    }),
    [flow],
  );

  const onNodesChange: OnNodesChange<ClassNode> = useCallback((changes) => {
    setNodes((previous) => {
      // Only growth of an already measured node pushes; the first measurement
      // and shrinking (collapsing) move nothing.
      const grown = changes.getByType('dimensions').flatMap((change) => {
        if (!change.dimensions) {
          return [];
        }
        const before = previous.find((node) => node.id === change.id)?.measured;
        if (!before?.width || !before.height) {
          return [];
        }
        const after = change.dimensions;
        return after.height > before.height + 0.5 || after.width > before.width + 0.5
          ? [change.id]
          : [];
      });

      let next = changes.applyTo(previous);
      for (const id of grown) {
        const moved = pushDownOverlaps(
          next.map((node) => ({
            id: node.id,
            x: node.position.x,
            y: node.position.y,
            width: node.measured?.width ?? 0,
            height: node.measured?.height ?? 0,
          })),
          id,
          PUSH_GAP,
        );
        if (moved.size > 0) {
          next = next.map((node) => {
            const y = moved.get(node.id);
            return y === undefined ? node : { ...node, position: { ...node.position, y } };
          });
        }
      }
      return next;
    });
  }, []);

  const markers = (
    // Inside the viewport, so snapshots of it keep the arrows (UI18).
    <svg width="0" height="0" className="uml-markers">
      <defs>
        {/* Hollow triangle for UML inheritance (UI2). */}
        <marker
          id="uml-inheritance"
          viewBox="0 0 18 18"
          markerWidth="18"
          markerHeight="18"
          refX="17"
          refY="9"
          orient="auto"
        >
          <path d="M 1 1 L 17 9 L 1 17 Z" fill="#ffffff" stroke="#4a5568" strokeWidth="1.5" />
        </marker>
        {/* Open arrow for relation connections (UI2, NF9). */}
        <marker
          id="uml-relation"
          viewBox="0 0 14 14"
          markerWidth="14"
          markerHeight="14"
          refX="12"
          refY="7"
          orient="auto"
        >
          <path
            d="M 2 2 L 12 7 L 2 12"
            fill="none"
            stroke="#805ad5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </marker>
      </defs>
    </svg>
  );

  return (
    <div className="diagram" ref={containerRef}>
      <ReactFlow
        nodes={shownNodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onPaneClick={() => focus && setDismissedSeq(focus.seq)}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.05}
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <ViewportPortal>{markers}</ViewportPortal>
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
