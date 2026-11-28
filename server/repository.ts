import { createReadStream, existsSync, type ReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { layoutModel } from '../src/layout/elkLayout';
import { buildModel } from '../src/model/builder';
import { modelToDto, type TemplateModelDto } from '../src/model/dto';
import {
  DEPENDENCY_SUFFIX,
  TEMPLATE_SUFFIX,
  parseDependencyXml,
  parseTcXmlStream,
} from '../src/model/parser';
import {
  applyDisplayNames,
  classDisplayName,
  localizationFileName,
  parseLocalizationStream,
  type Localization,
} from '../src/model/localization';
import { selectArtifacts, visibleClassNames } from '../src/model/selection';
import { IMAN_RELATION } from '../src/model/builder';
import {
  ModelError,
  type ParsedFile,
  type TemplateClass,
  type TemplateInfo,
  type TemplateListItem,
} from '../src/model/types';

/** LT3: state of the class index, reported by `GET /api/status`. */
export interface IndexStatus {
  state: 'indexing' | 'ready' | 'error';
  /** Bytes of template and localization files read so far. */
  done: number;
  /** Bytes to read in total. */
  total: number;
  /** Error message when the state is `error`. */
  message?: string;
}

/**
 * Templates of one directory and the caches of the use case "Load a
 * template". Built once at server start; changes in the directory are
 * picked up after a restart.
 */
export class TemplateRepository {
  /** TL2: parse results by template file name, shared between templates. */
  private readonly parsedFiles = new Map<string, Promise<ParsedFile>>();
  /** TL5: built templates by template name. */
  private readonly templates = new Map<string, Promise<TemplateModelDto>>();
  /** TL2a: localizations by template file name. */
  private readonly localizations = new Map<string, Promise<Localization>>();

  readonly modelDir: string;
  private readonly infos: TemplateInfo[];
  private readonly templateFiles: Set<string>;
  /** LT3: the template list with the classes of each template. */
  private items: TemplateListItem[] = [];
  private indexing: IndexStatus = { state: 'indexing', done: 0, total: 0 };

  private constructor(modelDir: string, infos: TemplateInfo[], templateFiles: Set<string>) {
    this.modelDir = modelDir;
    this.infos = infos;
    this.templateFiles = templateFiles;
  }

  /**
   * LT1: reads every `*_dependency.xml` directly in `modelDir` (IN2, IN3).
   * Only templates with a template file are listed. Throws ModelError on a
   * malformed dependency file (LT2).
   */
  /** LT1 and LT3 together: the repository is ready when returned. */
  static async open(modelDir: string): Promise<TemplateRepository> {
    const repository = await TemplateRepository.load(modelDir);
    await repository.index();
    if (repository.indexing.state === 'error') {
      throw new ModelError(repository.indexing.message ?? 'Indexing failed');
    }
    return repository;
  }

  /**
   * LT1: reads the dependency files. Classes are not indexed yet; call
   * `index()` (the server does it in the background, LT3).
   */
  static async load(modelDir: string): Promise<TemplateRepository> {
    const entries = await readdir(modelDir, { withFileTypes: true });
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);
    const templateFiles = new Set(files.filter((f) => f.endsWith(TEMPLATE_SUFFIX)));

    const infos: TemplateInfo[] = [];
    for (const file of files.filter((f) => f.endsWith(DEPENDENCY_SUFFIX))) {
      const info = parseDependencyXml(file, await readFile(join(modelDir, file), 'utf8'));
      if (templateFiles.has(info.templateFile)) {
        infos.push(info);
      }
    }
    infos.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return new TemplateRepository(modelDir, infos, templateFiles);
  }

  /** LT3: progress of the class index, in bytes of files read. */
  status(): IndexStatus {
    return { ...this.indexing };
  }

  /**
   * LT3: indexes the classes of every template. Progress is the share of the
   * template and localization files read so far; a malformed file ends the
   * indexing with an error naming it.
   */
  async index(): Promise<void> {
    this.indexing = { state: 'indexing', done: 0, total: await this.bytesToRead() };
    try {
      await this.indexClasses();
      this.indexing = { ...this.indexing, state: 'ready', done: this.indexing.total };
    } catch (e) {
      this.indexing = {
        ...this.indexing,
        state: 'error',
        message: e instanceof Error ? e.message : String(e),
      };
    }
  }

  /** Total size of the template files and their localizations (LT3). */
  private async bytesToRead(): Promise<number> {
    const paths = new Set<string>();
    for (const info of this.infos) {
      for (const file of [info.templateFile, ...info.includes]) {
        if (this.templateFiles.has(file)) {
          paths.add(join(this.modelDir, file));
          const lang = join(this.modelDir, 'lang', localizationFileName(file));
          if (existsSync(lang)) {
            paths.add(lang);
          }
        }
      }
    }
    const sizes = await Promise.all(Array.from(paths, async (path) => (await stat(path)).size));
    return sizes.reduce((sum, size) => sum + size, 0);
  }

  /** Reads a file as text chunks, counting the bytes into the index progress. */
  private async *readCounted(stream: ReadStream): AsyncIterable<string> {
    let counted = 0;
    for await (const chunk of stream) {
      this.indexing.done += stream.bytesRead - counted;
      counted = stream.bytesRead;
      yield chunk as string;
    }
  }

  /**
   * LT3: parses every template file and its localization (warming the TL2
   * and TL2a caches) and lists the classes each template declares itself.
   * A malformed file fails the start, naming the file.
   */
  private async indexClasses(): Promise<void> {
    const items: TemplateListItem[] = [];
    for (const info of this.infos) {
      const file = await this.parse(info.templateFile, info.name, info.dependencyFile);
      const localizations = await Promise.all(
        [info.templateFile, ...info.includes].map((f) =>
          this.templateFiles.has(f) ? this.localization(f) : Promise.resolve(new Map()),
        ),
      );
      const names = new Set(
        file.classes.map((c) => c.className).filter((name) => name !== IMAN_RELATION),
      );
      const classes: TemplateClass[] = Array.from(names, (name) => ({
        name,
        displayName: classDisplayName(localizations, name),
      }));
      classes.sort((a, b) =>
        (a.displayName ?? a.name).localeCompare(b.displayName ?? b.name, undefined, {
          sensitivity: 'base',
        }),
      );
      items.push({ ...info, classes });
    }
    this.items = items;
  }

  /** UI10: the templates, sorted by display name. */
  list(): TemplateListItem[] {
    return this.items;
  }

  find(name: string): TemplateInfo | undefined {
    return this.infos.find((info) => info.name === name);
  }

  /**
   * TL1-TL5: builds the template's model from the main template and its
   * includes (one level), cached by name. A failed build is not cached.
   */
  loadTemplate(info: TemplateInfo): Promise<TemplateModelDto> {
    let result = this.templates.get(info.name);
    if (!result) {
      result = this.build(info);
      result.catch(() => this.templates.delete(info.name));
      this.templates.set(info.name, result);
    }
    return result;
  }

  private async build(info: TemplateInfo): Promise<TemplateModelDto> {
    const nameOf = (file: string) =>
      this.infos.find((t) => t.templateFile === file)?.name ?? file.slice(0, -TEMPLATE_SUFFIX.length);

    const includes = info.includes.filter((file) => file !== info.templateFile);
    const [main, ...deps] = await Promise.all([
      this.parse(info.templateFile, info.name, info.dependencyFile),
      ...includes.map((file) => this.parse(file, nameOf(file), info.dependencyFile)),
    ]);
    // TL2a: localizations of the same files, in the same order.
    const localizations = await Promise.all(
      [info.templateFile, ...includes].map((file) => this.localization(file)),
    );

    // TL3, TL4: main template first, then includes in order.
    const model = buildModel(selectArtifacts(main, deps));
    // TL4a: display names, the main template's localization first.
    applyDisplayNames(model, localizations);

    // TL6: lay out the visible classes here, so the browser only renders.
    const visible = visibleClassNames(model, main);
    const displayNames = new Map(this.infos.map((t) => [t.name, t.displayName]));
    const diagram = await layoutModel(model, {
      visible,
      mainTemplate: info.name,
      // UI12: classes declared in a dependency template show its display name.
      templateLabel: (umlClass) =>
        umlClass.template && umlClass.template !== info.name
          ? (displayNames.get(umlClass.template) ?? umlClass.template)
          : undefined,
    });
    return {
      info,
      model: modelToDto(model),
      visibleClasses: Array.from(visible),
      diagram,
    };
  }

  /**
   * TL2a, IN4: streams and parses `lang/<file>_en_US.xml` once per server
   * run. A missing file means no display names.
   */
  private localization(templateFile: string): Promise<Localization> {
    let result = this.localizations.get(templateFile);
    if (!result) {
      const fileName = localizationFileName(templateFile);
      const path = join(this.modelDir, 'lang', fileName);
      result = existsSync(path)
        ? parseLocalizationStream(
            fileName,
            this.readCounted(createReadStream(path, { encoding: 'utf8' })),
          )
        : Promise.resolve(new Map());
      result.catch(() => this.localizations.delete(templateFile));
      this.localizations.set(templateFile, result);
    }
    return result;
  }

  /** TL2: streams and parses a template file once per server run. */
  private parse(file: string, template: string, referrer: string): Promise<ParsedFile> {
    let parsed = this.parsedFiles.get(file);
    if (!parsed) {
      if (!this.templateFiles.has(file)) {
        return Promise.reject(
          new ModelError(`${referrer}: template file "${file}" not found (TL1)`),
        );
      }
      const stream = createReadStream(join(this.modelDir, file), { encoding: 'utf8' });
      parsed = parseTcXmlStream(file, this.readCounted(stream), template);
      parsed.catch(() => this.parsedFiles.delete(file));
      this.parsedFiles.set(file, parsed);
    }
    return parsed;
  }
}
