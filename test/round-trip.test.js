const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { pathToFileURL } = require('url');
const { Builder, By } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const formatters = require('../src/formatters');

const engineSource = fs.readFileSync(path.join(__dirname, '..', 'src', 'locator-engine.js'), 'utf8');
const fixtureUrl = name => pathToFileURL(path.join(__dirname, 'fixtures', name)).href;

// Lets the test run the generated code, which contains `await`, as if it were a function body
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

// Page-side code that walks a list of CSS selectors, stepping into each element's shadow root.
// It is how the test says "this is the element I mean", independently of the engine
const WALK = `
  let scope = document;
  let element = null;
  for (const selector of selectors) {
    element = scope.querySelector(selector);
    scope = element.shadowRoot;
  }
`;

const cases = [
  { name: 'data-test attribute', page: 'login-page.html', selectors: ['#login-button'] },
  { name: 'id', page: 'login-page.html', selectors: ['#user-name'] },
  { name: 'aria-label', page: 'login-page.html', selectors: ['.search'] },
  { name: 'absolute XPath fallback', page: 'login-page.html', selectors: ['.row:first-of-type .del'] },
  { name: 'light DOM next to shadow DOM', page: 'shadow-page.html', selectors: ['#outside-btn'] },
  { name: 'one shadow root', page: 'shadow-page.html', selectors: ['app-shell', '#save-btn'] },
  { name: 'nested, first card (test attribute on host)', page: 'shadow-page.html',
    selectors: ['app-shell', 'user-card:nth-of-type(1)', '.action'] },
  { name: 'nested, second card (position on host)', page: 'shadow-page.html',
    selectors: ['app-shell', 'user-card:nth-of-type(2)', '.action'] },
  { name: 'nested, input in second card', page: 'shadow-page.html',
    selectors: ['app-shell', 'user-card:nth-of-type(2)', '#email'] },
];

describe('generated Selenium code', function () {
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

  async function open(page) {
    await driver.get(fixtureUrl(page));
    await driver.executeScript(engineSource);
  }

  // The element the test means, found by walking the selectors
  function expectedElement(selectors) {
    return driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return element;
    `, selectors);
  }

  // Asks the engine for locators, turns them into Selenium code, and runs that code
  async function runGeneratedCode(selectors) {
    const locators = await driver.executeScript(`
      const selectors = arguments[0];
      ${WALK}
      return window.LocatorEngine.getLocators(element);
    `, selectors);
    assert.ok(locators.path, 'the engine returned no path');

    const code = formatters.selenium(locators.path);
    const run = new AsyncFunction('driver', 'By', `${code}\nreturn element;`);
    return { code, found: await run(driver, By) };
  }

  // Two element references can only be compared inside the page
  function sameElement(a, b) {
    return driver.executeScript('return arguments[0] === arguments[1];', a, b);
  }

  for (const testCase of cases) {
    it(`finds the same element: ${testCase.name}`, async () => {
      await open(testCase.page);
      const { code, found } = await runGeneratedCode(testCase.selectors);
      const expected = await expectedElement(testCase.selectors);
      assert.strictEqual(await sameElement(found, expected), true,
        `The generated code found a different element:\n${code}`);
    });
  }

  it('can tell when the generated code finds the wrong element', async () => {
    // Guard against a test that can never fail: code for the second card must NOT match the first
    await open('shadow-page.html');
    const { found } = await runGeneratedCode(['app-shell', 'user-card:nth-of-type(2)', '.action']);
    const firstCardButton = await expectedElement(['app-shell', 'user-card:nth-of-type(1)', '.action']);
    assert.strictEqual(await sameElement(found, firstCardButton), false);
  });
});