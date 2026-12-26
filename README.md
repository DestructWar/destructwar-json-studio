<div align="center">
  <img src="app/favicon.svg" width="72" height="72" alt="">
  <h1>DestructWar JSON Studio</h1>
  <p>Format, validate, minify, explore and compare JSON in the browser. Exact error positions, lossless numbers, nothing uploaded.</p>
  <p><a href="https://destructwar.github.io/destructwar-json-studio/"><strong>Open the tool</strong></a> &nbsp;|&nbsp; <a href="#use">How to use it</a> &nbsp;|&nbsp; <a href="CHANGELOG.md">Changelog</a></p>
</div>

![A formatted document beside its source](docs/screenshots/format.png)

## What it does

| | |
|---|---|
| **Exact errors** | Line, column and a hint about the likely cause, such as a trailing comma or single quotes |
| **Lossless** | Large integers and unusual number spellings stay exactly as written. Nothing passes through a floating point number |
| **Tree** | Expand, search and copy the path, JSON Pointer or value of any entry |
| **Compare** | Structural differences between two documents. Key order and spacing are ignored, and arrays are aligned |
| **Duplicate keys** | Reported with their position, because most parsers silently drop them |
| **Large files** | Parsing runs outside the interface thread. Files up to 100 MB can be opened |

## Install

Nothing to install. [Open the tool](https://destructwar.github.io/destructwar-json-studio/) in a current browser. The automated tests run in Chromium based browsers such as Chrome and Edge. Firefox and Safari are not part of them.

To run your own copy you need [Node.js](https://nodejs.org) 22 or newer:

```sh
git clone https://github.com/DestructWar/destructwar-json-studio.git
cd destructwar-json-studio
npm start
```

Then open the address shown in the terminal. The `app` folder is a complete static site and can be hosted anywhere.

## Use

1. Paste JSON, drop a file or press **Open**.
2. Choose the indentation, or **Minified**, and optionally sort the keys.
3. Switch to **Tree** to explore or **Compare** to check a second version.
4. **Copy** or **Save** the result.

![Structural comparison of two versions](docs/screenshots/compare.png)

![Searching the tree](docs/screenshots/tree.png)

## Limits

- Strict JSON only. Comments and JSON5 are reported as errors.
- Nesting is limited to 5,000 levels.

## Privacy

Everything runs in your browser. The page makes no request outside its own origin, which a Content Security Policy enforces. It has no account, cookie, analytics or storage. Details are in [SECURITY.md](SECURITY.md).

## Development

```sh
npm install        # type checker for development only
npm test           # unit tests and browser tests, need Chrome or Edge
npm run typecheck
npm run screenshots
```

Plain ES modules without a build step. `app/lib` holds the logic, `app/ds` the shared DestructWar design system, and `test` the tests.

## License

[MIT](LICENSE). The bundled Onest and JetBrains Mono fonts are under the [SIL Open Font License](app/ds/fonts).
