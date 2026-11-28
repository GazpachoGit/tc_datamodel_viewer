import { describe, expect, it } from 'vitest';
import { buildModel } from './builder';
import {
  applyDisplayNames,
  localizationFileName,
  parseLocalizationXml,
} from './localization';
import { parseTcXml } from './parser';

const LOC_NS = 'http://teamcenter.com/BusinessModel/TcBusinessDataLocalization';
const TC_NS = 'http://teamcenter.com/BusinessModel/TcBusinessData';

const loc = (keys: string) =>
  `<?xml version="1.0"?><TcBusinessDataLocalization xmlns="${LOC_NS}"><Add>${keys}</Add></TcBusinessDataLocalization>`;

describe('localization (IN4, TL4a)', () => {
  it('names the localization file after the template file', () => {
    expect(localizationFileName('issuemgmt_template.xml')).toBe('issuemgmt_template_en_US.xml');
  });

  it('keeps only en_US class and property keys', () => {
    const map = parseLocalizationXml(
      'x_en_US.xml',
      loc(`
        <key id="BusinessObject{::}Item" locale="en_US" status="Approved">Item</key>
        <key id="Property{::}Item{::}item_id" locale="en_US">Item ID</key>
        <key id="Property{::}Item{::}name" locale="de_DE">Name</key>
        <key id="LOVValue{::}Colors{::}red" locale="en_US">Red</key>
        <key id="BusinessObject{::}A&amp;B" locale="en_US">A &amp; B</key>`),
    );
    expect(Object.fromEntries(map)).toEqual({
      'BusinessObject{::}Item': 'Item',
      'Property{::}Item{::}item_id': 'Item ID',
      'BusinessObject{::}A&B': 'A & B',
    });
  });

  it('applies display names, the first localization winning', () => {
    const model = buildModel([
      parseTcXml(
        'm.xml',
        `<TcBusinessData xmlns="${TC_NS}">
           <TcClass className="Item">
             <TcAttribute attributeName="item_id" attributeType="POM_string" isArray="false"/>
             <TcAttribute attributeName="plain" attributeType="POM_string" isArray="false"/>
           </TcClass>
           <TcCompoundPropertyRule destTypeName="Item" destPropertyName="calc" pathToSource="x"/>
         </TcBusinessData>`,
      ),
    ]);
    const main = new Map([['Property{::}Item{::}item_id', 'Custom ID']]);
    const dep = new Map([
      ['BusinessObject{::}Item', 'Item'],
      ['Property{::}Item{::}item_id', 'Item ID'],
      ['Property{::}Item{::}calc', 'Calculated'],
    ]);
    applyDisplayNames(model, [main, dep]);
    const item = model.classes.get('Item')!;
    expect(item.displayName).toBe('Item');
    expect(item.attributes.get('item_id')?.displayName).toBe('Custom ID');
    expect(item.attributes.get('plain')?.displayName).toBeUndefined();
    expect(item.compounds.get('calc')?.displayName).toBe('Calculated');
  });

  it('rejects a malformed localization file', () => {
    expect(() => parseLocalizationXml('bad_en_US.xml', '<TcBusinessDataLocalization>')).toThrow(
      /bad_en_US\.xml/,
    );
  });
});
