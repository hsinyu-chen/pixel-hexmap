# Work on it

English | [繁體中文](../zh-TW/work-on-it.md) | [All guides](README.md)

```sh
npm install
npm test
npm run lint
npm run pictures
npm run schema
```

The demo page is in [`demo/`](../../demo), an Angular project of its own that compiles the sources of the package. A project that does so too with a TypeScript before 6 needs `@webgpu/types` among its `types`; who uses the package from npm does not. `npm run build` there makes static files in `demo/dist/demo/browser`, which work under any path. What it asks language models with is [a library](https://github.com/hsinyu-chen/hcs-llm-monorepo) in a git submodule; the package itself does not need it.

```sh
git submodule update --init
cd demo
npm install
npm start
```

`npm run pictures` draws the pictures of the introduction and the guides anew, `npm run schema` writes `recipe.schema.json` from the types and the fields in `src/tile-recipe.ts`. The code in them is taken from [`examples/`](../../examples), which the tests run; `npm run try-install` checks the types of those for other engines against these engines. The scripts need Node 22.18 or later.
