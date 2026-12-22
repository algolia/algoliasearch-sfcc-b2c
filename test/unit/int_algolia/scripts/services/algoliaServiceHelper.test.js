jest.mock('*/cartridge/scripts/services/algoliaSearchService', () => ({
    getCompositionService: jest.fn(),
}), { virtual: true });

const Resource = require('dw/web/Resource');
const algoliaSearchService = require('*/cartridge/scripts/services/algoliaSearchService');
const algoliaServiceHelper = require('../../../../../cartridges/int_algolia/cartridge/scripts/services/algoliaServiceHelper');

describe('algoliaServiceHelper.validateAPIKey', () => {
    let mockService;
    const applicationID = 'myTestAppId';
    const apiKey = 'testKey';
    const indexPrefix = 'myPrefix';

    beforeEach(() => {
        mockService = {
            call: jest.fn()
        };

        // Default Resource mocks
        Resource.msg = jest.fn((key) => `MSG:${key}`);
        Resource.msgf = jest.fn((key, bundle, ...args) => `MSGF:${key}:${args.join(',')}`);
    });

    it('should return an error if the service call fails entirely', () => {
        mockService.call.mockReturnValueOnce({
            ok: false,
            error: 'SERVICE_UNAVAILABLE',
            errorMessage: 'Could not connect'
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            indexPrefix
        );
        expect(result.error).toBe(true);
        expect(result.errorMessage).toContain('MSG:algolia.error.key.validation');
    });

    it('should require admin ACL entries when some required permissions are missing', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    // Missing 'deleteObject' and 'deleteIndex'
                    acl: ['addObject', 'settings'],
                    indexes: []
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            indexPrefix
        );
        expect(result.error).toBe(true);
        expect(result.errorMessage).toMatch(/MSGF:algolia.error.missing.permissions/);
    });

    it('should allow extra ACL entries and return a warning', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    // All required ACL entries plus an extra one.
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings', 'extraACL'],
                    indexes: []
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            indexPrefix
        );
        expect(result.error).toBe(false);
        expect(result.warning).toMatch(/MSGF:algolia.warning.excessive.permissions/);
        expect(result.warning).toMatch(/extraACL/);
    });

    it('should pass if there are no index restrictions', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings']
                    // No indexes field implies no restrictions.
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            indexPrefix
        );
        expect(result.error).toBe(false);
        expect(result.errorMessage).toBe('');
    });

    it('should pass if restrictedIndexes contains a pattern matching the indexPrefix using polyfill logic', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings'],
                    indexes: ['myPrefix*']
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            'myPrefix'
        );
        expect(result.error).toBe(false);
        expect(result.errorMessage).toBe('');
    });

    it('should fail if restrictedIndexes does not match the indexPrefix using polyfill logic', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings'],
                    indexes: ['test*']
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            'myPrefix'
        );
        expect(result.error).toBe(true);
        expect(result.errorMessage).toMatch(/MSGF:algolia.error.index.restrictedprefix/);
        expect(result.errorMessage).toMatch(/myPrefix/);
    });

    it('should pass if restrictedIndexes contains the universal wildcard', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings'],
                    indexes: ['*']
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            'anythingGoes'
        );
        expect(result.error).toBe(false);
        expect(result.errorMessage).toBe('');
    });


    it('should fail if indexPrefix is empty but "indexes": ["test*"] cannot match it', () => {
        mockService.call.mockReturnValueOnce({
            ok: true,
            object: {
                body: {
                    acl: ['addObject', 'deleteObject', 'deleteIndex', 'settings'],
                    indexes: ['test*']
                }
            }
        });

        const result = algoliaServiceHelper.validateAPIKey(
            mockService,
            applicationID,
            apiKey,
            indexPrefix // because indexPrefix is empty, it will use the default indexPrefix
        );
        expect(result.error).toBe(true);
        expect(result.errorMessage).toMatch(/MSGF:algolia.error.index.restrictedprefix/);
    });
});

describe('algoliaServiceHelper.validateUnretrievableAttributes', () => {
    let mockService;
    const applicationID = 'myTestAppId';
    const indexPrefix = 'myPrefix';

    beforeEach(() => {
        mockService = {
            call: jest.fn()
        };
        Resource.msg = jest.fn((key) => `MSG:${key}`);
        Resource.msgf = jest.fn((key, bundle, ...args) => `MSGF:${key}:${args.join(',')}`);
    });

    it('short-circuits when no attributes are selected', () => {
        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService, applicationID, indexPrefix, ['en_US'], []
        );
        expect(result).toEqual({ error: false, warning: '', notFoundNotice: '', unreachableNotice: '', details: [] });
        expect(mockService.call).not.toHaveBeenCalled();
    });

    it('short-circuits when no locales are supplied', () => {
        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService, applicationID, indexPrefix, [], ['ordersWeek']
        );
        expect(result).toEqual({ error: false, warning: '', notFoundNotice: '', unreachableNotice: '', details: [] });
        expect(mockService.call).not.toHaveBeenCalled();
    });

    it('short-circuits when applicationID or indexPrefix is empty', () => {
        const result1 = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService, '', indexPrefix, ['en_US'], ['ordersWeek']
        );
        const result2 = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService, applicationID, '', ['en_US'], ['ordersWeek']
        );
        expect(result1.error).toBe(false);
        expect(result1.warning).toBe('');
        expect(result2.error).toBe(false);
        expect(result2.warning).toBe('');
        expect(mockService.call).not.toHaveBeenCalled();
    });

    it('returns no warning when every selected attribute is in unretrievableAttributes for every locale', () => {
        mockService.call
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: ['ordersWeek', 'revenueWeek'] } } })
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: ['ordersWeek', 'revenueWeek'] } } });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US', 'fr_FR'],
            ['ordersWeek', 'revenueWeek']
        );

        expect(mockService.call).toHaveBeenCalledTimes(2);
        expect(result.error).toBe(false);
        expect(result.warning).toBe('');
        expect(result.details).toHaveLength(2);
        expect(result.details[0].missing).toEqual([]);
        expect(result.details[1].missing).toEqual([]);
    });

    it('returns a warning listing missing attributes per index', () => {
        // en_US is fully configured; fr_FR is missing both
        mockService.call
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: ['ordersWeek', 'revenueWeek'] } } })
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: [] } } });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US', 'fr_FR'],
            ['ordersWeek', 'revenueWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toMatch(/MSGF:algolia.warning.unretrievable.missing/);
        expect(result.warning).toMatch(/myPrefix__products__fr_FR/);
        expect(result.warning).toMatch(/ordersWeek/);
        expect(result.warning).toMatch(/revenueWeek/);
        expect(result.warning).not.toMatch(/myPrefix__products__en_US/);
        expect(result.details).toHaveLength(2);
        expect(result.details[0].missing).toEqual([]);
        expect(result.details[1].missing).toEqual(['ordersWeek', 'revenueWeek']);
    });

    it('treats missing unretrievableAttributes (undefined) as no entries configured', () => {
        mockService.call.mockReturnValueOnce({ ok: true, object: { body: {} } });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US'],
            ['ordersWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toMatch(/MSGF:algolia.warning.unretrievable.missing/);
        expect(result.details[0].missing).toEqual(['ordersWeek']);
    });

    it('soft-fails on 404 (index does not exist yet) -> notFoundNotice, no warning', () => {
        mockService.call.mockReturnValueOnce({ ok: false, error: 404, errorMessage: 'Index not found' });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US'],
            ['ordersWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toBe('');
        expect(result.notFoundNotice).toMatch(/MSGF:algolia.notice.unretrievable.notfound/);
        expect(result.notFoundNotice).toMatch(/myPrefix__products__en_US/);
        expect(result.unreachableNotice).toBe('');
        expect(result.details).toHaveLength(1);
        expect(result.details[0].status).toBe('not-found');
        expect(result.details[0].missing).toEqual([]);
    });

    it('soft-fails on auth/network errors -> unreachableNotice, no warning', () => {
        mockService.call.mockReturnValueOnce({ ok: false, error: 403, errorMessage: 'Forbidden' });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US'],
            ['ordersWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toBe('');
        expect(result.notFoundNotice).toBe('');
        expect(result.unreachableNotice).toMatch(/MSGF:algolia.notice.unretrievable.unreachable/);
        expect(result.unreachableNotice).toMatch(/myPrefix__products__en_US/);
        expect(result.details).toHaveLength(1);
        expect(result.details[0].status).toBe('unreachable');
        expect(result.details[0].error).toMatch(/Forbidden/);
    });

    it('soft-fails when service.call throws -> unreachableNotice, no warning', () => {
        mockService.call.mockImplementationOnce(() => { throw new Error('connection reset'); });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US'],
            ['ordersWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toBe('');
        expect(result.notFoundNotice).toBe('');
        expect(result.unreachableNotice).toMatch(/MSGF:algolia.notice.unretrievable.unreachable/);
        expect(result.details).toHaveLength(1);
        expect(result.details[0].status).toBe('unreachable');
        expect(result.details[0].error).toBe('connection reset');
    });

    it('mixed outcomes across locales -> warning + notFoundNotice + unreachableNotice all populated', () => {
        // gap on en_US, 404 on fr_FR, 403 on de_DE, ok on it_IT
        mockService.call
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: [] } } })
            .mockReturnValueOnce({ ok: false, error: 404, errorMessage: 'Not found' })
            .mockReturnValueOnce({ ok: false, error: 403, errorMessage: 'Forbidden' })
            .mockReturnValueOnce({ ok: true, object: { body: { unretrievableAttributes: ['ordersWeek'] } } });

        const result = algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US', 'fr_FR', 'de_DE', 'it_IT'],
            ['ordersWeek']
        );

        expect(result.error).toBe(false);
        expect(result.warning).toMatch(/myPrefix__products__en_US/);
        expect(result.notFoundNotice).toMatch(/myPrefix__products__fr_FR/);
        expect(result.unreachableNotice).toMatch(/myPrefix__products__de_DE/);
        expect(result.details.map(d => d.status)).toEqual(['missing', 'not-found', 'unreachable', 'ok']);
    });

    it('builds the expected URL per locale', () => {
        mockService.call
            .mockReturnValue({ ok: true, object: { body: { unretrievableAttributes: ['ordersWeek'] } } });

        algoliaServiceHelper.validateUnretrievableAttributes(
            mockService,
            applicationID,
            indexPrefix,
            ['en_US', 'fr_FR'],
            ['ordersWeek']
        );

        expect(mockService.call).toHaveBeenNthCalledWith(1, {
            method: 'GET',
            url: 'https://myTestAppId.algolia.net/1/indexes/myPrefix__products__en_US/settings'
        });
        expect(mockService.call).toHaveBeenNthCalledWith(2, {
            method: 'GET',
            url: 'https://myTestAppId.algolia.net/1/indexes/myPrefix__products__fr_FR/settings'
        });
    });
});

describe('algoliaServiceHelper composition checks', () => {
    const applicationID = 'myTestAppId';
    const searchApiKey = 'searchKey';
    const indexPrefix = 'myPrefix';
    const currencies = ['USD', 'EUR'];
    const priceSorting = {
        price_USD_asc: 'myPrefix__products__en_US__price_USD_asc',
        price_USD_desc: 'myPrefix__products__en_US__price_USD_desc',
    };
    const listURL = (page) => `https://myTestAppId.algolia.net/1/compositions?hitsPerPage=100&page=${page}`;
    let mockService;
    let mockCompositionService;

    // Merchandising Studio sets the InstantSearch highlight tags on the compositions it
    // creates
    const studioHighlightTags = { highlightPreTag: '__ais-highlight__', highlightPostTag: '__/ais-highlight__' };
    const composition = (objectID, indexName, sortingStrategy, params) => ({
        objectID,
        behavior: { injection: { main: { source: { search: { index: indexName, params: params || studioHighlightTags } } } } },
        sortingStrategy,
    });
    const listPage = (items, nbPages) => ({ ok: true, object: { body: { items, nbPages: nbPages || 1, page: 0, hitsPerPage: 100, nbHits: items.length } } });
    // a listCompositions result, as the Business Manager module passes it to the checks
    const listingOf = (items, overrides) => Object.assign({
        compositionsByID: items.reduce((byID, item) => Object.assign(byID, { [item.objectID]: item }), {}),
        statusCode: null,
        errorDetail: '',
        complete: true,
    }, overrides);
    // the locale index only has USD replicas, so EUR needs no Sort-By options
    const usdReplicas = {
        ok: true,
        object: { body: { replicas: ['myPrefix__products__en_US__price_USD_asc', 'virtual(myPrefix__products__en_US__price_USD_desc)'] } },
    };

    beforeEach(() => {
        mockService = { call: jest.fn() };
        mockCompositionService = { call: jest.fn().mockReturnValue({ ok: true }) };
        algoliaSearchService.getCompositionService.mockReturnValue(mockCompositionService);
        Resource.msg = jest.fn((key) => `MSG:${key}`);
        Resource.msgf = jest.fn((key, bundle, defaultValue, ...args) => `MSGF:${key}:${args.join(',')}`);
    });

    describe('listCompositions', () => {
        it('reads every page', () => {
            mockService.call
                .mockReturnValueOnce(listPage([composition('comp1', 'myPrefix__products__en_US')], 2))
                .mockReturnValueOnce(listPage([composition('comp2', 'myPrefix__products__fr_FR')], 2));

            const listing = algoliaServiceHelper.listCompositions(mockService, applicationID);

            expect(Object.keys(listing.compositionsByID)).toEqual(['comp1', 'comp2']);
            expect(listing).toMatchObject({ statusCode: null, errorDetail: '', complete: true });
            expect(mockService.call).toHaveBeenNthCalledWith(2, { method: 'GET', url: listURL(1) });
            expect(mockService.call).toHaveBeenCalledTimes(2);
        });

        it('stops after ten pages and reports the list as incomplete', () => {
            mockService.call.mockReturnValue(listPage([composition('other', 'unrelated')], 50));

            const listing = algoliaServiceHelper.listCompositions(mockService, applicationID);

            expect(listing.complete).toBe(false);
            expect(mockService.call).toHaveBeenCalledTimes(10);
            expect(algoliaServiceHelper.MAX_LISTED_COMPOSITIONS).toBe(1000);
        });

        it('reports a failed list request', () => {
            mockService.call.mockReturnValueOnce({ ok: false, error: 500, errorMessage: 'Internal error' });

            expect(algoliaServiceHelper.listCompositions(mockService, applicationID))
                .toMatchObject({ statusCode: 500, errorDetail: 'HTTP 500 Internal error' });
        });

        it('reports a list request that throws', () => {
            mockService.call.mockImplementationOnce(() => { throw new Error('timeout'); });

            expect(algoliaServiceHelper.listCompositions(mockService, applicationID))
                .toMatchObject({ statusCode: null, errorDetail: 'timeout' });
        });

        it('logs a list request that throws', () => {
            const algoliaLogger = require('*/cartridge/scripts/algolia/helper/jobHelper').getAlgoliaLogger();
            mockService.call.mockImplementationOnce(() => { throw new Error('timeout'); });

            algoliaServiceHelper.listCompositions(mockService, applicationID);

            expect(algoliaLogger.warn).toHaveBeenCalledWith('listCompositions: page 0 threw: timeout');
        });

        it('describes a failed request without an HTTP status by its message or its status', () => {
            mockService.call.mockReturnValueOnce({ ok: false, error: 0, errorMessage: 'Read timed out', status: 'ERROR' });
            expect(algoliaServiceHelper.listCompositions(mockService, applicationID).errorDetail).toBe('Read timed out');

            mockService.call.mockReturnValueOnce({ ok: false, status: 'SERVICE_UNAVAILABLE' });
            expect(algoliaServiceHelper.listCompositions(mockService, applicationID).errorDetail).toBe('SERVICE_UNAVAILABLE');
        });
    });

    describe('checkCompositions', () => {
        it('checks against the listing and reads each main index\'s settings', () => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting), composition('other', 'unrelated')]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results).toEqual([{
                locale: 'en_US',
                compositionID: 'comp1',
                status: 'ok',
                message: '',
                sortOptions: priceSortingAsOptions(),
            }]);
            expect(mockService.call).toHaveBeenCalledWith({ method: 'GET', url: 'https://myTestAppId.algolia.net/1/indexes/myPrefix__products__en_US/settings' });
            expect(mockService.call).toHaveBeenCalledTimes(1);
        });

        it('reports misnamed and missing Sort-By options', () => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', { 'Price ascending': 'myPrefix__products__en_US__price_USD_asc' })]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results[0].status).toBe('ok');
            expect(results[0].sortOptions.map((sortOption) => sortOption.label + ':' + sortOption.status))
                .toEqual(['Price ascending:rename', 'price_USD_desc:missing']);
        });

        it('leaves the sort options unchecked and logs once when the index settings can\'t be read', () => {
            const algoliaLogger = require('*/cartridge/scripts/algolia/helper/jobHelper').getAlgoliaLogger();
            algoliaLogger.warn.mockClear();
            mockService.call
                .mockReturnValueOnce({ ok: false, error: 500 })
                .mockImplementationOnce(() => { throw new Error('timeout'); });
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting), composition('comp2', 'myPrefix__products__fr_FR', priceSorting)]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1', fr_FR: 'comp2' }, currencies, listing);

            expect(results.map((result) => result.status + ':' + result.sortOptions)).toEqual(['ok:null', 'ok:null']);
            expect(algoliaLogger.warn.mock.calls).toEqual([
                ['checkCompositions: reading the settings of myPrefix__products__en_US -> HTTP 500, sort options not checked'],
                ['checkCompositions: reading the settings of myPrefix__products__fr_FR threw, sort options not checked: timeout'],
            ]);
        });

        it('reports an unknown composition and a composition on another index', () => {
            const listing = listingOf([composition('comp2', 'myPrefix__products__default')]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1', fr_FR: 'comp2' }, currencies, listing);

            expect(results).toEqual([
                { locale: 'en_US', compositionID: 'comp1', status: 'error', message: 'MSGF:algolia.error.composition.notfound:en_US,comp1', sortOptions: null },
                { locale: 'fr_FR', compositionID: 'comp2', status: 'error', message: 'MSGF:algolia.error.composition.index:fr_FR,comp2,myPrefix__products__default,myPrefix__products__fr_FR', sortOptions: null },
            ]);
            expect(mockService.call).not.toHaveBeenCalled();
        });

        it('reports a composition without the InstantSearch highlight tags', () => {
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting, {})]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results[0]).toMatchObject({ status: 'error', message: 'MSGF:algolia.error.composition.highlighttags:en_US,comp1', sortOptions: null });
            expect(mockService.call).not.toHaveBeenCalled();
        });

        it('reports a multifeed composition', () => {
            const listing = listingOf([{ objectID: 'comp1', behavior: { multifeed: { feeds: {} } } }]);

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results[0]).toMatchObject({ status: 'error', message: 'MSGF:algolia.error.composition.multifeed:en_US,comp1', sortOptions: null });
            expect(mockService.call).not.toHaveBeenCalled();
        });

        it('reports every locale as not enabled when listing returned 402', () => {
            const listing = listingOf([], { statusCode: 402, errorDetail: 'HTTP 402 ' });

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results[0]).toMatchObject({ status: 'error', message: 'MSGF:algolia.error.composition.notenabled:en_US,comp1' });
        });

        it('reports the locale as not enabled when a later list page returned 402, even for a listed composition', () => {
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting)], { statusCode: 402, errorDetail: 'HTTP 402' });

            expect(algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing)[0])
                .toMatchObject({ status: 'error', message: 'MSGF:algolia.error.composition.notenabled:en_US,comp1' });
            expect(mockService.call).not.toHaveBeenCalled();
        });

        it('marks every locale as unreachable when listing failed', () => {
            const listing = listingOf([], { statusCode: 500, errorDetail: 'HTTP 500 Internal error' });

            expect(algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing)[0])
                .toMatchObject({ status: 'unreachable', message: 'HTTP 500 Internal error' });
        });

        it('doesn\'t call a composition unknown when the page limit stopped the listing', () => {
            const listing = listingOf([composition('other', 'unrelated')], { complete: false });

            const results = algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(results[0]).toMatchObject({ status: 'unreachable', message: 'MSGF:algolia.composition.status.notlisted:1000' });
        });

        it('returns no results and sends no request without entries', () => {
            expect(algoliaServiceHelper.checkCompositions(mockService, applicationID, indexPrefix, {}, currencies, listingOf([]))).toEqual([]);
            expect(mockService.call).not.toHaveBeenCalled();
        });
    });

    describe('validateCompositions', () => {
        it('passes when the check passes and the composition answers the search key', () => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting)]);

            const result = algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(result.error).toBe(false);
            expect(result.errorMessage).toBe('');
            expect(result.locales[0].status).toBe('ok');
            expect(algoliaSearchService.getCompositionService).toHaveBeenCalledWith(applicationID, searchApiKey, 'comp1');
            expect(mockCompositionService.call).toHaveBeenCalledWith({
                params: { query: '', hitsPerPage: 1, analytics: false, enableABTest: false },
            });
        });

        it('blocks on the errors of the check and skips their run request', () => {
            const result = algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1' }, currencies, listingOf([]));

            expect(result.error).toBe(true);
            expect(result.errorMessage).toBe('MSGF:algolia.error.composition.notfound:en_US,comp1');
            expect(mockCompositionService.call).not.toHaveBeenCalled();
        });

        it('doesn\'t block on Sort-By options or when listing fails', () => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', {})]);
            expect(algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1' }, currencies, listing).error).toBe(false);

            const failedListing = listingOf([], { statusCode: 500, errorDetail: 'HTTP 500 ' });
            expect(algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1' }, currencies, failedListing).error).toBe(false);
        });

        it.each([
            [403, 'algolia.error.composition.forbidden'],
            [402, 'algolia.error.composition.notenabled'],
        ])('blocks when the run request with the search key returns %i', (statusCode, messageKey) => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            mockCompositionService.call.mockReturnValue({ ok: false, error: statusCode });
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting)]);

            const result = algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(result.error).toBe(true);
            expect(result.errorMessage).toBe(`MSGF:${messageKey}:en_US,comp1`);
            expect(result.locales[0]).toMatchObject({ status: 'error', sortOptions: priceSortingAsOptions() });
        });

        it('marks the locale as unchecked without blocking when there is no search API key', () => {
            mockService.call.mockReturnValueOnce(usdReplicas);
            algoliaSearchService.getCompositionService.mockReturnValueOnce(null);
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting)]);

            const result = algoliaServiceHelper.validateCompositions(mockService, applicationID, '', indexPrefix, { en_US: 'comp1' }, currencies, listing);

            expect(result.error).toBe(false);
            expect(result.locales[0]).toMatchObject({ status: 'unreachable', message: 'MSG:algolia.composition.status.nosearchkey' });
        });

        it('marks the locale as unreachable without blocking on other run statuses and on exceptions', () => {
            mockService.call
                .mockReturnValueOnce(usdReplicas)
                .mockReturnValueOnce({ ok: true, object: { body: {} } });
            const listing = listingOf([composition('comp1', 'myPrefix__products__en_US', priceSorting), composition('comp2', 'myPrefix__products__fr_FR', {})]);
            mockCompositionService.call
                .mockReturnValueOnce({ ok: false, error: 503, errorMessage: 'Unavailable' })
                .mockImplementationOnce(() => { throw new Error('timeout'); });

            const result = algoliaServiceHelper.validateCompositions(mockService, applicationID, searchApiKey, indexPrefix, { en_US: 'comp1', fr_FR: 'comp2' }, currencies, listing);

            expect(result.error).toBe(false);
            expect(result.locales.map((localeResult) => localeResult.locale + ':' + localeResult.status + ':' + localeResult.message)).toEqual([
                'en_US:unreachable:HTTP 503 Unavailable',
                'fr_FR:unreachable:timeout',
            ]);
        });
    });

    /**
     * @returns {Array<Object>} the checkSortingStrategy result for priceSorting
     */
    function priceSortingAsOptions() {
        return [
            { label: 'price_USD_asc', replicaName: 'myPrefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', status: 'ok' },
            { label: 'price_USD_desc', replicaName: 'myPrefix__products__en_US__price_USD_desc', replicaSuffix: 'price_USD_desc', status: 'ok' },
        ];
    }
});
