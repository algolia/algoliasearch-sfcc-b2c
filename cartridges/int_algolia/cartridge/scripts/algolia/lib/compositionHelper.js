'use strict';

// The tags InstantSearch replaces with <mark> before it escapes the rest of a highlight
const INSTANTSEARCH_HIGHLIGHT_PRE_TAG = '__ais-highlight__';
const INSTANTSEARCH_HIGHLIGHT_POST_TAG = '__/ais-highlight__';

/**
 * Parses the entries of the Algolia_CompositionIDs preference. Each entry has the form
 * "locale:compositionID". The entry is split at the first colon, because SFCC locale IDs
 * never contain one, and the rest of the entry is kept as the composition ID.
 * Entries without a locale, without a composition ID, or repeating a locale are returned
 * in invalidEntries and left out of the map.
 * @param {Array<string>} entries - raw preference values
 * @returns {{compositionIDsByLocale: Object, invalidEntries: Array<string>}} map of locale
 *     ID to composition ID, and the entries that could not be used
 */
function parseCompositionEntries(entries) {
    const compositionIDsByLocale = {};
    const invalidEntries = [];

    (entries || []).forEach(function (entry) {
        const trimmedEntry = (entry || '').trim();
        if (!trimmedEntry) {
            return;
        }

        const separatorPosition = trimmedEntry.indexOf(':');
        const locale = separatorPosition > 0 ? trimmedEntry.substring(0, separatorPosition).trim() : '';
        const compositionID = separatorPosition > 0 ? trimmedEntry.substring(separatorPosition + 1).trim() : '';

        if (!locale || !compositionID || Object.prototype.hasOwnProperty.call(compositionIDsByLocale, locale)) {
            invalidEntries.push(trimmedEntry);
            return;
        }

        compositionIDsByLocale[locale] = compositionID;
    });

    return {
        compositionIDsByLocale: compositionIDsByLocale,
        invalidEntries: invalidEntries,
    };
}

/**
 * Returns the index that a composition's organic results come from. Compositions whose
 * main source is a Recommend model or an external provider have no main index.
 * @param {Object} composition - composition object returned by the Composition API
 * @returns {string} main index name, or an empty string if the main source isn't a search
 */
function getMainIndexName(composition) {
    const injection = composition && composition.behavior && composition.behavior.injection;
    const mainSource = injection && injection.main && injection.main.source;
    return (mainSource && mainSource.search && mainSource.search.index) || '';
}

/**
 * Whether a composition highlights with the tags InstantSearch expects. The run endpoint
 * rejects highlight tags at runtime, so they have to be set on the composition's main
 * source, as Merchandising Studio does when it creates a composition. With the API's
 * default <em> tags, product names would show the escaped markup.
 * @param {Object} composition - composition object returned by the Composition API
 * @returns {boolean} true if the main source sets both InstantSearch highlight tags
 */
function hasInstantSearchHighlightTags(composition) {
    const injection = composition && composition.behavior && composition.behavior.injection;
    const mainSearch = injection && injection.main && injection.main.source && injection.main.source.search;
    const params = (mainSearch && mainSearch.params) || {};
    return params.highlightPreTag === INSTANTSEARCH_HIGHLIGHT_PRE_TAG && params.highlightPostTag === INSTANTSEARCH_HIGHLIGHT_POST_TAG;
}

/**
 * Builds the composition drop-down of each locale for the Business Manager module. A
 * locale's options are the single-feed compositions whose main index is the locale's
 * product index, sorted by name. When several options share a name, their labels get the
 * composition ID appended.
 * @param {Array<string>} locales - locales that get a drop-down
 * @param {Array<Object>|null} compositions - compositions returned by the Composition API,
 *     or null if they couldn't be listed
 * @param {string} indexPrefix - effective index prefix
 * @param {Object} compositionIDsByLocale - selected composition ID per locale
 * @returns {Array<Object>} one { locale, selectedID, options, selectedUnlisted, listed }
 *     per locale. options holds { id, label, selected } objects, selectedUnlisted is true
 *     when the selected ID isn't among the options, and listed is false when the
 *     compositions couldn't be listed
 */
function getCompositionChoices(locales, compositions, indexPrefix, compositionIDsByLocale) {
    const selectedIDs = compositionIDsByLocale || {};

    return (locales || []).map(function (locale) {
        const indexName = indexPrefix + '__products__' + locale;
        const matchingCompositions = (compositions || []).filter(function (composition) {
            return getMainIndexName(composition) === indexName;
        }).map(function (composition) {
            return { id: composition.objectID, name: composition.name || composition.objectID };
        }).sort(function (first, second) {
            const firstName = first.name.toLowerCase();
            const secondName = second.name.toLowerCase();
            if (firstName !== secondName) {
                return firstName < secondName ? -1 : 1;
            }
            return first.id < second.id ? -1 : (first.id > second.id ? 1 : 0);
        });

        // prefixed keys, so that names such as "constructor" or "__proto__" don't
        // resolve to Object.prototype members
        const nameKey = function (name) {
            return 'name:' + name;
        };
        const nameCounts = {};
        matchingCompositions.forEach(function (composition) {
            nameCounts[nameKey(composition.name)] = (nameCounts[nameKey(composition.name)] || 0) + 1;
        });

        const selectedID = selectedIDs[locale] || '';
        const options = matchingCompositions.map(function (composition) {
            return {
                id: composition.id,
                label: nameCounts[nameKey(composition.name)] > 1 ? composition.name + ' (' + composition.id + ')' : composition.name,
                selected: composition.id === selectedID,
            };
        });

        return {
            locale: locale,
            selectedID: selectedID,
            options: options,
            selectedUnlisted: !!selectedID && !options.some(function (option) {
                return option.selected;
            }),
            listed: compositions !== null && compositions !== undefined,
        };
    });
}

module.exports = {
    parseCompositionEntries: parseCompositionEntries,
    getCompositionChoices: getCompositionChoices,
    getMainIndexName: getMainIndexName,
    hasInstantSearchHighlightTags: hasInstantSearchHighlightTags,
};
