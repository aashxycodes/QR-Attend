import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, '.test-dist');
const tscBin = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

function rewriteImportsInJs(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            rewriteImportsInJs(full);
        } else if (entry.isFile() && full.endsWith('.js')) {
            const content = fs.readFileSync(full, 'utf8');
            const relToDistSrc = path.relative(path.dirname(full), path.join(outDir, 'src')).replace(/\\/g, '/');
            const prefix = relToDistSrc.startsWith('.') ? relToDistSrc : `./${relToDistSrc}`;
            const updated = content.replace(/require\((['"])@\/([^'"]+)\1\)/g, (_, q, sub) => `require(${q}${prefix}/${sub}${q})`);
            if (updated !== content) {
                fs.writeFileSync(full, updated, 'utf8');
            }
        }
    }
}

try {
    fs.rmSync(outDir, { recursive: true, force: true });
    execFileSync(
        process.execPath,
        [
            tscBin,
            '--outDir', outDir,
            '--rootDir', root,
            '--module', 'commonjs',
            '--moduleResolution', 'node',
            '--target', 'ES2020',
            '--esModuleInterop',
            '--resolveJsonModule',
            '--skipLibCheck',
            '--strict', 'false',
            path.join(root, 'tests', 'timetable-and-security.test.ts'),
        ],
        { stdio: 'inherit' }
    );

    rewriteImportsInJs(outDir);

    const compiledTest = path.join(outDir, 'tests', 'timetable-and-security.test.js');
    execFileSync(process.execPath, ['--test', compiledTest], { stdio: 'inherit' });
} finally {
    fs.rmSync(outDir, { recursive: true, force: true });
}
