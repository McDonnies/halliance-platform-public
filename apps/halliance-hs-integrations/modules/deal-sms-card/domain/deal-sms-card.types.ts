export type DealSmsOption = {
    value: string;
    label: string;
    contactId: string;
};

export type DealSmsOptionsResponse = {
    options: DealSmsOption[];
};

export type SendDealSmsInput = {
    dealId: string;
    lineId: string;
    to: string;
    text: string;
};

export type SendDealSmsResponse = {
    success: true;
    to: string;
    lineId: string;
    messageId: string | null;
    status: string | null;
};
