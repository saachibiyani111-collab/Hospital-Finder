/*
 * theme.js  —  applies the colours the user chose before the page is drawn
 *
 * This small file is loaded first, in the <head>, so the page never flashes
 * in the default colours and then switches. It is a file of its own (and not
 * a script written inside index.html) because the page's security policy
 * only runs scripts that come from the app's own files.
 */
(function () {
    try {
        var saved = JSON.parse(localStorage.getItem('hf.theme')) || {};
        if (['royal', 'indigo', 'blue'].indexOf(saved.palette) !== -1) document.documentElement.dataset.theme = saved.palette;
        if (saved.mode === 'dark' || saved.mode === 'light') document.documentElement.dataset.mode = saved.mode;
    } catch (error) { /* keep the defaults */ }
})();
