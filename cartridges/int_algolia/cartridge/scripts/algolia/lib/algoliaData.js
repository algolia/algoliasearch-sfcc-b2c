'use strict';

var Site = require('dw/system/Site');
var Transaction = require('dw/system/Transaction');
var System = require('dw/system/System');
var URLUtils = require('dw/web/URLUtils');
var Resource = require('dw/web/Resource');
const compositionHelper = require('*/cartridge/scripts/algolia/lib/compositionHelper');

const version = require('*/algoliaconfig').version;

var currentSite = getCurrentSite();

// exported properties
const CATEGORIES_SEPARATOR = ' > ';
const clientSideData = {
    "version": version,
    "enable": getPreference('Enable'),
    "enableInsights": getPreference('EnableInsights'),
    "applicationID": getPreference('ApplicationID'),
    "searchApiKey": getPreference('SearchApiKey'),
    "enableContentSearch": getPreference('EnableContentSearch'),
    "enableRecommend": getPreference('EnableRecommend'),
    "EnablePricingLazyLoad": getPreference('EnablePricingLazyLoad'),
    "locale": request.getLocale(),
    "currencyCode": request.getSession().getCurrency().getCurrencyCode(),
    "currencySymbol": request.getSession().getCurrency().getSymbol(),
    "productsIndex": calculateIndexName('products'),
    "categoriesIndex": calculateIndexName('categories'),
    "contentsIndex": calculateIndexName('contents'),
    "recordModel": getPreference('RecordModel'),
    "compositionID": getCompositionID(),
    "priceEndpoint": URLUtils.url('Algolia-Price').toString(),
    "quickViewUrlBase": URLUtils.url('Product-ShowQuickView').toString(),
    "strings": {
        "placeholder": Resource.msg('label.header.searchwatermark', 'common', ''),
        "moreResults": Resource.msg('button.more', 'algolia', null),
        "noResults": Resource.msg('search.noResults','algolia',null),
        "result": Resource.msg('search.result','algolia',null),
        "results": Resource.msg('search.results','algolia',null),
        "bestMatches": Resource.msg('search.bestMatches','algolia',null),
        "priceAsc": Resource.msg('search.priceAsc','algolia',null),
        "priceDesc": Resource.msg('search.priceDesc','algolia',null),
        "reset": Resource.msg('link.reset', 'algolia', null),
        "brandPanelTitle": Resource.msg('search.brand','algolia',null),
        "sizePanelTitle": Resource.msg('link.size_chart','algolia',null),
        "colorPanelTitle": Resource.msg('label.tile.swatch.colors','algolia',null),
        "pricePanelTitle": Resource.msg('search.price','algolia',null),
        "categoryPanelTitle": Resource.msg('search.category','algolia',null),
        "collectionsPanelTitle": Resource.msg('search.collections','algolia',null),
        "products": Resource.msg('search.suggest.products','algolia',null),
        "categories": Resource.msg('search.suggest.categories','algolia',null),
        "content": Resource.msg('search.suggest.content','algolia',null),
        "trending": Resource.msg('recommendation.suggest.trending','algolia',null),
        "relatedContent": Resource.msg('recommendation.related.content','algolia',null),
        "relatedProducts": Resource.msg('recommendation.related.products','algolia',null),
        "articles": Resource.msg('tab.nav.search.artclesresults', 'search', null),
        "priceFilter": {
            "separator": Resource.msg('search.pricefilter.separator','algolia',null),
            "submit": Resource.msg('search.pricefilter.submit','algolia',null),
        },
        "newArrivals": Resource.msg('panel.newarrivals','algolia',null),
        "from": Resource.msg('label.from','algolia',null),
        "storePanelTitle": Resource.msg('storePanelTitle','algolia',null),
        "showMore": Resource.msg('showMore','algolia',null),
        "showLess": Resource.msg('showLess','algolia',null),
    },
    "noImages": {
        "large": URLUtils.staticURL('/images/noimagelarge.png').toString(),
        "medium": URLUtils.staticURL('/images/noimagemedium.png').toString(),
        "small": URLUtils.staticURL('/images/noimagesmall.png').toString()
    }
};

//  Script for getting Algolia preferences
//
//                      ID                        ║                      description                         ║ SFCC preference data type
//   ═════════════════════════════════════════════╬══════════════════════════════════════════════════════════╬════════════════════
//   ApplicationID                                ║ Identifies the application for this site                 ║ string
//   SearchApiKey                                 ║ Authorization key for Algolia                            ║ string
//   AdminApiKey                                  ║ Authorization Admin key for Algolia                      ║ string
//   InStockThreshold                             ║ Stock Threshold                                          ║ double
//   IndexOutOfStock                              ║ Whether out-of-stock products should be indexed          ║ boolean
//   EnableRealTimeInventoryHook                  ║ Sends inventory updates to Algolia after each order      ║ boolean
//   AdditionalAttributes                         ║ Any additional Product attributes                        ║ set-of-string
//   IndexPrefix                                  ║ Optional prefix for the index name                       ║ string
//   RecordModel                                  ║ Shape of the records generated by the cartridge          ║ enum-of-string
//   AttributeSlicedRecordModel_GroupingAttribute ║ Grouping attribute for the Attribute-sliced record model ║ string
//   IndexingAPI                                  ║ The indexing API to use (Search or Ingestion)            ║ string
//   AnalyticsRegion                              ║ Required for Ingestion, can be "us" or "eu"              ║ string
//   LocalesForIndexing                           ║ Locales to index                                         ║ set-of-string
//   Enable                                       ║ Enable/disable all Algolia                               ║ boolean
//   EnableInsights                               ║ Enables insights events on the Storefront                ║ boolean
//   EnableSSR                                    ║ Enables server-side rendering of CLP results on SFRA     ║ boolean
//   EnableContentSearch                          ║ Enable/disable Algolia Content Search                    ║ boolean
//   EnableRecommend                              ║ Enable/disable Algolia Recommends                        ║ boolean
//   EnablePricingLazyLoad                        ║ If enabled, prices are fetched on search result display  ║ boolean
//   CompositionIDs                               ║ Composition per locale for SFRA listing pages            ║ set-of-string
//  ══════════════════════════════════════════════╩══════════════════════════════════════════════════════════╩════════════════════
//
//  Example:
//    var algoliaData = require('*/cartridge/scripts/algolia/lib/algoliaData');
//    algoliaData.getPreference('Enable');
//    algoliaData.setPreference('Enable', true);
//
// ═════════════════════════════════════════════════════════════════════════════════════════════════════════


/**
 * @description Getting preference for Algolia
 * @param {string} id name of preference
 * @returns {*} value of preference
 */
function getPreference(id) {
    let value = currentSite.getCustomPreferenceValue('Algolia_' + id);
    if (value === null) {
        return '';
    } else if (typeof value === 'object' && 'getValue' in value) {
        // For e.g. enum-of-string (https://salesforcecommercecloud.github.io/b2c-dev-doc/docs/current/scriptapi/html/index.html?target=class_dw_object_CustomAttributes.html)
        return value.getValue();
    }
    return value;
}

/**
 * @description Set preference for Algolia
 * @param {string} id name of preference
 * @param {string} value value to save
 * @returns {void}
 */
function setPreference(id, value) {
    Transaction.wrap(function () {
        currentSite.setCustomPreferenceValue('Algolia_' + id, value);
    });
}

/**
 * @description Getting preference (as an array) for Algolia
 * @param {string} id name of preference
 * @returns {array} value of preference
 */
function getSetOfArray(id) {
    let values = currentSite.getCustomPreferenceValue('Algolia_' + id);
    return values && values.length ? values.map(function (element) { return element; }) : [];
}

/**
 * @description Getting preference (as set of strings) for Algolia
 * @param {string} id name of preference
 * @returns {string} value of preference
 */
function getSetOfStrings(id) {
    let values = currentSite.getCustomPreferenceValue('Algolia_' + id);
    return values && values.length ? values.join(', ') : '';
}

/**
 * Returns the composition ID configured for a locale in Algolia_CompositionIDs.
 * An empty string means the locale queries the products index.
 * @param {string} [locale] - locale ID, defaults to the request locale
 * @returns {string} composition ID, or an empty string if the locale has no entry
 */
function getCompositionID(locale) {
    const parsedEntries = compositionHelper.parseCompositionEntries(getSetOfArray('CompositionIDs'));
    return parsedEntries.compositionIDsByLocale[locale || request.getLocale()] || '';
}

/**
 * @description Set preference (as set of strings) for Algolia
 * @param {string} id name of preference
 * @param {string} value value to save
 * @returns {void}
 */
function setSetOfStrings(id, value) {
    Transaction.wrap(function () {
        // commas and any whitespace (including line breaks from textareas) separate values
        var toSave = (value || '').split(/[\s,]+/).filter(function (item) {
            return item !== '';
        });
        currentSite.setCustomPreferenceValue('Algolia_' + id, toSave);
    });
}

/**
 * @description Set a set-of-string Algolia preference directly from an array, without going through a CSV string.
 * Used by BM form handlers that already have an array (e.g. from a multi-value httpParameter or a checkbox group sharing a name),
 * and that want an empty selection to be saved as an empty array instead of [''].
 * @param {string} id name of preference (without the "Algolia_" prefix)
 * @param {Array<string>} values values to save; falsy or non-array inputs are saved as an empty array
 */
function setSetOfStringFromArray(id, values) {
    Transaction.wrap(function () {
        var toSave = Array.isArray(values) ? values : [];
        currentSite.setCustomPreferenceValue('Algolia_' + id, toSave);
    });
}

/**
 * Get instance hostname replacing dots with dashes and skipping
 * the general parts from the sandbox hostnames.
 * @returns {string} hostname
 */
function getInstanceHostName() {
    var instanceHostname = System.getInstanceHostname();

    // remove the sandbox host
    if (System.instanceType === System.DEVELOPMENT_SYSTEM) {
        instanceHostname = instanceHostname.replace('.commercecloud.salesforce.com', '');
        instanceHostname = instanceHostname.replace('.demandware.net', '');
    }
    // replace dots
    return instanceHostname.replace(/[\.|-]/g, '_'); /* eslint-disable-line */
}

/**
 * Create index prefix for search results request
 * If custom site preference Algolia_IndexPrefix is set in BM,
 * its value will be used as a prefix instead of the first part of the hostname and the siteID
 * @returns {string} index prefix
 */
function getIndexPrefix() {
    var indexPrefix = getPreference('IndexPrefix');

    if (!empty(indexPrefix)) {
        return indexPrefix.trim();
    } else {
        return getDefaultIndexPrefix();
    }
}

/**
 * Get default index prefix
 * @returns {string} default index prefix
 */
function getDefaultIndexPrefix() {
    return getInstanceHostName() + '__' + currentSite.getID();
}

/**
 * Create index name for search results request
 * If custom site preference Algolia_IndexPrefix is set in BM,
 * its value will be used as a prefix instead of the first part of the hostname and the siteID
 * @param {string} type type of indices: products | categories
 * @param {string} locale optional: requested locale
 * @param {string} prefix optional: index prefix
 * @returns {string} index name
 */
function calculateIndexName(type, locale) {
    return getIndexPrefix() + '__' + type + '__' + (locale || request.getLocale());
}

/**
 * @description Get current site depending on request parameter
 * @returns {dw.system.Site} current site
 */
function getCurrentSite() {
    if (request.httpParameterMap && request.httpParameterMap.isParameterSubmitted('siteID')) {
        var result = null;
        var siteIterator = Site.getAllSites().iterator();

        while (siteIterator.hasNext()) {
            var site = siteIterator.next();
            if (site.ID === request.httpParameterMap.siteID.stringValue) {
                result = site;
                break;
            }
        }

        return result;
    }

    return Site.getCurrent();
}

/**
 * Splits a string by a separator into an array of substrings and trims the values
 * @param {string} string input string
 * @param {string} [separator] separator to split by
 * @returns {Array} array of strings the original string is separated into
 */
function csvStringToArray(string, separator) {
    if (typeof string !== 'string' || empty(string)) {
        return [];
    } else {
        return string.split(separator ? separator : ',').map(function(item) {
            return item.trim();
        });
    }
}

/**
 * Retrieves all site preferences with the "Algolia_" prefix.
 * Note that AdminApiKey is filtered out and should not be re-added for privacy reasons.
 * Can be used for logging and debugging purposes.
 * @returns {Object} an object with key-value pairs (sitePrefName: sitePrefValue), can be stringified
 */
function getAlgoliaSitePreferences() {
    let algoliaSitePreferences = {};
    let algoliaSitePrefPrefix = 'Algolia_';
    let allSitePreferences = Object.keys(Site.getCurrent().getPreferences().getCustom());

    // filtering for Algolia site preferences only, leaving out `AdminApiKey`
    let algoliaPreferenceKeys = allSitePreferences.filter(function(sitePref) {
        return ((sitePref.indexOf(algoliaSitePrefPrefix) === 0) && sitePref.indexOf('Algolia_AdminApiKey') !== 0);
    });

    for (let i = 0; i < algoliaPreferenceKeys.length; i++) {
        let sitePrefKeyWithPrefix = algoliaPreferenceKeys[i];
        let sitePrefKey = sitePrefKeyWithPrefix.substring(algoliaSitePrefPrefix.length); // site preference key without the "Algolia_" prefix

        let sitePrefValue = getPreference(sitePrefKey);
        if (typeof sitePrefValue === 'object') {
            // some preferences are returned as SFCC data types that can't be stringified, returning them as an array instead
            algoliaSitePreferences[sitePrefKey] = getSetOfArray(sitePrefKey);
        } else {
            algoliaSitePreferences[sitePrefKey] = sitePrefValue;
        }
    }

    return algoliaSitePreferences;
}

module.exports = {
    getPreference: getPreference,
    setPreference: setPreference,
    getSetOfArray: getSetOfArray,
    getSetOfStrings: getSetOfStrings,
    setSetOfStrings: setSetOfStrings,
    setSetOfStringFromArray: setSetOfStringFromArray,
    getInstanceHostName: getInstanceHostName,
    getIndexPrefix: getIndexPrefix,
    calculateIndexName: calculateIndexName,
    getCompositionID: getCompositionID,
    getCurrentSite: getCurrentSite,
    csvStringToArray: csvStringToArray,
    CATEGORIES_SEPARATOR: CATEGORIES_SEPARATOR,
    clientSideData: clientSideData,
    getDefaultIndexPrefix: getDefaultIndexPrefix,
    getAlgoliaSitePreferences: getAlgoliaSitePreferences,
};
