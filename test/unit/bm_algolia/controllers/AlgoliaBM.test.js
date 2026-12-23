/**
 * Builds a dw.util.List stand-in
 * @param {Array} values - list values
 * @returns {Array} array with toArray, size and get
 */
function mockList(values) {
    const list = values.slice();
    list.toArray = () => values.slice();
    list.size = () => values.length;
    list.get = (i) => values[i];
    return list;
}

jest.mock('dw/system/Site', () => ({
    getCurrent: () => ({
        getAllowedLocales: () => mockList(['en_US', 'fr_FR']),
        getAllowedCurrencies: () => mockList(['USD']),
    }),
}), { virtual: true });
jest.mock('dw/template/ISML', () => ({ renderTemplate: jest.fn() }), { virtual: true });
jest.mock('dw/web/Resource', () => ({
    msg: jest.fn((key) => key),
    msgf: jest.fn((key) => key),
}), { virtual: true });
jest.mock('*/cartridge/scripts/algolia/lib/algoliaData', () => ({
    getPreference: jest.fn((id) => ({ ApplicationID: 'appID', AdminApiKey: 'writeKey' })[id] || ''),
    getSetOfArray: jest.fn(() => []),
    getIndexPrefix: jest.fn(() => 'prefix'),
    getDefaultIndexPrefix: jest.fn(() => 'prefix'),
    setPreference: jest.fn(),
    setSetOfStrings: jest.fn(),
    setSetOfStringFromArray: jest.fn(),
    csvStringToArray: jest.fn(() => []),
}), { virtual: true });
jest.mock('*/cartridge/scripts/services/algoliaIndexingService', () => ({
    getService: jest.fn(() => ({ id: 'adminService' })),
}), { virtual: true });
jest.mock('*/cartridge/scripts/services/algoliaSearchService', () => ({
    getReadService: jest.fn(() => ({ id: 'readService' })),
}), { virtual: true });
jest.mock('*/cartridge/scripts/services/algoliaServiceHelper', () => ({
    validateAPIKey: jest.fn(),
    listCompositions: jest.fn(),
    checkCompositions: jest.fn(),
    validateCompositions: jest.fn(),
    validateUnretrievableAttributes: jest.fn(),
    MAX_LISTED_COMPOSITIONS: 1000,
}), { virtual: true });
jest.mock('../../../../cartridges/bm_algolia/cartridge/scripts/helper/BMHelper', () => ({
    describeCompositionCheck: jest.fn(() => ({ lines: [], rows: [] })),
    getLatestCOReportsByJob: jest.fn(() => []),
    parseInStockThreshold: jest.fn(() => 1),
}));

const ISML = require('dw/template/ISML');
const algoliaData = require('*/cartridge/scripts/algolia/lib/algoliaData');
const algoliaSearchService = require('*/cartridge/scripts/services/algoliaSearchService');
const algoliaServiceHelper = require('*/cartridge/scripts/services/algoliaServiceHelper');
const AlgoliaBM = require('../../../../cartridges/bm_algolia/cartridge/controllers/AlgoliaBM');

/**
 * Builds the dw.web.HttpParameterMap of an Apply
 * @param {Object} compositionValues - CompositionID_<locale> values
 * @returns {Object} parameter map stand-in
 */
function createSettingsParameters(compositionValues) {
    const values = Object.assign({
        Enable: 'true',
        ApplicationID: 'appID',
        AdminApiKey: 'writeKey',
        SearchApiKey: 'searchKey',
        IndexPrefix: '',
        AttributeSlicedRecordModel_GroupingAttribute: '',
        IndexingAPI: '',
        AnalyticsRegion: '',
        InStockThreshold: '1',
        AdditionalAttributes: '',
        RecordModel: 'variant-level',
        LocalesForIndexing: '',
        EnableInsights: 'true',
        EnableSSR: 'true',
        IndexOutOfStock: 'true',
    }, compositionValues);
    const parameterMap = {};
    Object.keys(values).forEach((name) => {
        parameterMap[name] = { value: values[name], submitted: true };
    });
    parameterMap.get = (name) => parameterMap[name] || { value: null, submitted: false };
    return parameterMap;
}

/**
 * @returns {Object} the pdict of the last rendered dashboard
 */
function getRenderedPdict() {
    const calls = ISML.renderTemplate.mock.calls;
    return calls[calls.length - 1][1];
}

/**
 * @returns {boolean} whether the module wrote Algolia_CompositionIDs
 */
function compositionIDsWritten() {
    return algoliaData.setSetOfStringFromArray.mock.calls.some((call) => call[0] === 'CompositionIDs');
}

beforeEach(() => {
    algoliaServiceHelper.validateAPIKey.mockReturnValue({ error: false, errorMessage: '', warning: '' });
    algoliaServiceHelper.listCompositions.mockReturnValue({ compositionsByID: {}, complete: true, errorDetail: '' });
    algoliaServiceHelper.checkCompositions.mockReturnValue([]);
    algoliaServiceHelper.validateCompositions.mockReturnValue({ error: false, errorMessage: '', locales: [] });
});

afterEach(() => {
    delete global.request.httpParameterMap;
});

describe('AlgoliaBM compositions', () => {
    it('lists the compositions on page load with the saved credentials', () => {
        AlgoliaBM.Start();

        expect(algoliaSearchService.getReadService).toHaveBeenCalledWith('appID', 'writeKey');
        expect(algoliaServiceHelper.listCompositions).toHaveBeenCalledWith({ id: 'readService' }, 'appID');
    });

    it('states that the Composition API isn\'t enabled when listing returns 402', () => {
        algoliaServiceHelper.listCompositions.mockReturnValue({ compositionsByID: {}, complete: true, statusCode: 402, errorDetail: 'HTTP 402 ' });

        AlgoliaBM.Start();

        expect(getRenderedPdict().compositionListMessage).toBe('algolia.composition.status.notenabled');
    });

    it('validates the chosen compositions on Apply and saves them as locale entries', () => {
        global.request.httpParameterMap = createSettingsParameters({ CompositionID_en_US: 'comp1', CompositionID_fr_FR: '' });

        AlgoliaBM.HandleSettings();

        expect(getRenderedPdict().errors.errorMessage).toBe('');
        expect(algoliaServiceHelper.validateCompositions.mock.calls[0]).toContainEqual({ en_US: 'comp1' });
        expect(algoliaData.setSetOfStringFromArray).toHaveBeenCalledWith('CompositionIDs', ['en_US:comp1']);
    });

    it('reads the index settings of the Sort-By option check with the submitted key and the short timeout', () => {
        global.request.httpParameterMap = createSettingsParameters({ CompositionID_en_US: 'comp1' });

        AlgoliaBM.HandleSettings();

        expect(algoliaSearchService.getReadService).toHaveBeenCalledWith('appID', 'writeKey');
        expect(algoliaServiceHelper.validateCompositions.mock.calls[0][0]).toEqual({ id: 'readService' });
        expect(algoliaServiceHelper.validateCompositions.mock.calls[0][5]).toEqual(['USD']);
    });

    it('shows no list message when the Write API Key fails validation on Apply', () => {
        algoliaServiceHelper.validateAPIKey.mockReturnValue({ error: true, errorMessage: 'Invalid key', warning: '' });
        global.request.httpParameterMap = createSettingsParameters({ CompositionID_en_US: 'comp1' });

        AlgoliaBM.HandleSettings();

        const pdict = getRenderedPdict();
        expect(pdict.errors.adminErrorMessage).toBe('Invalid key');
        expect(pdict.compositionListMessage).toBe('');
        expect(algoliaServiceHelper.listCompositions).not.toHaveBeenCalled();
    });

    it('saves every setting inside one transaction', () => {
        const Transaction = require('dw/system/Transaction');
        const setters = [algoliaData.setPreference, algoliaData.setSetOfStrings, algoliaData.setSetOfStringFromArray];
        const writesOutside = [];
        let inTransaction = false;
        const wrapSpy = jest.spyOn(Transaction, 'wrap').mockImplementation((callback) => {
            inTransaction = true;
            try {
                return callback();
            } finally {
                inTransaction = false;
            }
        });
        setters.forEach((setter) => setter.mockImplementation((id) => {
            if (!inTransaction) writesOutside.push(id);
        }));
        global.request.httpParameterMap = createSettingsParameters({ CompositionID_en_US: 'comp1' });

        try {
            AlgoliaBM.HandleSettings();

            expect(wrapSpy).toHaveBeenCalledTimes(1);
            expect(algoliaData.setSetOfStringFromArray).toHaveBeenCalledWith('CompositionIDs', ['en_US:comp1']);
            expect(writesOutside).toEqual([]);
        } finally {
            wrapSpy.mockRestore();
            setters.forEach((setter) => setter.mockReset());
        }
    });

    it('saves nothing when a chosen composition fails the check', () => {
        algoliaServiceHelper.validateCompositions.mockReturnValue({ error: true, errorMessage: 'Composition comp1 wasn\'t found', locales: [] });
        global.request.httpParameterMap = createSettingsParameters({ CompositionID_en_US: 'comp1' });

        AlgoliaBM.HandleSettings();

        expect(getRenderedPdict().errors.compositionErrorMessage).toBe('Composition comp1 wasn\'t found');
        expect(algoliaData.setPreference).not.toHaveBeenCalled();
        expect(compositionIDsWritten()).toBe(false);
    });
});
