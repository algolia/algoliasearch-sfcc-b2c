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

describe('algoliaSearchService.getReadService', () => {
    beforeEach(() => {
        LocalServiceRegistry.createService.mockClear();
    });

    it('returns null without an application ID or an API key', () => {
        expect(algoliaSearchService.getReadService('', 'writeKey')).toBeNull();
        expect(algoliaSearchService.getReadService('appID', '')).toBeNull();
        expect(LocalServiceRegistry.createService).not.toHaveBeenCalled();
    });

    it('reuses the algolia.http.search service for its short timeout', () => {
        const service = algoliaSearchService.getReadService('appID', 'writeKey');

        expect(service.serviceID).toBe('algolia.http.search');
    });

    it('sends a GET request to the given URL by default, without a body', () => {
        const service = algoliaSearchService.getReadService('appID', 'writeKey');
        const httpService = createHTTPServiceMock(credentialURL);

        const body = service.callbacks.createRequest(httpService, { url: 'https://appID.algolia.net/1/compositions?hitsPerPage=100&page=0' });

        expect(httpService.method).toBe('GET');
        expect(httpService.url).toBe('https://appID.algolia.net/1/compositions?hitsPerPage=100&page=0');
        expect(body).toBeNull();
    });

    it('uses the given method, sets the Algolia headers and sends the body as JSON', () => {
        const service = algoliaSearchService.getReadService('appID', 'writeKey');
        const httpService = createHTTPServiceMock(credentialURL);

        const body = service.callbacks.createRequest(httpService, {
            method: 'POST',
            url: 'https://appID.algolia.net/1/indexes/*/queries',
            body: { requests: [] },
        });

        expect(httpService.method).toBe('POST');
        expect(httpService.headers).toEqual({
            'Content-Type': 'application/json; charset=UTF-8',
            'X-Algolia-Application-Id': 'appID',
            'X-Algolia-API-Key': 'writeKey',
            'x-algolia-agent': 'Algolia Salesforce B2C v' + version + '; Business Manager',
        });
        expect(JSON.parse(body)).toEqual({ requests: [] });
    });

    it('parses the response body and keeps the headers and the status code', () => {
        const service = algoliaSearchService.getReadService('appID', 'writeKey');
        const response = {
            text: JSON.stringify({ items: [], nbPages: 1 }),
            responseHeaders: {},
            statusCode: 200,
        };

        expect(service.callbacks.parseResponse({}, response)).toEqual({
            body: { items: [], nbPages: 1 },
            headers: {},
            statusCode: 200,
        });
    });
});
