'use strict';

/* globals jQuery */

(function ($) {
    /**
     * Sort options dialog of the Compositions row. The dialog carries the copy button's
     * titles in its data-copy-title and data-copied-title attributes.
     */
    function initSortOptionsDialog() {
        const compositionDialog = document.getElementById('CompositionSortOptionsDialog');
        const openButton = document.getElementById('CompositionSortOptionsButton');
        const closeButton = document.getElementById('CompositionSortOptionsClose');
        if (!compositionDialog || !openButton || !closeButton) {
            return;
        }
        // showModal() centers the dialog on the viewport; this centers it on the module
        // instead, without letting it run past the right edge of the viewport
        const moduleForm = compositionDialog.closest('form');
        const centerOnModule = function () {
            const moduleBox = moduleForm.getBoundingClientRect();
            const dialogWidth = compositionDialog.offsetWidth;
            const left = moduleBox.left + (moduleBox.width - dialogWidth) / 2;
            const maxLeft = document.documentElement.clientWidth - dialogWidth;
            compositionDialog.style.marginLeft = Math.max(0, Math.min(left, maxLeft)) + 'px';
        };
        openButton.addEventListener('click', function () {
            compositionDialog.showModal();
            centerOnModule();
        });
        window.addEventListener('resize', function () {
            if (compositionDialog.open) {
                centerOnModule();
            }
        });
        closeButton.addEventListener('click', function () {
            compositionDialog.close();
        });
        compositionDialog.addEventListener('click', function (event) {
            // a click on the backdrop targets the dialog itself, outside its box
            if (event.target === compositionDialog) {
                const dialogBox = compositionDialog.getBoundingClientRect();
                if (event.clientX < dialogBox.left || event.clientX > dialogBox.right ||
                    event.clientY < dialogBox.top || event.clientY > dialogBox.bottom) {
                    compositionDialog.close();
                }
                return;
            }
            const copyButton = event.target.closest('.composition-copy');
            if (copyButton && navigator.clipboard) {
                navigator.clipboard.writeText(copyButton.getAttribute('data-copy-value')).then(function () {
                    const copyIcon = copyButton.querySelector('i');
                    copyIcon.className = 'fa fa-check';
                    copyButton.title = compositionDialog.getAttribute('data-copied-title');
                    setTimeout(function () {
                        copyIcon.className = 'fa fa-copy';
                        copyButton.title = compositionDialog.getAttribute('data-copy-title');
                    }, 1500);
                });
            }
        });
    }

    $(document).ready(function () {
        // Disables the "Grouping attribute for the Attribute-sliced record model"
        // text input unless "Record model" is "Attribute-sliced"
        $('select#RecordModel').on('change', function() {
            let isAttributeSlicedRecordModelSelected = $(this).val() === 'attribute-sliced';
            $('input#AttributeSlicedRecordModel_GroupingAttribute').prop('readonly', !isAttributeSlicedRecordModelSelected);
        }).trigger('change');

        // Disables the "Analytics Region" text input unless "Indexing API" is "Ingestion API"
        $('select#IndexingAPI').on('change', function() {
            let isIngestionAPISelected = $(this).val() === 'ingestion-api';
            $('input#AnalyticsRegion').prop('readonly', !isIngestionAPISelected);
        }).trigger('change');

        // "Select All" / "Select None" preset buttons next to the "Active data for custom ranking"
        // checkbox group. data-select-state="all" checks every box, "none" unchecks every box.
        $('.js-active-data-toggle').on('click', function () {
            let shouldCheck = $(this).data('select-state') === 'all';
            $('input[name="ActiveData"]').prop('checked', shouldCheck);
        });

        initSortOptionsDialog();
    });
}(jQuery));
