import type { IExecuteSingleFunctions, IHttpRequestOptions, INodeProperties } from 'n8n-workflow';
import { shown } from './common';

async function sponsorsPath(this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
 const channelId = String(this.getNodeParameter('channelId')).trim();
 return { ...options, url: `/channels/${encodeURIComponent(channelId)}/sponsors` };
}

const sponsors = shown('channel', 'listSponsors');

export const channelOperations: INodeProperties = {
 displayName: 'Operation',
 name: 'operation',
 type: 'options',
 noDataExpression: true,
 displayOptions: shown('channel'),
 default: 'listSponsors',
 options: [
  {
   name: 'List Sponsors',
   value: 'listSponsors',
   action: 'List sponsors of a channel',
   description: 'Recurring sponsors of a YouTube channel, most ad reads first, with first and last seen dates',
   routing: { request: { method: 'GET', url: '/channels' }, send: { preSend: [sponsorsPath] } },
  },
 ],
};

export const channelFields: INodeProperties[] = [
 {
  displayName: 'Channel ID',
  name: 'channelId',
  type: 'string',
  default: '',
  required: true,
  placeholder: 'UCxxxxxxxxxxxxxxxxxxxxxx',
  description: 'The YouTube channel ID, UC plus 22 characters. Resolve a show name first with Entity Resolve and type Channel.',
  displayOptions: sponsors,
 },
 {
  displayName: 'Below Pro+, this returns the three sponsors the channel\'s sponsor page names, each with one ad read as a receipt, plus the full counts. Pro+ lists every sponsor; each sponsor row uses 40 credits from your plan.',
  name: 'sponsorsNotice',
  type: 'notice',
  default: '',
  displayOptions: sponsors,
 },
 {
  displayName: 'Options (Pro+)',
  name: 'sponsorOptions',
  type: 'collection',
  placeholder: 'Add Option',
  default: {},
  description: 'On other plans each of these is refused with filter_requires_paid',
  displayOptions: sponsors,
  options: [
   {
    displayName: 'Minimum Ad Reads',
    name: 'min_ad_reads',
    type: 'number',
    default: 3,
    typeOptions: { minValue: 1, maxValue: 100 },
    description: 'Sponsors with fewer ad reads are left out, 1 to 100. Default 3.',
    routing: { send: { type: 'query', property: 'min_ad_reads' } },
   },
   {
    displayName: 'Status',
    name: 'status',
    type: 'options',
    default: 'active',
    options: [
     { name: 'Active', value: 'active' },
     { name: 'Lapsed', value: 'lapsed' },
     { name: 'Ended', value: 'ended' },
     { name: 'Uncertain', value: 'uncertain' },
    ],
    description: 'Filter against the curated known-advertisers dataset',
    routing: { send: { type: 'query', property: 'status' } },
   },
   {
    displayName: 'Limit',
    name: 'limit',
    type: 'number',
    // eslint-disable-next-line n8n-nodes-base/node-param-default-wrong-for-limit -- the API's own default; each row uses credits on Pro+
    default: 100,
    typeOptions: { minValue: 1, maxValue: 200 },
    // eslint-disable-next-line n8n-nodes-base/node-param-description-wrong-for-limit -- states the API bound
    description: 'Sponsors to return, 1 to 200. Default 100.',
    routing: { send: { type: 'query', property: 'limit' } },
   },
  ],
 },
];
