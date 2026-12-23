const compositionHelper = require('../../../../../../cartridges/int_algolia/cartridge/scripts/algolia/lib/compositionHelper');

describe('compositionHelper.getCompositionChoices', () => {
    const singleFeed = (objectID, name, indexName) => ({
        objectID,
        name,
        behavior: { injection: { main: { source: { search: { index: indexName } } } } },
    });
    const compositions = [
        singleFeed('compB', 'Winter campaign', 'prefix__products__en_US'),
        singleFeed('compA', 'Default listing', 'prefix__products__en_US'),
        singleFeed('compFR', 'Default listing', 'prefix__products__fr_FR'),
        singleFeed('compOther', 'Other site', 'otherPrefix__products__en_US'),
        { objectID: 'compMulti', name: 'Federated', behavior: { multifeed: { feeds: {} } } },
    ];

    it('offers the single-feed compositions that target each locale\'s index, sorted by name', () => {
        const choices = compositionHelper.getCompositionChoices(['en_US', 'fr_FR'], compositions, 'prefix', { en_US: 'compB' });

        expect(choices).toEqual([
            {
                locale: 'en_US',
                selectedID: 'compB',
                options: [
                    { id: 'compA', label: 'Default listing', selected: false },
                    { id: 'compB', label: 'Winter campaign', selected: true },
                ],
                selectedUnlisted: false,
                listed: true,
            },
            {
                locale: 'fr_FR',
                selectedID: '',
                options: [{ id: 'compFR', label: 'Default listing', selected: false }],
                selectedUnlisted: false,
                listed: true,
            },
        ]);
    });

    it('adds the ID to the label of compositions that share a name', () => {
        const sameName = [
            singleFeed('comp2', 'Listing', 'prefix__products__en_US'),
            singleFeed('comp1', 'Listing', 'prefix__products__en_US'),
        ];

        const choices = compositionHelper.getCompositionChoices(['en_US'], sameName, 'prefix', {});

        expect(choices[0].options.map((option) => option.label)).toEqual(['Listing (comp1)', 'Listing (comp2)']);
    });

    it('adds the ID to shared names that Object.prototype also has', () => {
        const prototypeNames = [
            singleFeed('comp1', '__proto__', 'prefix__products__en_US'),
            singleFeed('comp2', '__proto__', 'prefix__products__en_US'),
            singleFeed('comp3', 'constructor', 'prefix__products__en_US'),
            singleFeed('comp4', 'constructor', 'prefix__products__en_US'),
            singleFeed('comp5', 'toString', 'prefix__products__en_US'),
            singleFeed('comp6', 'toString', 'prefix__products__en_US'),
        ];

        const choices = compositionHelper.getCompositionChoices(['en_US'], prototypeNames, 'prefix', {});

        expect(choices[0].options.map((option) => option.label)).toEqual([
            '__proto__ (comp1)', '__proto__ (comp2)', 'constructor (comp3)', 'constructor (comp4)', 'toString (comp5)', 'toString (comp6)',
        ]);
    });

    it('labels a composition without a name with its ID', () => {
        const choices = compositionHelper.getCompositionChoices(['en_US'], [singleFeed('comp1', '', 'prefix__products__en_US')], 'prefix', {});

        expect(choices[0].options[0].label).toBe('comp1');
    });

    it('flags a selected ID that isn\'t among the options', () => {
        const choices = compositionHelper.getCompositionChoices(['en_US'], compositions, 'prefix', { en_US: 'compOther' });

        expect(choices[0]).toMatchObject({ selectedID: 'compOther', selectedUnlisted: true, listed: true });
        expect(choices[0].options.every((option) => !option.selected)).toBe(true);
    });

    it('keeps the selection without options when the compositions couldn\'t be listed', () => {
        const choices = compositionHelper.getCompositionChoices(['en_US', 'fr_FR'], null, 'prefix', { en_US: 'compB' });

        expect(choices).toEqual([
            { locale: 'en_US', selectedID: 'compB', options: [], selectedUnlisted: true, listed: false },
            { locale: 'fr_FR', selectedID: '', options: [], selectedUnlisted: false, listed: false },
        ]);
    });
});

describe('compositionHelper.parseCompositionEntries', () => {
    it('maps each locale to its composition ID', () => {
        const result = compositionHelper.parseCompositionEntries([
            'en_US:comp1___prefix__products__en_US',
            'fr_FR:comp2___prefix__products__fr_FR',
        ]);
        expect(result.compositionIDsByLocale).toEqual({
            en_US: 'comp1___prefix__products__en_US',
            fr_FR: 'comp2___prefix__products__fr_FR',
        });
        expect(result.invalidEntries).toEqual([]);
    });

    it('trims whitespace around the entry, the locale and the ID', () => {
        const result = compositionHelper.parseCompositionEntries(['  en_US : comp1  ']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp1' });
    });

    it('splits at the first colon only', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US:comp:with:colons']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp:with:colons' });
    });

    it('rejects entries without a colon, a locale or an ID', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US', ':comp1', 'fr_FR:']);
        expect(result.compositionIDsByLocale).toEqual({});
        expect(result.invalidEntries).toEqual(['en_US', ':comp1', 'fr_FR:']);
    });

    it('keeps the first entry of a repeated locale and rejects the others', () => {
        const result = compositionHelper.parseCompositionEntries(['en_US:comp1', 'en_US:comp2']);
        expect(result.compositionIDsByLocale).toEqual({ en_US: 'comp1' });
        expect(result.invalidEntries).toEqual(['en_US:comp2']);
    });

    it('ignores empty entries and handles null and empty input', () => {
        expect(compositionHelper.parseCompositionEntries(['', '  ', null]).invalidEntries).toEqual([]);
        expect(compositionHelper.parseCompositionEntries(null)).toEqual({ compositionIDsByLocale: {}, invalidEntries: [] });
        expect(compositionHelper.parseCompositionEntries([])).toEqual({ compositionIDsByLocale: {}, invalidEntries: [] });
    });
});

describe('compositionHelper.getMainIndexName', () => {
    it('returns the index of a search main source', () => {
        const composition = { behavior: { injection: { main: { source: { search: { index: 'prefix__products__en_US' } } } } } };
        expect(compositionHelper.getMainIndexName(composition)).toBe('prefix__products__en_US');
    });

    it('returns an empty string for other main sources and malformed input', () => {
        const recommendComposition = { behavior: { injection: { main: { source: { recommend: { indexName: 'products', model: 'trending-items' } } } } } };
        expect(compositionHelper.getMainIndexName(recommendComposition)).toBe('');
        expect(compositionHelper.getMainIndexName({ behavior: { multifeed: {} } })).toBe('');
        expect(compositionHelper.getMainIndexName(null)).toBe('');
    });
});

describe('compositionHelper.hasInstantSearchHighlightTags', () => {
    const withParams = (params) => ({ behavior: { injection: { main: { source: { search: { index: 'idx', params } } } } } });

    it('accepts the tags Merchandising Studio sets', () => {
        expect(compositionHelper.hasInstantSearchHighlightTags(withParams({ highlightPreTag: '__ais-highlight__', highlightPostTag: '__/ais-highlight__' }))).toBe(true);
    });

    it('rejects missing, default and partial tags', () => {
        expect(compositionHelper.hasInstantSearchHighlightTags(withParams(undefined))).toBe(false);
        expect(compositionHelper.hasInstantSearchHighlightTags(withParams({ highlightPreTag: '<em>', highlightPostTag: '</em>' }))).toBe(false);
        expect(compositionHelper.hasInstantSearchHighlightTags(withParams({ highlightPreTag: '__ais-highlight__' }))).toBe(false);
        expect(compositionHelper.hasInstantSearchHighlightTags(null)).toBe(false);
    });
});

describe('compositionHelper.getReplicaNames', () => {
    it('returns standard and virtual replica names', () => {
        expect(compositionHelper.getReplicaNames({ replicas: ['idx__price_USD_asc', 'virtual(idx__price_USD_desc)'] }))
            .toEqual(['idx__price_USD_asc', 'idx__price_USD_desc']);
    });

    it('returns an empty array without replicas', () => {
        expect(compositionHelper.getReplicaNames({})).toEqual([]);
        expect(compositionHelper.getReplicaNames(null)).toEqual([]);
    });
});

describe('compositionHelper.getRequiredSortingLabels', () => {
    it('keeps the price labels of the currencies whose replicas exist', () => {
        const replicas = ['idx__price_USD_asc', 'idx__price_USD_desc', 'idx__price_EUR_asc', 'idx__newest'];
        expect(compositionHelper.getRequiredSortingLabels(['USD', 'EUR', 'JPY'], 'idx', replicas))
            .toEqual(['price_USD_asc', 'price_USD_desc', 'price_EUR_asc']);
    });
});

describe('compositionHelper.checkSortingStrategy', () => {
    const mainIndex = 'prefix__products__en_US';
    const replicas = ['prefix__products__en_US__price_USD_asc', 'prefix__products__en_US__price_USD_desc', 'prefix__products__en_US__newest'];

    it('accepts labels that equal the replica name without the main index prefix', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            price_USD_asc: 'prefix__products__en_US__price_USD_asc',
            price_USD_desc: 'prefix__products__en_US__price_USD_desc',
        }, mainIndex, ['price_USD_asc', 'price_USD_desc'], replicas);
        expect(sortOptions.map((sortOption) => sortOption.status)).toEqual(['ok', 'ok']);
    });

    it('asks to rename a label that points at a replica of the main index under another name, and adds the missing ones', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            'Price ascending': 'prefix__products__en_US__price_USD_asc',
        }, mainIndex, ['price_USD_asc', 'price_USD_desc'], replicas);
        expect(sortOptions).toEqual([
            { label: 'Price ascending', replicaName: 'prefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', status: 'rename', expectedLabel: 'price_USD_asc' },
            { label: 'price_USD_desc', replicaName: 'prefix__products__en_US__price_USD_desc', replicaSuffix: 'price_USD_desc', status: 'missing' },
        ]);
    });

    it('asks to change the source replica of a required label instead of reporting it missing', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            price_USD_asc: 'prefix__products__fr_FR__price_USD_asc',
            price_USD_desc: 'prefix__products__en_US__price_USD_asc',
        }, mainIndex, ['price_USD_asc', 'price_USD_desc'], replicas);
        expect(sortOptions).toEqual([
            { label: 'price_USD_asc', replicaName: 'prefix__products__fr_FR__price_USD_asc', replicaSuffix: 'prefix__products__fr_FR__price_USD_asc', status: 'replica' },
            { label: 'price_USD_desc', replicaName: 'prefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', status: 'replica' },
        ]);
    });

    it('marks an option as unused when another option already has the label it would be renamed to', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            price_USD_asc: 'prefix__products__en_US__price_USD_asc',
            'Price ascending': 'prefix__products__en_US__price_USD_asc',
        }, mainIndex, ['price_USD_asc'], replicas);
        expect(sortOptions.map((sortOption) => sortOption.label + ':' + sortOption.status)).toEqual(['price_USD_asc:ok', 'Price ascending:unused']);
    });

    it('asks only the first of several options pointing to the same replica to take its name', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            'Cheap first': 'prefix__products__en_US__price_USD_asc',
            'Price ascending': 'prefix__products__en_US__price_USD_asc',
        }, mainIndex, ['price_USD_asc'], replicas);
        expect(sortOptions.map((sortOption) => sortOption.label + ':' + sortOption.status)).toEqual(['Cheap first:rename', 'Price ascending:unused']);
    });

    it('reports an option whose source replica the main index doesn\'t have', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            price_EUR_asc: 'prefix__products__en_US__price_EUR_asc',
            'Price descending': 'prefix__products__en_US__price_EUR_desc',
        }, mainIndex, [], replicas);
        expect(sortOptions.map((sortOption) => sortOption.label + ':' + sortOption.status)).toEqual(['price_EUR_asc:noreplica', 'Price descending:noreplica']);
    });

    it('marks replicas outside the main index naming as unused, and checks other sort orders by the same rule', () => {
        const sortOptions = compositionHelper.checkSortingStrategy({
            newest: 'prefix__products__en_US__newest',
            bestsellers: 'some_other_index',
        }, mainIndex, [], replicas);
        expect(sortOptions.map((sortOption) => sortOption.label + ':' + sortOption.status + ':' + sortOption.replicaSuffix))
            .toEqual(['newest:ok:newest', 'bestsellers:unused:some_other_index']);
    });

    it('lists every required label as missing when the composition has no sorting strategy', () => {
        const sortOptions = compositionHelper.checkSortingStrategy(undefined, mainIndex, ['price_USD_asc'], replicas);
        expect(sortOptions).toEqual([{ label: 'price_USD_asc', replicaName: 'prefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', status: 'missing' }]);
    });
});
