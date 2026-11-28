import { useEffect, useMemo, useRef, useState } from 'react';
import { Diagram, type DiagramHandle } from '../components/diagram/Diagram';
import { SidePanel } from '../components/common/SidePanel';
import { PropertiesPanel } from '../components/properties/PropertiesPanel';
import { TemplateTabs } from '../components/tabs/TemplateTabs';
import { TemplatesPanel } from '../components/templates/TemplatesPanel';
import type { TemplateInfo, TemplateListItem } from '../model/types';
import { SelectionContext, type SelectedProperty } from './selection';
import { closeTab, openTab, updateTab, type Tab, type TabsState } from './tabs';
import loaderGif from '../assets/loader.gif';
import { StartupScreen } from '../components/startup/StartupScreen';
import {
  getStatus,
  listTemplates,
  loadTemplate,
  type IndexStatus,
  type TemplateView,
} from './templates';

/** State of one template tab (UI11, UI19, IV4). */
export type TabState =
  | { kind: 'loading' }
  | { kind: 'ready'; view: TemplateView }
  | { kind: 'error'; message: string };

/** LT1, LT2: the template list from the server. */
type ListState =
  | { kind: 'loading'; progress?: number; message: string }
  | { kind: 'ready'; templates: TemplateListItem[] }
  | { kind: 'error'; message: string };

const LOADING: TabState = { kind: 'loading' };

/** UI21: width of the templates panel, in pixels. */
const TEMPLATES_PANEL_WIDTH = { initial: 260, min: 200, max: 640 };

/** LT3: how often the startup screen asks for the index progress. */
const POLL_MS = 300;
/** LT2: how long an unreachable server is waited for before an error. */
const SERVER_WAIT_MS = 30_000;

/** UI20: a request to center and highlight a class in a template's tab. */
export interface FocusRequest {
  template: string;
  className: string;
  /** Grows with every request, so picking the same class again re-centers it. */
  seq: number;
}

export default function App() {
  const [templateList, setTemplateList] = useState<ListState>({
    kind: 'loading',
    message: 'Connecting to the server…',
  });
  // UI19: open template tabs.
  const [tabs, setTabs] = useState<TabsState<TabState>>({ tabs: [], activeName: null });
  const [selected, setSelected] = useState<SelectedProperty | null>(null);
  // UI17: both side panels can be collapsed to a tab.
  const [templatesOpen, setTemplatesOpen] = useState(true);
  const [propertiesOpen, setPropertiesOpen] = useState(true);
  // UI18: print actions of each mounted diagram, by template name.
  const diagrams = useRef(new Map<string, DiagramHandle>());
  const [printing, setPrinting] = useState(false);
  const [focus, setFocus] = useState<FocusRequest | null>(null);

  const selection = useMemo(() => ({ selected, select: setSelected }), [selected]);

  // LT3: poll the index progress until the server is ready, then load the list.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();
    const fail = (e: unknown) =>
      setTemplateList({ kind: 'error', message: e instanceof Error ? e.message : String(e) });

    const poll = async () => {
      let status: IndexStatus;
      try {
        status = await getStatus();
      } catch (e) {
        // The server may still be starting (e.g. `npm run dev`); give it time.
        if (cancelled) return;
        if (Date.now() - startedAt > SERVER_WAIT_MS) {
          fail(e);
          return;
        }
        setTemplateList({ kind: 'loading', message: 'Waiting for the server…' });
        timer = setTimeout(poll, POLL_MS);
        return;
      }
      if (cancelled) return;
      if (status.state === 'error') {
        fail(new Error(status.message ?? 'Indexing failed'));
      } else if (status.state === 'indexing') {
        setTemplateList({
          kind: 'loading',
          message: 'Indexing templates…',
          progress: status.total > 0 ? status.done / status.total : undefined,
        });
        timer = setTimeout(poll, POLL_MS);
      } else {
        setTemplateList({ kind: 'loading', message: 'Loading templates…', progress: 1 });
        listTemplates().then(
          (templates) => !cancelled && setTemplateList({ kind: 'ready', templates }),
          (e: unknown) => !cancelled && fail(e),
        );
      }
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // LT2: an unreachable server or a malformed dependency file is an application error.
  if (templateList.kind === 'error') {
    return (
      <div className="error-screen">
        <h1>Failed to read the template list</h1>
        <pre className="error-screen__message">{templateList.message}</pre>
      </div>
    );
  }
  if (templateList.kind === 'loading') {
    return <StartupScreen progress={templateList.progress} message={templateList.message} />;
  }
  const templates = templateList.templates;

  // UI11, UI19, TL1-TL6: open the clicked template in a tab, or activate its tab.
  const openTemplate = (template: TemplateInfo) => {
    const alreadyOpen = tabs.tabs.some((tab) => tab.template.name === template.name);
    if (template.name !== tabs.activeName) {
      setSelected(null);
    }
    setTabs((current) => {
      const next = openTab(current, template, LOADING);
      return { tabs: next.tabs, activeName: next.activeName };
    });
    if (alreadyOpen) {
      return;
    }
    // The result goes to the tab by name; a tab closed meanwhile ignores it.
    loadTemplate(template).then(
      (view) => setTabs((current) => updateTab(current, template.name, { kind: 'ready', view })),
      (e: unknown) =>
        setTabs((current) =>
          updateTab(current, template.name, {
            kind: 'error',
            message: e instanceof Error ? e.message : String(e),
          }),
        ),
    );
  };

  // UI20: open the class's template and center and highlight the class.
  const openClass = (template: TemplateInfo, className: string) => {
    openTemplate(template);
    setFocus((current) => ({
      template: template.name,
      className,
      seq: (current?.seq ?? 0) + 1,
    }));
  };

  const activateTab = (name: string) => {
    if (name !== tabs.activeName) {
      setSelected(null);
      setTabs((current) => ({ ...current, activeName: name }));
    }
  };

  const closeTemplateTab = (name: string) => {
    if (name === tabs.activeName) {
      setSelected(null);
    }
    setTabs((current) => closeTab(current, name));
  };

  const activeTab = tabs.tabs.find((tab) => tab.template.name === tabs.activeName);

  // UI18: printing acts on the active tab.
  const runPrint = async (action: (diagram: DiagramHandle) => Promise<void>) => {
    const diagram = tabs.activeName ? diagrams.current.get(tabs.activeName) : undefined;
    if (!diagram || printing) {
      return;
    }
    setPrinting(true);
    try {
      await action(diagram);
    } catch (e) {
      window.alert(`Printing failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPrinting(false);
    }
  };
  const printDisabled = activeTab?.state.kind !== 'ready' || printing;
  const printToolbar = (
    <>
      <button
        type="button"
        className="toolbar-button"
        disabled={printDisabled}
        title="Print the whole diagram with the browser print dialog"
        onClick={() => runPrint((diagram) => diagram.print())}
      >
        Print
      </button>
      <button
        type="button"
        className="toolbar-button"
        disabled={printDisabled}
        title="Save a PDF with an image of the whole diagram"
        onClick={() =>
          runPrint((diagram) => diagram.exportImage(`${tabs.activeName}-diagram.pdf`))
        }
      >
        Print image
      </button>
    </>
  );

  return (
    <SelectionContext.Provider value={selection}>
      <div className="app">
        <SidePanel
          side="left"
          title="Templates"
          open={templatesOpen}
          onToggle={() => setTemplatesOpen((open) => !open)}
          toolbar={printToolbar}
          resizable={TEMPLATES_PANEL_WIDTH}
        >
          <TemplatesPanel
            templates={templates}
            selected={tabs.activeName}
            onSelect={openTemplate}
            onSelectClass={openClass}
          />
        </SidePanel>
        <div className="diagram-area">
          <TemplateTabs
            tabs={tabs.tabs}
            activeName={tabs.activeName}
            onSelect={activateTab}
            onClose={closeTemplateTab}
          />
          <div className="diagram-stack">
            {tabs.tabs.length === 0 && (
              // UI9
              <div className="diagram-placeholder">Select a template on the left.</div>
            )}
            {tabs.tabs.map((tab) => (
              <TabContent
                key={tab.template.name}
                tab={tab}
                active={tab.template.name === tabs.activeName}
                focus={focus?.template === tab.template.name ? focus : undefined}
                register={(handle) => {
                  if (handle) {
                    diagrams.current.set(tab.template.name, handle);
                  } else {
                    diagrams.current.delete(tab.template.name);
                  }
                }}
              />
            ))}
          </div>
        </div>
        <SidePanel
          side="right"
          title="Properties"
          open={propertiesOpen}
          onToggle={() => setPropertiesOpen((open) => !open)}
        >
          <PropertiesPanel />
        </SidePanel>
      </div>
    </SelectionContext.Provider>
  );
}

/**
 * One tab's content. Every open tab stays mounted, so switching keeps node
 * positions, expanded cards and the viewport; inactive tabs are hidden with
 * `visibility`, which keeps React Flow's measurements (UI19).
 */
function TabContent({
  tab,
  active,
  focus,
  register,
}: {
  tab: Tab<TabState>;
  active: boolean;
  focus?: FocusRequest;
  register: (handle: DiagramHandle | null) => void;
}) {
  const { template, state } = tab;
  return (
    <div className={'diagram-layer' + (active ? '' : ' diagram-layer--hidden')}>
      {state.kind === 'loading' && (
        // UI11
        <div className="diagram-loading">
          <img className="diagram-loading__image" src={loaderGif} alt="" />
          <p className="diagram-loading__message">Loading {template.displayName}…</p>
        </div>
      )}
      {state.kind === 'error' && (
        // IV4: the error stays in its tab; other tabs and the panel stay usable.
        <div className="diagram-placeholder diagram-placeholder--error">
          <h1>Failed to build template "{template.displayName}"</h1>
          <pre className="error-screen__message">{state.message}</pre>
        </div>
      )}
      {state.kind === 'ready' && (
        <Diagram
          ref={register}
          nodes={state.view.diagram.nodes}
          edges={state.view.diagram.edges}
          focus={focus}
        />
      )}
    </div>
  );
}
