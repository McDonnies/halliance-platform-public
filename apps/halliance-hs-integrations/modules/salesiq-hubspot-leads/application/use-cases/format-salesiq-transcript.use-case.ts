import type { ZohoSalesIqConversationMessage } from '@halliance/api-clients';

type SalesIqTranscriptMessage = {
    sender?: {
        id: string;
        name: string;
    };
    type: 'text' | 'info';
    message: {
        text?: string;
    };
    time: string;
};

type FormatSalesIqTranscriptInput = {
    fallbackManagerEmail: string | null;
    messages: ZohoSalesIqConversationMessage[];
};

type TranscriptLine = {
    createdAt: number;
    text: string;
};

export class FormatSalesIqTranscriptUseCase {
    execute(input: FormatSalesIqTranscriptInput): string {
        const lines = input.messages
            .map((message) => this.toTranscriptLine(message, input.fallbackManagerEmail))
            .filter((line): line is TranscriptLine => Boolean(line))
            .sort((left, right) => left.createdAt - right.createdAt);

        return lines.map((line) => line.text).join('<br>');
    }

    private toTranscriptLine(
        message: ZohoSalesIqConversationMessage,
        fallbackManagerEmail: string | null,
    ): TranscriptLine | null {
        const transcriptMessage = message as SalesIqTranscriptMessage;

        if (transcriptMessage.type !== 'text') {
            return null;
        }

        const text = this.extractMessageText(transcriptMessage);
        if (!text) {
            return null;
        }

        const createdAt = this.extractTimestamp(transcriptMessage);
        const formattedDate = this.formatTimestamp(createdAt);
        const senderLabel = this.resolveSenderLabel(transcriptMessage, fallbackManagerEmail);

        return {
            createdAt,
            text: `${this.escapeHtml(formattedDate)} ${this.escapeHtml(senderLabel)}: ${this.escapeHtml(text)}`,
        };
    }

    private extractMessageText(message: SalesIqTranscriptMessage): string | null {
        const text = message.message.text?.trim() || '';

        if (text) {
            return text.trim();
        }

        return null;
    }

    private resolveSenderLabel(
        message: SalesIqTranscriptMessage,
        fallbackManagerEmail: string | null,
    ): string {
        if (this.isManagerMessage(message)) {
            return `manager(${fallbackManagerEmail || 'unknown'})`;
        }

        return 'client';
    }

    private isManagerMessage(message: SalesIqTranscriptMessage): boolean {
        return !message.sender?.id.startsWith('$');
    }

    private extractTimestamp(message: SalesIqTranscriptMessage): number {
        return Number(message.time);
    }

    private formatTimestamp(timestamp: number): string {
        return new Date(timestamp).toISOString().replace('T', ' ').replace('Z', ' UTC');
    }

    private escapeHtml(value: string): string {
        return value
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }
}
