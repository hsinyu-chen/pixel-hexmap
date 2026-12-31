// Installs the packed package into an empty project and uses it there as the documentation does: `npm run try-install`.
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What the examples for other engines were run with. */
const ENGINES = [['pixi.js@8.24.0', 'engines/pixi.ts'], ['phaser@3.90.0', 'engines/phaser.ts'], ['phaser@4.3.0', 'engines/phaser.ts']];

const project = mkdtempSync(join(tmpdir(), 'pixel-hexmap-'));
const run = (command: string, cwd = project) => execSync(command, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });

/** Checks the types of `files` of the project, and unless `skipLibCheck` those of the packages they use. */
function checkTypes(files: readonly string[], skipLibCheck = false): void {
  writeFileSync(join(project, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, skipLibCheck, allowImportingTsExtensions: true, target: 'ES2022', module: 'NodeNext', types: [] }, files }));
  run(`node "${join(process.cwd(), 'node_modules/typescript/bin/tsc')}"`);
}

try {
  run(`npm pack --pack-destination "${project}"`, process.cwd());
  const [packed] = readdirSync(project);
  writeFileSync(join(project, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
  run(`npm install --no-audit --no-fund "./${packed}" "${join(process.cwd(), 'node_modules/pngjs')}"`);

  copyFileSync('examples/node.ts', join(project, 'node.ts'));
  run('node node.ts');
  if (statSync(join(project, 'map.png')).size < 1000) throw new Error('The map is no picture.');

  for (const file of ['looks.ts', 'maps.ts']) copyFileSync(join('examples', file), join(project, file));
  const checked = ['browser.ts', 'gestures.ts', 'gestures-camera.ts', 'large-map.ts', 'model.ts', 'random.ts'];
  for (const file of checked) copyFileSync(join('examples', file), join(project, file));
  run('node random.ts');
  // `model.ts` wants a model that answers, so that only its types are checked.
  run('node -e "import(\'pixel-hexmap/prompt\').then(({ mapPrompt }) => mapPrompt({ cols: 32, rows: 20 }))"');
  checkTypes(checked);

  mkdirSync(join(project, 'engines'));
  for (const [engine, file] of ENGINES) {
    run(`npm install --no-audit --no-fund --ignore-scripts ${engine}`);
    copyFileSync(join('examples', file), join(project, file));
    checkTypes([file], true);
  }
  console.log('Installed, drawn and type-checked in an empty project.');
} finally {
  rmSync(project, { recursive: true, force: true });
}
