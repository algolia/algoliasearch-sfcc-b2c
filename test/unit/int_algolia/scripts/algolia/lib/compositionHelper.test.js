const compositionHelper = require('../../../../../../cartridges/int_algolia/cartridge/scripts/algolia/lib/compositionHelper');

describe('compositionHelper.parseCompositionEntries', () => {
    it('maps each locale to its composition ID', () => {
        const result = compositionHelper.parseCompositionEntries([
            'en_US:comp1___prefix__products__en_US',
            'fr_FR:comp2___prefix__products__fr_FR',
        ]);
        expect(result.compositionIDsByLocale).toEqual({
            en_US: 'comp1___prefix__products__en_US',
            fr_FR: 'comp2___prefix__products__fr_FR',
        });
        expect(result.invalidEntries).toEqual([]);
    });

    it('trims whitespace around the entry, the locale and the ID', () => {
        const result = compositionHelper.parseCompositionEntries(['  en_US : comp1  ']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp1' });
    });

    it('splits at the first colon only', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US:comp:with:colons']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp:with:colons' });
    });

    it('rejects entries without a colon, a locale or an ID', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US', ':comp1', 'fr_FR:']);
        expect(result.compositionIDsByLocale).toEqual({});
        expect(result.invalidEntries).toEqual(['en_US', ':comp1', 'fr_FR:']);
    });

    it('keeps the first entry of a repeated locale and rejects the others', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US:comp1', 'en_US:comp2']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp1' });
        expect(result.invalidEntries).toEqual(['en_US:comp2']);
    });

    it('ignores empty entries and handles null and empty input', () => {
        expect(compositionHelper.parseCompositionEntries(['', '  ', null]).invalidEntries).toEqual([]);
        expect(compositionHelper.parseCompositionEntries(null)).toEqual({ compositionIDsByLocale: {}, invalidEntries: [] });
        expect(compositionHelper.parseCompositionEntries([])).toEqual({ compositionIDsByLocale: {}, invalidEntries: [] });
    });
});
