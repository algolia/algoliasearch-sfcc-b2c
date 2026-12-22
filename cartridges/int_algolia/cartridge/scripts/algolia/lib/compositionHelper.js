'use strict';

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

module.exports = {
    parseCompositionEntries: parseCompositionEntries,
};
