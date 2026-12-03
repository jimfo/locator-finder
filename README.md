# Locator Engine

A small JavaScript engine that, given a web page element, returns ranked locator candidates and checks each one against the live page. A locator is only marked usable if it matches exactly one element, and that element is the one you asked about.

This is the core of a planned set of tools: a locator finder, a Page Object generator, and a record-and-play evidence recorder.

## What it does today

- Generates candidates in order of stability: test attributes (`data-test`, `data-testid`, `data-qa`, `data-cy`), `id`, `name`, `aria-label`, button/link text, and a full XPath as a last resort
- Skips ids that look auto-generated (long digit runs or hash-like strings)
- Verifies every candidate on the page and reports how many elements it matches
- Picks the first candidate that is unique and matches the target element

## What it does not do yet

- Shadow DOM (open shadow roots) and iframes
- A browser extension or other interface

## Project structure

```
locator-finder/
├── src/locator-engine.js        # runs inside the web page
├── test/
│   ├── fixtures/login-page.html # test page
│   └── engine.test.js           # Selenium + Mocha tests
├── package.json
└── README.md
```

## Run the tests

```bash
npm install
npm test
```

Chrome opens, loads the fixture page, injects the engine, and checks the locators it returns.