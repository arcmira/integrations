/**
 * Conditions the Arcmira Trigger applies to each new alert.
 *
 * An alert from GET /v1/monitors/{id}/alerts carries ids, the tracker and the monitor. It does not
 * carry the mention's kind, the video title, the view count or whether the person spoke. Those come
 * from the matching mention on GET /v1/mentions, which the trigger reads once per entity per poll.
 * This file holds the pure decision, so it can be tested without n8n or the network.
 */

export type MentionKind = 'any' | 'organic' | 'sponsored';
export type SpeakerMatch = 'any' | 'appearance' | 'mention';
export type SponsorEvent = 'off' | 'any_read' | 'new_sponsor';
export type WhenUnknown = 'drop' | 'pass';
export type Check = 'pass' | 'fail' | 'unknown';

export interface Conditions {
 mentionKind: MentionKind;
 titleBlindspotOnly: boolean;
 minViews: number;
 speakerMatch: SpeakerMatch;
 sponsorEvent: SponsorEvent;
 whenUnknown: WhenUnknown;
}

export const NO_CONDITIONS: Conditions = {
 mentionKind: 'any',
 titleBlindspotOnly: false,
 minViews: 0,
 speakerMatch: 'any',
 sponsorEvent: 'off',
 whenUnknown: 'drop',
};

export interface AlertTracker {
 id?: string | null;
 entity_name?: string | null;
 entity_type?: string | null;
 display_name?: string | null;
}

export interface AlertLike {
 id: string;
 entity_id?: string | null;
 mention_id?: string | null;
 video_id?: string | null;
 tracker?: AlertTracker | null;
}

export interface CommercialItem {
 class?: string;
 start_seconds?: number | null;
 end_seconds?: number | null;
}

export interface MentionLike {
 id: string;
 entity?: { name?: string | null } | null;
 media?: { video_id?: string | null; title?: string | null; view_count?: number | null } | null;
 start_seconds?: number | null;
 end_seconds?: number | null;
 is_appearance?: boolean;
 recommendations?: { items?: CommercialItem[] } | null;
}

export interface Verdict {
 emit: boolean;
 checks: Record<string, Check>;
 mentionKind: 'organic' | 'sponsored' | null;
 nameInTitle: boolean | null;
}

/** True when a condition reads a field only the mention has. */
export function needsMention(c: Conditions): boolean {
 return c.mentionKind !== 'any' || c.titleBlindspotOnly || c.minViews > 0 || c.speakerMatch !== 'any' || c.sponsorEvent === 'any_read';
}

/** True when a condition needs the mention's commercial class, which GET /v1/mentions attaches with details=full on Pro+. */
export function needsCommercialClass(c: Conditions): boolean {
 return c.mentionKind !== 'any' || c.sponsorEvent === 'any_read';
}

export function isActive(c: Conditions): boolean {
 return needsMention(c) || c.sponsorEvent === 'new_sponsor';
}

function overlaps(item: CommercialItem, start: number | null | undefined, end: number | null | undefined): boolean {
 if (!start) return true;
 const itemStart = item.start_seconds ?? 0;
 const itemEnd = item.end_seconds || itemStart;
 const mentionEnd = end || start;
 if (!itemStart) return true;
 return itemStart <= mentionEnd && itemEnd >= start;
}

/**
 * sponsored when a sponsored commercial row for the same entity and video overlaps the mention,
 * organic when the rows were attached and none overlaps, null when no rows were attached.
 */
export function commercialClass(mention: MentionLike | undefined): 'organic' | 'sponsored' | null {
 const items = mention?.recommendations?.items;
 if (!Array.isArray(items)) return null;
 const paid = items.some(item => item.class === 'sponsored' && overlaps(item, mention?.start_seconds, mention?.end_seconds));
 return paid ? 'sponsored' : 'organic';
}

function fold(text: string): string {
 return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function escape(text: string): string {
 return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whether the name appears in the title as a whole word, ignoring case and accents. */
export function nameInTitle(name: string, title: string): boolean {
 const needle = fold(name).trim();
 if (!needle) return false;
 return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(needle)}($|[^\\p{L}\\p{N}])`, 'u').test(fold(title));
}

function trackedName(alert: AlertLike, mention: MentionLike | undefined): string | null {
 return mention?.entity?.name || alert.tracker?.entity_name || alert.tracker?.display_name || null;
}

export function evaluate(alert: AlertLike, mention: MentionLike | undefined, c: Conditions): Verdict {
 const checks: Record<string, Check> = {};
 const kind = commercialClass(mention);
 const title = mention?.media?.title ?? null;
 const name = trackedName(alert, mention);
 const inTitle = title !== null && name !== null ? nameInTitle(name, title) : null;

 if (c.mentionKind !== 'any') checks.mentionKind = kind === null ? 'unknown' : kind === c.mentionKind ? 'pass' : 'fail';
 if (c.sponsorEvent === 'any_read') checks.sponsorEvent = kind === null ? 'unknown' : kind === 'sponsored' ? 'pass' : 'fail';
 if (c.sponsorEvent === 'new_sponsor') checks.sponsorEvent = alert.tracker?.entity_type === 'filter' ? 'pass' : 'fail';
 if (c.titleBlindspotOnly) checks.titleBlindspotOnly = inTitle === null ? 'unknown' : inTitle ? 'fail' : 'pass';
 if (c.minViews > 0) {
  const views = mention?.media?.view_count;
  checks.minViews = typeof views !== 'number' ? 'unknown' : views >= c.minViews ? 'pass' : 'fail';
 }
 if (c.speakerMatch !== 'any') {
  const appeared = mention?.is_appearance;
  checks.speakerMatch = typeof appeared !== 'boolean' ? 'unknown' : appeared === (c.speakerMatch === 'appearance') ? 'pass' : 'fail';
 }

 const values = Object.values(checks);
 const emit = !values.includes('fail') && (c.whenUnknown === 'pass' || !values.includes('unknown'));
 return { emit, checks, mentionKind: kind, nameInTitle: inTitle };
}
