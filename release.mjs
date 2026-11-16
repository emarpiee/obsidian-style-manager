import { execFileSync } from 'child_process';
import { readFileSync } from 'fs';

/**
 * Release helper.
 *
 *   node release.mjs --preflight   Run before `npm version`: refuses to start a
 *                                  release unless on main, with a clean tree,
 *                                  and not behind origin/main.
 *   node release.mjs               Commit the version bump, tag, push, then
 *                                  regenerate and push CHANGELOG.md.
 *
 * Only the files a release is expected to touch are ever staged, and only the
 * new tag is pushed (never every local tag).
 */

const RELEASE_BRANCH = 'main';
const VERSION_FILES = [
	'package.json',
	'package-lock.json',
	'manifest.json',
	'versions.json',
];
const CHANGELOG = 'CHANGELOG.md';

const git = (...args) =>
	execFileSync('git', args, { encoding: 'utf8' }).trim();
const run = (cmd, ...args) =>
	execFileSync(cmd, args, { stdio: 'inherit' });

function fail(message) {
	console.error(`Release aborted: ${message}`);
	process.exit(1);
}

/** Paths reported by `git status --porcelain` (tracked changes + untracked). */
function dirtyPaths() {
	// Not via git(): trimming would eat the leading status column of line one.
	const out = execFileSync(
		'git',
		['status', '--porcelain', '--untracked-files=all'],
		{ encoding: 'utf8' }
	);
	return out
		.split('\n')
		.filter((line) => line.length > 3)
		.map((line) => line.slice(3).trim());
}

function assertOnReleaseBranch() {
	const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
	if (branch !== RELEASE_BRANCH) {
		fail(`on branch "${branch}", releases must be cut from "${RELEASE_BRANCH}".`);
	}
}

function preflight() {
	assertOnReleaseBranch();

	const dirty = dirtyPaths();
	if (dirty.length) {
		fail(`working tree is not clean:\n  ${dirty.join('\n  ')}`);
	}

	run('git', 'fetch', 'origin', RELEASE_BRANCH);
	const behind = git('rev-list', '--count', `HEAD..origin/${RELEASE_BRANCH}`);
	if (behind !== '0') {
		fail(`local ${RELEASE_BRANCH} is ${behind} commit(s) behind origin/${RELEASE_BRANCH}. Pull first.`);
	}

	console.log('Release preflight passed.');
}

function release() {
	assertOnReleaseBranch();

	const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
	const manifestVersion = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
	if (version !== manifestVersion) {
		fail(`package.json (${version}) and manifest.json (${manifestVersion}) disagree. Run "npm run bump".`);
	}

	if (git('tag', '--list', version)) {
		fail(`tag ${version} already exists.`);
	}

	const unexpected = dirtyPaths().filter((p) => !VERSION_FILES.includes(p));
	if (unexpected.length) {
		fail(`unexpected changes would end up in the release commit:\n  ${unexpected.join('\n  ')}`);
	}

	console.log(`Releasing version ${version}...`);

	try {
		run('git', 'add', '--', ...VERSION_FILES);
		run('git', 'commit', '-m', version);
		run('git', 'tag', version);
		run('git', 'push', 'origin', RELEASE_BRANCH);
		run('git', 'push', 'origin', `refs/tags/${version}`);

		console.log('Generating changelog...');
		run('npm', 'run', 'changelog');

		if (dirtyPaths().includes(CHANGELOG)) {
			run('git', 'add', '--', CHANGELOG);
			run('git', 'commit', '-m', 'Added CHANGELOG.md');
			run('git', 'push', 'origin', RELEASE_BRANCH);
		}

		console.log('Release completed successfully!');
	} catch (error) {
		fail(error.message);
	}
}

if (process.argv.includes('--preflight')) {
	preflight();
} else {
	release();
}
