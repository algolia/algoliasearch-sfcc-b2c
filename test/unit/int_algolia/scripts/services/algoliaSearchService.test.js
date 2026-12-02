jest.mock('dw/svc/LocalServiceRegistry', () => ({
    createService: jest.fn((serviceID, callbacks) => ({ serviceID: serviceID, callbacks: callbacks })),
}), { virtual: true });

const LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
const algoliaSearchService = require('../../../../../cartridges/int_algolia/cartridge/scripts/services/algoliaSearchService');
const version = require('../../../../../cartridges/int_algolia/algoliaconfig').version;

/**
 * A stand-in for the dw.svc.HTTPService passed to the createRequest callback
 * @param {string} credentialURL - URL of the service credential
 * @returns {Object} service mock that records the request it builds
 */
function createHTTPServiceMock(credentialURL) {
    const httpService = {
        url: credentialURL,
        headers: {},
        getURL: jest.fn(() => httpService.url),
        setURL: jest.fn((url) => { httpService.url = url; }),
        setRequestMethod: jest.fn((method) => { httpService.method = method; }),
        addHeader: jest.fn((name, value) => { httpService.headers[name] = value; }),
    };
    return httpService;
}

const credentialURL = 'https://{{applicationID}}-dsn.algolia.net/1/indexes/{{indexName}}/query';

describe('algoliaSearchService.getCompositionService', () => {
    beforeEach(() => {
        LocalServiceRegistry.createService.mockClear();
    });

    it('returns null without an application ID, a search API key or a composition ID', () => {
        expect(algoliaSearchService.getCompositionService('', 'searchKey', 'comp1')).toBeNull();
        expect(algoliaSearchService.getCompositionService('appID', '', 'comp1')).toBeNull();
        expect(algoliaSearchService.getCompositionService('appID', 'searchKey', '')).toBeNull();
        expect(LocalServiceRegistry.createService).not.toHaveBeenCalled();
    });

    it('reuses the algolia.http.search service', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp1');

        expect(service.serviceID).toBe('algolia.http.search');
    });

    it('sends a POST request to the run endpoint of the composition, on the host of the credential URL', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp1___prefix__products__en_US');
        const httpService = createHTTPServiceMock(credentialURL);

        service.callbacks.createRequest(httpService, { params: { query: '' } });

        expect(httpService.url).toBe('https://appID-dsn.algolia.net/1/compositions/comp1___prefix__products__en_US/run');
        expect(httpService.method).toBe('POST');
    });

    it('encodes the composition ID in the path', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp 1/a');
        const httpService = createHTTPServiceMock(credentialURL);

        service.callbacks.createRequest(httpService, {});

        expect(httpService.url).toBe('https://appID-dsn.algolia.net/1/compositions/comp%201%2Fa/run');
    });

    it('appends the run path to a credential URL without a path', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp1');
        const httpService = createHTTPServiceMock('https://{{applicationID}}-dsn.algolia.net');

        service.callbacks.createRequest(httpService, {});

        expect(httpService.url).toBe('https://appID-dsn.algolia.net/1/compositions/comp1/run');
    });

    it('sets the Algolia headers and sends the params as a JSON object', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp1');
        const httpService = createHTTPServiceMock(credentialURL);
        const requestBody = { params: { query: 'shirt', hitsPerPage: 9, facetFilters: ['_collections:Summer sale'] } };

        const body = service.callbacks.createRequest(httpService, requestBody);

        expect(httpService.headers).toEqual({
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Algolia-Application-Id': 'appID',
            'X-Algolia-API-Key': 'searchKey',
            'x-algolia-agent': 'Algolia Salesforce B2C (SFRA) SSR v' + version,
        });
        expect(JSON.parse(body)).toEqual(requestBody);
    });

    it('parses the response body and keeps the headers and the status code', () => {
        const service = algoliaSearchService.getCompositionService('appID', 'searchKey', 'comp1');
        const response = {
            text: JSON.stringify({ results: [{ hits: [{ objectID: 'p1' }] }] }),
            responseHeaders: { 'content-type': 'application/json' },
            statusCode: 200,
        };

        expect(service.callbacks.parseResponse({}, response)).toEqual({
            body: { results: [{ hits: [{ objectID: 'p1' }] }] },
            headers: { 'content-type': 'application/json' },
            statusCode: 200,
        });
    });
});
