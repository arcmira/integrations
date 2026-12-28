import type { INodeCredentialDescription, INodeProperties } from 'n8n-workflow';

export const API_BASE = 'https://api.arcmira.com/v1';
export const PACKAGE_VERSION = '0.3.0';

/** Names this package on every request, so a call from n8n can be told apart from a call by a plain HTTP client. */
export const CLIENT_HEADERS = {
 Accept: 'application/json',
 'X-Arcmira-Client': `n8n-nodes-arcmira/${PACKAGE_VERSION}`,
} as const;

export type Authentication = 'oAuth2' | 'apiKey';

/** The credential type a node uses for its Authentication choice. */
export function credentialFor(authentication: Authentication): string {
 return authentication === 'apiKey' ? 'arcmiraApi' : 'arcmiraOAuth2Api';
}

export const CREDENTIALS: INodeCredentialDescription[] = [
 { name: 'arcmiraOAuth2Api', required: true, displayOptions: { show: { authentication: ['oAuth2'] } } },
 { name: 'arcmiraApi', required: true, displayOptions: { show: { authentication: ['apiKey'] } } },
];

const AUTHENTICATION_OPTIONS = [
 { name: 'Sign in with Arcmira', value: 'oAuth2', description: 'Sign in, or create a free account, from the credential dialog' },
 { name: 'API Key', value: 'apiKey', description: 'An arc_sk_ key from your Arcmira dashboard' },
];

/**
 * Version 1 nodes were saved with the API key credential and no authentication parameter.
 * They keep apiKey as their default, so upgrading the package never moves a saved workflow to sign-in.
 * Version 2 nodes start with sign-in.
 */
export const AUTHENTICATION_PROPERTIES: INodeProperties[] = [
 {
  displayName: 'Authentication',
  name: 'authentication',
  type: 'options',
  noDataExpression: true,
  options: AUTHENTICATION_OPTIONS,
  default: 'apiKey',
  displayOptions: { show: { '@version': [1] } },
 },
 {
  displayName: 'Authentication',
  name: 'authentication',
  type: 'options',
  noDataExpression: true,
  options: AUTHENTICATION_OPTIONS,
  default: 'oAuth2',
  displayOptions: { show: { '@version': [2] } },
 },
];

/** The address Arcmira's watch page opens at a second, the same form search results carry in watch_url. */
export function watchUrl(videoId: string, seconds: number | null | undefined, via?: string): string {
 const params = new URLSearchParams({ v: videoId });
 if (typeof seconds === 'number' && seconds > 0) params.set('t', String(Math.floor(seconds)));
 if (via) params.set('via', via);
 return `https://arcmira.com/watch?${params.toString()}`;
}
