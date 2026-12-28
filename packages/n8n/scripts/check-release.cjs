// Refuses a release that would ship a placeholder. Run after build, before pack.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const {N8N_CLOUD_CLIENT_ID} = require(path.join(root, 'dist/credentials/ArcmiraOAuth2Api.credentials.js'));
const {PACKAGE_VERSION} = require(path.join(root, 'dist/nodes/shared/client.js'));
const problems = [];
if (N8N_CLOUD_CLIENT_ID === 'UNREGISTERED' || !N8N_CLOUD_CLIENT_ID) problems.push('N8N_CLOUD_CLIENT_ID is not set. Register the n8n Cloud callback and paste the client id.');
if (PACKAGE_VERSION !== pkg.version) problems.push(`PACKAGE_VERSION ${PACKAGE_VERSION} does not match package.json ${pkg.version}.`);
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
if (!changelog.includes(`## ${pkg.version}`)) problems.push(`CHANGELOG.md has no ${pkg.version} entry.`);
if (problems.length) {
 console.error(problems.map(p => `release check: ${p}`).join('\n'));
 process.exit(1);
}
console.log(`release check: ${pkg.name}@${pkg.version} ready to pack`);
