'use strict';

/* Script Modules */
var ISML = require('dw/template/ISML');
var URLUtils = require('dw/web/URLUtils');
var Logger = require('dw/system/Logger');
var Resource = require('dw/web/Resource');
const Transaction = require('dw/system/Transaction');

var algoliaData = require('*/cartridge/scripts/algolia/lib/algoliaData');
var algoliaIndexingService = require('*/cartridge/scripts/services/algoliaIndexingService');
const BMHelper = require('../scripts/helper/BMHelper');
var algoliaServiceHelper = require('*/cartridge/scripts/services/algoliaServiceHelper');
const compositionHelper = require('*/cartridge/scripts/algolia/lib/compositionHelper');
const { INDEXING_APIS, ANALYTICS_REGIONS, ACTIVE_DATA_OPTIONS } = require('*/cartridge/scripts/algolia/lib/algoliaConstants');

/**
 * @description Render default template
 * @returns {void} ISML.renderTemplate
 */
function start() {
    const pdictValues = getDashboardPdict();
    loadSavedCompositions(pdictValues);
    renderDashboard(pdictValues);
}

/**
 * @returns {Array<string>} the locales assigned to the site, one composition drop-down each
 */
function getSiteLocales() {
    return require('dw/system/Site').getCurrent().getAllowedLocales().toArray();
}

/**
 * @returns {Object} the saved composition ID per locale
 */
function getSavedCompositionIDs() {
    return compositionHelper.parseCompositionEntries(algoliaData.getSetOfArray('CompositionIDs')).compositionIDsByLocale;
}

/**
 * Lists the application's compositions for the drop-downs
 * @param {dw.svc.HTTPService|null} service - service carrying the admin (Write) API key
 * @param {string} applicationID - Algolia application ID
 * @returns {Object} { listing, compositions, message }: the listCompositions result (null
 *     without credentials), the listed compositions (null if they couldn't be listed),
 *     and a message explaining a missing or partial list
 */
function listCompositionsForDashboard(service, applicationID) {
    if (!service || !applicationID) {
        return { listing: null, compositions: null, message: Resource.msg('algolia.composition.status.nolist', 'algolia', null) };
    }

    const listing = algoliaServiceHelper.listCompositions(service, applicationID);
    if (listing.statusCode === 402) {
        return { listing: listing, compositions: null, message: Resource.msg('algolia.composition.status.notenabled', 'algolia', null) };
    }
    if (listing.errorDetail) {
        return { listing: listing, compositions: null, message: Resource.msgf('algolia.composition.status.listfailed', 'algolia', null, listing.errorDetail) };
    }

    const compositions = Object.keys(listing.compositionsByID).map(function (compositionID) {
        return listing.compositionsByID[compositionID];
    });

    const message = listing.complete ? '' : Resource.msgf('algolia.composition.status.listincomplete', 'algolia', null, algoliaServiceHelper.MAX_LISTED_COMPOSITIONS);
    return { listing: listing, compositions: compositions, message: message };
}

/**
 * Sets the composition drop-downs, the list message and the status lines of the dashboard
 * @param {Object} pdictValues - dashboard pdict
 * @param {Object} listed - listCompositionsForDashboard result
 * @param {string} indexPrefix - effective index prefix
 * @param {Object} compositionIDsByLocale - selected composition ID per locale
 * @param {Object|null} compositionCheck - { locales } for BMHelper.describeCompositionCheck
 */
function setCompositionState(pdictValues, listed, indexPrefix, compositionIDsByLocale, compositionCheck) {
    pdictValues.compositionChoices = compositionHelper.getCompositionChoices(getSiteLocales(), listed.compositions, indexPrefix, compositionIDsByLocale);
    pdictValues.compositionListMessage = listed.message;
    pdictValues.compositionsSelected = Object.keys(compositionIDsByLocale).length > 0;
    pdictValues.compositionCheck = BMHelper.describeCompositionCheck(compositionCheck);
}

/**
 * Lists the compositions for the drop-downs and checks the saved ones on every page load,
 * so that changes made in Merchandising Studio show up without saving again. Uses the
 * saved credentials and the short-timeout read service.
 * @param {Object} pdictValues - dashboard pdict
 */
function loadSavedCompositions(pdictValues) {
    const compositionIDsByLocale = getSavedCompositionIDs();
    const indexPrefix = algoliaData.getIndexPrefix();
    const applicationID = algoliaData.getPreference('ApplicationID');
    const readService = applicationID ? require('*/cartridge/scripts/services/algoliaSearchService').getReadService(applicationID, algoliaData.getPreference('AdminApiKey')) : null;

    try {
        const listed = listCompositionsForDashboard(readService, applicationID);
        let compositionCheck = null;
        if (listed.listing && Object.keys(compositionIDsByLocale).length > 0) {
            compositionCheck = {
                locales: algoliaServiceHelper.checkCompositions(
                    readService,
                    applicationID,
                    indexPrefix,
                    compositionIDsByLocale,
                    require('dw/system/Site').getCurrent().getAllowedCurrencies().toArray(),
                    listed.listing
                ),
            };
        }
        setCompositionState(pdictValues, listed, indexPrefix, compositionIDsByLocale, compositionCheck);
    } catch (error) {
        // the list and the check only inform, they never keep the dashboard from rendering
        Logger.error('loadSavedCompositions: ' + error);
        const failedListing = { listing: null, compositions: null, message: Resource.msgf('algolia.composition.status.listfailed', 'algolia', null, String(error)) };
        setCompositionState(pdictValues, failedListing, indexPrefix, compositionIDsByLocale, null);
    }
}

/**
 * @description Handle form for settings
 */
function handleSettings() {
    var params = request.httpParameterMap;
    var applicationID = params.ApplicationID.value;
    var adminApikey = params.AdminApiKey.value || '';
    var searchApikey = params.SearchApiKey.value || '';
    var indexPrefix = params.IndexPrefix.value || '';
    var algoliaAttributeSlicedRecordModel_GroupingAttribute = params.AttributeSlicedRecordModel_GroupingAttribute.value || '';
    var indexingAPI = params.IndexingAPI.value || INDEXING_APIS.SEARCH_API;
    var analyticsRegion = (params.AnalyticsRegion.value || '').trim().toLowerCase();

    var adminValidation;
    var unretrievableValidation;
    var pdictValues = getDashboardPdict();

    // Multi-value httpParameter (checkbox group sharing the name "ActiveData"): convert the
    // dw.util.Collection of submitted values to a plain JS array. Filter against the canonical option
    // list so unexpected values (e.g. tampered POSTs) are dropped silently.
    var selectedActiveData = [];
    if (params.ActiveData && params.ActiveData.stringValues) {
        let rawValues = params.ActiveData.stringValues.toArray();
        for (let i = 0; i < rawValues.length; i++) {
            let rawValue = rawValues[i];
            if (rawValue && ACTIVE_DATA_OPTIONS.indexOf(rawValue) !== -1) {
                selectedActiveData.push(rawValue);
            }
        }
    }
    pdictValues.activeDataSelected = selectedActiveData;

    try {
        var algoliaEnable = ('Enable' in params) && (params.Enable.submitted === true);
        var algoliaEnableContentSearch = ('EnableContentSearch' in params) && (params.EnableContentSearch.submitted === true);
        var algoliaEnableRecommend = ('EnableRecommend' in params) && (params.EnableRecommend.submitted === true);
        var algoliaEnablePricingLazyLoad = ('EnablePricingLazyLoad' in params) && (params.EnablePricingLazyLoad.submitted === true);
        var algoliaEnableRealTimeInventoryHook = ('EnableRealTimeInventoryHook' in params) && (params.EnableRealTimeInventoryHook.submitted === true);

        // If the user typed an empty prefix, the cartridge logic eventually
        // uses the default <hostname>__<siteID>
        var typedPrefix = indexPrefix.trim();
        var finalIndexPrefix = typedPrefix || algoliaData.getDefaultIndexPrefix();

        // 1) Validate indexing key
        var serviceAdmin = algoliaIndexingService.getService({
            jobID: 'API_KEY_VALIDATION_ADMIN',
            stepID: 'validatePermissions',
            applicationID: applicationID,
            adminApikey: adminApikey
        });

        adminValidation = algoliaServiceHelper.validateAPIKey(
            serviceAdmin,
            applicationID,
            adminApikey,
            finalIndexPrefix,
            indexingAPI
        );

        // validate AdminApiKey
        if (!empty(adminValidation.error)) {
            pdictValues.errors.adminErrorMessage = adminValidation.errorMessage;
        }

        if (!empty(adminValidation.warning)) {
            pdictValues.warnings.adminWarningMessage = adminValidation.warning;
        }

        // validate AnalyticsRegion (empty allowed so that it doesn't force a value for initial setup; non-empty must be eu or us)
        if (analyticsRegion && analyticsRegion !== ANALYTICS_REGIONS.EU && analyticsRegion !== ANALYTICS_REGIONS.US) {
            pdictValues.errors.analyticsRegionErrorMessage = Resource.msg('algolia.error.analyticsregion.invalid', 'algolia', null);
        }

        // validate InStockThreshold (empty means the default of 1)
        var inStockThreshold = BMHelper.parseInStockThreshold(params.InStockThreshold.value);
        if (inStockThreshold === null) {
            pdictValues.errors.inStockThresholdErrorMessage = Resource.msg('algolia.error.instockthreshold.invalid', 'algolia', null);
        }

        // CompositionID_<locale>: one drop-down per site locale, empty for no composition.
        // Each selected composition is then checked against Algolia, which needs a working
        // admin key.
        const compositionIDsByLocale = {};
        getSiteLocales().forEach(function (locale) {
            const selectedCompositionID = (params.get('CompositionID_' + locale).value || '').trim();
            if (selectedCompositionID) {
                compositionIDsByLocale[locale] = selectedCompositionID;
            }
        });

        // without a valid admin key the compositions aren't listed, and the Write API Key
        // row already shows why
        let listed = { listing: null, compositions: null, message: '' };
        let compositionCheck = null;
        if (!adminValidation.error) {
            listed = listCompositionsForDashboard(serviceAdmin, applicationID);
            if (Object.keys(compositionIDsByLocale).length > 0) {
                // the index settings only feed the Sort-By option check, which never blocks
                // saving, so they're read with the short timeout of the page load instead
                // of the indexing service's
                const compositionValidation = algoliaServiceHelper.validateCompositions(
                    require('*/cartridge/scripts/services/algoliaSearchService').getReadService(applicationID, adminApikey),
                    applicationID,
                    searchApikey,
                    finalIndexPrefix,
                    compositionIDsByLocale,
                    require('dw/system/Site').getCurrent().getAllowedCurrencies().toArray(),
                    listed.listing
                );
                if (compositionValidation.error) {
                    pdictValues.errors.compositionErrorMessage = compositionValidation.errorMessage;
                }
                compositionCheck = { locales: compositionValidation.locales };
            }
        }
        // the drop-downs, the status lines and the dialog follow the submitted selection,
        // even when an error blocks saving
        setCompositionState(pdictValues, listed, finalIndexPrefix, compositionIDsByLocale, compositionCheck);

        // Verify that the active data fields the user is about to save are also marked unretrievable
        // on every product index the cartridge writes to. Copy-only warning, soft-fails on missing
        // indices and on auth/network errors. Skipped entirely when the admin key validation already
        // failed (no point hammering Algolia with a key we know to be bad).
        if (selectedActiveData.length > 0 && !adminValidation.error) {
            // Resolve effective locales the cartridge will index: form value first, falling back to
            // Algolia_LocalesForIndexing's saved value, falling back to the site's allowed locales.
            let formLocales = algoliaData.csvStringToArray(params.LocalesForIndexing.value);
            let localesToCheck = formLocales;
            if (!localesToCheck || localesToCheck.length === 0) {
                localesToCheck = algoliaData.getSetOfArray('LocalesForIndexing');
            }
            if (!localesToCheck || localesToCheck.length === 0) {
                let allowed = require('dw/system/Site').getCurrent().getAllowedLocales();
                localesToCheck = [];
                for (let li = 0; li < allowed.size(); li++) {
                    localesToCheck.push(allowed.get(li));
                }
            }

            unretrievableValidation = algoliaServiceHelper.validateUnretrievableAttributes(
                serviceAdmin,
                applicationID,
                finalIndexPrefix,
                localesToCheck,
                selectedActiveData
            );

            if (!empty(unretrievableValidation.warning)) {
                pdictValues.warnings.activeDataWarning = unretrievableValidation.warning;
            }
            if (!empty(unretrievableValidation.notFoundNotice)) {
                pdictValues.warnings.activeDataNotFoundNotice = unretrievableValidation.notFoundNotice;
            }
            if (!empty(unretrievableValidation.unreachableNotice)) {
                pdictValues.warnings.activeDataUnreachableNotice = unretrievableValidation.unreachableNotice;
            }
        }

        // decide once whether any validator produced an error -- warnings never block saving
        let hasError = Object.keys(pdictValues.errors).some(function (errorKey) {
            return !empty(pdictValues.errors[errorKey]);
        });
        if (hasError) {
            return renderDashboard(pdictValues);
        }

        // If we get here, the check is fine or not applicable. Save settings:
        // one transaction, so that a failing write saves none of them instead of only part
        Transaction.wrap(function () {
            algoliaData.setPreference('Enable', algoliaEnable);
            algoliaData.setPreference('ApplicationID', applicationID);
            algoliaData.setSetOfStrings('AdditionalAttributes', params.AdditionalAttributes.value);
            algoliaData.setSetOfStringFromArray('ActiveData', selectedActiveData);
            algoliaData.setPreference('InStockThreshold', inStockThreshold);
            algoliaData.setPreference('SearchApiKey', searchApikey);
            algoliaData.setPreference('AdminApiKey', adminApikey);
            algoliaData.setPreference('IndexPrefix', indexPrefix);
            algoliaData.setPreference('RecordModel', params.RecordModel.value);
            algoliaData.setPreference('AttributeSlicedRecordModel_GroupingAttribute', algoliaAttributeSlicedRecordModel_GroupingAttribute);
            algoliaData.setPreference('IndexingAPI', indexingAPI);
            algoliaData.setPreference('AnalyticsRegion', analyticsRegion);
            algoliaData.setSetOfStrings('LocalesForIndexing', params.LocalesForIndexing.value);
            algoliaData.setSetOfStringFromArray('CompositionIDs', Object.keys(compositionIDsByLocale).map(function (locale) {
                return locale + ':' + compositionIDsByLocale[locale];
            }));
            algoliaData.setPreference('EnableInsights', params.EnableInsights.submitted);
            algoliaData.setPreference('EnableSSR', params.EnableSSR.submitted);
            algoliaData.setPreference('EnableContentSearch', algoliaEnableContentSearch);
            algoliaData.setPreference('EnableRecommend', algoliaEnableRecommend);
            algoliaData.setPreference('EnablePricingLazyLoad', algoliaEnablePricingLazyLoad);
            algoliaData.setPreference('IndexOutOfStock', params.IndexOutOfStock.submitted);
            algoliaData.setPreference('EnableRealTimeInventoryHook', algoliaEnableRealTimeInventoryHook);
        });
    } catch (error) {
        Logger.error(error);
        pdictValues.errors.errorMessage = error.message;
        return renderDashboard(pdictValues);
    }

    renderDashboard(pdictValues);
}

/**
 * @description Render dashboard ISML (refreshes latestReports so data is current at render time).
 * @param {Object} pdictValues pdict to be passed to the template
 * @returns {void}
 */
function renderDashboard(pdictValues) {
    pdictValues.latestReports = BMHelper.getLatestCOReportsByJob();
    ISML.renderTemplate('algoliabm/dashboard/index', pdictValues);
}

/**
 * @description Fresh dashboard pdict per call (empty errors); set pdictValues.errors.* when needed.
 * latestReports is assigned in renderDashboard immediately before the template runs since it shouldn't be cached.
 * @returns {Object} pdict for index.isml
 */
function getDashboardPdict() {
    const savedCompositionIDs = getSavedCompositionIDs();
    return {
        setttingsUpdateUrl: URLUtils.https('AlgoliaBM-HandleSettings'),
        algoliaData: algoliaData,
        activeDataOptions: ACTIVE_DATA_OPTIONS,
        activeDataSelected: algoliaData.getSetOfArray('ActiveData'),
        // the saved selection without the listed compositions, replaced by start() on page
        // load and by handleSettings after the validation
        compositionChoices: compositionHelper.getCompositionChoices(getSiteLocales(), null, algoliaData.getIndexPrefix(), savedCompositionIDs),
        compositionListMessage: '',
        compositionsSelected: Object.keys(savedCompositionIDs).length > 0,
        compositionCheck: BMHelper.describeCompositionCheck(null),
        errors: {
            adminErrorMessage: '',
            analyticsRegionErrorMessage: '',
            inStockThresholdErrorMessage: '',
            compositionErrorMessage: '',
            errorMessage: ''
        },
        warnings: {
            adminWarningMessage: '',
            activeDataWarning: '',
            activeDataNotFoundNotice: '',
            activeDataUnreachableNotice: '',
        },
    };
}

exports.Start = start;
exports.Start.public = true;
exports.HandleSettings = handleSettings;
exports.HandleSettings.public = true;
