// Runs when you click the toolbar icon. The scripts are injected into the current tab
// on demand, so the extension does nothing on pages where you haven't clicked it.
chrome.action.onClicked.addListener(async tab => {
  try {
    // Inject only once per page load; later clicks just turn the finder on or off
    const [{ result: loaded }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => Boolean(window.__locatorFinder),
    });
    if (!loaded) {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['locator-engine.js', 'formatters.js', 'content.js'],
      });
    }
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__locatorFinder.toggle(),
    });
  } catch (err) {
    // Chrome blocks extensions on pages like chrome:// and the Web Store
    console.warn('Locator Finder cannot run on this page:', err.message);
  }
});