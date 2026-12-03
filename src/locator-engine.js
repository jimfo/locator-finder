// Runs inside the web page. Given an element, returns ranked locator candidates,
// each one checked against the live page: how many elements it matches, and
// whether it matches exactly the target element.
(function () {
    // Attributes that teams add specifically for testing, so they rarely change
    const TEST_ATTRIBUTES = ['data-test', 'data-testid', 'data-qa', 'data-cy'];

    function quote(value) {
        return `"${value.replace(/["\\]/g, '\\$&')}"`;
    }

    // Ids with long digit runs or hash-like strings tend to change on every page load
    function looksGenerated(id) {
        return /\d{4,}/.test(id) || /^[a-f0-9-]{20,}$/i.test(id);
    }

    function xpathLiteral(text) {
        if (!text.includes('"')) return `"${text}"`;
        if (!text.includes("'")) return `'${text}'`;
        return null; // contains both kinds of quote, so skip the text locator
    }

    // Last resort: the full path from the root, such as /html[1]/body[1]/div[2]/button[1]
    function absoluteXPath(element) {
        const parts = [];
        for (let node = element; node && node.nodeType === 1; node = node.parentNode) {
            let index = 1;
            for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
                if (sibling.tagName === node.tagName) index++;
            }
            parts.unshift(`${node.tagName.toLowerCase()}[${index}]`);
        }
        return '/' + parts.join('/');
    }

    // Candidates are listed from most to least stable
    function buildCandidates(element) {
        const tag = element.tagName.toLowerCase();
        const candidates = [];

        for (const attribute of TEST_ATTRIBUTES) {
            const value = element.getAttribute(attribute);
            if (value) candidates.push({ strategy: attribute, css: `[${attribute}=${quote(value)}]` });
        }

        if (element.id && !looksGenerated(element.id)) {
            candidates.push({ strategy: 'id', css: `#${CSS.escape(element.id)}` });
        }

        const name = element.getAttribute('name');
        if (name) candidates.push({ strategy: 'name', css: `${tag}[name=${quote(name)}]` });

        const ariaLabel = element.getAttribute('aria-label');
        if (ariaLabel) candidates.push({ strategy: 'aria-label', css: `[aria-label=${quote(ariaLabel)}]` });

        if (['button', 'a', 'label'].includes(tag)) {
            const text = element.textContent.trim();
            const literal = text && text.length <= 50 ? xpathLiteral(text) : null;
            if (literal) candidates.push({ strategy: 'text', xpath: `//${tag}[normalize-space(.)=${literal}]` });
        }

        candidates.push({ strategy: 'absolute-xpath', xpath: absoluteXPath(element) });
        return candidates;
    }

    // Finds everything the candidate matches on the live page
    function findMatches(candidate) {
        try {
            if (candidate.css) return Array.from(document.querySelectorAll(candidate.css));
            const snapshot = document.evaluate(
                candidate.xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null
            );
            const nodes = [];
            for (let i = 0; i < snapshot.snapshotLength; i++) nodes.push(snapshot.snapshotItem(i));
            return nodes;
        } catch (err) {
            return []; // an invalid selector matches nothing
        }
    }

    // A usable locator matches exactly one element, and it is the one we want
    function verify(element, candidate) {
        const nodes = findMatches(candidate);
        return { ...candidate, matches: nodes.length, unique: nodes.length === 1 && nodes[0] === element };
    }

    function getLocators(element) {
        const candidates = buildCandidates(element).map(candidate => verify(element, candidate));
        const best = candidates.find(candidate => candidate.unique) || null;
        return { best, candidates };
    }

    window.LocatorEngine = { getLocators };
})();