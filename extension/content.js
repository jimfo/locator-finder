// Shows a hover highlight and a results panel, using the engine to find locators.
// Injected on demand by background.js. The panel lives in its own shadow root,
// so the page's styles can't change it and its clicks aren't treated as picks.
// The panel has two states: picking (hover and click collect locators) and paused
// (the page behaves normally and the last result stays available to copy).
(function () {
  if (window.__locatorFinder) return;

  const engine = window.LocatorEngine;
  const formats = window.LocatorFormatters;
  let host = null;
  let overlay = null;
  let panel = null;
  let picking = false;
  let lastPick = null;

  const STYLE = `
    .overlay { position: fixed; pointer-events: none; z-index: 2147483646; box-sizing: border-box;
      border: 2px solid #1a73e8; background: rgba(26, 115, 232, 0.15); }
    .overlay[hidden] { display: none; }
    .panel { position: fixed; right: 12px; bottom: 12px; width: 440px; max-height: 70vh; overflow: auto;
      z-index: 2147483647; box-sizing: border-box; padding: 12px; background: #fff; color: #202124;
      border: 1px solid #dadce0; border-radius: 8px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
      font: 13px/1.4 system-ui, sans-serif; }
    .panel.paused { width: 280px; }
    .bar, .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .buttons { display: flex; gap: 6px; }
    .badge { margin-left: 6px; padding: 1px 6px; border-radius: 10px; font-size: 11px;
      background: #e6f4ea; color: #137333; }
    .badge.paused { background: #fef7e0; color: #b06000; }
    .row { margin: 8px 0; }
    .label { font-weight: 600; }
    pre { margin: 4px 0; padding: 6px; background: #f1f3f4; border-radius: 4px;
      font: 12px/1.4 ui-monospace, Consolas, monospace; white-space: pre-wrap; word-break: break-all; }
    button { font: inherit; cursor: pointer; }
    .ok { color: #137333; }
    .warn { color: #b3261e; }
    .note { color: #5f6368; }
    table { width: 100%; border-collapse: collapse; font: 12px/1.4 ui-monospace, Consolas, monospace; }
    td { padding: 2px 4px; border-top: 1px solid #e8eaed; word-break: break-all; vertical-align: top; }
  `;

  // Page text goes in through textContent, never innerHTML, since attribute values
  // come from the page and could contain markup
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // True for events that happen inside our own panel (the closed root hides what is inside it,
  // but the host element still appears in the event path)
  function isOurs(event) {
    return host !== null && event.composedPath().includes(host);
  }

  // Tells background.js about changes so the state survives page loads. If the extension was
  // reloaded in the meantime, the message fails and that is fine
  function notify(message) {
    try {
      const sent = chrome.runtime.sendMessage(message);
      if (sent && sent.catch) sent.catch(() => {});
    } catch (err) {
      // extension context is gone
    }
  }

  function header() {
    const bar = el('div', 'bar');
    const title = el('div');
    title.append(el('strong', '', 'Locator Finder'));
    title.append(el('span', picking ? 'badge' : 'badge paused', picking ? 'On' : 'Paused'));

    const buttons = el('div', 'buttons');
    const toggleButton = el('button', '', picking ? 'Pause' : 'Resume');
    toggleButton.addEventListener('click', () => setPicking(!picking));
    const closeButton = el('button', '', 'Close');
    closeButton.addEventListener('click', () => {
      close();
      notify({ type: 'closed' });
    });
    buttons.append(toggleButton, closeButton);

    bar.append(title, buttons);
    return bar;
  }

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      // Some pages block the clipboard API, so fall back to selecting and copying
      const area = document.createElement('textarea');
      area.value = text;
      panel.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1200);
  }

  function formatRow(label, text) {
    const row = el('div', 'row');
    const top = el('div', 'top');
    top.append(el('span', 'label', label));
    const copy = el('button', '', 'Copy');
    copy.addEventListener('click', () => copyText(text, copy));
    top.append(copy);
    row.append(top, el('pre', '', text));
    return row;
  }

  function candidatesTable(candidates) {
    const details = el('details');
    details.append(el('summary', '', 'All candidates for this element'));
    const table = el('table');
    for (const candidate of candidates) {
      const row = el('tr');
      row.append(
        el('td', '', candidate.strategy),
        el('td', '', candidate.css || candidate.xpath),
        el('td', '', candidate.unique ? 'unique' : `${candidate.matches} matches`)
      );
      table.append(row);
    }
    details.append(table);
    return details;
  }

  // The result of one click, as a list of elements for the panel
  function pickView(pick) {
    const nodes = [];
    if (pick.path) {
      nodes.push(el('p', pick.verified ? 'ok' : 'warn',
        pick.verified
          ? 'Verified: this finds exactly this element.'
          : 'Not verified: this did not find the element again.'));
      nodes.push(formatRow('Selenium (JavaScript)', formats.selenium(pick.path)));
      nodes.push(formatRow('Playwright', formats.playwright(pick.path)));
      nodes.push(formatRow(pick.path.length > 1 ? 'Path, outermost first' : 'Locator', formats.raw(pick.path)));
    } else {
      nodes.push(el('p', 'warn', 'No unique locator found for this element.'));
    }
    if (pick.insideShadow) {
      nodes.push(el('p', 'note', 'This element is inside a shadow root, so the locator has one step per level.'));
    }
    nodes.push(candidatesTable(pick.candidates));
    return nodes;
  }

  // Draws the panel for the current state
  function render() {
    panel.className = picking ? 'panel' : 'panel paused';
    const children = [header()];

    if (picking) {
      if (lastPick) children.push(...pickView(lastPick));
      else children.push(el('p', '', 'Hover over the page, then click an element. The page will not react to the click.'));
    } else {
      children.push(el('p', 'note', 'Paused. Use the page normally, then click Resume to collect more locators.'));
      if (lastPick) {
        const details = el('details');
        details.append(el('summary', '', 'Last result'));
        details.append(...pickView(lastPick));
        children.push(details);
      }
    }
    panel.replaceChildren(...children);
  }

  function onMove(event) {
    const target = isOurs(event) ? null : engine.targetOf(event);
    if (!target) {
      overlay.hidden = true;
      return;
    }
    const box = target.getBoundingClientRect();
    overlay.style.left = `${box.left}px`;
    overlay.style.top = `${box.top}px`;
    overlay.style.width = `${box.width}px`;
    overlay.style.height = `${box.height}px`;
    overlay.hidden = false;
  }

  function startPicking() {
    engine.startPicker({
      blockPageActions: true,
      ignore: isOurs,
      onPick: pick => {
        lastPick = pick;
        render();
      },
    });
    document.addEventListener('mousemove', onMove, true);
    picking = true;
  }

  function stopPicking() {
    engine.stopPicker();
    document.removeEventListener('mousemove', onMove, true);
    if (overlay) overlay.hidden = true;
    picking = false;
  }

  // Called from the Pause and Resume button
  function setPicking(value) {
    if (value) startPicking();
    else stopPicking();
    render();
    notify({ type: 'picking', value });
  }

  function buildPanel() {
    host = document.createElement('div');
    host.style.cssText = 'all: initial;';
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    overlay = el('div', 'overlay');
    overlay.hidden = true;
    panel = el('div', 'panel');
    root.append(style, overlay, panel);
    document.documentElement.appendChild(host);
  }

  // Safe to call more than once: it shows the panel if needed, and sets picking or paused
  function open(shouldPick) {
    if (!host) buildPanel();
    if (shouldPick && !picking) startPicking();
    if (!shouldPick && picking) stopPicking();
    render();
  }

  function close() {
    if (picking) stopPicking();
    if (host) host.remove();
    host = null;
    overlay = null;
    panel = null;
    lastPick = null;
  }

  window.__locatorFinder = { open, close };
})();