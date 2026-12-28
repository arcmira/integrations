import type { INodeProperties } from 'n8n-workflow';
import { shown } from './common';

const resolve = shown('entity', 'resolve');

export const entityOperations: INodeProperties = {
 displayName: 'Operation',
 name: 'operation',
 type: 'options',
 noDataExpression: true,
 displayOptions: shown('entity'),
 default: 'resolve',
 options: [
  {
   name: 'Resolve',
   value: 'resolve',
   action: 'Resolve an entity',
   description: 'Turn a name, @handle, YouTube URL or channel ID into an Arcmira ID. Uses no credits.',
   routing: { request: { method: 'GET', url: '/entities/resolve' } },
  },
 ],
};

export const entityFields: INodeProperties[] = [
 {
  displayName: 'Query',
  name: 'q',
  type: 'string',
  default: '',
  required: true,
  description: 'A name, @handle, YouTube URL or channel ID (UC...). One thing per call.',
  displayOptions: resolve,
  routing: { send: { type: 'query', property: 'q' } },
 },
 {
  displayName: 'Limit',
  name: 'limit',
  type: 'number',
  // eslint-disable-next-line n8n-nodes-base/node-param-default-wrong-for-limit -- the API caps this below 50
  default: 8,
  typeOptions: { minValue: 1, maxValue: 15 },
  // eslint-disable-next-line n8n-nodes-base/node-param-description-wrong-for-limit -- states the API bound
  description: 'Candidates to return, 1 to 15. Default 8.',
  displayOptions: resolve,
  routing: { send: { type: 'query', property: 'limit' } },
 },
 {
  displayName: 'Options',
  name: 'options',
  type: 'collection',
  placeholder: 'Add Option',
  default: {},
  displayOptions: resolve,
  options: [
   {
    displayName: 'Context',
    name: 'context',
    type: 'string',
    default: '',
    description: 'What the user said about the name, in their words ("the startup bank", "on My First Million"). A clear winner comes back as suggested with reason context.',
    routing: { send: { type: 'query', property: 'context' } },
   },
   {
    displayName: 'Entity Type',
    name: 'type',
    type: 'options',
    default: 'person',
    description: 'Restrict candidates to one type. Pass Channel for a show and read best.youtube_channel_id.',
    options: [
     { name: 'Channel', value: 'channel' },
     { name: 'Organization', value: 'organization' },
     { name: 'Person', value: 'person' },
     { name: 'Product', value: 'product' },
     { name: 'Topic', value: 'topic' },
    ],
    routing: { send: { type: 'query', property: 'type' } },
   },
  ],
 },
];
