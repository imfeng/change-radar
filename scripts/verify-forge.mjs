import { readdirSync, statSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validate } from '../node_modules/@forge/cli/node_modules/@forge/manifest/out/index.js';
import { lint, problemCount } from '../node_modules/@forge/cli/node_modules/@forge/lint/out/index.js';
import { NativeUIBundler, getEntryPoints, getNodeBundler } from '../node_modules/@forge/cli/node_modules/@forge/bundler/out/index.js';
import { NullLogger } from '../node_modules/@forge/cli/node_modules/@forge/cli-shared/out/index.js';

function collectSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...collectSourceFiles(full));
    else if (/\.(js|jsx|mjs|ts|tsx)$/.test(entry)) files.push(full);
  }
  return files;
}

const EXPECTED_EXPORTS = [
  'projectHandler',
  'adminHandler',
  'changesSinceLastDeploy',
  'issuesInRelease',
  'riskyChanges',
  'releaseNotesDraft',
  'whoToAsk',
  'blockersForRelease'
];

console.log('1/4 Validating manifest.yml against @forge/manifest schema...');
const manifestResult = await validate(false, 'manifest.yml');
if (!manifestResult.success) {
  console.error('Manifest validation failed:', JSON.stringify(manifestResult.errors, null, 2));
  process.exit(1);
}
console.log('    PASS: manifest.yml accepted by @forge/manifest with zero workarounds.');

console.log('2/4 Running all @forge/lint static, scope, handler, and Rovo rules offline...');
const files = collectSourceFiles('src');
const logger = {
  debug() {},
  info() {},
  warn: msg => console.warn(msg),
  error: msg => console.error(msg)
};
const offlineStatsig = new Proxy({}, {
  get: (_, prop) => async () => (String(prop).startsWith('get') ? [] : false)
});
const lintResults = await lint(
  files,
  manifestResult.manifestObject.typedContent,
  'development',
  logger,
  offlineStatsig,
  { linter: { mode: 'client-side' } }
);
const counts = problemCount(lintResults);
if (counts.errors > 0 || counts.warnings > 0) {
  for (const item of lintResults) {
    if (item.errors.length > 0 || item.warnings.length > 0) {
      console.error(JSON.stringify(item, null, 2));
    }
  }
  if (counts.errors > 0 || counts.warnings > 0) process.exit(1);
}
console.log(`    PASS: @forge/lint completed with ${counts.errors} errors, ${counts.warnings} warnings.`);

console.log('3/4 Bundling Forge UI Kit resources with NativeUIBundler...');
const resources = [
  { key: 'project-radar', path: resolve('src/frontend/project.jsx'), type: 'nativeUI' },
  { key: 'admin-rules', path: resolve('src/frontend/admin.jsx'), type: 'nativeUI' }
];
const uiOutput = await new NativeUIBundler(NullLogger).bundleResources(resources);
for (const detail of uiOutput.nativeUiBundlesDetails) {
  if (detail.outputDir) rmSync(detail.outputDir, { recursive: true, force: true });
}
console.log('    PASS: UI Kit bundles compiled:', uiOutput.nativeUiBundlesDetails.map(item => item.key).sort().join(', '));

console.log('4/4 Bundling Forge nodejs24.x backend and verifying handler exports...');
const wrapper = async () => ({ script: '', version: 'compile-only' });
const nodeBundler = getNodeBundler(
  NullLogger,
  { getNodeRuntimeWrapper: wrapper, getNodeRuntimeLoader: wrapper },
  { readConfig: async () => ({ app: {} }) }
);
const backend = await nodeBundler.bundle({
  appDirectory: process.cwd(),
  entryPoints: getEntryPoints([{ module: 'index' }])
});
try {
  const { default: compiled } = await import(new URL(backend.outputDir + '/index.cjs', 'file:'));
  for (const name of EXPECTED_EXPORTS) {
    if (typeof compiled[name] !== 'function') {
      throw new Error(`Missing compiled Forge handler export: ${name}`);
    }
  }
  console.log(`    PASS: Backend bundle compiled with all ${EXPECTED_EXPORTS.length} handler exports.`);
} finally {
  if (backend.outputDir) rmSync(backend.outputDir, { recursive: true, force: true });
}
