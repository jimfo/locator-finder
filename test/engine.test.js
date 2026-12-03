const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');
const { Builder, By } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const engineSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'locator-engine.js'), 'utf8');
const fixtureUrl = pathToFileURL(path.join(__dirname, 'fixtures', 'login-page.html')).href;

describe('locator engine', function () {
  this.timeout(30000);
  let driver;

  // One browser for the whole file: these tests only read the page, they don't change it
  before(async () => {
    const options = new chrome.Options();
    if ((process.env.HEADLESS || '').trim() === 'true') options.addArguments('--headless=new');
    driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
    await driver.get(fixtureUrl);
    await driver.executeScript(engineSource); // injects window.LocatorEngine into the page
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  // Finds an element with Selenium, then asks the engine for its locators
  async function locate(cssSelector) {
    const element = await driver.findElement(By.css(cssSelector));
    return driver.executeScript('return window.LocatorEngine.getLocators(arguments[0]);', element);
  }

  it('prefers a test attribute over an id', async () => {
    const { best } = await locate('#login-button');
    assert.strictEqual(best.strategy, 'data-test');
    assert.strictEqual(best.css, '[data-test="login"]');
  });

  it('uses a stable id when there is no test attribute', async () => {
    const { best } = await locate('#user-name');
    assert.strictEqual(best.strategy, 'id');
  });

  it('skips a generated-looking id and falls back to aria-label', async () => {
    const { best } = await locate('.search');
    assert.strictEqual(best.strategy, 'aria-label');
  });

  it('flags a text locator that matches several elements, and falls back to a full path', async () => {
    const { best, candidates } = await locate('.row:first-of-type .del');
    const text = candidates.find(candidate => candidate.strategy === 'text');
    assert.strictEqual(text.matches, 2);
    assert.strictEqual(text.unique, false);
    assert.strictEqual(best.strategy, 'absolute-xpath');
  });
});