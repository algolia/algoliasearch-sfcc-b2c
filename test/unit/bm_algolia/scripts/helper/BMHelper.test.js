const CustomObjectMgr = require('dw/object/CustomObjectMgr');
const AlgoliaJobReport = require('*/cartridge/scripts/algolia/helper/AlgoliaJobReport');
const BMHelper = require('../../../../../cartridges/bm_algolia/cartridge/scripts/helper/BMHelper');

/**
 * Builds the BM deep link the mocked URLUtils/CSRFProtection produce for a job ID.
 * @param {string} jobID the job ID
 * @returns {string} the expected link
 */
function expectedBMLink(jobID) {
    return 'https://test.commercecloud.salesforce.com/on/demandware.store/Sites-Algolia_SFRA-Site/default/ViewApplication-BM?csrf_token=csrfToken#/?job#editor!id!' +
        jobID + '!config!' + jobID + '!domain!Sites!tab!schedule-and-history';
}

describe('getLatestCOReportsByJob', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('should return false if AlgoliaJobReport custom object type does not exist', () => {
        CustomObjectMgr.getAllCustomObjects.mockImplementation(() => {
            throw new Error('Custom object type does not exist');
        });

        const result = BMHelper.getLatestCOReportsByJob();

        expect(result).toBe(false);
        expect(CustomObjectMgr.getAllCustomObjects).toHaveBeenCalledWith('AlgoliaJobReport');
    });

    it('should return an array of formatted AlgoliaJobReport objects grouped by job ID', () => {
        const allJobReports = [
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-01') },
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-02') },
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-03') },
            { custom: { jobID: 'job2' }, creationDate: new Date('2023-01-01') },
            { custom: { jobID: 'job2' }, creationDate: new Date('2023-01-02') },
            { custom: { jobID: 'job3' }, creationDate: new Date('2023-01-01') },
        ];
        CustomObjectMgr.getAllCustomObjects.mockReturnValue({
            asList: () => ({ toArray: () => allJobReports }),
        });

        CustomObjectMgr.queryCustomObjects.mockImplementation((type, query, sort, jobID) => {
            if (jobID === 'job1') {
                return {
                    asList: () => ({ toArray: () => allJobReports.slice(0, 3) }),
                };
            }
            if (jobID === 'job2') {
                return {
                    asList: () => ({ toArray: () => allJobReports.slice(3, 5) }),
                };
            }
            if (jobID === 'job3') {
                return {
                    asList: () => ({ toArray: () => allJobReports.slice(5, 6) }),
                };
            }
            return {
                asList: () => ({ toArray: () => [] }),
            };
        });

        // every formatted report carries the deep link of its job, precomputed by the helper
        const job1Reports = [
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-01'), bmLink: expectedBMLink('job1') },
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-02'), bmLink: expectedBMLink('job1') },
            { custom: { jobID: 'job1' }, creationDate: new Date('2023-01-03'), bmLink: expectedBMLink('job1') },
        ];
        const job2Reports = [
            { custom: { jobID: 'job2' }, creationDate: new Date('2023-01-01'), bmLink: expectedBMLink('job2') },
            { custom: { jobID: 'job2' }, creationDate: new Date('2023-01-02'), bmLink: expectedBMLink('job2') },
        ];
        const job3Reports = [
            { custom: { jobID: 'job3' }, creationDate: new Date('2023-01-01'), bmLink: expectedBMLink('job3') },
        ];
        AlgoliaJobReport.prototype.formatCustomObject = jest.fn((report) => report);

        const result = BMHelper.getLatestCOReportsByJob();

        expect(result).toEqual([
            job1Reports,
            job2Reports,
            job3Reports,
        ]);
        expect(CustomObjectMgr.getAllCustomObjects).toHaveBeenCalledWith('AlgoliaJobReport');
        expect(CustomObjectMgr.queryCustomObjects).toHaveBeenCalledTimes(3);
        expect(CustomObjectMgr.queryCustomObjects).toHaveBeenNthCalledWith(1, 'AlgoliaJobReport', 'custom.jobID = {0} ', 'creationDate desc', 'job1');
        expect(CustomObjectMgr.queryCustomObjects).toHaveBeenNthCalledWith(2, 'AlgoliaJobReport', 'custom.jobID = {0} ', 'creationDate desc', 'job2');
        expect(CustomObjectMgr.queryCustomObjects).toHaveBeenNthCalledWith(3, 'AlgoliaJobReport', 'custom.jobID = {0} ', 'creationDate desc', 'job3');
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenCalledTimes(6);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(1, job1Reports[0]);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(2, job1Reports[1]);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(3, job1Reports[2]);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(4, job2Reports[0]);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(5, job2Reports[1]);
        expect(AlgoliaJobReport.prototype.formatCustomObject).toHaveBeenNthCalledWith(6, job3Reports[0]);
    });

    it('should return an empty array if there are no AlgoliaJobReport objects', () => {
        CustomObjectMgr.getAllCustomObjects.mockReturnValue({
            asList: () => ({ toArray: () => [] }),
        });

        const result = BMHelper.getLatestCOReportsByJob();

        expect(result).toEqual([]);
        expect(CustomObjectMgr.getAllCustomObjects).toHaveBeenCalledWith('AlgoliaJobReport');
        expect(CustomObjectMgr.queryCustomObjects).not.toHaveBeenCalled();
        expect(AlgoliaJobReport.prototype.formatCustomObject).not.toHaveBeenCalled();
    });
});

describe('getJobBMLink', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should return the Business Manager link for a job', () => {
        const result = BMHelper.getJobBMLink('AlgoliaProductIndex_v2');

        expect(result).toBe(expectedBMLink('AlgoliaProductIndex_v2'));
    });

    it('should return an empty string when the link cannot be built', () => {
        const CSRFProtection = require('dw/web/CSRFProtection');
        jest.spyOn(CSRFProtection, 'generateToken').mockImplementation(() => {
            throw new Error('No request context');
        });

        expect(BMHelper.getJobBMLink('AlgoliaProductIndex_v2')).toBe('');
    });
});

describe('parseInStockThreshold', () => {
    it.each([
        ['1', 1],
        ['5', 5],
        ['1.0', 1],
        [' 3 ', 3],
    ])('should accept %p as %p', (rawValue, expected) => {
        expect(BMHelper.parseInStockThreshold(rawValue)).toBe(expected);
    });

    it.each([null, undefined, '', '   '])('should default %p to 1', (rawValue) => {
        expect(BMHelper.parseInStockThreshold(rawValue)).toBe(1);
    });

    it.each(['0', '-1', '0.5', '2.5', 'abc', 'NaN', 'Infinity'])('should reject %p', (rawValue) => {
        expect(BMHelper.parseInStockThreshold(rawValue)).toBeNull();
    });
});

describe('BMHelper.describeCompositionCheck', () => {
    const Resource = require('dw/web/Resource');

    beforeEach(() => {
        Resource.msg = jest.fn((key) => `MSG:${key}`);
        Resource.msgf = jest.fn((key, bundle, defaultValue, ...args) => `MSGF:${key}:${args.join(',')}`);
    });

    it('returns no lines and no rows without a check', () => {
        expect(BMHelper.describeCompositionCheck(null)).toEqual({ lines: [], rows: [] });
    });

    it('builds one status line per locale and one row per Sort-By option', () => {
        const description = BMHelper.describeCompositionCheck({
            locales: [
                {
                    locale: 'en_US',
                    compositionID: 'comp1',
                    status: 'ok',
                    message: '',
                    sortOptions: [
                        { label: 'price_USD_asc', replicaName: 'prefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', status: 'ok' },
                        { label: 'price_USD_desc', replicaName: 'prefix__products__en_US__price_USD_desc', replicaSuffix: 'price_USD_desc', status: 'ok' },
                    ],
                },
                {
                    locale: 'fr_FR',
                    compositionID: 'comp2',
                    status: 'ok',
                    message: '',
                    sortOptions: [
                        { label: 'Price ascending', replicaName: 'prefix__products__fr_FR__price_EUR_asc', replicaSuffix: 'price_EUR_asc', status: 'rename', expectedLabel: 'price_EUR_asc' },
                        { label: 'price_CHF_asc', replicaName: 'prefix__products__de_DE__price_CHF_asc', replicaSuffix: 'prefix__products__de_DE__price_CHF_asc', status: 'replica' },
                        { label: 'price_GBP_desc', replicaName: 'prefix__products__fr_FR__price_GBP_desc', replicaSuffix: 'price_GBP_desc', status: 'noreplica' },
                        { label: 'Best sellers', replicaName: 'bestsellers', replicaSuffix: 'bestsellers', status: 'unused' },
                        { label: 'price_EUR_desc', replicaName: 'prefix__products__fr_FR__price_EUR_desc', replicaSuffix: 'price_EUR_desc', status: 'missing' },
                    ],
                },
                { locale: 'de_DE', compositionID: 'comp3', status: 'error', message: 'Composition comp3 wasn\'t found', sortOptions: null },
                { locale: 'it_IT', compositionID: 'comp4', status: 'unreachable', message: 'HTTP 500', sortOptions: null },
                { locale: 'es_ES', compositionID: 'comp5', status: 'ok', message: '', sortOptions: null },
            ],
        });

        expect(description.lines).toEqual([
            { ok: true, severity: 'ok', text: 'MSGF:algolia.composition.status.ok:en_US' },
            { ok: false, severity: 'warning', text: 'MSGF:algolia.composition.status.sorting:fr_FR,4' },
            { ok: false, severity: 'error', text: 'Composition comp3 wasn\'t found' },
            { ok: false, severity: 'warning', text: 'MSGF:algolia.composition.status.unreachable:it_IT,HTTP 500' },
            { ok: false, severity: 'warning', text: 'MSGF:algolia.composition.status.sortingunchecked:es_ES' },
        ]);
        expect(description.rows).toEqual([
            { locale: 'en_US', label: 'price_USD_asc', replicaName: 'prefix__products__en_US__price_USD_asc', replicaSuffix: 'price_USD_asc', ok: true, statusText: 'MSG:algolia.composition.sortoption.ok', codeValue: '' },
            { locale: 'en_US', label: 'price_USD_desc', replicaName: 'prefix__products__en_US__price_USD_desc', replicaSuffix: 'price_USD_desc', ok: true, statusText: 'MSG:algolia.composition.sortoption.ok', codeValue: '' },
            { locale: 'fr_FR', label: 'Price ascending', replicaName: 'prefix__products__fr_FR__price_EUR_asc', replicaSuffix: 'price_EUR_asc', ok: false, statusText: 'MSG:algolia.composition.sortoption.rename', codeValue: 'price_EUR_asc' },
            { locale: 'fr_FR', label: 'price_CHF_asc', replicaName: 'prefix__products__de_DE__price_CHF_asc', replicaSuffix: 'prefix__products__de_DE__price_CHF_asc', ok: false, statusText: 'MSG:algolia.composition.sortoption.replica', codeValue: 'price_CHF_asc' },
            { locale: 'fr_FR', label: 'price_GBP_desc', replicaName: 'prefix__products__fr_FR__price_GBP_desc', replicaSuffix: 'price_GBP_desc', ok: false, statusText: 'MSG:algolia.composition.sortoption.noreplica', codeValue: '' },
            { locale: 'fr_FR', label: 'Best sellers', replicaName: 'bestsellers', replicaSuffix: 'bestsellers', ok: false, statusText: 'MSG:algolia.composition.sortoption.unused', codeValue: '' },
            { locale: 'fr_FR', label: '', replicaName: 'prefix__products__fr_FR__price_EUR_desc', replicaSuffix: 'price_EUR_desc', ok: false, statusText: 'MSG:algolia.composition.sortoption.missing', codeValue: 'price_EUR_desc' },
        ]);
    });
});
