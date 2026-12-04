// Runs the toolbar icon, and remembers which tabs have the finder open so it can come back
// after a page loads. State lives in chrome.storage.session, which survives the service
// worker being stopped and restarted, and is cleared when the browser closes.
const FILES = ['locator-engine.js', 'formatters.js', 'content.js'];
const keyFor = tabId => `finder-${tabId}`;

async function getState(tabId) {
  const key = keyFor(tabId);
  return (await chrome.storage.session.get(key))[key] || null;
}

function setState(tabId, state) {
  return chrome.storage.session.set({ [keyFor(tabId)]: state });
}

function clearState(tabId) {
  return chrome.storage.session.remove(keyFor(tabId));
}

// Injects the scripts once per page load. A reload removes them, so this runs again then
async function ensureLoaded(tabId) {
  const [{ result: loaded }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => Boolean(window.__locatorFinder),
  });
  if (!loaded) await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
}

function openFinder(tabId, picking) {
  return chrome.scripting.executeScript({
    target: { tabId },
    func: shouldPick => window.__locatorFinder.open(shouldPick),
    args: [picking],
  });
}

function closeFinder(tabId) {
  return chrome.scripting.executeScript({
    target: { tabId },
    func: () => { if (window.__locatorFinder) window.__locatorFinder.close(); },
  });
}

// The toolbar icon opens the finder on this tab, or closes it if it is already open
chrome.action.onClicked.addListener(async tab => {
  try {
    if (await getState(tab.id)) {
      await clearState(tab.id);
      await closeFinder(tab.id);
      return;
    }
    await ensureLoaded(tab.id);            // fails on pages Chrome blocks, before any state is saved
    await setState(tab.id, { picking: true });
    await openFinder(tab.id, true);
  } catch (err) {
    console.warn('Locator Finder cannot run on this page:', err.message);
  }
});

// After a page finishes loading, bring the finder back on tabs where it was open,
// in the same state (picking or paused) as before
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status !== 'complete') return;
  try {
    const state = await getState(tabId);
    if (!state) return;
    await ensureLoaded(tabId);
    await openFinder(tabId, state.picking);
  } catch (err) {
    console.warn('Locator Finder could not reopen on this page:', err.message);
  }
});

// The panel tells us when you pause, resume, or close it
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  if (message.type === 'picking') setState(sender.tab.id, { picking: Boolean(message.value) });
  if (message.type === 'closed') clearState(sender.tab.id);
});

chrome.tabs.onRemoved.addListener(tabId => {
  clearState(tabId);
});