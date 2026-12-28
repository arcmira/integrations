import { NodeOperationError, type IDataObject, type IExecuteSingleFunctions, type IHttpRequestOptions, type INodeProperties } from 'n8n-workflow';
import { list, shown } from './common';

/** The filter presets, each the body POST /v1/monitors/{id}/filters takes. Rows follow the filter grammar in the API reference. */
export type FilterPreset = 'organicMentions' | 'sponsoredMentions' | 'appearances' | 'newSponsorOnShows' | 'custom';

export function buildFilter(preset: FilterPreset, entityIds: string[], showIds: string[], custom: unknown): IDataObject {
 const shows = showIds.length ? [{ field: 'show', op: 'in', value: showIds }] : [];
 switch (preset) {
  case 'organicMentions':
   return { v: 1, subject: { names: entityIds }, rows: [...shows, { field: 'kind', op: 'in', value: ['mention'] }, { field: 'paid', op: 'is', value: 'organic' }] };
  case 'sponsoredMentions':
   return { v: 1, subject: { names: entityIds }, rows: [...shows, { field: 'kind', op: 'in', value: ['mention'] }, { field: 'paid', op: 'is', value: 'paid' }] };
  case 'appearances':
   return { v: 1, subject: { names: entityIds }, rows: [...shows, { field: 'kind', op: 'in', value: ['appearance'] }] };
  case 'newSponsorOnShows':
   return {
    v: 1,
    subject: entityIds.length ? { names: entityIds } : { types: ['organization', 'product'] },
    rows: [...shows, { field: 'kind', op: 'in', value: ['ad_read'] }, { field: 'episode_count', op: 'eq', value: 1, across: 'show' }],
   };
  case 'custom':
   return (typeof custom === 'string' ? JSON.parse(custom) : custom) as IDataObject;
 }
}

function monitorIdOf(context: IExecuteSingleFunctions): string {
 const value = context.getNodeParameter('monitorId') as string | { value: string };
 const id = (typeof value === 'object' && value !== null ? value.value : value).trim();
 if (!id) throw new NodeOperationError(context.getNode(), 'Choose a monitor.');
 return encodeURIComponent(id);
}

function underMonitor(suffix: string) {
 return async function (this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
  return { ...options, url: `/monitors/${monitorIdOf(this)}${suffix}` };
 };
}

async function followBody(this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
 const body: IDataObject = { entity_ids: list(this.getNodeParameter('entityIds')) };
 const mode = this.getNodeParameter('personMatchMode', 'mentions') as string;
 if (mode) body.person_match_mode = mode;
 return { ...options, body };
}

async function filterBody(this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
 const preset = this.getNodeParameter('filterPreset') as FilterPreset;
 const entityIds = preset === 'custom' ? [] : list(this.getNodeParameter('filterEntityIds', ''));
 const showIds = preset === 'custom' ? [] : list(this.getNodeParameter('filterShowIds', ''));
 if ((preset === 'organicMentions' || preset === 'sponsoredMentions' || preset === 'appearances') && entityIds.length === 0) {
  throw new NodeOperationError(this.getNode(), 'Add at least one entity id to follow.');
 }
 if (preset === 'newSponsorOnShows' && entityIds.length === 0 && showIds.length === 0) {
  throw new NodeOperationError(this.getNode(), 'Name the shows to watch, or the brands, for a new sponsor filter.');
 }
 let filter: IDataObject;
 try {
  filter = buildFilter(preset, entityIds, showIds, preset === 'custom' ? this.getNodeParameter('filterJson') : undefined);
 } catch {
  throw new NodeOperationError(this.getNode(), 'Filter JSON is not valid JSON.');
 }
 const body: IDataObject = { filter };
 const name = String(this.getNodeParameter('filterName', '')).trim();
 if (name) body.name = name;
 return { ...options, body };
}

async function createBody(this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
 const delivery = this.getNodeParameter('delivery', {}) as IDataObject;
 const body: IDataObject = { name: String(this.getNodeParameter('name')).trim() };
 if (delivery.notifyEmails !== undefined) body.notify_emails = list(delivery.notifyEmails);
 if (delivery.notifyFrequency) body.notify_frequency = delivery.notifyFrequency;
 if (delivery.webhookUrl) {
  body.notify_webhook = true;
  body.webhook_url = delivery.webhookUrl;
 }
 if (delivery.slackChannelId) {
  body.notify_slack = true;
  body.slack_channel_id = delivery.slackChannelId;
 }
 return { ...options, body };
}

const MONITOR_PICKER: INodeProperties = {
 displayName: 'Monitor',
 name: 'monitorId',
 type: 'options',
 default: '',
 required: true,
 description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
 typeOptions: {
  loadOptions: {
   routing: {
    request: { method: 'GET', url: '/monitors' },
    output: {
     postReceive: [
      { type: 'rootProperty', properties: { property: 'monitors' } },
      { type: 'setKeyValue', properties: { name: '={{$responseItem.name || $responseItem.id}}', value: '={{$responseItem.id}}' } },
      { type: 'sort', properties: { key: 'name' } },
     ],
    },
   },
  },
 },
};

const IDEMPOTENCY: INodeProperties = {
 displayName: 'Idempotency Key',
 name: 'idempotencyKey',
 type: 'string',
 default: '',
 description: 'One key per intent. A retry with the same key and body returns the first answer instead of acting twice.',
 routing: { request: { headers: { 'Idempotency-Key': '={{$value || undefined}}' } } },
};

export const monitorOperations: INodeProperties = {
 displayName: 'Operation',
 name: 'operation',
 type: 'options',
 noDataExpression: true,
 displayOptions: shown('monitor'),
 default: 'list',
 options: [
  {
   name: 'Add Filter',
   value: 'addFilter',
   action: 'Add a filter to a monitor',
   description: 'Alert only on organic mentions, ad reads, appearances or a brand\'s first ad read on a show. Needs Pro; ad read filters need Pro+.',
   routing: { request: { method: 'POST', url: '/monitors' }, send: { preSend: [underMonitor('/filters'), filterBody] } },
  },
  {
   name: 'Create',
   value: 'create',
   action: 'Create a monitor',
   description: 'Create a monitor. Creating is free. Each alert it sends uses 25 credits from your plan.',
   routing: { request: { method: 'POST', url: '/monitors' }, send: { preSend: [createBody] } },
  },
  {
   name: 'Follow Entities',
   value: 'followEntities',
   action: 'Follow entities in a monitor',
   description: 'Start alerting when these people, brands, products or topics come up',
   routing: { request: { method: 'POST', url: '/monitors' }, send: { preSend: [underMonitor('/entities'), followBody] } },
  },
  {
   name: 'List',
   value: 'list',
   action: 'List monitors',
   routing: { request: { method: 'GET', url: '/monitors' } },
  },
  {
   name: 'List Alerts',
   value: 'listAlerts',
   action: 'List alerts of a monitor',
   description: 'The newest alert deliveries for a monitor. Reading alerts uses no credits.',
   routing: { request: { method: 'GET', url: '/monitors' }, send: { preSend: [underMonitor('/alerts')] } },
  },
 ],
};

export const monitorFields: INodeProperties[] = [
 { ...MONITOR_PICKER, displayOptions: { show: { resource: ['monitor'], operation: ['addFilter', 'followEntities', 'listAlerts'] } } },
 {
  displayName: 'Name',
  name: 'name',
  type: 'string',
  default: '',
  required: true,
  description: 'Display name, 1 to 100 characters',
  displayOptions: shown('monitor', 'create'),
 },
 {
  displayName: 'Delivery',
  name: 'delivery',
  type: 'collection',
  placeholder: 'Add Delivery',
  default: {},
  description: 'With none of these, alerts go by email to your own verified address',
  displayOptions: shown('monitor', 'create'),
  options: [
   {
    displayName: 'Email Recipients',
    name: 'notifyEmails',
    type: 'string',
    default: '',
    description: 'Comma-separated addresses. External recipients confirm before delivery.',
   },
   {
    displayName: 'Email Frequency',
    name: 'notifyFrequency',
    type: 'options',
    default: 'realtime',
    options: [
     { name: 'As Each Episode Is Analyzed', value: 'realtime' },
     { name: 'Hourly Digest', value: 'hourly' },
     { name: 'Daily Digest', value: 'daily' },
    ],
    description: 'Digests create no alerts, so the Arcmira Trigger needs As Each Episode Is Analyzed',
   },
   {
    displayName: 'Webhook URL',
    name: 'webhookUrl',
    type: 'string',
    default: '',
    description: 'Paid plans. Turns on HMAC-signed webhook delivery. The response carries the signing secret once.',
   },
   {
    displayName: 'Slack Channel ID',
    name: 'slackChannelId',
    type: 'string',
    default: '',
    description: 'Needs a Slack workspace connected in your Arcmira dashboard',
   },
  ],
 },
 {
  displayName: 'Entity IDs',
  name: 'entityIds',
  type: 'string',
  default: '',
  required: true,
  placeholder: 'ent_14,ent_92',
  description: 'Comma-separated entity IDs from Entity Resolve',
  displayOptions: shown('monitor', 'followEntities'),
 },
 {
  displayName: 'Person Match',
  name: 'personMatchMode',
  type: 'options',
  default: 'mentions',
  options: [
   { name: 'Mentions', value: 'mentions', description: 'Others talking about the person' },
   { name: 'Appearances', value: 'appearances', description: 'The person speaking as host or guest, on shows where Arcmira labels speakers' },
   { name: 'Both', value: 'both' },
  ],
  description: 'Applies to person entities. Other types ignore it.',
  displayOptions: shown('monitor', 'followEntities'),
 },
 {
  displayName: 'Filter',
  name: 'filterPreset',
  type: 'options',
  default: 'organicMentions',
  options: [
   { name: 'Appearances', value: 'appearances', description: 'These people speaking, on shows where Arcmira labels speakers' },
   { name: 'Custom JSON', value: 'custom' },
   { name: 'New Sponsor on a Show (Pro+)', value: 'newSponsorOnShows', description: 'A brand\'s first ad read on a show' },
   { name: 'Organic Mentions', value: 'organicMentions', description: 'Talk about these names that is not paid' },
   { name: 'Sponsored Mentions', value: 'sponsoredMentions', description: 'Paid talk about these names' },
  ],
  displayOptions: shown('monitor', 'addFilter'),
 },
 {
  displayName: 'Entity IDs',
  name: 'filterEntityIds',
  type: 'string',
  default: '',
  placeholder: 'ent_14,ent_92',
  description: 'Comma-separated entity IDs, 1 to 20. For New Sponsor, leave empty to watch every brand on the shows below.',
  displayOptions: { show: { resource: ['monitor'], operation: ['addFilter'], filterPreset: ['organicMentions', 'sponsoredMentions', 'appearances', 'newSponsorOnShows'] } },
 },
 {
  displayName: 'Show IDs',
  name: 'filterShowIds',
  type: 'string',
  default: '',
  placeholder: 'UCxxxxxxxxxxxxxxxxxxxxxx',
  description: 'Comma-separated YouTube channel IDs or show entity IDs, 1 to 25. Empty means every show.',
  displayOptions: { show: { resource: ['monitor'], operation: ['addFilter'], filterPreset: ['organicMentions', 'sponsoredMentions', 'appearances', 'newSponsorOnShows'] } },
 },
 {
  displayName: 'Filter JSON',
  name: 'filterJson',
  type: 'json',
  default: '{\n  "v": 1,\n  "subject": { "names": ["ent_14"] },\n  "rows": [{ "field": "paid", "op": "is", "value": "organic" }]\n}',
  description: 'The filter object as the API reference describes it',
  displayOptions: { show: { resource: ['monitor'], operation: ['addFilter'], filterPreset: ['custom'] } },
 },
 {
  displayName: 'Filter Name',
  name: 'filterName',
  type: 'string',
  default: '',
  description: 'Defaults to the filter\'s plain sentence',
  displayOptions: shown('monitor', 'addFilter'),
 },
 {
  displayName: 'Limit',
  name: 'alertLimit',
  type: 'number',
  default: 25,
  typeOptions: { minValue: 1, maxValue: 100 },
  description: 'Alerts to return, newest first, 1 to 100',
  displayOptions: shown('monitor', 'listAlerts'),
  routing: { send: { type: 'query', property: 'limit' } },
 },
 { ...IDEMPOTENCY, displayOptions: { show: { resource: ['monitor'], operation: ['create', 'followEntities', 'addFilter'] } } },
];
