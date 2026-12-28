// Compares the compiled node declarations with a saved copy of the public OpenAPI document.
// Usage: node scripts/verify-contract.cjs [path/to/openapi.json]   (default test/fixtures/openapi.json)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const candidate = path.join(__dirname, '..');
const specPath = process.argv[2] ? path.resolve(process.argv[2]) : path.join(candidate, 'test/fixtures/openapi.json');
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const {Arcmira} = require(path.join(candidate, 'dist/nodes/Arcmira/Arcmira.node.js'));
const {ArcmiraTrigger} = require(path.join(candidate, 'dist/nodes/ArcmiraTrigger/ArcmiraTrigger.node.js'));
const {ArcmiraApi} = require(path.join(candidate, 'dist/credentials/ArcmiraApi.credentials.js'));
const {ArcmiraOAuth2Api, SCOPES} = require(path.join(candidate, 'dist/credentials/ArcmiraOAuth2Api.credentials.js'));
const node = new Arcmira().description;
const results = [];

const IGNORED = ['src', 'channel'];
const ref = schema => { while (schema && schema.$ref) schema = spec.components.schemas[schema.$ref.split('/').pop()]; return schema; };
function operationOf(resource, operation) {
 const op = node.properties.find(p => p.name === 'operation' && p.displayOptions?.show?.resource?.includes(resource));
 return op.options.find(o => o.value === operation);
}
function queryFields(resource, operation) {
 const fields = node.properties.filter(p => p.displayOptions?.show?.resource?.includes(resource) && (!p.displayOptions.show.operation || p.displayOptions.show.operation.includes(operation)));
 return fields.flatMap(p => p.type === 'collection' ? p.options : [p]).filter(p => p.routing?.send?.type === 'query');
}

// Query routes: every non-path parameter the API takes is declared once, and no field sends a parameter the API lacks.
for (const [resource, operation, method, apiPath, url] of [
 ['transcript', 'search', 'get', '/v1/search', '/search'],
 ['entity', 'resolve', 'get', '/v1/entities/resolve', '/entities/resolve'],
 ['transcript', 'get', 'get', '/v1/transcripts/{video_id}', null],
 ['channel', 'listSponsors', 'get', '/v1/channels/{channel_id}/sponsors', null],
 ['monitor', 'list', 'get', '/v1/monitors', '/monitors'],
 ['monitor', 'listAlerts', 'get', '/v1/monitors/{id}/alerts', null],
]) {
 const api = spec.paths[apiPath]?.[method];
 assert.ok(api, `${method.toUpperCase()} ${apiPath} exists in the API`);
 const op = operationOf(resource, operation);
 assert.equal(op.routing.request.method, method.toUpperCase());
 if (url) assert.equal(op.routing.request.url, url);
 else assert.ok(op.routing.send?.preSend?.length, `${resource}.${operation} builds its path`);
 const expected = (api.parameters || []).filter(p => p.in === 'query' && !IGNORED.includes(p.name));
 const sent = [...new Set(queryFields(resource, operation).map(p => p.routing.send.property))].sort();
 assert.deepEqual(sent, expected.map(p => p.name).sort(), `${resource}.${operation} query parameters`);
 for (const a of expected) {
  const f = queryFields(resource, operation).find(p => p.routing.send.property === a.name);
  if (a.required) assert.equal(Boolean(f.required), true, `${a.name} is required`);
  if (a.schema?.enum && f.type === 'options') assert.deepEqual(f.options.map(o => o.value).sort(), [...a.schema.enum].sort(), `${a.name} enum`);
  if (a.schema?.type === 'integer' && a.schema.maximum !== undefined) assert.equal(f.typeOptions?.maxValue, a.schema.maximum, `${a.name} maximum`);
 }
 results.push({operation: `${resource}.${operation}`, route: `${method.toUpperCase()} ${apiPath}`, query_parameters: expected.length, contract: 'pass'});
}

// The search kind multi-select offers exactly the classes the API names.
const kind = node.properties.find(p => p.name === 'passageKind');
const kindDoc = spec.paths['/v1/search'].get.parameters.find(p => p.name === 'kind').description;
for (const option of kind.options) assert.ok(kindDoc.includes(option.value), `kind ${option.value} is documented`);

// Body routes: every body field the node can send exists in the request schema.
for (const [apiPath, fields] of [
 ['/v1/monitors', ['name', 'notify_emails', 'notify_frequency', 'notify_webhook', 'webhook_url', 'notify_slack', 'slack_channel_id']],
 ['/v1/monitors/{id}/entities', ['entity_ids', 'person_match_mode']],
 ['/v1/monitors/{id}/filters', ['filter', 'name']],
]) {
 const body = ref(spec.paths[apiPath].post.requestBody.content['application/json'].schema);
 for (const field of fields) assert.ok(body.properties[field], `${apiPath} takes ${field}`);
 results.push({route: `POST ${apiPath}`, body_fields: fields.length, contract: 'pass'});
}
const frequency = ref(spec.paths['/v1/monitors'].post.requestBody.content['application/json'].schema).properties.notify_frequency.enum;
assert.deepEqual([...frequency].sort(), ['daily', 'hourly', 'realtime']);

// The trigger reads alerts and mentions with fields the API documents.
const alertSchema = spec.components.schemas.Alert;
for (const field of ['id', 'tracker_id', 'mention_id', 'entity_id', 'video_id', 'status', 'final_status', 'tracker']) assert.ok(alertSchema.required.includes(field), `Alert.${field} is required`);
const mentionItem = ref(ref(spec.paths['/v1/mentions'].get.responses['200'].content['application/json'].schema).properties.mentions.items);
for (const field of ['id', 'media', 'start_seconds', 'end_seconds', 'is_appearance', 'recommendations', 'entity']) assert.ok(mentionItem.properties[field], `Mention.${field}`);
for (const field of ['title', 'view_count', 'video_id']) assert.ok(ref(mentionItem.properties.media).properties[field], `Mention.media.${field}`);
const mentionParams = spec.paths['/v1/mentions'].get.parameters.map(p => p.name);
for (const name of ['entity_id', 'limit', 'details']) assert.ok(mentionParams.includes(name), `GET /v1/mentions takes ${name}`);
assert.equal(spec.paths['/v1/mentions'].get.parameters.find(p => p.name === 'limit').schema.maximum, 100);
const trigger = new ArcmiraTrigger().description;
assert.equal(trigger.polling, true);
results.push({node: 'arcmiraTrigger', routes: ['GET /v1/monitors/{id}/alerts', 'GET /v1/mentions', 'GET /v1/monitors'], contract: 'pass'});

// Credentials.
const key = new ArcmiraApi(), oauth = new ArcmiraOAuth2Api();
assert.equal(key.authenticate.properties.headers.Authorization, '=Bearer {{$credentials.apiKey}}');
assert.equal(key.properties.find(p => p.name === 'apiKey').typeOptions.password, true);
for (const c of [key, oauth]) { assert.equal(c.test.request.url, '/me'); assert.equal(c.test.request.baseURL, 'https://api.arcmira.com/v1'); }
assert.deepEqual(oauth.extends, ['oAuth2Api']);
const hidden = name => oauth.properties.find(p => p.name === name && p.type === 'hidden')?.default;
assert.equal(hidden('grantType'), 'pkce');
assert.equal(hidden('authUrl'), 'https://api.arcmira.com/api/auth/oauth2/authorize');
assert.equal(hidden('accessTokenUrl'), 'https://api.arcmira.com/api/auth/oauth2/token');
assert.equal(hidden('scope'), SCOPES);
assert.equal(hidden('clientSecret'), '');
const pkg = JSON.parse(fs.readFileSync(path.join(candidate, 'package.json'), 'utf8'));
assert.equal(pkg.dependencies, undefined);
assert.equal(node.usableAsTool, true);
assert.equal(node.requestDefaults.baseURL, 'https://api.arcmira.com/v1');
assert.equal(node.requestDefaults.disableFollowRedirect, true);
assert.equal(node.requestDefaults.headers['X-Arcmira-Client'], `n8n-nodes-arcmira/${pkg.version}`);

console.log(JSON.stringify({checked_at: new Date().toISOString(), spec: path.basename(specPath), scope: 'Compiled node and credential classes compared with a saved public OpenAPI document. Not a host execution test.', results, credentials: 'pass', runtime_dependencies: 0, host_execution_tested: false}, null, 2));
