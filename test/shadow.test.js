const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');
const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const engineSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'locator-engine.js'), 'utf8');
const fixtureUrl = pathToFileURL(path.join(__dirname, 'fixtures', 'shadow-page.html')).href;

// Page-side code that walks a list of CSS selectors, stepping into each element's
// shadow root in between. It runs inside the page, so no element objects cross back to Selenium
const WALK = `
  let scope = document;
  let element = null;
  for (const selector of selectors) {
    element = scope.querySelector(selector);
    scope = element.shadowRoot;
  }
`;

describe('locator engine: shadow DOM', function () {
  this.timeout(30000);
  let driver;

  before(async () => {
    const options = new chrome.Options();
    if ((process.env.HEADLESS || '').trim() === 'true') options.addArguments('--headless=new');
    driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
    await driver.get(fixtureUrl);
    await driver.executeScript(engineSource);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  function locateThrough(selectors) {
    return driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return window.LocatorEngine.getLocators(element);
    `, selectors);
  }

  it('still gives a normal locator for an element outside any shadow root', async () => {
    const result = await locateThrough(['#outside-btn']);
    assert.strictEqual(result.insideShadow, false);
    assert.strictEqual(result.best.strategy, 'data-test');
    assert.strictEqual(result.path.length, 1);
    assert.strictEqual(result.verified, true);
  });

  it('builds a path through one shadow root', async () => {
    const result = await locateThrough(['app-shell', '#save-btn']);
    assert.strictEqual(result.insideShadow, true);
    assert.deepStrictEqual(result.path[0], { strategy: 'tag', css: 'app-shell' });
    assert.strictEqual(result.path[1].strategy, 'id');
    assert.strictEqual(result.verified, true);
  });

  it('builds a path through nested shadow roots', async () => {
    const result = await locateThrough(['app-shell', 'user-card:nth-of-type(2)', '.action']);
    assert.strictEqual(result.path.length, 3);
    assert.strictEqual(result.path[1].strategy, 'css-path');
    assert.strictEqual(result.path[1].css, 'user-card:nth-of-type(2)');
    assert.strictEqual(result.verified, true);
  });

  it('tells apart identical inner elements by their host elements', async () => {
    const first = await locateThrough(['app-shell', 'user-card:nth-of-type(1)', '#email']);
    const second = await locateThrough(['app-shell', 'user-card:nth-of-type(2)', '#email']);
    assert.deepStrictEqual(first.path[2], second.path[2]);      // the inner locator is the same
    assert.notDeepStrictEqual(first.path[1], second.path[1]);   // the hosts are what differ
    assert.strictEqual(first.verified, true);
    assert.strictEqual(second.verified, true);
  });

  it('finds the same element again after the page reloads', async () => {
    const selectors = ['app-shell', 'user-card:nth-of-type(2)', '.action'];
    const { path: locatorPath } = await locateThrough(selectors);
    await driver.navigate().refresh();
    await driver.executeScript(engineSource); // reloading clears the injected engine
    const same = await driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return window.LocatorEngine.resolve(arguments[1]) === element;
    `, selectors, locatorPath);
    assert.strictEqual(same, true);
  });
});