import type { IDisplayOptions } from 'n8n-workflow';

export function shown(resource: string, operation?: string, version?: number[]): IDisplayOptions {
 const show: NonNullable<IDisplayOptions['show']> = { resource: [resource] };
 if (operation) show.operation = [operation];
 if (version) show['@version'] = version;
 return { show };
}

/** "a, b ,,c" becomes ["a","b","c"]. */
export function list(value: unknown): string[] {
 return String(value ?? '').split(',').map(part => part.trim()).filter(Boolean);
}

const VIDEO_ID = /^[\w-]{11}$/;
const VIDEO_IN_URL = /(?:[?&]v=|youtu\.be\/|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/;

/** A YouTube URL or an 11 character id becomes the id. Anything else is returned trimmed, and the API names the problem. */
export function videoIdOf(value: unknown): string {
 const text = String(value ?? '').trim();
 if (VIDEO_ID.test(text)) return text;
 const match = VIDEO_IN_URL.exec(text);
 return match ? match[1] : text;
}
