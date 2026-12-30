# brand-atoms

> Brand guidelines, from PDFs into typed YAML — machine-consumable, composable atoms covering palettes, fonts, and glyph sets.

`brand-atoms` is a `*-Atoms` catalog in the [Convergent Systems](https://xdao.co) ecosystem. It defines what exists in its domain — typed, versioned, machine-readable, composable, and open — so runtimes (and humans) can stand on shared infrastructure instead of reinventing it.

## Structure

```
brand-atoms/
├── ATOMS.yml              # Catalog manifest
├── atoms/                 # Reusable building blocks
├── brands/            # Compositions assembled from atoms
├── rules/                 # Typed constraint vocabulary
├── schemas/               # Catalog-specific JSON Schemas
├── exports/               # catalog export (currently empty)
└── docs/                  # Human-readable documentation
```

### Atom types

- `palette`
- `font`
- `glyph`

### Rule types

- `contrastRatio`
- `fontPairing`
- `forbiddenTreatment`
- `numericRange`

### Runtime consumers

`olympus` (planned, through [theme-atoms](https://theme-atoms.com)). `aish` loads its themes from theme-atoms.com, not from this catalog.

## How to consume

Exports are built from the YAML atoms on every deploy and served from `https://brand-atoms.com/dist/`:

- `dist/index.json` lists every brand, palette, and font
- `dist/brands/<slug>/<version>/` holds each brand in nine formats
- `dist/palettes/<slug>/<version>/` and `dist/fonts/<slug>/<version>/` hold each palette and font

Addresses use the full version. Exports are not signed; signed exports are planned for v1.0 ([#39](https://github.com/convergent-systems-co/brand-atoms/issues/39)). `exports/catalog.json` in this repository is currently empty. See [How to use](https://brand-atoms.com/how-to-use) for examples and [`ATOMS.yml`](./ATOMS.yml) for the catalog manifest.

## How to contribute

1. Read [`ATOMS.yml`](./ATOMS.yml) to understand the catalog's atom types, compositions, and rules.
2. Add a new atom under `atoms/<type>/` or a composition under `brands/<name>/`.
3. Open a PR. CI validates the schema, references, and exports.
4. Larger structural changes go through the [XAIP process](https://github.com/convergent-systems-co/xaips).

## Ecosystem

- **Federation:** [xdao.co](https://xdao.co) · [github.com/convergent-systems-co/xdao](https://github.com/convergent-systems-co/xdao)
- **Spec:** [github.com/convergent-systems-co/atoms-spec](https://github.com/convergent-systems-co/atoms-spec)
- **Tools:** [github.com/convergent-systems-co/atoms-tools](https://github.com/convergent-systems-co/atoms-tools)
- **Umbrella:** [github.com/convergent-systems-co/atoms](https://github.com/convergent-systems-co/atoms) — all catalogs as submodules
- **Other catalogs:** brand-atoms, service-atoms, prompt-atoms, policy-atoms, identity-atoms, compliance-atoms, workflow-atoms, agent-atoms, knowledge-atoms, event-atoms, plugin-atoms

## License

Apache-2.0 — see [`LICENSE`](./LICENSE).
