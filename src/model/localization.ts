import { SaxesParser } from 'saxes';
import { ModelError, type Model } from './types';

/** Locale of the display names (IN4). */
export const LOCALE = 'en_US';

/** Separator inside localization keys, e.g. `Property{::}Item{::}item_id`. */
const SEP = '{::}';
const CLASS_PREFIX = `BusinessObject${SEP}`;
const PROPERTY_PREFIX = `Property${SEP}`;

/** Localized texts by key id, e.g. `BusinessObject{::}Item` → `Item`. */
export type Localization = Map<string, string>;

/** IN4: localization file of a template file, inside the `lang` folder. */
export function localizationFileName(templateFile: string): string {
  return templateFile.replace(/\.xml$/, '') + `_${LOCALE}.xml`;
}

/**
 * Parses a `TcBusinessDataLocalization` file and keeps the `en_US` texts of
 * the class (`BusinessObject{::}`) and property (`Property{::}`) keys.
 * Throws ModelError when the file is not well-formed (IN4).
 */
export function parseLocalizationXml(fileName: string, xmlText: string): Localization {
  const collector = new KeyCollector(fileName);
  collector.write(xmlText);
  return collector.close();
}

/** Streaming variant of parseLocalizationXml. */
export async function parseLocalizationStream(
  fileName: string,
  chunks: AsyncIterable<string>,
): Promise<Localization> {
  const collector = new KeyCollector(fileName);
  for await (const chunk of chunks) {
    collector.write(chunk);
  }
  return collector.close();
}

/**
 * TL4a: sets the display names of classes, attributes and compound
 * properties. Localizations are searched in the given order (main template
 * first, then includes), and the first text found wins.
 */
export function applyDisplayNames(model: Model, localizations: Localization[]): void {
  const lookup = (id: string) => lookupText(localizations, id);
  for (const umlClass of model.classes.values()) {
    umlClass.displayName = lookup(CLASS_PREFIX + umlClass.name);
    for (const property of [...umlClass.attributes.values(), ...umlClass.compounds.values()]) {
      property.displayName = lookup(PROPERTY_PREFIX + umlClass.name + SEP + property.name);
    }
  }
}

/** TL4a: the first text of `id` in the localizations, in order. */
export function lookupText(localizations: Localization[], id: string): string | undefined {
  for (const localization of localizations) {
    const text = localization.get(id);
    if (text) {
      return text;
    }
  }
  return undefined;
}

/** TL4a: the display name of a class. */
export function classDisplayName(
  localizations: Localization[],
  className: string,
): string | undefined {
  return lookupText(localizations, CLASS_PREFIX + className);
}

/** SAX handler collecting the texts of the relevant `key` elements. */
class KeyCollector {
  private readonly fileName: string;
  private readonly parser: SaxesParser<{ xmlns: true }>;
  private readonly result: Localization = new Map();
  private current: { id: string; text: string } | undefined;

  constructor(fileName: string) {
    this.fileName = fileName;
    this.parser = new SaxesParser({ xmlns: true, fileName });
    this.parser.on('error', (error) => {
      throw new ModelError(`Failed to parse ${error.message}`);
    });
    this.parser.on('opentag', (tag) => {
      const id = tag.attributes['id']?.value;
      const locale = tag.attributes['locale']?.value;
      if (
        tag.local === 'key' &&
        id &&
        (locale === undefined || locale === LOCALE) &&
        (id.startsWith(CLASS_PREFIX) || id.startsWith(PROPERTY_PREFIX))
      ) {
        this.current = { id, text: '' };
      }
    });
    this.parser.on('text', (text) => {
      if (this.current) {
        this.current.text += text;
      }
    });
    this.parser.on('closetag', (tag) => {
      if (tag.local === 'key' && this.current) {
        const text = this.current.text.trim();
        if (text && !this.result.has(this.current.id)) {
          this.result.set(this.current.id, text);
        }
        this.current = undefined;
      }
    });
  }

  write(chunk: string): void {
    this.run(() => this.parser.write(chunk));
  }

  close(): Localization {
    this.run(() => this.parser.close());
    return this.result;
  }

  private run(step: () => void): void {
    try {
      step();
    } catch (e) {
      if (e instanceof ModelError) {
        throw e;
      }
      throw new ModelError(`Failed to parse ${this.fileName}: ${(e as Error).message}`);
    }
  }
}
