import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Flex,
  Select,
  Text,
  TextArea,
  hubspot,
  useExtensionApi,
} from '@hubspot/ui-extensions';

const DEFAULT_BACKEND_BASE_URL = 'https://your-domain.example.com/halliance-hs-integrations';
const SMS_LINE_OPTIONS = [
  { label: 'Business One', value: '1000001' },
  { label: 'Business Two', value: '1000002' },
];

type SmsOption = {
  value: string;
  label: string;
};

type SmsOptionsResponse = {
  options?: SmsOption[];
  error?: string;
};

type SendSmsResponse = {
  success?: boolean;
  error?: string;
  message?: string;
};

type InlineNotice = {
  title: string;
  variant: 'success' | 'danger' | 'warning';
  message: string;
};

hubspot.extend<'crm.record.sidebar'>(() => <DealSmsCard />);

function DealSmsCard() {
  const { context } = useExtensionApi<'crm.record.sidebar'>();
  const [options, setOptions] = useState<SmsOption[]>([]);
  const [selectedLineId, setSelectedLineId] = useState(SMS_LINE_OPTIONS[0]?.value || '');
  const [selectedPhone, setSelectedPhone] = useState('');
  const [smsText, setSmsText] = useState('');
  const [notice, setNotice] = useState<InlineNotice | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const dealId = context.crm?.objectId ? String(context.crm.objectId) : '';
  const backendBaseUrl = normalizeBaseUrl(
    readConfigVariable(context.variables, 'BACKEND_BASE_URL') ?? DEFAULT_BACKEND_BASE_URL,
  );

  const optionsEndpoint = useMemo(() => {
    if (!dealId || !backendBaseUrl) {
      return null;
    }

    return `${backendBaseUrl}/api/hubspot/deals/${encodeURIComponent(dealId)}/sms-options`;
  }, [backendBaseUrl, dealId]);

  const sendEndpoint = useMemo(() => {
    if (!dealId || !backendBaseUrl) {
      return null;
    }

    return `${backendBaseUrl}/api/hubspot/deals/${encodeURIComponent(dealId)}/sms/send`;
  }, [backendBaseUrl, dealId]);

  useEffect(() => {
    if (!optionsEndpoint) {
      setIsLoading(false);
      return;
    }

    void loadOptions(optionsEndpoint);
  }, [optionsEndpoint]);

  const canSend = Boolean(selectedLineId && selectedPhone && smsText.trim() && !isLoading && !isSubmitting);

  const handleSubmit = async () => {
    if (!sendEndpoint) {
      setNotice({
        title: 'Backend URL is not configured',
        variant: 'warning',
        message: 'Set BACKEND_BASE_URL in the HubSpot profile before using this card.',
      });
      return;
    }

    if (!selectedLineId) {
      setNotice({
        title: 'SMS line is required',
        variant: 'warning',
        message: 'Select the sending line before sending SMS.',
      });
      return;
    }

    if (!selectedPhone) {
      setNotice({
        title: 'To is required',
        variant: 'warning',
        message: 'Select a phone number before sending SMS.',
      });
      return;
    }

    if (!smsText.trim()) {
      setNotice({
        title: 'SMS text is required',
        variant: 'warning',
        message: 'Enter the message text before sending SMS.',
      });
      return;
    }

    setIsSubmitting(true);
    setNotice(null);

    try {
      const response = await hubspot.fetch(sendEndpoint, {
        method: 'POST',
        body: {
          lineId: selectedLineId,
          to: selectedPhone,
          text: smsText.trim(),
        },
      });

      const payload = (await readJson(response)) as SendSmsResponse;
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || payload.message || `Request failed with status ${response.status}`);
      }

      setNotice({
        title: 'SMS sent',
        variant: 'success',
        message: `The SMS was sent to ${selectedPhone}.`,
      });
      setSmsText('');
    } catch (error) {
      const message = error instanceof Error && error.message.trim()
        ? error.message
        : 'The SMS request failed.';

      setNotice({
        title: 'SMS send failed',
        variant: 'danger',
        message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  async function loadOptions(endpoint: string) {
    setIsLoading(true);
    setNotice(null);

    try {
      const response = await hubspot.fetch(endpoint, { method: 'GET' });
      const payload = (await readJson(response)) as SmsOptionsResponse;

      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      const nextOptions = payload.options || [];
      setOptions(nextOptions);
      setSelectedPhone((currentValue) => {
        if (currentValue && nextOptions.some((option) => option.value === currentValue)) {
          return currentValue;
        }

        return nextOptions[0]?.value || '';
      });

      if (!nextOptions.length) {
        setNotice({
          title: 'No phones found',
          variant: 'warning',
          message: 'No valid phone numbers were found on contacts associated with this deal.',
        });
      }
    } catch (error) {
      const message = error instanceof Error && error.message.trim()
        ? error.message
        : 'The card could not load phone options.';

      setOptions([]);
      setSelectedPhone('');
      setNotice({
        title: 'Could not load phones',
        variant: 'danger',
        message,
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Flex direction="column" gap="medium">
      <Text>Send an SMS to one of the contacts associated with this deal.</Text>

      {notice && (
        <Alert title={notice.title} variant={notice.variant}>
          <Text>{notice.message}</Text>
        </Alert>
      )}

      <Select
        label="From"
        name="from"
        options={SMS_LINE_OPTIONS}
        value={selectedLineId}
        readOnly={isSubmitting}
        onChange={(value) => {
          setSelectedLineId(readSelectValue(value));
        }}
      />

      <Select
        label="To"
        name="to"
        options={options}
        value={selectedPhone}
        readOnly={isLoading || options.length === 0 || isSubmitting}
        onChange={(value) => {
          setSelectedPhone(readSelectValue(value));
        }}
      />

      <TextArea
        label="SMS text"
        name="smsText"
        value={smsText}
        readOnly={isSubmitting}
        onInput={(value) => {
          setSmsText(typeof value === 'string' ? value : '');
        }}
        onChange={(value) => {
          setSmsText(typeof value === 'string' ? value : '');
        }}
      />

      <Button onClick={handleSubmit} variant="primary" disabled={!canSend}>
        {isSubmitting ? 'Sending SMS...' : 'Send SMS'}
      </Button>
    </Flex>
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function readConfigVariable(variables: unknown, key: string): string | null {
  if (!variables || typeof variables !== 'object') {
    return null;
  }

  const value = (variables as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeBaseUrl(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/\/+$/, '');
}

function readSelectValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (value && typeof value === 'object' && 'value' in value) {
    const rawValue = (value as { value?: unknown }).value;
    return typeof rawValue === 'string' ? rawValue : '';
  }

  return '';
}
