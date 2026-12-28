import type { ICredentialTestRequest, ICredentialType, INodeProperties, Icon } from 'n8n-workflow';

/**
 * The public client registered for n8n Cloud's OAuth callback.
 * Arcmira's authorization server takes public clients (token auth method none) with PKCE S256,
 * so the client has no secret and this id is safe to ship.
 * The release check refuses to pack while this still reads UNREGISTERED.
 */
export const N8N_CLOUD_CLIENT_ID = 'viypfOlUjHISTvICEobCIGxGchnAnhAy';

const AUTHORIZE_URL = 'https://api.arcmira.com/api/auth/oauth2/authorize';
const TOKEN_URL = 'https://api.arcmira.com/api/auth/oauth2/token';

/**
 * read: every GET. monitors:write: create and change monitors.
 * trackers:write: follow names in a monitor and add filters, which the Monitor operations need.
 * offline_access keeps the workflow signed in past the one-hour access token.
 */
export const SCOPES = 'openid email offline_access read monitors:write trackers:write';

export class ArcmiraOAuth2Api implements ICredentialType {
 name = 'arcmiraOAuth2Api';
 extends = ['oAuth2Api'];
 displayName = 'Arcmira OAuth2 API';
 icon: Icon = {light: 'file:../nodes/Arcmira/arcmira.svg', dark: 'file:../nodes/Arcmira/arcmira.dark.svg'};
 documentationUrl = 'https://arcmira.com/docs/authentication';
 properties: INodeProperties[] = [
  {
   displayName: 'Where n8n Runs',
   name: 'n8nHosting',
   type: 'options',
   options: [
    {name: 'n8n Cloud', value: 'cloud', description: 'Sign in with one click. The client ID is filled in.'},
    {name: 'Self-Hosted', value: 'selfHosted', description: 'Register this instance once, then paste its client ID'},
   ],
   default: 'cloud',
  },
  {displayName: 'Grant Type', name: 'grantType', type: 'hidden', default: 'pkce'},
  {displayName: 'Authorization URL', name: 'authUrl', type: 'hidden', default: AUTHORIZE_URL},
  {displayName: 'Access Token URL', name: 'accessTokenUrl', type: 'hidden', default: TOKEN_URL},
  {
   displayName: 'Client ID',
   name: 'clientId',
   type: 'hidden',
   default: N8N_CLOUD_CLIENT_ID,
   displayOptions: {show: {n8nHosting: ['cloud']}},
  },
  {
   displayName: 'Client ID',
   name: 'clientId',
   type: 'string',
   default: '',
   required: true,
   displayOptions: {show: {n8nHosting: ['selfHosted']}},
   hint: 'Copy the OAuth Redirect URL shown above, then register it once with the command in the description',
   description: 'Self-hosted n8n has its own callback address, so it needs its own client. Run: curl -s https://api.arcmira.com/api/auth/oauth2/register -H \'Content-Type: application/json\' -d \'{"client_name":"n8n self-hosted","redirect_uris":["PASTE_REDIRECT_URL"],"token_endpoint_auth_method":"none","grant_types":["authorization_code","refresh_token"],"response_types":["code"]}\' and paste the client_id it returns. Or use an Arcmira API key credential instead.',
  },
  {displayName: 'Client Secret', name: 'clientSecret', type: 'hidden', typeOptions: {password: true}, default: ''},
  {displayName: 'Scope', name: 'scope', type: 'hidden', default: SCOPES},
  {displayName: 'Auth URI Query Parameters', name: 'authQueryParameters', type: 'hidden', default: ''},
  {displayName: 'Authentication', name: 'authentication', type: 'hidden', default: 'body'},
 ];
 test: ICredentialTestRequest = {request: {baseURL: 'https://api.arcmira.com/v1',url: '/me',method: 'GET',timeout: 30000,disableFollowRedirect: true}};
}
