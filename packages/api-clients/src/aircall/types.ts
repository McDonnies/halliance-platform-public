export type AircallRequestSuccess<T> = {
  ok: true;
  data: T;
  status: number;
};

export type AircallRequestFailure = {
  ok: false;
  error: string;
  status?: number;
};

export type AircallRequestResult<T> = AircallRequestSuccess<T> | AircallRequestFailure;

export type AircallLogger = Pick<Console, 'error' | 'warn' | 'info'>;

export type AircallPaginationMeta = {
  count?: number | null;
  total?: number | null;
  current_page?: number | null;
  per_page?: number | null;
  next_page_link?: string | null;
  previous_page_link?: string | null;
};

export interface AircallTeamUser {
  id: number;
  name: string;
  email: string;
  availability_status: 'available' | 'unavailable' | 'custom_status';
}

export interface AircallTeam {
  id: number;
  name: string;
  users: AircallTeamUser[];
}

export interface AircallTeamsResponse {
  teams: AircallTeam[];
  meta: {
    count: number;
    total: number;
  };
}

export type AircallCallUser = {
  id?: number | string | null;
};

export type AircallCall = {
  id?: number | string | null;
  assigned_to?: AircallCallUser | number | string | null;
};

export type AircallCallResponse = {
  call?: AircallCall | null;
};

export type AircallUser = {
  id?: number | string | null;
  direct_link?: string | null;
  available?: boolean | null;
  availability_status?: string | null;
  email?: string | null;
  name?: string | null;
};

export type AircallUserResponse = {
  user?: AircallUser | null;
};

export type AircallUsersResponse = {
  meta?: AircallPaginationMeta | null;
  users?: AircallUser[] | null;
};

export type AircallUsersListParams = {
  from?: string | number;
  to?: string | number;
  order?: 'asc' | 'desc';
  page?: number;
  per_page?: number;
};

export type AircallUserAvailabilityStatus = 'available' | 'custom' | 'unavailable';

export type AircallUserUpdatePayload = {
  availability_status?: AircallUserAvailabilityStatus;
};

export type AircallSmsSendPayload = {
  to: string;
  body: string;
  agentId?: number;
};

export type AircallSmsSendResponse = {
  id?: number | string | null;
  direct_link?: string | null;
  direction?: string | null;
  from?: string | null;
  to?: string | null;
  body?: string | null;
  status?: string | null;
  raw_digits?: string | null;
  media_url?: string[] | null;
  created_at?: number | string | null;
  sent_at?: number | string | null;
  updated_at?: number | string | null;
};

export type AircallTranscriptionUtterance = {
  participant_type?: string | null;
  text?: string | null;
};

export type AircallTranscriptionContent = {
  utterances?: AircallTranscriptionUtterance[] | null;
};

export type AircallTranscription = {
  id?: number | string;
  content?: AircallTranscriptionContent | null;
};

export type AircallTranscriptionResponse = {
  transcription?: AircallTranscription | null;
};
