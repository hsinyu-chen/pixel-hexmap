# 開發

[English](../en/work-on-it.md) | 繁體中文 | [所有文件](README.md)

```sh
npm install
npm test
npm run lint
npm run pictures
npm run schema
```

範例網頁在 [`demo/`](../../demo),是獨立的 Angular 專案,直接編譯套件的原始碼。用 TypeScript 6 以前的版本這樣編的專案,還要在 `types` 加上 `@webgpu/types`;用 npm 套件的不必。在那裡執行 `npm run build` 會在 `demo/dist/demo/browser` 產生靜態檔案,放在任何路徑下都能用。它用來問語言模型的是[另一個函式庫](https://github.com/hsinyu-chen/hcs-llm-monorepo),放在 git submodule;套件本身用不到。

```sh
git submodule update --init
cd demo
npm install
npm start
```

`npm run pictures` 重畫簡介與文件裡的圖,`npm run schema` 從 `src/tile-recipe.ts` 的型別與欄位寫出 `recipe.schema.json`。裡面的程式碼取自 [`examples/`](../../examples),測試會執行它們;其他引擎的範例由 `npm run try-install` 對著那些引擎檢查型別。這些指令稿需要 Node 22.18 以上。
