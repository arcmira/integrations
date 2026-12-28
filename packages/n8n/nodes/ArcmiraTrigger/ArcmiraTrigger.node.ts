import {
 NodeApiError,
 NodeConnectionTypes,
 NodeOperationError,
 type IDataObject,
 type JsonObject,
 type IHttpRequestOptions,
 type ILoadOptionsFunctions,
 type INodeExecutionData,
 type INodePropertyOptions,
 type INodeType,
 type INodeTypeDescription,
 type IPollFunctions,
} from 'n8n-workflow';
import { API_BASE, AUTHENTICATION_PROPERTIES, CLIENT_HEADERS, CREDENTIALS, credentialFor, watchUrl, type Authentication } from '../shared/client';
import { evaluate, isActive, needsCommercialClass, needsMention, NO_CONDITIONS, type Conditions, type MentionLike } from './conditions';

// The most alerts one GET /v1/monitors/{id}/alerts call returns. The endpoint does not paginate.
const ALERTS_PER_POLL = 100;
// Keys kept from earlier polls, so an alert that drops out of one response and returns is not new.
const SEEN_LIMIT = 1000;
// The first 5 mentions in a request use no credits.
const FREE_MENTIONS = 5;

interface Alert extends IDataObject {
 id: string;
 tracker_id?: string | null;
 mention_id?: string | null;
 entity_id?: string | null;
 video_id?: string | null;
 status?: string;
 final_status?: string | null;
}

interface PollState {
 monitorId: string;
 seen: string[];
}

/** Reads a route. With allowRefusal, a 403 answers undefined instead of failing, for reads a lower plan may refuse. */
type Requester = (path: string, qs?: IDataObject, allowRefusal?: boolean) => Promise<IDataObject | undefined>;

function request(path: string, qs?: IDataObject): IHttpRequestOptions {
 return {method: 'GET', url: API_BASE + path, qs, headers: {...CLIENT_HEADERS}, json: true, timeout: 30000, disableFollowRedirect: true};
}

// The endpoint lists deliveries. One alert sent by email to two people and to Slack is three rows
// with three ids, so rows for the same tracker and mention count as one alert.
function alertKey(alert: Alert): string {
 return alert.tracker_id && alert.mention_id ? `${alert.tracker_id}/${alert.mention_id}` : alert.id;
}

function readState(data: IDataObject): PollState | undefined {
 const {monitorId, seen} = data;
 if (typeof monitorId !== 'string' || !Array.isArray(seen)) return undefined;
 return {monitorId, seen: seen.filter((key): key is string => typeof key === 'string')};
}

/** New alerts since the last poll of this monitor, oldest first. A first poll records without emitting. */
function newAlerts(alerts: Alert[], state: PollState | undefined, monitorId: string): Alert[] {
 if (state === undefined || state.monitorId !== monitorId) return [];
 const seen = new Set(state.seen);
 const fresh: Alert[] = [];
 for (const alert of [...alerts].reverse()) {
  const key = alertKey(alert);
  if (seen.has(key)) continue;
  seen.add(key);
  fresh.push(alert);
 }
 return fresh;
}

// Only delivered alerts fire the trigger. A pending one waits for a later poll. One held back for
// credits, skipped or failed never fires, so the workflow never gets an alert the plan did not pay for.
function delivered(alert: Alert): boolean {
 return alert.status === 'sent' || alert.final_status === 'delivered';
}

function parseAlerts(body: unknown): Alert[] | undefined {
 const alerts: unknown = (body as IDataObject | undefined)?.alerts;
 if (!Array.isArray(alerts)) return undefined;
 return alerts.every(alert => typeof alert?.id === 'string') ? (alerts as Alert[]).filter(delivered) : undefined;
}

function remember(alerts: Alert[], state: PollState | undefined, monitorId: string): string[] {
 const earlier = state?.monitorId === monitorId ? state.seen : [];
 return [...new Set([...alerts.map(alertKey), ...earlier])].slice(0, SEEN_LIMIT);
}

// Only deliveries sent at once write alert rows: Slack, webhooks, and email set to realtime.
// Hourly and daily email goes out as a digest and writes none.
function instantChannels(monitor: IDataObject): string[] {
 const recipients = Array.isArray(monitor.email_recipients)
  ? (monitor.email_recipients as IDataObject[]).filter(recipient => recipient?.status === 'active')
  : Array.isArray(monitor.notify_emails) ? monitor.notify_emails : [];
 const frequency = monitor.notify_frequency ?? 'realtime';
 return [
  recipients.length > 0 && (frequency === 'realtime' || frequency === 'instant') ? 'email' : '',
  monitor.notify_slack === true && monitor.slack_integration_id ? 'Slack' : '',
  monitor.notify_webhook === true && monitor.webhook_url && !monitor.webhook_disabled_at ? 'webhook' : '',
 ].filter(Boolean);
}

/** What the picker says about a monitor's deliveries, or undefined when the response does not show them. */
function deliveryNote(monitor: IDataObject): string | undefined {
 if (typeof monitor.notify_slack !== 'boolean' || typeof monitor.notify_webhook !== 'boolean') return undefined;
 if (monitor.paused === true) return 'Paused. It sends no alerts, so this trigger will not fire until you resume the monitor.';
 const channels = instantChannels(monitor);
 if (channels.length > 0) return `Instant alerts by ${channels.join(', ')}.`;
 const digest = monitor.notify_frequency === 'hourly' || monitor.notify_frequency === 'daily'
  ? ` Its email digest is ${monitor.notify_frequency}, and digests create no alerts.`
  : '';
 return `No instant alerts, so this trigger will never fire.${digest} Turn on instant email or Slack for this monitor in Arcmira.`;
}

function statusOf(error: unknown): number | undefined {
 const e = error as {httpCode?: string | number; response?: {status?: number}; cause?: {response?: {status?: number}; status?: number}};
 const code = Number(e?.httpCode ?? e?.response?.status ?? e?.cause?.response?.status ?? e?.cause?.status);
 return Number.isFinite(code) ? code : undefined;
}

function readConditions(context: IPollFunctions): Conditions {
 if (context.getNode().typeVersion < 2) return NO_CONDITIONS;
 const raw = context.getNodeParameter('conditions', {}) as Partial<Conditions>;
 return {
  mentionKind: raw.mentionKind ?? 'any',
  titleBlindspotOnly: raw.titleBlindspotOnly === true,
  minViews: Math.max(0, Number(raw.minViews) || 0),
  speakerMatch: raw.speakerMatch ?? 'any',
  sponsorEvent: raw.sponsorEvent ?? 'off',
  whenUnknown: raw.whenUnknown ?? 'drop',
 };
}

/**
 * The mention behind each alert, read once per entity from GET /v1/mentions, newest first.
 * A plan that refuses details=full answers 403; the mentions are then read without commercial rows,
 * so kind checks come back unknown rather than failing the poll. Any other error fails the poll,
 * the record does not change, and the next poll tries again.
 */
async function mentionsFor(alerts: Alert[], c: Conditions, depth: number, get: Requester): Promise<{byId: Map<string, MentionLike>; notes: string[]}> {
 const byId = new Map<string, MentionLike>();
 const notes: string[] = [];
 const entities = [...new Set(alerts.map(alert => alert.entity_id).filter((id): id is string => typeof id === 'string' && id.length > 0))];
 for (const entityId of entities) {
  const qs: IDataObject = {entity_id: entityId, limit: depth};
  let body: IDataObject;
  if (needsCommercialClass(c)) {
   const full = await get('/mentions', {...qs, details: 'full'}, true);
   if (full === undefined) notes.push('Mention kind needs Pro+ for in-trigger checks. Use a monitor filter with Paid set to organic or paid instead, which works on Pro.');
   body = full ?? (await get('/mentions', qs)) ?? {};
  } else {
   body = (await get('/mentions', qs)) ?? {};
  }
  const mentions = Array.isArray(body?.mentions) ? (body.mentions as MentionLike[]) : [];
  for (const mention of mentions) if (typeof mention?.id === 'string') byId.set(mention.id, mention);
 }
 return {byId, notes};
}

function annotate(alert: Alert, mention: MentionLike | undefined, c: Conditions, notes: string[]): {emit: boolean; item: IDataObject} {
 const verdict = evaluate(alert, mention, c);
 const videoId = alert.video_id ?? mention?.media?.video_id ?? null;
 const item: IDataObject = {
  ...alert,
  arcmira_conditions: {
   emitted: verdict.emit,
   checks: verdict.checks,
   mention_found: mention !== undefined,
   mention_kind: verdict.mentionKind,
   name_in_title: verdict.nameInTitle,
   video_title: mention?.media?.title ?? null,
   view_count: mention?.media?.view_count ?? null,
   is_appearance: mention?.is_appearance ?? null,
   start_seconds: mention?.start_seconds ?? null,
   description: (mention as IDataObject | undefined)?.description ?? null,
   watch_url: videoId ? watchUrl(videoId, mention?.start_seconds) : null,
   ...(notes.length ? {notes} : {}),
  },
 };
 return {emit: verdict.emit, item};
}

export class ArcmiraTrigger implements INodeType {
 description: INodeTypeDescription = {
  displayName: 'Arcmira Trigger',
  name: 'arcmiraTrigger',
  icon: {light: 'file:../Arcmira/arcmira.svg', dark: 'file:../Arcmira/arcmira.dark.svg'},
  group: ['trigger'],
  version: [1, 2],
  defaultVersion: 2,
  subtitle: 'New monitor alert',
  description: 'Starts the workflow when an Arcmira monitor delivers a new alert that meets your conditions',
  defaults: {name: 'Arcmira Trigger'},
  polling: true,
  inputs: [],
  outputs: [NodeConnectionTypes.Main],
  credentials: CREDENTIALS,
  properties: [
   ...AUTHENTICATION_PROPERTIES,
   {
    displayName: 'Monitor Name or ID',
    name: 'monitorId',
    type: 'options',
    typeOptions: {loadOptionsMethod: 'getMonitors', loadOptionsDependsOn: ['authentication']},
    required: true,
    default: '',
    description: 'Use a monitor with instant email, Slack or webhook alerts. Hourly and daily email digests create no alerts, so a digest-only monitor never fires this trigger. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
   },
   {
    displayName: 'Each poll reads the monitor\'s newest 100 alerts and emits the delivered ones it has not seen. Reading alerts uses no credits. The first poll after activation records the current alerts without emitting them.',
    name: 'notice',
    type: 'notice',
    default: '',
   },
   {
    displayName: 'Conditions',
    name: 'conditions',
    type: 'collection',
    placeholder: 'Add Condition',
    default: {},
    displayOptions: {show: {'@version': [2]}},
    description: 'Checked in this node on each new alert. For the same result without extra reads, add a filter to the monitor with the Arcmira node (Monitor > Add Filter); the monitor then only alerts on matches.',
    options: [
     {
      displayName: 'Brand Not in Video Title',
      name: 'titleBlindspotOnly',
      type: 'boolean',
      default: false,
      description: 'Whether to fire only when the tracked name is said but is not in the video title. These mentions are the ones a title search misses. The API exposes the title, not the video description, so the description is not checked.',
     },
     {
      displayName: 'Mention Kind',
      name: 'mentionKind',
      type: 'options',
      default: 'any',
      options: [
       {name: 'Any', value: 'any'},
       {name: 'Organic Only', value: 'organic', description: 'Talk that is not an ad read'},
       {name: 'Sponsored Only', value: 'sponsored', description: 'Ad reads and paid plugs'},
      ],
      description: 'Read from the commercial rows GET /v1/mentions attaches on Pro+. On Pro, add a monitor filter with Paid set to organic instead.',
     },
     {
      displayName: 'Mention Lookup Depth',
      name: 'lookupDepth',
      type: 'number',
      default: FREE_MENTIONS,
      typeOptions: {minValue: 1, maxValue: 100},
      description: 'How many of each entity\'s newest mentions to search for the alert\'s mention. Up to 5 uses no credits. Each one past 5 uses 4 credits from your plan, once per entity per poll.',
     },
     {
      displayName: 'Minimum Views',
      name: 'minViews',
      type: 'number',
      default: 0,
      typeOptions: {minValue: 0},
      description: 'Only videos with at least this many views when Arcmira indexed them. 0 checks nothing.',
     },
     {
      displayName: 'Speaker',
      name: 'speakerMatch',
      type: 'options',
      default: 'any',
      options: [
       {name: 'Any', value: 'any'},
       {name: 'Tracked Person Speaks', value: 'appearance', description: 'The person appears as host or guest, on shows where Arcmira labels speakers'},
       {name: 'Others Talk About Them', value: 'mention', description: 'Someone else mentions the person'},
      ],
      description: 'Read from is_appearance on the mention. To filter at the source, follow the person with Person Match set in Monitor > Follow Entities.',
     },
     {
      displayName: 'Sponsor Event',
      name: 'sponsorEvent',
      type: 'options',
      default: 'off',
      options: [
       {name: 'Off', value: 'off'},
       {name: 'Any Ad Read', value: 'any_read', description: 'The mention is an ad read. Needs Pro+ for in-trigger checks.'},
       {name: 'New Sponsor', value: 'new_sponsor', description: 'Only alerts from a monitor filter. Add one with Monitor > Add Filter > New Sponsor on a Show.'},
      ],
     },
     {
      displayName: 'When a Detail Is Missing',
      name: 'whenUnknown',
      type: 'options',
      default: 'drop',
      options: [
       {name: 'Skip the Alert', value: 'drop'},
       {name: 'Fire Anyway', value: 'pass'},
      ],
      description: 'What to do when a condition cannot be checked, for example when the mention is older than the lookup depth or a view count was never fetched',
     }
    ],
   },
  ],
 };

 methods = {
  loadOptions: {
   async getMonitors(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
    const authentication = this.getNodeParameter('authentication', 'apiKey') as Authentication;
    const body = await this.helpers.httpRequestWithAuthentication.call(this, credentialFor(authentication), request('/monitors'));
    const monitors: IDataObject[] = Array.isArray(body?.monitors) ? body.monitors : [];
    return monitors.map(monitor => {
     const description = deliveryNote(monitor);
     return {name: String(monitor.name ?? monitor.id), value: String(monitor.id), ...(description ? {description} : {})};
    });
   },
  },
 };

 async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
  const monitorId = String(this.getNodeParameter('monitorId')).trim();
  if (!monitorId) throw new NodeOperationError(this.getNode(), 'Choose a monitor.');
  const credential = credentialFor(this.getNodeParameter('authentication', 'apiKey') as Authentication);
  const get: Requester = async (path, qs, allowRefusal = false) => {
   try {
    return await this.helpers.httpRequestWithAuthentication.call(this, credential, request(path, qs));
   } catch (error) {
    if (allowRefusal && statusOf(error) === 403) return undefined;
    throw new NodeApiError(this.getNode(), error as JsonObject);
   }
  };

  const alerts = parseAlerts(await get(`/monitors/${encodeURIComponent(monitorId)}/alerts`, {limit: ALERTS_PER_POLL}));
  if (alerts === undefined) throw new NodeOperationError(this.getNode(), 'Arcmira returned an unexpected alert list.');

  const conditions = readConditions(this);
  const depth = Math.min(100, Math.max(1, Number((this.getNode().typeVersion >= 2 ? (this.getNodeParameter('conditions', {}) as IDataObject).lookupDepth : undefined) ?? FREE_MENTIONS) || FREE_MENTIONS));

  // Fetch Test Event shows the newest alert with every check, emitted or not, so the conditions can be tuned.
  if (this.getMode() === 'manual') {
   if (alerts.length === 0) throw new NodeOperationError(this.getNode(), 'This monitor has no delivered alerts yet. An alert appears when the monitor finds a new mention and sends it.');
   if (!isActive(conditions)) return [this.helpers.returnJsonArray([alerts[0]])];
   const {byId, notes} = needsMention(conditions) ? await mentionsFor([alerts[0]], conditions, depth, get) : {byId: new Map<string, MentionLike>(), notes: []};
   return [this.helpers.returnJsonArray([annotate(alerts[0], byId.get(alerts[0].mention_id ?? ''), conditions, notes).item])];
  }

  const staticData = this.getWorkflowStaticData('node');
  const state = readState(staticData);
  const fresh = newAlerts(alerts, state, monitorId);

  let out: IDataObject[] = fresh;
  if (fresh.length && isActive(conditions)) {
   const {byId, notes} = needsMention(conditions) ? await mentionsFor(fresh, conditions, depth, get) : {byId: new Map<string, MentionLike>(), notes: []};
   out = fresh.map(alert => annotate(alert, byId.get(alert.mention_id ?? ''), conditions, notes)).filter(result => result.emit).map(result => result.item);
  }

  // Every fresh alert is recorded, emitted or not, so an alert a condition skipped is not checked again.
  staticData.monitorId = monitorId;
  staticData.seen = remember(alerts, state, monitorId);
  return out.length ? [this.helpers.returnJsonArray(out)] : null;
 }
}
