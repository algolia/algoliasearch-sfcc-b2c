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
 * Returns the names of an index's replicas from its settings. Virtual replicas are listed
 * as "virtual(<name>)" in the replicas setting.
 * @param {Object} indexSettings - index settings returned by the Search API
 * @returns {Array<string>} replica names
 */
function getReplicaNames(indexSettings) {
    return ((indexSettings && indexSettings.replicas) || []).map(function (replica) {
        const virtualReplica = /^virtual\((.*)\)$/.exec(replica);
        return virtualReplica ? virtualReplica[1] : replica;
    });
}

/**
 * Returns the price sorting labels a composition needs: those of the currencies the site
 * sells in whose replica exists on the main index. A label is the replica name without the
 * "<mainIndexName>__" prefix, so the label for "<mainIndexName>__price_USD_asc" is
 * "price_USD_asc". A currency without replicas has no price sort without a composition
 * either.
 * @param {Array<string>} currencyCodes - currencies the site sells in
 * @param {string} mainIndexName - the composition's main index
 * @param {Array<string>} replicaNames - replicas of the main index
 * @returns {Array<string>} required labels, for example ["price_USD_asc", "price_USD_desc"]
 */
function getRequiredSortingLabels(currencyCodes, mainIndexName, replicaNames) {
    const labels = [];
    (currencyCodes || []).forEach(function (currencyCode) {
        ['asc', 'desc'].forEach(function (direction) {
            const label = 'price_' + currencyCode + '_' + direction;
            if ((replicaNames || []).indexOf(mainIndexName + '__' + label) > -1) {
                labels.push(label);
            }
        });
    });
    return labels;
}

/**
 * Checks a composition's sortingStrategy against the naming the storefront relies on: each
 * label is the replica name without the "<mainIndexName>__" prefix, and every required
 * label exists.
 * @param {Object} sortingStrategy - map of label to replica name, as stored on the
 *     composition
 * @param {string} mainIndexName - the composition's main index
 * @param {Array<string>} requiredLabels - labels the storefront sends, from
 *     getRequiredSortingLabels
 * @param {Array<string>} replicaNames - replicas of the main index, from getReplicaNames
 * @returns {Array<Object>} one entry per Sort-By option and per missing label, with
 *     replicaSuffix (the replica name without the "<mainIndexName>__" prefix, or the whole
 *     name for a replica of another index) and status "ok", "replica" (a required label
 *     whose source replica isn't "<mainIndexName>__<label>"), "noreplica" (the source
 *     replica is named after the main index, but the main index has no such replica),
 *     "rename" (expectedLabel holds the label to use), "unused" (the storefront doesn't
 *     send the label) or "missing"
 */
function checkSortingStrategy(sortingStrategy, mainIndexName, requiredLabels, replicaNames) {
    const replicaPrefix = mainIndexName + '__';
    const labels = Object.keys(sortingStrategy || {});
    const renameTargets = [];
    const getReplicaSuffix = function (replicaName) {
        return replicaName.indexOf(replicaPrefix) === 0 ? replicaName.substring(replicaPrefix.length) : replicaName;
    };
    const sortOptions = labels.map(function (label) {
        const replicaName = String(sortingStrategy[label]);
        const sortOption = { label: label, replicaName: replicaName, replicaSuffix: getReplicaSuffix(replicaName) };
        const isMainIndexReplica = replicaName.indexOf(replicaPrefix) === 0;
        if ((requiredLabels || []).indexOf(label) > -1) {
            // the storefront sends this label, so the option has to keep it
            sortOption.status = replicaName === replicaPrefix + label ? 'ok' : 'replica';
        } else if (isMainIndexReplica && (replicaNames || []).indexOf(replicaName) === -1) {
            sortOption.status = 'noreplica';
        } else if (replicaName === replicaPrefix + label) {
            sortOption.status = 'ok';
        } else if (isMainIndexReplica && labels.indexOf(sortOption.replicaSuffix) === -1 && renameTargets.indexOf(sortOption.replicaSuffix) === -1) {
            // Sort-By option names are unique, so only the first option pointing to the
            // replica is asked to take its name
            sortOption.status = 'rename';
            sortOption.expectedLabel = sortOption.replicaSuffix;
            renameTargets.push(sortOption.replicaSuffix);
        } else {
            // a replica of another index, or one whose label another option already uses
            sortOption.status = 'unused';
        }
        return sortOption;
    });

    // a label that only needs a rename is reported once, as a rename
    const coveredLabels = sortOptions.map(function (sortOption) {
        return sortOption.status === 'rename' ? sortOption.expectedLabel : sortOption.label;
    });
    (requiredLabels || []).forEach(function (label) {
        if (coveredLabels.indexOf(label) === -1) {
            sortOptions.push({ label: label, replicaName: replicaPrefix + label, replicaSuffix: label, status: 'missing' });
        }
    });

    return sortOptions;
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
    getReplicaNames: getReplicaNames,
    getRequiredSortingLabels: getRequiredSortingLabels,
    checkSortingStrategy: checkSortingStrategy,
};
