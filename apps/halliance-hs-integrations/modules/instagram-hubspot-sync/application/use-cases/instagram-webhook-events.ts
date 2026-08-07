import crypto from 'node:crypto';

export type MetaWebhookPayload = {
  object?: string;
  entry?: MetaWebhookEntry[];
};

export type MetaWebhookEntry = {
  id?: string;
  time?: number;
  messaging?: MetaMessagingEvent[];
  changes?: MetaChangeEvent[];
};

export type MetaMessagingEvent = {
  sender?: {
    id?: string;
    username?: string;
    name?: string;
  };
  recipient?: {
    id?: string;
  };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    attachments?: Array<{
      type?: string;
      payload?: {
        url?: string;
      };
    }>;
  };
  read?: {
    mid?: string;
  };
  delivery?: {
    mids?: string[];
  };
  reaction?: {
    mid?: string;
    action?: string;
    reaction?: string;
    emoji?: string;
  };
  postback?: {
    mid?: string;
    payload?: string;
  };
};

export type MetaChangeEvent = {
  field?: string;
  value?: unknown;
};

export type NormalizedInstagramEvent = {
  eventId: string;
  sourceObject: string;
  eventType:
    | 'instagram_message_incoming'
    | 'instagram_message_echo'
    | 'instagram_comment'
    | 'message_read'
    | 'message_delivery'
    | 'message_reaction'
    | 'messaging_event'
    | string;
  businessId: string;
  senderId: string;
  username: string;
  senderName: string;
  text: string;
  attachmentUrls: string[];
  timestamp?: string;
  raw: unknown;
};

function readRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function hashValue(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(value))
    .digest('hex')
    .slice(0, 24);
}

function toIsoTimestamp(timestamp: number | undefined): string | undefined {
  if (!timestamp) {
    return undefined;
  }

  return new Date(timestamp > 10_000_000_000 ? timestamp : timestamp * 1000).toISOString();
}

function normalizeChange(
  payload: MetaWebhookPayload,
  entry: MetaWebhookEntry,
  change: MetaChangeEvent,
): NormalizedInstagramEvent {
  const sourceObject = payload.object || 'unknown';
  const value = readRecord(change.value);
  const from = readRecord(value.from);
  const media = readRecord(value.media);
  const isComment = change.field === 'comments' || change.field === 'live_comments';
  const commentId = readString(value.comment_id) || readString(value.id);
  const mediaId = readString(media.id);

  return {
    eventId: [
      sourceObject,
      entry.id || 'unknown-business',
      change.field || 'change',
      commentId || mediaId || hashValue(change.value),
    ].join(':'),
    sourceObject,
    eventType: isComment ? 'instagram_comment' : `${sourceObject}_${change.field || 'change'}`,
    businessId: entry.id || '',
    senderId: readString(from.id) || readString(value.sender_id) || readString(value.username) || commentId,
    username: readString(from.username) || readString(value.username),
    senderName: readString(from.name) || readString(value.name),
    text: readString(value.text) || readString(value.message),
    attachmentUrls: [],
    timestamp: toIsoTimestamp(entry.time),
    raw: { entry, change },
  };
}

function normalizeMessaging(
  payload: MetaWebhookPayload,
  entry: MetaWebhookEntry,
  messaging: MetaMessagingEvent,
): NormalizedInstagramEvent {
  const sourceObject = payload.object || 'unknown';
  const senderId = messaging.sender?.id || '';
  const recipientId = messaging.recipient?.id || '';
  const attachmentUrls = messaging.message?.attachments
    ?.map((attachment) => attachment.payload?.url)
    .filter((url): url is string => Boolean(url)) ?? [];
  const eventType = (() => {
    if (messaging.message) {
      return messaging.message.is_echo ? 'instagram_message_echo' : 'instagram_message_incoming';
    }

    if (messaging.read) {
      return 'message_read';
    }

    if (messaging.delivery) {
      return 'message_delivery';
    }

    if (messaging.reaction) {
      return 'message_reaction';
    }

    return 'messaging_event';
  })();

  return {
    eventId:
      messaging.message?.mid ||
      messaging.reaction?.mid ||
      messaging.postback?.mid ||
      messaging.read?.mid ||
      messaging.delivery?.mids?.join(',') ||
      [
        sourceObject,
        entry.id || 'unknown-business',
        senderId || 'unknown-sender',
        recipientId || 'unknown-recipient',
        messaging.timestamp ?? entry.time ?? hashValue(messaging),
      ].join(':'),
    sourceObject,
    eventType,
    businessId: recipientId || entry.id || '',
    senderId,
    username: messaging.sender?.username || '',
    senderName: messaging.sender?.name || '',
    text: messaging.message?.text || messaging.reaction?.emoji || messaging.reaction?.reaction || messaging.postback?.payload || '',
    attachmentUrls,
    timestamp: toIsoTimestamp(messaging.timestamp ?? entry.time),
    raw: { entry, messaging },
  };
}

export class NormalizeMetaWebhookUseCase {
  execute(payload: MetaWebhookPayload): NormalizedInstagramEvent[] {
    const events: NormalizedInstagramEvent[] = [];

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        events.push(normalizeChange(payload, entry, change));
      }

      for (const messaging of entry.messaging ?? []) {
        events.push(normalizeMessaging(payload, entry, messaging));
      }
    }

    return events;
  }
}
