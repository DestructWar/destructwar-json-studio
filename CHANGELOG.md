# Changelog

This project follows [Semantic Versioning](https://semver.org).

## 1.0.0

First release.

- Exact errors: line, column and a hint about the likely cause, such as a trailing comma or single quotes.
- Lossless: large integers and unusual number spellings stay exactly as written. Nothing passes through a floating point number.
- Tree: expand, search and copy the path, JSON Pointer or value of any entry.
- Compare: structural differences between two documents. Key order and spacing are ignored, and arrays are aligned.
- Duplicate keys: reported with their position, because most parsers silently drop them.
- Large files: parsing runs outside the interface thread. Files up to 100 MB can be opened.
