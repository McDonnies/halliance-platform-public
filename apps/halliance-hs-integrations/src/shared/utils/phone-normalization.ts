export type NormalizedPhone = {
    display: string;
    digits: string;
    searchTerm: string;
};

export type HubSpotPhoneSearchFormats = {
    primaryPhone: string;
    additionalPhones: string[];
};

function stripExtension(rawPhone: string): string {
    return rawPhone.replace(/\s*(?:ext(?:ension)?\.?)\s*.*$/i, '').trim();
}

function splitPhoneAndCode(rawPhone: string): { phonePart: string; codePart: string } {
    const [phonePart = '', codePart = ''] = rawPhone.split(',', 2);

    return {
        phonePart: phonePart.trim(),
        codePart: codePart.trim(),
    };
}

function extractDigits(value: string): string {
    return value.replace(/\D/g, '');
}

export function normalizePhoneForAircallSearch(rawPhone: string): NormalizedPhone | null {
    const trimmedPhone = rawPhone.trim();
    if (!trimmedPhone) {
        return null;
    }

    const withoutExtension = stripExtension(trimmedPhone);
    const { phonePart, codePart } = splitPhoneAndCode(withoutExtension);
    if (!phonePart) {
        return null;
    }

    const phoneDigits = extractDigits(phonePart);
    if (!phoneDigits) {
        return null;
    }

    const phoneHasCountryCode = phonePart.includes('+');
    const codeDigits = phoneHasCountryCode ? '' : extractDigits(codePart);
    const normalizedDigits = `${codeDigits}${phoneDigits}`;

    // Strict validation to avoid fuzzy Aircall matches on short or malformed values.
    if (normalizedDigits.length < 10 || normalizedDigits.length > 15) {
        return null;
    }

    return {
        display: phoneHasCountryCode || codeDigits ? `+${normalizedDigits}` : phoneDigits,
        digits: normalizedDigits,
        searchTerm: normalizedDigits,
    };
}

export function buildHubSpotPhoneSearchFormats(phone: NormalizedPhone): HubSpotPhoneSearchFormats {
    const values = new Set<string>([phone.display]);

    if (phone.display.startsWith('+') && phone.digits.length === 11 && phone.digits.startsWith('1')) {
        const countryCode = phone.digits.slice(0, 1);
        const areaCode = phone.digits.slice(1, 4);
        const prefix = phone.digits.slice(4, 7);
        const lineNumber = phone.digits.slice(7, 11);

        values.add(`+${countryCode} ${areaCode}-${prefix}-${lineNumber}`);
        values.add(`+${countryCode} (${areaCode}) ${prefix}-${lineNumber}`);
    }

    const [primaryPhone, ...additionalPhones] = [...values];

    return {
        primaryPhone,
        additionalPhones,
    };
}
