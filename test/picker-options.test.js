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

describe('locator engine: picker options', function () {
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

  function elementThrough(selectors) {
    return driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return element;
    `, selectors);
  }

  it('calls onPick with the locators of the clicked element', async () => {
    await driver.executeScript(`
      window.__picked = null;
      window.LocatorEngine.startPicker({ onPick: pick => { window.__picked = pick.best.strategy; } });
    `);
    await (await elementThrough(['#outside-btn'])).click();
    assert.strictEqual(await driver.executeScript('return window.__picked;'), 'data-test');
  });

  it('leaves alone any event that the ignore function rejects', async () => {
    await driver.executeScript(`
      window.__pageReacted = false;
      document.getElementById('outside-btn').addEventListener('click', () => { window.__pageReacted = true; });
      window.LocatorEngine.startPicker({
        blockPageActions: true,
        ignore: event => event.composedPath()[0].id === 'outside-btn'
      });
    `);
    await (await elementThrough(['#outside-btn'])).click();
    assert.strictEqual(await driver.executeScript('return window.__pageReacted;'), true);
    assert.strictEqual(await driver.executeScript('return window.LocatorEngine.getLastPick();'), null);
  });

  it('targetOf returns the real element inside a shadow root', async () => {
    await driver.executeScript(`
      window.__targetId = null;
      document.addEventListener('click', event => {
        const target = window.LocatorEngine.targetOf(event);
        window.__targetId = target && target.id;
      }, true);
    `);
    await (await elementThrough(['app-shell', '#save-btn'])).click();
    assert.strictEqual(await driver.executeScript('return window.__targetId;'), 'save-btn');
  });
});