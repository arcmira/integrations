import type { IExecuteSingleFunctions, IHttpRequestOptions, INodeProperties } from 'n8n-workflow';
import { shown, videoIdOf } from './common';

async function transcriptPath(this: IExecuteSingleFunctions, options: IHttpRequestOptions): Promise<IHttpRequestOptions> {
 const videoId = videoIdOf(this.getNodeParameter('videoId'));
 return { ...options, url: `/transcripts/${encodeURIComponent(videoId)}` };
}

const search = shown('transcript', 'search');
const get = shown('transcript', 'get');

export const transcriptOperations: INodeProperties = {
 displayName: 'Operation',
 name: 'operation',
 type: 'options',
 noDataExpression: true,
 displayOptions: shown('transcript'),
 default: 'search',
 options: [
  {
   name: 'Search',
   value: 'search',
   action: 'Search video transcripts',
   description: 'Find spoken passages that match a word or phrase, with a watch link at the second',
   routing: { request: { method: 'GET', url: '/search' } },
  },
  {
   name: 'Get',
   value: 'get',
   action: 'Get a video transcript',
   description: 'Read the timestamped transcript of one video',
   routing: { request: { method: 'GET', url: '/transcripts' }, send: { preSend: [transcriptPath] } },
  },
 ],
};

export const transcriptFields: INodeProperties[] = [
 {
  displayName: 'Query',
  name: 'q',
  type: 'string',
  default: '',
  required: true,
  description: 'One topic or phrase. Do not concatenate unrelated names; make one call per topic.',
  displayOptions: search,
  routing: { send: { type: 'query', property: 'q' } },
 },
 {
  displayName: 'Limit',
  name: 'limit',
  type: 'number',
  // eslint-disable-next-line n8n-nodes-base/node-param-default-wrong-for-limit -- the API caps this below 50, and the first 5 results use no credits
  default: 5,
  typeOptions: { minValue: 1, maxValue: 20 },
  // eslint-disable-next-line n8n-nodes-base/node-param-description-wrong-for-limit -- states the API bound and the credit rule
  description: 'Chunks to return, 1 to 20. Default 5. The first 5 use no credits; each one past that uses 4 credits from your plan.',
  displayOptions: search,
  routing: { send: { type: 'query', property: 'limit' } },
 },
 {
  displayName: 'Passage Kind',
  name: 'passageKind',
  type: 'multiOptions',
  default: [],
  description: 'Only passages of these classes. Organic and Mention leave out every passage tagged as an ad read. Combine with Mentioned Entity IDs to read what was said about a brand in ad reads or in organic talk.',
  options: [
   { name: 'Organic', value: 'organic', description: 'Talk about the subject that is not an ad read' },
   { name: 'Sponsored', value: 'sponsored', description: 'Ad reads, promo codes and sponsor thanks' },
   { name: 'Mention', value: 'mention', description: 'A passing mention' },
  ],
  displayOptions: shown('transcript', 'search', [2]),
  routing: { send: { type: 'query', property: 'kind', value: '={{ $value.length ? $value.join(",") : undefined }}' } },
 },
 {
  displayName: 'Options',
  name: 'options',
  type: 'collection',
  placeholder: 'Add Option',
  default: {},
  displayOptions: search,
  options: [
   {
    displayName: 'Channel IDs',
    name: 'channelIds',
    type: 'string',
    default: '',
    description: 'Comma-separated YouTube channel IDs (UC...), at most 8. Pass every show in scope unless drilling into one. IDs only. A name answers 400 id_required, so resolve names first with Entity > Resolve.',
    routing: { send: { type: 'query', property: 'channel_ids' } },
   },
   {
    displayName: 'Entity IDs',
    name: 'entityIds',
    type: 'string',
    default: '',
    description: 'Comma-separated entity IDs (ent_{n}), at most 8. A person ID filters to that person\'s appearances; a channel ID widens Channel IDs. IDs only. A name answers 400 id_required, so resolve names first with Entity > Resolve.',
    routing: { send: { type: 'query', property: 'entity_ids' } },
   },
   {
    displayName: 'Mentioned Entity IDs',
    name: 'about',
    type: 'string',
    default: '',
    description: 'Comma-separated entity IDs (ent_{n}), at most 8. Only passages about these entities: excerpt pins, exact-name mentions and ad verdicts. IDs only. A name answers 400 id_required, so resolve names first with Entity > Resolve.',
    routing: { send: { type: 'query', property: 'about' } },
   },
   {
    displayName: 'Passage Kind (Text)',
    name: 'kind',
    type: 'string',
    default: '',
    description: 'Comma-separated passage classes: sponsored, organic, mention. Kept for workflows saved with version 1 of this node.',
    displayOptions: { show: { '@version': [1] } },
    routing: { send: { type: 'query', property: 'kind' } },
   },
   {
    displayName: 'Published After',
    name: 'after',
    type: 'string',
    default: '',
    description: 'Only media published at or after this instant, as an ISO 8601 date (2026-09-01) or datetime with offset, read in UTC. An after later than your plan\'s freshness gate is refused with freshness_requires_paid rather than widened.',
    routing: { send: { type: 'query', property: 'after' } },
   },
   {
    displayName: 'Published Before',
    name: 'before',
    type: 'string',
    default: '',
    description: 'Only media published before this instant, so before=2026-09-02 includes all of 2026-09-01. ISO 8601, read in UTC.',
    routing: { send: { type: 'query', property: 'before' } },
   },
   {
    displayName: 'Speaker IDs',
    name: 'by',
    type: 'string',
    default: '',
    description: 'Comma-separated person IDs (ent_{n}), at most 8. Only passages where one of these people speaks the query words, on shows where Arcmira labels speakers. An empty result carries a note saying whether the person is labeled anywhere. IDs only. A name answers 400 id_required, so resolve names first with Entity > Resolve.',
    routing: { send: { type: 'query', property: 'by' } },
   },
   {
    displayName: 'Transcript Source',
    name: 'source',
    type: 'options',
    default: 'arcmira_premium',
    description: 'Restrict to one transcript source class. Arcmira Premium on a plan without Premium transcripts is refused with filter_requires_paid.',
    options: [
     { name: 'Arcmira Premium', value: 'arcmira_premium' },
     { name: 'Creator Captions', value: 'creator_captions' },
     { name: 'Third Party Quick', value: 'third_party_quick' },
    ],
    routing: { send: { type: 'query', property: 'source' } },
   },
  ],
 },
 {
  displayName: 'Video',
  name: 'videoId',
  type: 'string',
  default: '',
  required: true,
  placeholder: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  description: 'A YouTube URL or the 11 character video ID',
  displayOptions: get,
 },
 {
  displayName: 'Quality',
  name: 'quality',
  type: 'options',
  default: 'captions',
  description: 'Captions use 5 credits per started 5 minutes. Premium starts a Premium diarized transcript of the whole video at 10 credits per started 5 minutes, once per account, and answers state pending until it is ready. Free plans include 600 credits a month; paid reads use credits from your plan.',
  options: [
   { name: 'Captions', value: 'captions' },
   { name: 'Premium', value: 'premium' },
  ],
  displayOptions: get,
  routing: { send: { type: 'query', property: 'quality' } },
 },
 {
  displayName: 'Options',
  name: 'transcriptOptions',
  type: 'collection',
  placeholder: 'Add Option',
  default: {},
  displayOptions: get,
  options: [
   {
    displayName: 'Language',
    name: 'language',
    type: 'string',
    default: '',
    placeholder: 'pt,en',
    description: 'A language code (es) or a comma-separated priority list of at most 5 (pt,en). asr picks the first automatic caption track, and asr-<code> a specific one.',
    routing: { send: { type: 'query', property: 'language' } },
   },
   {
    displayName: 'Refresh Captions',
    name: 'refresh',
    type: 'boolean',
    default: false,
    description: 'Whether to refetch the caption track instead of the stored copy. Captions only, for videos outside the index.',
    routing: { send: { type: 'query', property: 'refresh' } },
   },
   {
    displayName: 'Retry Failed Premium',
    name: 'retry',
    type: 'boolean',
    default: false,
    description: 'Whether to start a new Premium transcript when the last one failed. Premium only.',
    routing: { send: { type: 'query', property: 'retry' } },
   },
   {
    displayName: 'Timestamps',
    name: 'timestamps',
    type: 'boolean',
    default: true,
    description: 'Whether to return lines with start and end seconds. Off returns paragraphs for reading.',
    routing: { send: { type: 'query', property: 'timestamps' } },
   },
   {
    displayName: 'Window End (Seconds)',
    name: 'end',
    type: 'number',
    default: 900,
    typeOptions: { minValue: 0 },
    description: 'Greater than Window Start and no greater than the video duration',
    routing: { send: { type: 'query', property: 'end' } },
   },
   {
    displayName: 'Window Start (Seconds)',
    name: 'start',
    type: 'number',
    default: 0,
    typeOptions: { minValue: 0 },
    description: 'Send with Window End. On captions, only the window\'s started 5-minute blocks are billed.',
    routing: { send: { type: 'query', property: 'start' } },
   }
  ],
 },
];
