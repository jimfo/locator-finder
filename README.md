# Locator Engine

A small JavaScript engine that, given a web page element, returns ranked locator candidates and checks each one against the live page. A locator is only marked usable if it matches exactly one element, and that element is the one you asked about.

This is the core of a planned set of tools: a locator finder, a Page Object generator, and a record-and-play evidence recorder.

## What it does today

- Generates candidates in order of stability: test attributes (`data-test`, `data-testid`, `data-qa`, `data-cy`), `id`, `name`, `aria-label`, button/link text, custom element tag names, and a structural fallback
- Skips ids that look auto-generated (long digit runs or hash-like strings)
- Verifies every candidate on the page and reports how many elements it matches
- Handles **open shadow roots**, including nested ones: it returns a `path` with one locator per level, outermost first, and `resolve(path)` follows it back to the element
- Tells apart identical elements inside repeated components by their host elements
- **Click picker:** `startPicker()` listens for clicks and uses `composedPath()` to identify the element that was really clicked, even inside open shadow roots, where a normal click listener only sees the outer host. With `blockPageActions`, the page never reacts to the click.
- **Generated code is tested by running it:** the round-trip tests take the Selenium code the tool writes, execute it against the fixture pages (including nested shadow roots), and check that it finds the same element the engine started from

## Status and limitations

Proof of concept. The engine, the click picker and the extension work on the test pages in this repo, and the generated Selenium code is tested by running it.

Not covered yet:

- Iframes
- Closed shadow roots (page scripts cannot see inside them)
- Real-world applications such as Salesforce: it has not been verified there
- The Playwright output is generated but not run in the tests
- The extension is checked by hand, not by automated tests

## Note on shadow DOM results

For an element inside a shadow root, `best` and `candidates` are unique only within that shadow root. Use `path` to find the element from the top of the page, and check `verified`.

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