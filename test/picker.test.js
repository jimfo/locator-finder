const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');
const { Builder } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const engineSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'locator-engine.js'), 'utf8');
const fixtureUrl = pathToFileURL(path.join(__dirname, 'fixtures', 'shadow-page.html')).href;

// Page-side code that walks a list of CSS selectors, stepping into each element's shadow root
const WALK = `
  let scope = document;
  let element = null;
  for (const selector of selectors) {
    element = scope.querySelector(selector);
    scope = element.shadowRoot;
  }
`;

describe('locator engine: click picker', function () {
  this.timeout(30000);
  let driver;

  before(async () => {
    const options = new chrome.Options();
    if ((process.env.HEADLESS || '').trim() === 'true') options.addArguments('--headless=new');
    driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  // A fresh page and a fresh engine for every test, so listeners never carry over
  beforeEach(async () => {
    await driver.get(fixtureUrl);
    await driver.executeScript(engineSource);
  });

  // Returns a real element (even inside shadow roots) so Selenium can click it
  function elementThrough(selectors) {
    return driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return element;
    `, selectors);
  }

  function lastPick() {
    return driver.executeScript('return window.LocatorEngine.getLastPick();');
  }

  it('gives a normal locator when a light DOM element is clicked', async () => {
    await driver.executeScript('window.LocatorEngine.startPicker();');
    await (await elementThrough(['#outside-btn'])).click();
    const pick = await lastPick();
    assert.strictEqual(pick.best.strategy, 'data-test');
    assert.strictEqual(pick.verified, true);
  });

  it('identifies the real element clicked inside a shadow root', async () => {
    const selectors = ['app-shell', 'user-card:nth-of-type(2)', '.action'];
    await driver.executeScript('window.LocatorEngine.startPicker();');
    await (await elementThrough(selectors)).click();

    const pick = await lastPick();
    assert.strictEqual(pick.insideShadow, true);
    assert.strictEqual(pick.path.length, 3);
    assert.strictEqual(pick.verified, true);

    // The path must lead back to exactly the element that was clicked
    const same = await driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return window.LocatorEngine.resolve(window.LocatorEngine.getLastPick().path) === element;
    `, selectors);
    assert.strictEqual(same, true);
  });

  it('shows why a plain click listener is not enough', async () => {
    // A normal listener on the document sees only the outer host element
    await driver.executeScript(`
      window.__plainTarget = null;
      document.addEventListener('click', event => { window.__plainTarget = event.target.tagName; });
      window.LocatorEngine.startPicker();
    `);
    await (await elementThrough(['app-shell', '#save-btn'])).click();

    assert.strictEqual(await driver.executeScript('return window.__plainTarget;'), 'APP-SHELL');
    const pick = await lastPick();
    assert.strictEqual(pick.path.length, 2);
    assert.strictEqual(pick.verified, true);
  });

  it('can stop the page from reacting to the click', async () => {
    await driver.executeScript(`
      window.__pageReacted = false;
      document.getElementById('outside-btn').addEventListener('click', () => { window.__pageReacted = true; });
      window.LocatorEngine.startPicker({ blockPageActions: true });
    `);
    await (await elementThrough(['#outside-btn'])).click();

    assert.strictEqual(await driver.executeScript('return window.__pageReacted;'), false);
    assert.strictEqual((await lastPick()).best.strategy, 'data-test');
  });

  it('stops picking after stopPicker is called', async () => {
    await driver.executeScript('window.LocatorEngine.startPicker(); window.LocatorEngine.stopPicker();');
    await (await elementThrough(['#outside-btn'])).click();
    assert.strictEqual(await lastPick(), null);
  });
});