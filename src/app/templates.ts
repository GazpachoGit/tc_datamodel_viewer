import type { DiagramData } from '../layout/layout';
import { modelFromDto, type TemplateModelDto } from '../model/dto';
import type { Model, TemplateInfo, TemplateListItem } from '../model/types';

/** A built template on the client (model.md, TemplateView). */
export interface TemplateView {
  info: TemplateInfo;
  model: Model;
  /** Classes rendered on the diagram (UI12). */
  visibleClasses: Set<string>;
  diagram: DiagramData;
}

/** TL5 on the client: laid-out templates by name, for switching back. */
const views = new Map<string, Promise<TemplateView>>();

/** LT3: progress of the server's class index (`GET /api/status`). */
export interface IndexStatus {
  state: 'indexing' | 'ready' | 'error';
  done: number;
  total: number;
  message?: string;
}

/** LT3: the index progress; rejects while the server is unreachable. */
export async function getStatus(): Promise<IndexStatus> {
  return getJson<IndexStatus>('/api/status');
}

/** LT1: the template list from the server, sorted by display name (UI10). */
export async function listTemplates(): Promise<TemplateListItem[]> {
  return getJson<TemplateListItem[]>('/api/templates');
}

/**
 * Use case "Load a template": the server builds the model and lays out the
 * visible classes (TL1-TL6, UI12); the client restores and renders them.
 */
export function loadTemplate(info: TemplateInfo): Promise<TemplateView> {
  let view = views.get(info.name);
  if (!view) {
    view = fetchView(info);
    view.catch(() => views.delete(info.name));
    views.set(info.name, view);
  }
  return view;
}

async function fetchView(info: TemplateInfo): Promise<TemplateView> {
  const dto = await getJson<TemplateModelDto>(`/api/templates/${encodeURIComponent(info.name)}`);
  // TL6: the server builds and lays out the template; the client renders it.
  return {
    info,
    model: modelFromDto(dto.model),
    visibleClasses: new Set(dto.visibleClasses),
    diagram: dto.diagram,
  };
}

/** Fetches JSON; error responses carry `{ message }` (IV4, LT2). */
async function getJson<T>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (e) {
    throw new Error(`The viewer server is not reachable: ${(e as Error).message}`, { cause: e });
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? `Request ${url} failed: ${response.status}`);
  }
  return (await response.json()) as T;
}
