// Turns a locator path from the engine into code you can paste into a test.
// Works in Node (for the tests) and in the browser (for the extension).
(function (root) {
  // A single-quoted JavaScript string literal
  function js(text) {
    return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  }

  function value(step) {
    return step.css || step.xpath;
  }

  function seleniumBy(step) {
    return step.css ? `By.css(${js(step.css)})` : `By.xpath(${js(step.xpath)})`;
  }

  // Every result ends with a variable called `element`. Inside a shadow root, Selenium
  // looks things up through the host's shadow root
  function selenium(path) {
    if (path.length === 1) return `const element = await driver.findElement(${seleniumBy(path[0])});`;

    const lines = [];
    path.forEach((step, i) => {
      const container = i === 0 ? 'driver' : `root${i}`;
      if (i === path.length - 1) {
        lines.push(`const element = await ${container}.findElement(${seleniumBy(step)});`);
      } else {
        lines.push(`const host${i + 1} = await ${container}.findElement(${seleniumBy(step)});`);
        lines.push(`const root${i + 1} = await host${i + 1}.getShadowRoot();`);
      }
    });
    return lines.join('\n');
  }

  // Playwright's locators see through open shadow roots, so a path is just a chain
  function playwright(path) {
    const calls = path.map(step => `locator(${js(step.css ? step.css : `xpath=${step.xpath}`)})`);
    return `page.${calls.join('.')}`;
  }

  function raw(path) {
    if (path.length === 1) return value(path[0]);
    return path.map((step, i) => `${i + 1}. ${value(step)}`).join('\n');
  }

  const api = { selenium, playwright, raw };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocatorFormatters = api;
})(typeof window !== 'undefined' ? window : globalThis);