// ==UserScript==
// @name         AUIC Book Collector
// @namespace    https://github.com/mosmag25/auic-book-collector
// @version      2.0.0
// @description  Collect formatted AUIC book content (Folio reader compatible)
// @match        https://auic.alexu.edu.eg/learning/books/*
// @grant        none
// @run-at       document-idle
// @license      GPL-3.0-or-later
// @updateURL    https://raw.githubusercontent.com/mosmag25/auic-book-collector/refs/heads/main/auic-book-collector.user.js
// @downloadURL  https://raw.githubusercontent.com/mosmag25/auic-book-collector/refs/heads/main/auic-book-collector.user.js
// ==/UserScript==

(() => {
    'use strict';

    // =========================================================
    // DEFAULT SETTINGS
    // =========================================================

    let chapterLimit = 2;

    let navigationDelay = 1000;
    let checkInterval = 100;
    let maxWait = 10000;

    // =========================================================
    // STATE
    // =========================================================

    let isRunning = false;
    let isPaused = false;
    let isStopped = false;

    let chaptersCollected = 0;
    let pagesCollected = 0;

    let bookCollector = [];
    let lastCollectedKey = null;

    // =========================================================
    // UI REFERENCES
    // =========================================================

    let panel;
    let statusElement;

    let currentChapterElement;
    let currentPageElement;

    let collectedChaptersElement;
    let collectedPagesElement;

    let progressFill;
    let progressText;

    let chapterInput;
    let allButton;

    let navigationInput;
    let checkInput;
    let maxWaitInput;

    let startButton;
    let pauseButton;
    let stopButton;
    let copyButton;
    let downloadHtmlButton;
    let clearButton;

    let minimizeButton;
    let panelBody;
    let isMinimized = false;

    // =========================================================
    // BOOK DOM HELPERS (UPDATED FOR FOLIO READER)
    // =========================================================

    function getPageBox() {
        return (
            document.querySelector('.fr-toolbar form.fr-pagebox') ||
            document.querySelector('form.fr-pagebox')
        );
    }

    function getNextPageButton() {
        const pageBox = getPageBox();

        // Structure-based (language-independent: works in EN & AR)
        const siblingNext = pageBox?.nextElementSibling;
        if (siblingNext && siblingNext.tagName === 'BUTTON') {
            return siblingNext;
        }

        // Fallbacks
        return (
            document.querySelector('.fr-toolbar button[aria-label="Next page"]') ||
            document.querySelector('button.fr-turn-next') ||
            document.querySelector('button[title="Click to jump to a page"]')?.nextElementSibling ||
            null
        );
    }

    function parseCounter(text) {
        const match = String(text ?? '')
            .trim()
            .match(/^(\d+)\s*\/\s*(\d+)$/);

        if (!match) {
            return null;
        }

        return {
            current: Number(match[1]),
            total: Number(match[2])
        };
    }

    function getCurrentPageInfo() {
        // 1. Primary: Folio toolbar pagebox (<input value="1"> + <span class="fr-muted">/ 248</span>)
        const pageBox = getPageBox();
        if (pageBox) {
            const input = pageBox.querySelector('input');
            const muted = pageBox.querySelector('.fr-muted');

            const current = Number.parseInt(input?.value ?? '', 10);
            const totalMatch = String(muted?.textContent ?? '').match(/(\d+)/);
            const total = totalMatch ? Number.parseInt(totalMatch[1], 10) : NaN;

            if (Number.isFinite(current) && Number.isFinite(total) && total > 0) {
                return { current, total };
            }
        }

        // 2. Fallback: Folio scrubber ARIA attributes (works even if toolbar is collapsed)
        const thumb = document.querySelector('.folio-scrub-thumb[aria-valuenow][aria-valuemax]');
        if (thumb) {
            const current = Number.parseInt(thumb.getAttribute('aria-valuenow') ?? '', 10);
            const total = Number.parseInt(thumb.getAttribute('aria-valuemax') ?? '', 10);

            if (Number.isFinite(current) && Number.isFinite(total) && total > 0) {
                return { current, total };
            }
        }

        // 3. Legacy fallback
        const legacyCounter = document.querySelector('button[title="Click to jump to a page"]');
        if (legacyCounter) {
            return parseCounter(legacyCounter.innerText);
        }

        return null;
    }

    function getActivePageSection() {
        const pageInfo = getCurrentPageInfo();
        if (pageInfo) {
            const exact = document.querySelector(
                `section.fr-page[data-page="${pageInfo.current - 1}"]`
            );
            if (exact) {
                return exact;
            }
        }
        return document.querySelector('section.fr-page');
    }

    function getBookContent() {
        // Primary: Folio page body (excludes .fr-layer-over watermark & credit)
        const pageSection = getActivePageSection();
        const folioBody = pageSection?.querySelector('.folio-body');
        if (folioBody) {
            return folioBody;
        }

        // Legacy fallback
        return document.querySelector('.book-content.print-content-area');
    }

    function getChapterContainer() {
        const exact = document.querySelector(
            '.flex.items-center.gap-0\\.5.sm\\:gap-2.shrink-0'
        );
        if (exact && exact.querySelector('span[dir="ltr"]')) {
            return exact;
        }

        // Resilient fallback if Tailwind utility classes change
        const spans = document.querySelectorAll('span[dir="ltr"]');
        for (const span of spans) {
            if (/^\d+\s*\/\s*\d+$/.test(span.textContent.trim())) {
                const parent = span.parentElement;
                if (parent?.querySelector('svg.lucide-chevron-right')) {
                    return parent;
                }
            }
        }

        return null;
    }

    function getChapterNext() {
        const container = getChapterContainer();
        if (!container) {
            return null;
        }

        const byIcon = container
            .querySelector('svg.lucide-chevron-right')
            ?.closest('button');
        if (byIcon) {
            return byIcon;
        }

        const counter = container.querySelector('span[dir="ltr"]');
        return counter?.nextElementSibling?.tagName === 'BUTTON'
            ? counter.nextElementSibling
            : null;
    }

    function getCurrentChapterInfo() {
        const container = getChapterContainer();
        if (!container) {
            return null;
        }

        const counter = container.querySelector('span[dir="ltr"]');
        if (!counter) {
            return null;
        }

        return parseCounter(counter.innerText);
    }

    // =========================================================
    // FOLIO HTML CLEANER (SEMANTIC HTML FOR WORD & STANDALONE)
    // =========================================================

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function isDefaultTextColor(color) {
        if (!color) return true;
        const normalized = color.replace(/\s+/g, '').toLowerCase();
        return (
            normalized === 'rgb(17,24,39)' ||
            normalized === 'rgb(0,0,0)' ||
            normalized === '#111827' ||
            normalized === '#000' ||
            normalized === '#000000'
        );
    }

    function isBoldWeight(weight) {
        if (!weight) return false;
        const w = String(weight).toLowerCase();
        if (w === 'bold' || w === 'bolder') return true;
        const num = Number.parseInt(w, 10);
        return Number.isFinite(num) && num >= 600;
    }

    function convertFolioBlock(blockEl) {
        const spans = Array.from(blockEl.querySelectorAll('.folio-text'));
        if (spans.length === 0) {
            const text = blockEl.textContent?.trim();
            return text ? `<p>${escapeHtml(text)}</p>` : '';
        }

        // Detect heading level based on font size across non-empty spans
        const sizes = spans
            .filter(s => s.textContent.trim().length > 0)
            .map(s => Number.parseFloat(s.style.fontSize))
            .filter(Number.isFinite);

        const minSize = sizes.length ? Math.min(...sizes) : 14.67;
        const allBold = spans
            .filter(s => s.textContent.trim().length > 0)
            .every(s => isBoldWeight(s.style.fontWeight));

        let tag = 'p';
        if (minSize >= 24) {
            tag = 'h1';
        } else if (minSize >= 19.5) {
            tag = 'h2';
        } else if (minSize >= 17 && allBold) {
            tag = 'h3';
        }

        // Preserve text direction (LTR / RTL for Arabic)
        const hasRtl = spans.some(s => s.style.direction === 'rtl');
        const dirAttr = hasRtl ? ' dir="rtl"' : '';

        let inner = '';
        for (const node of blockEl.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
                inner += escapeHtml(node.textContent);
                continue;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) {
                continue;
            }

            if (node.classList.contains('folio-text')) {
                const rawText = node.textContent;
                if (!rawText) continue;

                let piece = escapeHtml(rawText);
                const st = node.style;

                const bold = isBoldWeight(st.fontWeight);
                const italic = st.fontStyle === 'italic';
                const deco = (st.textDecoration || st.textDecorationLine || '').toLowerCase();
                const underline = deco.includes('underline');
                const strike = deco.includes('line-through');

                if (strike) piece = `<s>${piece}</s>`;
                if (underline) piece = `<u>${piece}</u>`;
                if (italic) piece = `<em>${piece}</em>`;
                if (bold && tag === 'p') piece = `<strong>${piece}</strong>`;

                if (!isDefaultTextColor(st.color)) {
                    piece = `<span style="color:${st.color};">${piece}</span>`;
                }

                inner += piece;
            } else {
                const clone = node.cloneNode(true);
                clone.removeAttribute('style');
                inner += clone.outerHTML;
            }
        }

        if (!inner.trim()) {
            return '';
        }

        return `<${tag}${dirAttr}>${inner}</${tag}>`;
    }

    function cleanGenericNode(el) {
        const clone = el.cloneNode(true);
        const stripPos = node => {
            if (node.style) {
                node.style.position = '';
                node.style.left = '';
                node.style.top = '';
            }
        };
        stripPos(clone);
        clone.querySelectorAll('[style]').forEach(stripPos);
        return clone.outerHTML;
    }

    function extractPageHTML(content) {
        // Legacy viewer compatibility
        if (!content.classList.contains('folio-body')) {
            return content.innerHTML;
        }

        const parts = [];

        for (const child of content.children) {
            // Horizontal rule
            if (child.classList.contains('folio-rect-rule')) {
                parts.push('<hr>');
                continue;
            }

            // Text block
            if (child.classList.contains('folio-blk')) {
                const html = convertFolioBlock(child);
                if (html) parts.push(html);
                continue;
            }

            // Image
            if (child.tagName === 'IMG') {
                const src = child.getAttribute('src');
                if (src) {
                    const alt = escapeHtml(child.getAttribute('alt') || '');
                    parts.push(
                        `<p><img src="${src}" alt="${alt}" style="max-width:100%;height:auto;display:block;margin:12px 0;"></p>`
                    );
                }
                continue;
            }

            // Decorative empty rects
            if (child.classList.contains('folio-rect') && !child.textContent.trim() && !child.querySelector('img')) {
                continue;
            }

            // Any other element (tables, math, callouts, embedded media)
            const generic = cleanGenericNode(child);
            if (generic.trim()) {
                parts.push(generic);
            }
        }

        return parts.join('\n');
    }

    // =========================================================
    // SMALL UTILITIES
    // =========================================================

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    async function waitForPageMedia(timeoutMs = 2500) {
        const start = Date.now();

        while (Date.now() - start < timeoutMs) {
            if (isStopped) {
                throw new Error('Stopped by user');
            }

            const content = getBookContent();
            if (!content) {
                await sleep(50);
                continue;
            }

            const imgs = Array.from(content.querySelectorAll('img'));
            const allReady = imgs.every(img => {
                const state = img.getAttribute('data-src-state');
                if (state && state !== 'ready' && state !== 'error') {
                    return false;
                }
                return Boolean(img.getAttribute('src'));
            });

            if (allReady) {
                return;
            }

            await sleep(100);
        }
    }

    // =========================================================
    // UI STATUS
    // =========================================================

    function setStatus(message) {
        if (statusElement) {
            statusElement.textContent = message;
        }
    }

    function updateCounters() {
        if (collectedChaptersElement) {
            collectedChaptersElement.textContent =
                `Collected chapters: ${chaptersCollected}`;
        }

        if (collectedPagesElement) {
            collectedPagesElement.textContent =
                `Collected pages: ${pagesCollected}`;
        }

        const chapter = getCurrentChapterInfo();
        const page = getCurrentPageInfo();

        if (currentChapterElement) {
            if (chapter) {
                currentChapterElement.textContent =
                    `Chapter: ${chapter.current} / ${chapter.total}`;
            } else {
                currentChapterElement.textContent = 'Chapter: —';
            }
        }

        if (currentPageElement) {
            if (page) {
                currentPageElement.textContent =
                    `Page: ${page.current} / ${page.total}`;
            } else {
                currentPageElement.textContent = 'Page: —';
            }
        }

        // Approximate overall progress
        if (progressFill && progressText) {
            if (chapter && page && chapter.total > 0) {
                const pageProgress =
                    page.total > 0 ? page.current / page.total : 0;

                const overall =
                    ((chapter.current - 1) + pageProgress) / chapter.total;

                const percent = Math.max(0, Math.min(100, overall * 100));

                progressFill.style.width = `${percent}%`;
                progressText.textContent = `${percent.toFixed(0)}%`;
            }
        }
    }

    // =========================================================
    // SETTINGS
    // =========================================================

    function readSettings() {
        if (!chapterInput.disabled) {
            const value = Number.parseInt(chapterInput.value, 10);

            if (Number.isFinite(value) && value >= 1) {
                const info = getCurrentChapterInfo();
                const total = info?.total;
                chapterLimit = total ? Math.min(value, total) : value;
            } else {
                chapterInput.value = chapterLimit;
            }
        }

        const nav = Number.parseInt(navigationInput.value, 10);
        if (Number.isFinite(nav) && nav >= 0) {
            navigationDelay = nav;
        } else {
            navigationInput.value = navigationDelay;
        }

        const interval = Number.parseInt(checkInput.value, 10);
        if (Number.isFinite(interval) && interval >= 20) {
            checkInterval = interval;
        } else {
            checkInput.value = checkInterval;
        }

        const wait = Number.parseInt(maxWaitInput.value, 10);
        if (Number.isFinite(wait) && wait >= 1000) {
            maxWait = wait;
        } else {
            maxWaitInput.value = maxWait;
        }
    }

    // =========================================================
    // CHAPTER LIMIT
    // =========================================================

    function setAllMode() {
        chapterLimit = 'ALL';
        chapterInput.disabled = true;
        chapterInput.value = 'ALL';
        allButton.textContent = '↩ Number';
        allButton.title = 'Switch back to a numeric chapter limit';
    }

    function setNumberMode() {
        const info = getCurrentChapterInfo();
        let value = Number.parseInt(chapterInput.value, 10);

        if (!Number.isFinite(value) || value < 1) {
            value = 1;
        }

        if (info?.total) {
            value = Math.min(value, info.total);
        }

        chapterLimit = value;
        chapterInput.disabled = false;
        chapterInput.value = value;
        allButton.textContent = 'ALL';
        allButton.title = 'Collect all remaining chapters';
    }

    // =========================================================
    // PAUSE & DELAY
    // =========================================================

    async function waitWhilePaused() {
        while (isPaused && !isStopped) {
            setStatus('⏸ Paused');
            await sleep(200);
        }
    }

    async function waitNavigationDelay() {
        if (navigationDelay <= 0) {
            return;
        }

        const start = Date.now();

        while (Date.now() - start < navigationDelay) {
            if (isStopped) {
                throw new Error('Stopped by user');
            }

            await waitWhilePaused();

            const remaining = navigationDelay - (Date.now() - start);
            await sleep(Math.min(100, Math.max(10, remaining)));
        }
    }

    // =========================================================
    // WAIT FOR PAGE CHANGE
    // =========================================================

    async function waitForPageChange(oldPageNum) {
        const start = Date.now();

        while (Date.now() - start < maxWait) {
            if (isStopped) {
                throw new Error('Stopped by user');
            }

            await waitWhilePaused();
            await sleep(checkInterval);

            const pageInfo = getCurrentPageInfo();
            if (!pageInfo || pageInfo.current === oldPageNum) {
                continue;
            }

            const content = getBookContent();
            if (!content || content.children.length === 0) {
                continue;
            }

            // Wait briefly for Folio DOM + lazy images to finish settling
            await sleep(100);
            await waitForPageMedia();

            updateCounters();
            return pageInfo.current;
        }

        throw new Error(
            `Timed out after ${maxWait / 1000}s waiting for page change`
        );
    }

    // =========================================================
    // WAIT FOR CHAPTER CHANGE
    // =========================================================

    async function waitForChapterReady(oldChapter) {
        const start = Date.now();

        while (Date.now() - start < maxWait) {
            if (isStopped) {
                throw new Error('Stopped by user');
            }

            await waitWhilePaused();
            await sleep(checkInterval);

            const chapter = getCurrentChapterInfo();
            const page = getCurrentPageInfo();
            const content = getBookContent();

            if (
                chapter &&
                page &&
                content &&
                content.children.length > 0 &&
                `${chapter.current}/${chapter.total}` !== oldChapter
            ) {
                await sleep(150);
                await waitForPageMedia();
                updateCounters();
                return `${chapter.current}/${chapter.total}`;
            }
        }

        throw new Error(
            `Timed out after ${maxWait / 1000}s waiting for new chapter`
        );
    }

    // =========================================================
    // SAVE CURRENT PAGE
    // =========================================================

    function saveCurrentPage() {
        const pageInfo = getCurrentPageInfo();
        const content = getBookContent();

        if (!pageInfo || !content) {
            throw new Error('Book elements not found');
        }

        const chapterInfo = getCurrentChapterInfo();
        const pageLabel = `${pageInfo.current} / ${pageInfo.total}`;
        const key = `${chapterInfo?.current ?? chaptersCollected}|${pageInfo.current}`;

        if (key === lastCollectedKey) {
            return false;
        }

        const html = extractPageHTML(content);

        bookCollector.push({
            chapter: chaptersCollected,
            page: pageLabel,
            html
        });

        lastCollectedKey = key;
        pagesCollected++;
        updateCounters();

        return true;
    }

    // =========================================================
    // COLLECT ONE CHAPTER
    // =========================================================

    async function collectCurrentChapter() {
        chaptersCollected++;
        setStatus(`📚 Collecting chapter ${chaptersCollected}`);

        await waitForPageMedia();

        while (true) {
            if (isStopped) {
                throw new Error('Stopped by user');
            }

            await waitWhilePaused();

            // Save page
            saveCurrentPage();

            const pageInfo = getCurrentPageInfo();
            const nextPage = getNextPageButton();

            if (!pageInfo) {
                throw new Error('Page counter not found');
            }

            if (!nextPage) {
                throw new Error('Next Page button not found');
            }

            // Chapter finished (do NOT rely only on nextPage.disabled in Folio)
            if (pageInfo.current >= pageInfo.total || nextPage.disabled) {
                setStatus(`✅ Chapter ${chaptersCollected} complete`);
                break;
            }

            await waitNavigationDelay();
            await waitWhilePaused();

            const oldPageNum = pageInfo.current;
            nextPage.click();

            await waitForPageChange(oldPageNum);
        }
    }

    // =========================================================
    // COLLECT BOOK
    // =========================================================

    async function collectBook() {
        if (isRunning) {
            return;
        }

        readSettings();

        if (isStopped) {
            setStatus('⏹ Run stopped — Clear to start again');
            return;
        }

        isRunning = true;
        isPaused = false;
        isStopped = false;

        bookCollector = [];
        chaptersCollected = 0;
        pagesCollected = 0;
        lastCollectedKey = null;

        updateCounters();
        updateButtons();

        try {
            while (true) {
                if (isStopped) {
                    break;
                }

                await waitWhilePaused();

                await collectCurrentChapter();

                if (
                    chapterLimit !== 'ALL' &&
                    chaptersCollected >= chapterLimit
                ) {
                    setStatus(`✅ Finished ${chaptersCollected} chapter(s)`);
                    break;
                }

                const chapterInfo = getCurrentChapterInfo();
                const chapterNext = getChapterNext();

                if (!chapterInfo || !chapterNext) {
                    throw new Error('Next Chapter button not found');
                }

                if (chapterInfo.current >= chapterInfo.total || chapterNext.disabled) {
                    setStatus(`🏁 End of book — ${chaptersCollected} chapter(s)`);
                    break;
                }

                await waitNavigationDelay();
                await waitWhilePaused();

                const oldChapter = `${chapterInfo.current}/${chapterInfo.total}`;
                setStatus('➡️ Going to next chapter...');

                chapterNext.click();

                await waitForChapterReady(oldChapter);
            }

            if (isStopped) {
                setStatus(`⏹ Stopped — ${pagesCollected} pages collected`);
            } else {
                setStatus(
                    `✅ Done — ${chaptersCollected} chapters, ${pagesCollected} pages`
                );
            }
        } catch (error) {
            console.error(error);
            setStatus(`❌ ${error.message}`);
        } finally {
            isRunning = false;
            isPaused = false;
            updateButtons();
            updateCounters();
        }
    }

    // =========================================================
    // BUILD EXPORT HTML
    // =========================================================

    function buildExportDocument() {
        const htmlBody = bookCollector
            .map((page, index) => {
                const gap =
                    index < bookCollector.length - 1
                        ? '\n<p><br><br></p>\n'
                        : '';
                return `${page.html}${gap}`;
            })
            .join('');

        const fullHTML = `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: system-ui, -apple-system, "Segoe UI", Arial, sans-serif; line-height: 1.6; max-width: 820px; margin: 24px auto; padding: 0 16px; color: #111827; }
        img { max-width: 100%; height: auto; }
        hr { border: none; border-top: 1px solid #d1d5db; margin: 16px 0; }
    </style>
</head>
<body>
${htmlBody}
</body>
</html>`;

        return { htmlBody, fullHTML };
    }

    // =========================================================
    // COPY EVERYTHING
    // =========================================================

    async function copyCollected() {
        if (!bookCollector.length) {
            setStatus('❌ Nothing collected');
            return;
        }

        try {
            const { htmlBody, fullHTML } = buildExportDocument();

            const temp = document.createElement('div');
            temp.innerHTML = htmlBody;
            const plainText = temp.innerText;

            await navigator.clipboard.write([
                new ClipboardItem({
                    'text/html': new Blob([fullHTML], { type: 'text/html' }),
                    'text/plain': new Blob([plainText], { type: 'text/plain' })
                })
            ]);

            setStatus(`📋 Copied ${pagesCollected} pages`);
            console.log('✅ Book copied successfully');
        } catch (error) {
            console.error(error);
            setStatus(`❌ Copy failed: ${error.message}`);
        }
    }

    // =========================================================
    // DOWNLOAD HTML
    // =========================================================

    function downloadCollectedHTML() {
        if (!bookCollector.length) {
            setStatus('❌ Nothing collected');
            return;
        }

        try {
            const { fullHTML } = buildExportDocument();

            const blob = new Blob([fullHTML], {
                type: 'text/html;charset=utf-8'
            });

            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');

            link.href = url;
            link.download = `AUIC-Book-${chaptersCollected}-chapters-${pagesCollected}-pages.html`;

            document.body.appendChild(link);
            link.click();
            link.remove();

            setTimeout(() => URL.revokeObjectURL(url), 1000);

            setStatus(`💾 HTML downloaded — ${pagesCollected} pages`);
            console.log('✅ HTML downloaded successfully');
        } catch (error) {
            console.error(error);
            setStatus(`❌ HTML download failed: ${error.message}`);
        }
    }

    // =========================================================
    // CLEAR
    // =========================================================

    function clearCollected() {
        if (isRunning) {
            setStatus('⛔ Stop the collection before clearing');
            return;
        }

        bookCollector = [];
        chaptersCollected = 0;
        pagesCollected = 0;
        lastCollectedKey = null;
        isStopped = false;

        updateCounters();
        updateButtons();
        setStatus('Ready');
    }

    // =========================================================
    // CREATE UI
    // =========================================================

    function createUI() {
        document.getElementById('auic-book-collector-pro')?.remove();

        panel = document.createElement('div');
        panel.id = 'auic-book-collector-pro';

        panel.innerHTML = `
            <div
                id="auic-drag-header"
                style="
                    cursor:move;
                    display:flex;
                    align-items:center;
                    justify-content:space-between;
                    font-size:18px;
                    font-weight:bold;
                    margin-bottom:10px;
                    padding-bottom:8px;
                    border-bottom:1px solid #333;
                "
            >
                <span id="auic-title">📚 AUIC Book Collector</span>

                <button
                    id="auic-minimize"
                    title="Minimize"
                    style="
                        width:28px;
                        height:28px;
                        padding:0;
                        border:none;
                        border-radius:6px;
                        background:#333;
                        color:white;
                        cursor:pointer;
                        font-size:18px;
                        line-height:1;
                        flex-shrink:0;
                    "
                >
                    −
                </button>
            </div>

            <div
                id="auic-status"
                style="
                    font-size:13px;
                    color:#aaa;
                    line-height:1.4;
                    margin-bottom:10px;
                    min-height:18px;
                "
            >
                Ready
            </div>

            <div id="auic-current-chapter" style="font-size:13px;margin-bottom:3px;">
                Chapter: —
            </div>

            <div id="auic-current-page" style="font-size:13px;margin-bottom:8px;">
                Page: —
            </div>

            <div style="display:flex;justify-content:space-between;font-size:12px;color:#aaa;margin-bottom:4px;">
                <span>Progress</span>
                <span id="auic-progress-text">0%</span>
            </div>

            <div style="width:100%;height:7px;background:#30353b;border-radius:999px;overflow:hidden;margin-bottom:10px;">
                <div
                    id="auic-progress-fill"
                    style="width:0%;height:100%;background:#1976d2;border-radius:999px;transition:width .2s ease;"
                ></div>
            </div>

            <div id="auic-collected-chapters" style="font-size:12px;margin-bottom:2px;">
                Collected chapters: 0
            </div>

            <div id="auic-collected-pages" style="font-size:12px;margin-bottom:12px;">
                Collected pages: 0
            </div>

            <div style="font-size:12px;color:#aaa;margin-bottom:4px;">
                Chapter limit
            </div>

            <div style="display:flex;gap:6px;margin-bottom:9px;">
                <input
                    id="auic-chapter-limit"
                    type="number"
                    min="1"
                    step="1"
                    value="${chapterLimit}"
                    style="flex:1;box-sizing:border-box;padding:7px;border-radius:6px;border:1px solid #555;background:#20252b;color:white;min-width:0;"
                />
                <button
                    id="auic-all"
                    style="width:75px;border:none;border-radius:6px;background:#555;color:white;font-weight:bold;cursor:pointer;"
                >
                    ALL
                </button>
            </div>

            <div style="font-size:12px;color:#aaa;margin-bottom:4px;">
                Navigation delay (ms)
            </div>

            <input
                id="auic-navigation-delay"
                type="number"
                min="0"
                step="100"
                value="${navigationDelay}"
                style="width:100%;box-sizing:border-box;padding:7px;margin-bottom:8px;border-radius:6px;border:1px solid #555;background:#20252b;color:white;"
            />

            <div style="font-size:12px;color:#aaa;margin-bottom:4px;">
                Check interval (ms)
            </div>

            <input
                id="auic-check-interval"
                type="number"
                min="20"
                step="20"
                value="${checkInterval}"
                style="width:100%;box-sizing:border-box;padding:7px;margin-bottom:8px;border-radius:6px;border:1px solid #555;background:#20252b;color:white;"
            />

            <div style="font-size:12px;color:#aaa;margin-bottom:4px;">
                Maximum wait (ms)
            </div>

            <input
                id="auic-max-wait"
                type="number"
                min="1000"
                step="1000"
                value="${maxWait}"
                style="width:100%;box-sizing:border-box;padding:7px;margin-bottom:10px;border-radius:6px;border:1px solid #555;background:#20252b;color:white;"
            />

            <button id="auic-start" style="width:100%;padding:9px;margin-bottom:6px;border:none;border-radius:7px;background:#1976d2;color:white;font-weight:bold;cursor:pointer;">
                ▶ Start
            </button>

            <button id="auic-pause" disabled style="width:100%;padding:9px;margin-bottom:6px;border:none;border-radius:7px;background:#ef6c00;color:white;font-weight:bold;cursor:pointer;">
                ⏸ Pause
            </button>

            <button id="auic-stop" disabled style="width:100%;padding:9px;margin-bottom:6px;border:none;border-radius:7px;background:#c62828;color:white;font-weight:bold;cursor:pointer;">
                ⏹ Stop
            </button>

            <button id="auic-copy" disabled style="width:100%;padding:9px;margin-bottom:6px;border:none;border-radius:7px;background:#2e7d32;color:white;font-weight:bold;cursor:pointer;">
                📋 Copy Collected
            </button>

            <button id="auic-download-html" disabled style="width:100%;padding:9px;margin-bottom:6px;border:none;border-radius:7px;background:#6a4fb3;color:white;font-weight:bold;cursor:pointer;">
                💾 Download HTML
            </button>

            <button id="auic-clear" style="width:100%;padding:7px;border:none;border-radius:7px;background:#444;color:white;font-weight:bold;cursor:pointer;">
                🗑 Clear
            </button>
        `;

        const headerElement = panel.querySelector('#auic-drag-header');
        panelBody = document.createElement('div');

        while (headerElement.nextSibling) {
            panelBody.appendChild(headerElement.nextSibling);
        }

        panel.appendChild(panelBody);

        Object.assign(panel.style, {
            position: 'fixed',
            top: '120px',
            right: '25px',
            zIndex: '999999',
            width: '250px',
            padding: '14px',
            background: '#15191f',
            color: '#fff',
            border: '1px solid #333',
            borderRadius: '12px',
            boxShadow: '0 8px 30px rgba(0,0,0,.45)',
            fontFamily: 'Arial, sans-serif',
            userSelect: 'none'
        });

        document.body.appendChild(panel);

        statusElement = panel.querySelector('#auic-status');
        currentChapterElement = panel.querySelector('#auic-current-chapter');
        currentPageElement = panel.querySelector('#auic-current-page');
        collectedChaptersElement = panel.querySelector('#auic-collected-chapters');
        collectedPagesElement = panel.querySelector('#auic-collected-pages');
        progressFill = panel.querySelector('#auic-progress-fill');
        progressText = panel.querySelector('#auic-progress-text');

        chapterInput = panel.querySelector('#auic-chapter-limit');
        allButton = panel.querySelector('#auic-all');
        navigationInput = panel.querySelector('#auic-navigation-delay');
        checkInput = panel.querySelector('#auic-check-interval');
        maxWaitInput = panel.querySelector('#auic-max-wait');

        startButton = panel.querySelector('#auic-start');
        pauseButton = panel.querySelector('#auic-pause');
        stopButton = panel.querySelector('#auic-stop');
        copyButton = panel.querySelector('#auic-copy');
        downloadHtmlButton = panel.querySelector('#auic-download-html');
        clearButton = panel.querySelector('#auic-clear');
        minimizeButton = panel.querySelector('#auic-minimize');

        // Chapter limit events
        chapterInput.addEventListener('change', () => {
            if (chapterInput.disabled) return;

            let value = Number.parseInt(chapterInput.value, 10);
            if (!Number.isFinite(value) || value < 1) value = 1;

            const info = getCurrentChapterInfo();
            if (info?.total) value = Math.min(value, info.total);

            chapterLimit = value;
            chapterInput.value = value;
        });

        chapterInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                chapterInput.blur();
            }
        });

        allButton.onclick = () => {
            if (chapterInput.disabled) {
                setNumberMode();
            } else {
                setAllMode();
            }
        };

        // Minimize / Restore
        minimizeButton.onclick = event => {
            event.stopPropagation();
            isMinimized = !isMinimized;

            if (isMinimized) {
                panelBody.style.display = 'none';
                panel.style.width = '44px';
                panel.style.padding = '0';
                panel.style.borderRadius = '10px';

                headerElement.style.marginBottom = '0';
                headerElement.style.padding = '0';
                headerElement.style.borderBottom = 'none';
                headerElement.style.width = '44px';
                headerElement.style.height = '44px';
                headerElement.style.justifyContent = 'center';
                headerElement.style.cursor = 'move';

                panel.querySelector('#auic-title').style.display = 'none';
                minimizeButton.textContent = '📚';
                minimizeButton.title = 'Restore';
                minimizeButton.style.width = '44px';
                minimizeButton.style.height = '44px';
                minimizeButton.style.background = 'transparent';
            } else {
                panelBody.style.display = 'block';
                panel.style.width = '250px';
                panel.style.padding = '14px';
                panel.style.borderRadius = '12px';

                headerElement.style.marginBottom = '10px';
                headerElement.style.padding = '';
                headerElement.style.paddingBottom = '8px';
                headerElement.style.borderBottom = '1px solid #333';
                headerElement.style.width = '';
                headerElement.style.height = '';
                headerElement.style.justifyContent = 'space-between';

                panel.querySelector('#auic-title').style.display = '';
                minimizeButton.textContent = '−';
                minimizeButton.title = 'Minimize';
                minimizeButton.style.width = '28px';
                minimizeButton.style.height = '28px';
                minimizeButton.style.background = '#333';
            }
        };

        navigationInput.addEventListener('change', readSettings);
        checkInput.addEventListener('change', readSettings);
        maxWaitInput.addEventListener('change', readSettings);

        startButton.onclick = () => {
            if (isRunning) return;
            if (isStopped) {
                setStatus('⏹ This run is stopped. Press Clear to start a new run.');
                return;
            }
            collectBook();
        };

        pauseButton.onclick = () => {
            if (!isRunning) return;
            isPaused = !isPaused;
            if (isPaused) {
                pauseButton.textContent = '▶ Resume';
                setStatus('⏸ Paused');
            } else {
                pauseButton.textContent = '⏸ Pause';
                setStatus('▶ Resuming...');
            }
            updateButtons();
        };

        stopButton.onclick = () => {
            if (!isRunning) return;
            isStopped = true;
            isPaused = false;
            setStatus('⏹ Stopping...');
            updateButtons();
        };

        copyButton.onclick = () => copyCollected();
        downloadHtmlButton.onclick = () => downloadCollectedHTML();
        clearButton.onclick = () => clearCollected();

        updateButtons();
        updateCounters();

        // Dragging
        const header = panel.querySelector('#auic-drag-header');
        let dragging = false;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;

        header.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            if (event.target.closest('#auic-minimize')) return;

            dragging = true;
            const rect = panel.getBoundingClientRect();
            startX = event.clientX;
            startY = event.clientY;
            startLeft = rect.left;
            startTop = rect.top;

            panel.style.left = `${startLeft}px`;
            panel.style.top = `${startTop}px`;
            panel.style.right = 'auto';

            header.setPointerCapture(event.pointerId);
            event.preventDefault();
        });

        header.addEventListener('pointermove', event => {
            if (!dragging) return;

            const deltaX = event.clientX - startX;
            const deltaY = event.clientY - startY;

            const rect = panel.getBoundingClientRect();
            const maxLeft = window.innerWidth - rect.width;
            const maxTop = window.innerHeight - rect.height;

            const newLeft = Math.max(0, Math.min(startLeft + deltaX, Math.max(0, maxLeft)));
            const newTop = Math.max(0, Math.min(startTop + deltaY, Math.max(0, maxTop)));

            panel.style.left = `${newLeft}px`;
            panel.style.top = `${newTop}px`;
        });

        header.addEventListener('pointerup', event => {
            dragging = false;
            try {
                header.releasePointerCapture(event.pointerId);
            } catch (_) {}
        });

        header.addEventListener('pointercancel', () => {
            dragging = false;
        });
    }

    // =========================================================
    // BUTTON STATE
    // =========================================================

    function updateButtons() {
        if (!startButton) return;

        startButton.disabled = isRunning || isStopped;
        pauseButton.disabled = !isRunning;
        stopButton.disabled = !isRunning;
        copyButton.disabled = bookCollector.length === 0;
        downloadHtmlButton.disabled = bookCollector.length === 0;
        clearButton.disabled = isRunning;

        pauseButton.textContent = isPaused ? '▶ Resume' : '⏸ Pause';

        for (const btn of [
            startButton,
            pauseButton,
            stopButton,
            copyButton,
            downloadHtmlButton,
            clearButton
        ]) {
            btn.style.opacity = btn.disabled ? '0.5' : '1';
        }
    }

    // =========================================================
    // WAIT FOR BOOK
    // =========================================================

    function waitForBook() {
        const pageInfo = getCurrentPageInfo();
        const content = getBookContent();

        if (pageInfo && content) {
            createUI();
            console.log('📚 AUIC Book Collector 2.0.0 ready');
            return;
        }

        setTimeout(waitForBook, 500);
    }

    waitForBook();
})();
