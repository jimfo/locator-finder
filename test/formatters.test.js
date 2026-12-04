const assert = require('assert');
const formatters = require('../src/formatters');

describe('formatters', () => {
  const single = [{ strategy: 'data-test', css: '[data-test="login"]' }];
  const xpathOnly = [{ strategy: 'absolute-xpath', xpath: '/html[1]/body[1]/button[1]' }];
  const shadow = [
    { strategy: 'tag', css: 'app-shell' },
    { strategy: 'css-path', css: 'user-card:nth-of-type(2)' },
    { strategy: 'css-path', css: 'div:nth-of-type(1) > button:nth-of-type(1)' },
  ];

  it('writes a Selenium locator for a CSS step', () => {
    assert.strictEqual(
      formatters.selenium(single),
      `const element = await driver.findElement(By.css('[data-test="login"]'));`
    );
  });

  it('writes a Selenium locator for an XPath step', () => {
    assert.strictEqual(
      formatters.selenium(xpathOnly),
      `const element = await driver.findElement(By.xpath('/html[1]/body[1]/button[1]'));`
    );
  });

  it('walks through shadow roots in Selenium', () => {
    assert.strictEqual(formatters.selenium(shadow), [
      `const host1 = await driver.findElement(By.css('app-shell'));`,
      `const root1 = await host1.getShadowRoot();`,
      `const host2 = await root1.findElement(By.css('user-card:nth-of-type(2)'));`,
      `const root2 = await host2.getShadowRoot();`,
      `const element = await root2.findElement(By.css('div:nth-of-type(1) > button:nth-of-type(1)'));`,
    ].join('\n'));
  });

  it('escapes single quotes in selectors', () => {
    const step = [{ strategy: 'aria-label', css: `[aria-label="Don't"]` }];
    assert.strictEqual(
      formatters.selenium(step),
      `const element = await driver.findElement(By.css('[aria-label="Don\\'t"]'));`
    );
  });

  it('writes Playwright locators for CSS and XPath steps', () => {
    assert.strictEqual(formatters.playwright(single), `page.locator('[data-test="login"]')`);
    assert.strictEqual(formatters.playwright(xpathOnly), `page.locator('xpath=/html[1]/body[1]/button[1]')`);
  });

  it('chains Playwright locators through shadow roots', () => {
    assert.strictEqual(
      formatters.playwright(shadow),
      `page.locator('app-shell').locator('user-card:nth-of-type(2)').locator('div:nth-of-type(1) > button:nth-of-type(1)')`
    );
  });

  it('shows a plain selector for one step and a numbered list for several', () => {
    assert.strictEqual(formatters.raw(single), '[data-test="login"]');
    assert.strictEqual(
      formatters.raw(shadow),
      '1. app-shell\n2. user-card:nth-of-type(2)\n3. div:nth-of-type(1) > button:nth-of-type(1)'
    );
  });
});