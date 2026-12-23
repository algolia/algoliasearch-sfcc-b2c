'use strict';

/**
 * Validates the API key and index settings entered in the Algolia Business Manager module
 */

const logger = require('*/cartridge/scripts/algolia/helper/jobHelper').getAlgoliaLogger();
const Resource = require('dw/web/Resource');
const { INDEXING_APIS, REQUIRED_ACL_BY_INDEXING_API } = require('*/cartridge/scripts/algolia/lib/algoliaConstants');

/**
 * Validates an Algolia API key’s permissions and index restrictions.
 * It retrieves key details from Algolia, then verifies that the key’s ACL
 * contains every entry required by the selected indexing API and that the
 * provided indexPrefix is covered by one of the allowed index patterns.
 *
 * @param {dw.svc.Service} service - The service instance used for the API call.
 * @param {string} applicationID - The Algolia Application ID.
 * @param {string} apiKey - The API key to validate.
 * @param {string} indexPrefix - The index prefix to validate against.
 * @param {string} [indexingAPI] - Selected indexing API ('search-api' or 'ingestion-api').
 *                                 Defaults to 'search-api' when omitted to match the rest of the cartridge.
 * @returns {Object} An object with properties { error: Boolean, errorMessage: String, warning: String }.
 */
function validateAPIKey(service, applicationID, apiKey, indexPrefix, indexingAPI) {

    var selectedIndexingAPI = indexingAPI || INDEXING_APIS.SEARCH_API;
    var requiredACL = REQUIRED_ACL_BY_INDEXING_API[selectedIndexingAPI]
        || REQUIRED_ACL_BY_INDEXING_API[INDEXING_APIS.SEARCH_API];

    var response = service.call({
        method: 'GET',
        url: 'https://' + applicationID + '.algolia.net/1/keys/' + apiKey
    });

    if (!response.ok) {
        return {
            error: true,
            errorMessage: Resource.msg('algolia.error.key.validation', 'algolia', null)
        };
    }

    var keyData = response.object.body;
    var actualACLPerms = keyData.acl || [];

    // Identify required ACL entries that are missing from the key.
    var missingACLPerms = requiredACL.filter(function (entry) {
        return actualACLPerms.indexOf(entry) === -1;
    });
    if (missingACLPerms.length > 0) {
        return {
            error: true,
            errorMessage: Resource.msgf(
                'algolia.error.missing.permissions',
                'algolia',
                null,
                selectedIndexingAPI,
                missingACLPerms.join(', '),
                requiredACL.join(', ')
            )
        };
    }

    // Check index restrictions if any are specified.
    var restrictedIndexes = keyData.indexes;
    if (restrictedIndexes && restrictedIndexes.length > 0 && indexPrefix) {
        var match = restrictedIndexes.some(function (pattern) {
            // Check for universal wildcard
            if (pattern === '*') {
                return true;
            }
            // Polyfill for endsWith('*'): check if the last character is '*'
            if (pattern.charAt(pattern.length - 1) === '*') {
                var prefix = pattern.substring(0, pattern.length - 1);
                // Polyfill for startsWith: check if indexPrefix begins with prefix
                return indexPrefix.substring(0, prefix.length) === prefix;
            }
            return pattern === indexPrefix;
        });
        if (!match) {
            return {
                error: true,
                errorMessage: Resource.msgf('algolia.error.index.restrictedprefix', 'algolia', null, indexPrefix)
            };
        }
    }

    // Identify ACL entries on the key that exceed what the selected indexing API requires.
    var excessiveACL = actualACLPerms.filter(function (entry) {
        return requiredACL.indexOf(entry) === -1;
    });

    return {
        error: false,
        errorMessage: '',
        warning: excessiveACL.length > 0
            ? Resource.msgf(
                'algolia.warning.excessive.permissions',
                'algolia',
                null,
                selectedIndexingAPI,
                excessiveACL.join(', '),
                requiredACL.join(', ')
            )
            : ''
    };
}

/**
 * Compare a list of selected attribute IDs against the unretrievableAttributes setting of every product index
 * the cartridge writes to (one per locale, derived from indexPrefix and the supplied locale list), and produce
 * a copy-only warning listing the IDs that are missing from each index's unretrievableAttributes list.
 *
 * Soft-fail by design:
 * - Empty selection or empty locale list short-circuits to {error: false, warning: ''}.
 * - 404 (index does not exist yet, e.g. the customer hasn't run the indexing job once) is logged
 *   and the index is skipped, never blocking save.
 * - Network or auth errors are logged and the index is skipped, never blocking save.
 * - The function never returns error: true; it only ever attaches a warning string.
 *
 * Replica indices are not enumerated by the cartridge -- the warning copy directs the user to set
 * unretrievableAttributes on each replica or to use forwardToReplicas: true when applying settings.
 *
 * @param {dw.svc.HTTPService} service - configured indexing service (must already carry application ID and admin API key)
 * @param {string} applicationID - Algolia application ID (used to build the per-call URL)
 * @param {string} indexPrefix - effective index prefix used by the cartridge (already resolved against the site default)
 * @param {Array<string>} locales - list of locales to check (e.g. Algolia_LocalesForIndexing or Site.getAllowedLocales())
 * @param {Array<string>} selectedAttributes - attribute IDs selected in the BM module (typically a subset of ACTIVE_DATA_OPTIONS)
 * @returns {Object} { error: boolean (always false), warning: String, notFoundNotice: String, unreachableNotice: String, details: Array<{indexName, missing, status, error}> }
 */
function validateUnretrievableAttributes(service, applicationID, indexPrefix, locales, selectedAttributes) {
    var emptyResult = { error: false, warning: '', notFoundNotice: '', unreachableNotice: '', details: [] };

    if (!selectedAttributes || selectedAttributes.length === 0) {
        return emptyResult;
    }
    if (!locales || locales.length === 0) {
        return emptyResult;
    }
    if (!indexPrefix || !applicationID) {
        return emptyResult;
    }

    var details = [];
    var indicesWithGaps = [];
    var indicesNotFound = [];
    var indicesUnreachable = [];
    var indicesOk = [];

    for (let i = 0; i < locales.length; i++) {
        let locale = locales[i];
        if (!locale) {
            continue;
        }

        let indexName = indexPrefix + '__products__' + locale;
        let entry = { indexName: indexName, missing: [], status: 'ok', error: '' };

        let response;
        try {
            response = service.call({
                method: 'GET',
                url: 'https://' + applicationID + '.algolia.net/1/indexes/' + encodeURIComponent(indexName) + '/settings'
            });
        } catch (err) {
            entry.status = 'unreachable';
            entry.error = (err && err.message) ? err.message : String(err);
            logger.warn('validateUnretrievableAttributes: ' + indexName + ' -> unreachable (call threw): ' + entry.error);
            details.push(entry);
            indicesUnreachable.push(indexName);
            continue;
        }

        if (!response || !response.ok) {
            // 404: index does not exist yet (e.g. customer hasn't run the indexing job).
            // Other errors: auth, transient network. Either way, do not block save.
            let statusCode = response && response.error;
            if (statusCode === 404) {
                entry.status = 'not-found';
                entry.error = 'HTTP 404';
                logger.info('validateUnretrievableAttributes: ' + indexName + ' -> not-found (run AlgoliaProductIndex_v2 to create it).');
                indicesNotFound.push(indexName);
            } else {
                entry.status = 'unreachable';
                entry.error = 'HTTP ' + statusCode + ': ' + ((response && response.errorMessage) || 'unknown');
                logger.warn('validateUnretrievableAttributes: ' + indexName + ' -> unreachable: ' + entry.error);
                indicesUnreachable.push(indexName);
            }
            details.push(entry);
            continue;
        }

        let settings = (response.object && response.object.body) || {};
        let configured = settings.unretrievableAttributes || [];
        let missing = selectedAttributes.filter(function (attribute) {
            return configured.indexOf(attribute) === -1;
        });

        entry.missing = missing;
        details.push(entry);

        if (missing.length > 0) {
            entry.status = 'missing';
            indicesWithGaps.push(indexName + ' (' + missing.join(', ') + ')');
            logger.info('validateUnretrievableAttributes: ' + indexName + ' -> missing: ' + missing.join(', '));
        } else {
            indicesOk.push(indexName);
            logger.info('validateUnretrievableAttributes: ' + indexName + ' -> ok (all selected fields configured).');
        }
    }

    logger.info('validateUnretrievableAttributes: summary - ok=' + indicesOk.length +
        ', missing=' + indicesWithGaps.length +
        ', not-found=' + indicesNotFound.length +
        ', unreachable=' + indicesUnreachable.length +
        ' (selected: ' + selectedAttributes.join(',') + ')');

    var warning = '';
    if (indicesWithGaps.length > 0) {
        warning = Resource.msgf('algolia.warning.unretrievable.missing', 'algolia', null, '\u2022 ' + indicesWithGaps.join('\n\u2022 '));
    }
    var notFoundNotice = '';
    if (indicesNotFound.length > 0) {
        notFoundNotice = Resource.msgf('algolia.notice.unretrievable.notfound', 'algolia', null, '\u2022 ' + indicesNotFound.join('\n\u2022 '));
    }
    var unreachableNotice = '';
    if (indicesUnreachable.length > 0) {
        unreachableNotice = Resource.msgf('algolia.notice.unretrievable.unreachable', 'algolia', null, '\u2022 ' + indicesUnreachable.join('\n\u2022 '));
    }

    return {
        error: false,
        warning: warning,
        notFoundNotice: notFoundNotice,
        unreachableNotice: unreachableNotice,
        details: details
    };
}

// Composition API statuses that block saving, from the Composition API specification
const COMPOSITION_ERROR_MESSAGE_KEYS = {
    402: 'algolia.error.composition.notenabled',
    403: 'algolia.error.composition.forbidden',
    404: 'algolia.error.composition.notfound',
};
// compositions per list request, the documented default page size
const COMPOSITIONS_PER_PAGE = 100;
// list pages read at most, so that an application with many compositions can't hold the
// Business Manager page for long
const MAX_COMPOSITION_PAGES = 10;

/**
 * Describes a failed service call for a status line or a log entry
 * @param {dw.svc.Result} result - result of the failed call
 * @returns {string} "HTTP <status> <message>" for an HTTP error, otherwise the error
 *     message, or the result status (for example "SERVICE_UNAVAILABLE") without one
 */
function describeFailedCall(result) {
    const statusCode = result && result.error;
    const errorMessage = (result && result.errorMessage) || '';
    if (statusCode) {
        return 'HTTP ' + statusCode + (errorMessage ? ' ' + errorMessage : '');
    }
    return errorMessage || (result && result.status) || '';
}

/**
 * Lists the application's compositions, page by page up to MAX_COMPOSITION_PAGES
 * @param {dw.svc.HTTPService} service - service carrying the admin API key, called with
 *     { method, url }
 * @param {string} applicationID - Algolia application ID
 * @returns {Object} { compositionsByID: Object, statusCode: number|null,
 *     errorDetail: string, complete: boolean }. errorDetail is set when a list request
 *     failed, and complete is false when the page limit stopped the listing first.
 */
function listCompositions(service, applicationID) {
    const compositionsByID = {};
    let page = 0;
    let nbPages = 1;

    while (page < nbPages && page < MAX_COMPOSITION_PAGES) {
        let response;
        try {
            response = service.call({
                method: 'GET',
                url: 'https://' + applicationID + '.algolia.net/1/compositions?hitsPerPage=' + COMPOSITIONS_PER_PAGE + '&page=' + page
            });
        } catch (err) {
            let exceptionMessage = (err && err.message) || String(err);
            logger.warn('listCompositions: page ' + page + ' threw: ' + exceptionMessage);
            return { compositionsByID: compositionsByID, statusCode: null, errorDetail: exceptionMessage, complete: true };
        }

        if (!response || !response.ok) {
            let statusCode = response && response.error;
            // 402: the application doesn't have the Composition API, which the Business
            // Manager module states on every page load, so it isn't logged
            let errorDetail = describeFailedCall(response);
            if (statusCode !== 402) {
                logger.warn('listCompositions: page ' + page + ' -> ' + errorDetail);
            }
            return {
                compositionsByID: compositionsByID,
                statusCode: statusCode,
                errorDetail: errorDetail,
                complete: true,
            };
        }

        let body = (response.object && response.object.body) || {};
        (body.items || []).forEach(function (composition) {
            compositionsByID[composition.objectID] = composition;
        });
        nbPages = body.nbPages || 0;
        page++;
    }

    return {
        compositionsByID: compositionsByID,
        statusCode: null,
        errorDetail: '',
        complete: page >= nbPages,
    };
}

/**
 * Checks every locale's composition against the listing: that it exists, that it's a
 * single-feed composition, that its main index is the locale's product index, that its
 * main source sets InstantSearch's highlight tags, and that its Sort-By options
 * (sortingStrategy) match the labels the storefront sends. Sends one settings request per
 * locale for the main index's replicas. The Business Manager module runs it on every page
 * load, and validateCompositions runs it before saving.
 * @param {dw.svc.HTTPService} service - service carrying the admin (Write) API key, called
 *     with { method, url }
 * @param {string} applicationID - Algolia application ID
 * @param {string} indexPrefix - effective index prefix (already resolved against the
 *     site default)
 * @param {Object} compositionIDsByLocale - map of locale ID to composition ID
 * @param {Array<string>} currencyCodes - currencies the site sells in
 * @param {Object} compositionListing - listCompositions result
 * @returns {Array<Object>} one { locale, compositionID, status, message, sortOptions }
 *     result per locale. status is "ok", "error" (message holds the reason) or
 *     "unreachable" (message holds the HTTP status or the exception), and sortOptions is
 *     the checkSortingStrategy result, or null if the options couldn't be checked.
 */
function checkCompositions(service, applicationID, indexPrefix, compositionIDsByLocale, currencyCodes, compositionListing) {
    const compositionHelper = require('*/cartridge/scripts/algolia/lib/compositionHelper');
    const locales = Object.keys(compositionIDsByLocale || {});
    if (locales.length === 0) {
        return [];
    }

    return locales.map(function (locale) {
        const compositionID = compositionIDsByLocale[locale];
        const result = { locale: locale, compositionID: compositionID, status: 'ok', message: '', sortOptions: null };

        // the Composition API is enabled for the whole application, so a 402 on any list
        // page applies to every locale, even to a composition listed on an earlier page
        if (compositionListing.statusCode === 402) {
            result.status = 'error';
            result.message = Resource.msgf(COMPOSITION_ERROR_MESSAGE_KEYS[402], 'algolia', null, locale, compositionID);
            return result;
        }

        const composition = compositionListing.compositionsByID[compositionID];
        if (!composition) {
            if (compositionListing.errorDetail) {
                result.status = 'unreachable';
                result.message = compositionListing.errorDetail;
            } else if (!compositionListing.complete) {
                result.status = 'unreachable';
                result.message = Resource.msgf('algolia.composition.status.notlisted', 'algolia', null, COMPOSITIONS_PER_PAGE * MAX_COMPOSITION_PAGES);
            } else {
                result.status = 'error';
                result.message = Resource.msgf(COMPOSITION_ERROR_MESSAGE_KEYS[404], 'algolia', null, locale, compositionID);
            }
            return result;
        }

        if (composition.behavior && composition.behavior.multifeed) {
            result.status = 'error';
            result.message = Resource.msgf('algolia.error.composition.multifeed', 'algolia', null, locale, compositionID);
            return result;
        }

        const expectedIndexName = indexPrefix + '__products__' + locale;
        const mainIndexName = compositionHelper.getMainIndexName(composition);
        if (mainIndexName !== expectedIndexName) {
            result.status = 'error';
            result.message = Resource.msgf('algolia.error.composition.index', 'algolia', null, locale, compositionID, mainIndexName, expectedIndexName);
            return result;
        }

        if (!compositionHelper.hasInstantSearchHighlightTags(composition)) {
            result.status = 'error';
            result.message = Resource.msgf('algolia.error.composition.highlighttags', 'algolia', null, locale, compositionID);
            return result;
        }

        let settingsResponse;
        try {
            settingsResponse = service.call({
                method: 'GET',
                url: 'https://' + applicationID + '.algolia.net/1/indexes/' + encodeURIComponent(mainIndexName) + '/settings'
            });
        } catch (err) {
            logger.warn('checkCompositions: reading the settings of ' + mainIndexName + ' threw, sort options not checked: ' + ((err && err.message) || String(err)));
            return result;
        }
        if (settingsResponse && settingsResponse.ok) {
            const replicaNames = compositionHelper.getReplicaNames(settingsResponse.object && settingsResponse.object.body);
            const requiredLabels = compositionHelper.getRequiredSortingLabels(currencyCodes, mainIndexName, replicaNames);
            result.sortOptions = compositionHelper.checkSortingStrategy(composition.sortingStrategy, mainIndexName, requiredLabels, replicaNames);
        } else {
            logger.warn('checkCompositions: reading the settings of ' + mainIndexName + ' -> ' + describeFailedCall(settingsResponse) + ', sort options not checked');
        }
        return result;
    });
}

/**
 * Checks every locale's composition before Algolia_CompositionIDs is saved, so that a
 * wrong ID shows up in Business Manager instead of breaking the storefront listings:
 * checkCompositions, then one run request per composition with the search API key that the
 * storefront sends. An unknown or multifeed composition, a main index other than the
 * locale's product index, missing highlight tags, a 402 and a 403 block saving. Missing or
 * misnamed Sort-By options, other statuses and network errors never block saving.
 * @param {dw.svc.HTTPService} service - service carrying the admin (Write) API key, called
 *     with { method, url } for the index settings of checkCompositions
 * @param {string} applicationID - Algolia application ID
 * @param {string} searchApiKey - search API key the storefront sends
 * @param {string} indexPrefix - effective index prefix (already resolved against the
 *     site default)
 * @param {Object} compositionIDsByLocale - map of locale ID to composition ID
 * @param {Array<string>} currencyCodes - currencies the site sells in
 * @param {Object} compositionListing - listCompositions result
 * @returns {Object} { error: boolean, errorMessage: string, locales: Array<Object> }, with
 *     the checkCompositions results, updated with the run request outcome
 */
function validateCompositions(service, applicationID, searchApiKey, indexPrefix, compositionIDsByLocale, currencyCodes, compositionListing) {
    const algoliaSearchService = require('*/cartridge/scripts/services/algoliaSearchService');
    const locales = checkCompositions(service, applicationID, indexPrefix, compositionIDsByLocale, currencyCodes, compositionListing);

    locales.forEach(function (result) {
        if (result.status !== 'ok') {
            return;
        }
        const entryLabel = result.locale + ' (' + result.compositionID + ')';
        const compositionService = algoliaSearchService.getCompositionService(applicationID, searchApiKey, result.compositionID);
        if (!compositionService) {
            // getCompositionService returns null without a search API key
            result.status = 'unreachable';
            result.message = Resource.msg('algolia.composition.status.nosearchkey', 'algolia', null);
            return;
        }

        let runResponse;
        try {
            runResponse = compositionService.call({
                params: { query: '', hitsPerPage: 1, analytics: false, enableABTest: false },
            });
        } catch (err) {
            result.status = 'unreachable';
            result.message = (err && err.message) || String(err);
            logger.warn('validateCompositions: running ' + entryLabel + ' threw: ' + result.message);
            return;
        }

        if (runResponse && runResponse.ok) {
            logger.info('validateCompositions: ' + entryLabel + ' -> ok');
            return;
        }

        const runStatusCode = runResponse && runResponse.error;
        if (runStatusCode === 402 || runStatusCode === 403) {
            result.status = 'error';
            result.message = Resource.msgf(COMPOSITION_ERROR_MESSAGE_KEYS[runStatusCode], 'algolia', null, result.locale, result.compositionID);
        } else {
            result.status = 'unreachable';
            result.message = describeFailedCall(runResponse);
        }
        logger.warn('validateCompositions: running ' + entryLabel + ' -> ' + describeFailedCall(runResponse));
    });

    const blockingMessages = locales.filter(function (result) {
        return result.status === 'error';
    }).map(function (result) {
        return result.message;
    });

    return {
        error: blockingMessages.length > 0,
        errorMessage: blockingMessages.join(' '),
        locales: locales,
    };
}

module.exports = {
    validateAPIKey: validateAPIKey,
    validateUnretrievableAttributes: validateUnretrievableAttributes,
    listCompositions: listCompositions,
    checkCompositions: checkCompositions,
    validateCompositions: validateCompositions,
    MAX_LISTED_COMPOSITIONS: COMPOSITIONS_PER_PAGE * MAX_COMPOSITION_PAGES
};
