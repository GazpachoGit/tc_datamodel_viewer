import { createReadStream, existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
  static async open(modelDir: string): Promise<TemplateRepository> {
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
    const repository = new TemplateRepository(modelDir, infos, templateFiles);
    await repository.indexClasses();
    return repository;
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
    return {
      info,
      model: modelToDto(model),
      visibleClasses: Array.from(visibleClassNames(model, main)),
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
        ? parseLocalizationStream(fileName, createReadStream(path, { encoding: 'utf8' }))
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
      parsed = parseTcXmlStream(file, stream, template);
      parsed.catch(() => this.parsedFiles.delete(file));
      this.parsedFiles.set(file, parsed);
    }
    return parsed;
  }
}
