import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import { API_BASE, AUTHENTICATION_PROPERTIES, CLIENT_HEADERS, CREDENTIALS } from '../shared/client';
import { channelFields, channelOperations } from './descriptions/channel';
import { entityFields, entityOperations } from './descriptions/entity';
import { monitorFields, monitorOperations } from './descriptions/monitor';
import { transcriptFields, transcriptOperations } from './descriptions/transcript';

export class Arcmira implements INodeType {
 description: INodeTypeDescription = {
  displayName: 'Arcmira: YouTube Transcript Search',
  name: 'arcmira',
  icon: { light: 'file:arcmira.svg', dark: 'file:arcmira.dark.svg' },
  group: ['input'],
  version: [1, 2],
  defaultVersion: 2,
  subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
  description: 'YouTube transcript search for AI agents: the exact quote, the speaker on shows where Arcmira labels speakers, and a watch link cued to the second. Also reads transcripts, channel sponsors and monitors.',
  defaults: { name: 'Arcmira: YouTube Transcript Search' },
  usableAsTool: true,
  inputs: [NodeConnectionTypes.Main],
  outputs: [NodeConnectionTypes.Main],
  credentials: CREDENTIALS,
  requestDefaults: {
   baseURL: API_BASE,
   headers: { ...CLIENT_HEADERS },
   timeout: 30000,
   disableFollowRedirect: true,
  },
  properties: [
   ...AUTHENTICATION_PROPERTIES,
   {
    displayName: 'Resource',
    name: 'resource',
    type: 'options',
    noDataExpression: true,
    options: [
     { name: 'Channel', value: 'channel' },
     { name: 'Entity', value: 'entity' },
     { name: 'Monitor', value: 'monitor' },
     { name: 'Transcript', value: 'transcript' },
    ],
    default: 'transcript',
   },
   transcriptOperations,
   ...transcriptFields,
   entityOperations,
   ...entityFields,
   channelOperations,
   ...channelFields,
   monitorOperations,
   ...monitorFields,
  ],
 };
}
