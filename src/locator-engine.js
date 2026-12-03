// Runs inside the web page. Given an element, returns ranked locator candidates, each one
// checked against the live page, plus a path that also works for elements inside open shadow roots.
(function () {
  // Attributes that teams add specifically for testing, so they rarely change
  const TEST_ATTRIBUTES = ['data-test', 'data-testid', 'data-qa', 'data-cy'];
  const SHADOW_ROOT = 11; // the nodeType of a shadow root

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

  // Last resort in the main page: the full path from the root, such as /html[1]/body[1]/div[2]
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

  // XPath cannot search inside shadow roots, so there the last resort is a CSS path
  // from the root down, such as div:nth-of-type(1) > button:nth-of-type(1)
  function structuralCss(element, root) {
    const parts = [];
    for (let node = element; node && node !== root && node.nodeType === 1; node = node.parentNode) {
      let index = 1;
      for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.tagName === node.tagName) index++;
      }
      parts.unshift(`${node.tagName.toLowerCase()}:nth-of-type(${index})`);
    }
    return parts.join(' > ');
  }

  // Candidates for one element, relative to the root it lives in (the page or a shadow root),
  // listed from most to least stable
  function buildCandidates(element, root) {
    const tag = element.tagName.toLowerCase();
    const inShadow = root.nodeType === SHADOW_ROOT;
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

    // Text locators use XPath, which only works in the main page
    if (!inShadow && ['button', 'a', 'label'].includes(tag)) {
      const text = element.textContent.trim();
      const literal = text && text.length <= 50 ? xpathLiteral(text) : null;
      if (literal) candidates.push({ strategy: 'text', xpath: `//${tag}[normalize-space(.)=${literal}]` });
    }

    // Custom elements (names with a hyphen) are often unique, such as <app-shell>
    if (tag.includes('-')) candidates.push({ strategy: 'tag', css: tag });

    candidates.push(
      inShadow
        ? { strategy: 'css-path', css: structuralCss(element, root) }
        : { strategy: 'absolute-xpath', xpath: absoluteXPath(element) }
    );
    return candidates;
  }

  function xpathMatches(xpath) {
    const snapshot = document.evaluate(xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    const nodes = [];
    for (let i = 0; i < snapshot.snapshotLength; i++) nodes.push(snapshot.snapshotItem(i));
    return nodes;
  }

  // Finds everything a locator matches inside one scope (the page or a shadow root)
  function matchesIn(locator, scope) {
    try {
      if (locator.css) return Array.from(scope.querySelectorAll(locator.css));
      if (locator.xpath && scope === document) return xpathMatches(locator.xpath);
    } catch (err) {
      // an invalid selector matches nothing
    }
    return [];
  }

  // A usable locator matches exactly one element within its root, and it is the one we want
  function verify(element, candidate, root) {
    const nodes = matchesIn(candidate, root);
    return { ...candidate, matches: nodes.length, unique: nodes.length === 1 && nodes[0] === element };
  }

  function locateWithinRoot(element) {
    const root = element.getRootNode();
    const candidates = buildCandidates(element, root).map(candidate => verify(element, candidate, root));
    const best = candidates.find(candidate => candidate.unique) || null;
    return { candidates, best };
  }

  // From the element up through every shadow root: one locator per level, outermost first.
  // Returns null if some level cannot be identified
  function buildPath(element) {
    const path = [];
    let node = element;
    while (node) {
      const { best } = locateWithinRoot(node);
      if (!best) return null;
      const step = { strategy: best.strategy };
      if (best.css) step.css = best.css;
      else step.xpath = best.xpath;
      path.unshift(step);

      const root = node.getRootNode();
      node = root.nodeType === SHADOW_ROOT ? root.host : null;
    }
    return path;
  }

  // Follows a path from the top of the page, stepping into each element's open shadow root.
  // Returns the element, or null if any step matches zero or several elements
  function resolve(path) {
    let scope = document;
    let element = null;
    for (const step of path) {
      if (!scope) return null;
      const matches = matchesIn(step, scope);
      if (matches.length !== 1) return null;
      element = matches[0];
      scope = element.shadowRoot; // null when there is no open shadow root
    }
    return element;
  }

  // `best` and `candidates` describe the element within its own root only. Inside a shadow
  // root, that is not enough to find it on the page, so use `path` (and check `verified`)
  function getLocators(element) {
    const { candidates, best } = locateWithinRoot(element);
    const path = buildPath(element);
    const verified = path !== null && resolve(path) === element;
    return { best, candidates, path, verified, insideShadow: element.getRootNode().nodeType === SHADOW_ROOT };
  }

  // ---- Picking elements ----
  let pickerHandler = null;
  let pickerEvents = [];
  let lastPick = null;

  // The element that was really under the pointer. A plain event.target is retargeted to the
  // outer host of a shadow root, but composedPath()[0] is the real element (open roots only)
  function targetOf(event) {
    const target = event.composedPath()[0];
    return target instanceof Element ? target : null;
  }

  // Listens for clicks anywhere on the page. Options:
  //   blockPageActions: the page never sees the click (and the mouse and pointer events around it)
  //   ignore(event):    return true to leave an event alone, such as clicks on a tool's own panel
  //   onPick(pick, element): called with the locators after every click
  function startPicker(options) {
    stopPicker();
    const settings = options || {};
    pickerEvents = settings.blockPageActions
      ? ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']
      : ['click'];

    pickerHandler = event => {
      if (settings.ignore && settings.ignore(event)) return;
      const target = targetOf(event);
      if (!target) return;
      if (settings.blockPageActions) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (event.type !== 'click') return;
      lastPick = getLocators(target);
      if (settings.onPick) settings.onPick(lastPick, target);
    };

    // The capture phase runs first, before any handler the page has registered
    for (const type of pickerEvents) document.addEventListener(type, pickerHandler, true);
  }

  function stopPicker() {
    if (pickerHandler) {
      for (const type of pickerEvents) document.removeEventListener(type, pickerHandler, true);
    }
    pickerHandler = null;
    pickerEvents = [];
  }

  function getLastPick() {
    return lastPick;
  }

  window.LocatorEngine = { getLocators, resolve, targetOf, startPicker, stopPicker, getLastPick };
})();