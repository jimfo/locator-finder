# Locator Finder

A small JavaScript engine and Chrome extension that give you verified locators for web page elements. Click an element and get a locator as Selenium (JavaScript) code, Playwright code, or a plain selector. A locator is only marked usable if it matches exactly one element, and that element is the one you clicked.

It also works through **open shadow roots**, including nested ones, where a normal click listener and a plain XPath both fail.

## What it does today

- Generates candidates in order of stability: test attributes (`data-test`, `data-testid`, `data-qa`, `data-cy`), `id`, `name`, `aria-label`, button/link/label text, custom element tags, and structural fallbacks
- Skips ids and values that look auto-generated (long digit runs or hash-like strings)
- Verifies every candidate on the page and reports how many elements it matches
- Handles **open shadow roots**, including nested ones: it returns a `path` with one locator per level, outermost first, and `resolve(path)` follows it back to the element
- Tells apart identical elements inside repeated components by their host elements
- **Click picker:** uses `composedPath()` to identify the element that was really clicked, even inside open shadow roots, where `event.target` only shows the outer host. It can also stop the page from reacting to the click
- **Chrome extension:** hover to highlight an element, click to see verified locators as Selenium, Playwright, or plain selectors, each with a Copy button
- **Pause and resume:** a button in the panel turns picking off so you can use the page normally, then back on to collect more locators. The panel stays open, and returns in the same state after a full page load
- **Generated code is tested by running it:** the round-trip tests take the Selenium code the tool writes, execute it against the fixture pages (including nested shadow roots), and check that it finds the same element the engine started from

## Try the extension

```bash
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions` and turn on **Developer mode**
2. Click **Load unpacked** and choose the `extension` folder
3. Pin **Locator Finder** from the puzzle-piece menu

To use it:

1. Open a page and click the toolbar icon. A panel appears at the bottom right
2. Hover over the page to outline elements, and click one to see its locators
3. Click **Pause** to use the page normally, and **Resume** to collect more locators
4. Click **Close** (or the toolbar icon again) to remove the panel

To try it on local files such as `test/fixtures/shadow-page.html`, open the extension's **Details** page and turn on **Allow access to file URLs**.

**Permissions:** the extension asks for access to all sites. It needs this to reopen the finder after you navigate to another page. It only injects into tabs where you have turned the finder on, and nothing is sent anywhere.

**After changing anything in `src/`**, run `npm run build` again and reload the extension on `chrome://extensions`.

## Project structure

```
locator-finder/
├── src/
│   ├── locator-engine.js        # runs inside the web page
│   └── formatters.js            # turns a locator path into Selenium / Playwright code
├── extension/
│   ├── manifest.json
│   ├── background.js            # toolbar icon, and keeps the finder open across page loads
│   └── content.js               # the hover outline and results panel
├── scripts/
│   └── build-extension.js       # copies the engine files into extension/ (ignored by Git)
├── test/
│   ├── fixtures/                # test pages, including shadow DOM markup
│   └── *.test.js                # Selenium + Mocha tests
├── package.json
└── README.md
```

## Run the tests

```bash
npm install
npm test
```

Chrome opens, loads the fixture pages, injects the engine, and checks the locators it returns. Set `HEADLESS=true` to run without a visible window.

## Status and limitations

Proof of concept. The engine, the click picker and the extension work on the test pages in this repo, and the generated Selenium code is tested by running it.

Not covered yet:

- Iframes
- Closed shadow roots (page scripts cannot see inside them)
- Real-world applications such as Salesforce: it has not been verified there
- The Playwright output is generated but not run in the tests
- The extension is checked by hand, not by automated tests
- Elements with no id, test attribute or label fall back to a long absolute XPath, which breaks when the layout changes