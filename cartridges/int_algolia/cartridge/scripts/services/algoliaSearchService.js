'use strict';

const LocalServiceRegistry = require('dw/svc/LocalServiceRegistry');
const algoliaData = require('*/cartridge/scripts/algolia/lib/algoliaData');

const version = require('*/algoliaconfig').version;

/**
 * Algolia Search Service definition file
 * @param {string} indexType - index type (products or contents)
 * @returns {dw.svc.HTTPService} - HTTPService object
 */
function getService(indexType) {

    const applicationID = algoliaData.getPreference('ApplicationID');
    const searchAPIKey = algoliaData.getPreference('SearchApiKey');
    const index = indexType ? indexType : 'products';
    const indexName = algoliaData.calculateIndexName(index);

    if (empty(applicationID) || empty(searchAPIKey)) return null;

    let searchService = LocalServiceRegistry.createService('algolia.http.search', {
        createRequest: function (service, requestBody) {

            // service URL is "https://{{applicationID}}-dsn.algolia.net/1/indexes/{{indexName}}/query"
            service.setURL(service.getURL().replace('{{applicationID}}', applicationID).replace('{{indexName}}', indexName));

            service.addHeader('Content-Type', 'application/json; charset=UTF-8');
            service.addHeader('X-Algolia-Application-Id', applicationID);
            service.addHeader('X-Algolia-API-Key', searchAPIKey);
            service.addHeader('x-algolia-agent', 'Algolia Salesforce B2C (SFRA) SSR v' + version);

            // request body that is sent to Algolia should look like this:
            // '{"params":"facetFilters=%5B%22__primary_category.2%3AMens%20%3E%20Clothing%20%3E%20Suits%22%5D"}'
            // the value of the facetFilters parameter is URL-encoded, then the whole object stringified
            return JSON.stringify(requestBody);
        },
        parseResponse: function (service, response) {
            // we only return this for HTTP 2xx status codes, everything else will be error-handled
            return {
                body: JSON.parse(response.text),
                headers: response.responseHeaders,
                statusCode: response.statusCode,
            }
        },
        filterLogMessage: function (message) {
            return message;
        },
    });

    return searchService;
}

/**
 * Composition API service. It reuses the "algolia.http.search" service definition and
 * keeps only the scheme and host of its credential URL, replacing the path with the run
 * endpoint of the given composition, so that no service or credential has to be imported.
 * @param {string} applicationID - Algolia application ID
 * @param {string} searchAPIKey - Algolia search API key
 * @param {string} compositionID - composition to run
 * @returns {dw.svc.HTTPService|null} - HTTPService object, or null if a parameter is empty
 */
function getCompositionService(applicationID, searchAPIKey, compositionID) {
    if (empty(applicationID) || empty(searchAPIKey) || empty(compositionID)) return null;

    return LocalServiceRegistry.createService('algolia.http.search', {
        createRequest: function (service, requestBody) {
            // credential URL is "https://{{applicationID}}-dsn.algolia.net/1/indexes/{{indexName}}/query"
            const credentialURL = service.getURL().replace('{{applicationID}}', applicationID);
            const pathStart = credentialURL.indexOf('/1/');
            const baseURL = pathStart > -1 ? credentialURL.substring(0, pathStart) : credentialURL;
            service.setURL(baseURL + '/1/compositions/' + encodeURIComponent(compositionID) + '/run');
            service.setRequestMethod('POST');

            service.addHeader('Content-Type', 'application/json; charset=UTF-8');
            service.addHeader('X-Algolia-Application-Id', applicationID);
            service.addHeader('X-Algolia-API-Key', searchAPIKey);
            service.addHeader('x-algolia-agent', 'Algolia Salesforce B2C (SFRA) SSR v' + version);

            // the Composition API takes "params" as an object, unlike the URL-encoded
            // string that getService sends to the index query endpoint
            return JSON.stringify(requestBody);
        },
        parseResponse: function (service, response) {
            // only called for HTTP 2xx status codes, everything else is error-handled
            return {
                body: JSON.parse(response.text),
                headers: response.responseHeaders,
                statusCode: response.statusCode,
            }
        },
        filterLogMessage: function (message) {
            return message;
        },
    });
}

/**
 * Read-only service for Business Manager checks that run on page load. It reuses the
 * "algolia.http.search" service definition for its 1000 ms timeout, so a slow or
 * unreachable Algolia delays the page by at most a second per request. It's called with the
 * same { method, url } parameters as the indexing service.
 * @param {string} applicationID - Algolia application ID
 * @param {string} apiKey - API key with the ACL the requests need
 * @returns {dw.svc.HTTPService|null} - HTTPService object, or null if a parameter is empty
 */
function getReadService(applicationID, apiKey) {
    if (empty(applicationID) || empty(apiKey)) return null;

    return LocalServiceRegistry.createService('algolia.http.search', {
        createRequest: function (service, parameters) {
            service.setRequestMethod(parameters.method || 'GET');
            service.setURL(parameters.url);
            service.addHeader('Content-Type', 'application/json; charset=UTF-8');
            service.addHeader('X-Algolia-Application-Id', applicationID);
            service.addHeader('X-Algolia-API-Key', apiKey);
            service.addHeader('x-algolia-agent', 'Algolia Salesforce B2C v' + version + '; Business Manager');
            return parameters.body ? JSON.stringify(parameters.body) : null;
        },
        parseResponse: function (service, response) {
            // only called for HTTP 2xx status codes, everything else is error-handled
            return {
                body: JSON.parse(response.text),
                headers: response.responseHeaders,
                statusCode: response.statusCode,
            }
        },
        filterLogMessage: function (message) {
            return message;
        },
    });
}

module.exports.getService = getService;
module.exports.getCompositionService = getCompositionService;
module.exports.getReadService = getReadService;
