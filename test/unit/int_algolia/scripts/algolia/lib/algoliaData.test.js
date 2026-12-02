const algoliaDataPath = '../../../../../../cartridges/int_algolia/cartridge/scripts/algolia/lib/algoliaData';

describe('algoliaData.getCompositionID', () => {
    let algoliaData;

    beforeEach(() => {
        global.customPreferences.Algolia_CompositionIDs = ['en_US:comp_en', 'fr_FR:comp_fr'];
        global.request.setLocale('en_US');
        algoliaData = require(algoliaDataPath);
    });

    afterEach(() => {
        delete global.customPreferences.Algolia_CompositionIDs;
        global.request.setLocale('default');
    });

    it('returns the composition ID of the request locale', () => {
        expect(algoliaData.getCompositionID()).toBe('comp_en');
    });

    it('returns the composition ID of the given locale', () => {
        expect(algoliaData.getCompositionID('fr_FR')).toBe('comp_fr');
    });

    it('returns an empty string for a locale without an entry', () => {
        expect(algoliaData.getCompositionID('de_DE')).toBe('');
    });

    it('returns an empty string when the preference has no value or doesn\'t exist', () => {
        delete global.customPreferences.Algolia_CompositionIDs;

        expect(algoliaData.getCompositionID()).toBe('');
    });

    it('ignores invalid entries and keeps the first entry of a repeated locale', () => {
        global.customPreferences.Algolia_CompositionIDs = ['en_US', ':comp_x', 'en_US:comp_first', 'en_US:comp_second'];

        expect(algoliaData.getCompositionID()).toBe('comp_first');
    });
});

describe('algoliaData.clientSideData.compositionID', () => {
    afterEach(() => {
        delete global.customPreferences.Algolia_CompositionIDs;
        global.request.setLocale('default');
    });

    it('holds the composition ID of the request locale when the module loads', () => {
        global.customPreferences.Algolia_CompositionIDs = ['en_US:comp_en', 'fr_FR:comp_fr'];
        global.request.setLocale('fr_FR');

        jest.isolateModules(() => {
            expect(require(algoliaDataPath).clientSideData.compositionID).toBe('comp_fr');
        });
    });

    it('is empty for a locale without a composition', () => {
        global.request.setLocale('fr_FR');

        jest.isolateModules(() => {
            expect(require(algoliaDataPath).clientSideData.compositionID).toBe('');
        });
    });
});
