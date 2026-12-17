import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const NODE_MODULES_DIR = path.join(ROOT_DIR, 'node_modules');
const STAMP_PATH = path.join(NODE_MODULES_DIR, '.pio-deps-ok');

const CORE_IMPORTS = [
  'express',
  'multer',
  'csv-parse',
  'exceljs',
  'pptxgenjs',
  'dotenv',
  '@google/genai',
  'vite',
  '@vitejs/plugin-react',
  '@tailwindcss/vite',
  'esbuild',
];

function computeManifestHash() {
  const hash = crypto.createHash('sha256');
  for (const file of ['package.json', 'package-lock.json']) {
    const fullPath = path.join(ROOT_DIR, file);
    if (fs.existsSync(fullPath)) {
      hash.update(file);
      hash.update(fs.readFileSync(fullPath));
    }
  }
  return hash.digest('hex').slice(0, 24);
}

function validateAllPackageJsons(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    throw new Error(`Cannot read directory ${dir}: ${err.message}`);
  }

  for (const entry of entries) {
    if (entry.name === '.bin' || entry.name === '.vite' || entry.name === '.cache') {
      continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      validateAllPackageJsons(fullPath);
    } else if (entry.isFile() && entry.name === 'package.json') {
      let raw;
      try {
        raw = fs.readFileSync(fullPath, 'utf8');
        if (!raw || !raw.trim()) {
          throw new Error('Empty package.json');
        }
        JSON.parse(raw);
      } catch (err) {
        throw new Error(`Invalid package.json at ${fullPath}: ${err.message}`);
      }
    }
  }
}

function checkDeclaredPackages(pkgJson) {
  const allDeps = {
    ...(pkgJson.dependencies || {}),
    ...(pkgJson.devDependencies || {}),
  };

  for (const name of Object.keys(allDeps)) {
    const depPkgPath = path.join(NODE_MODULES_DIR, ...name.split('/'), 'package.json');
    if (!fs.existsSync(depPkgPath)) {
      throw new Error(`Missing dependency package: ${name}`);
    }
    const raw = fs.readFileSync(depPkgPath, 'utf8');
    if (!raw || !raw.trim()) {
      throw new Error(`Empty package.json for dependency: ${name}`);
    }
    JSON.parse(raw);
  }
}

async function checkCoreImports() {
  for (const mod of CORE_IMPORTS) {
    try {
      await import(mod);
    } catch (err) {
      throw new Error(`Failed to load module "${mod}": ${err.message}`);
    }
  }
}

async function main() {
  if (!fs.existsSync(NODE_MODULES_DIR)) {
    console.error('[verify-deps] node_modules directory not found.');
    process.exit(1);
  }

  const pkgPath = path.join(ROOT_DIR, 'package.json');
  const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const expectedHash = computeManifestHash();

  let stampMatches = false;
  if (fs.existsSync(STAMP_PATH)) {
    const currentStamp = fs.readFileSync(STAMP_PATH, 'utf8').trim();
    stampMatches = currentStamp === expectedHash;
  }

  checkDeclaredPackages(pkgJson);

  if (!stampMatches || process.argv.includes('--full')) {
    validateAllPackageJsons(NODE_MODULES_DIR);
  }

  await checkCoreImports();

  if (!stampMatches) {
    fs.writeFileSync(STAMP_PATH, `${expectedHash}\n`, 'utf8');
  }
}

main().catch((err) => {
  console.error(`[verify-deps] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
