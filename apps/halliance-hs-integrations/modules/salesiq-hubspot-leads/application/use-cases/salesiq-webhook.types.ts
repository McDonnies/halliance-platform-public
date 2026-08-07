export type SalesIqWebhookPayload = {
    app_id?: string | null;
    event?: string | null;
    event_time?: string | null;
    entity_type?: string | null;
    entity_id?: string | null;
    entity?: {
        id?: string | null;
        type?: string | null;
        name?: string | null;
        last_name?: string | null;
        email_id?: string | null;
        phone?: string | null;
        salutation?: string | null;
        lead?: {
            id?: string | null;
        } | null;
        modifier?: {
            id?: string | null;
            name?: string | null;
            type?: string | null;
            email_id?: string | null;
        } | null;
    } | null;
};
