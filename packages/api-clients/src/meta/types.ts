export type MetaRequestResult<T> =
  | {
      ok: true;
      data: T;
      status: number;
    }
  | {
      ok: false;
      error: string;
      status?: number;
    };

export type MetaInstagramUserProfile = {
  id?: string;
  name?: string;
  username?: string;
  profile_pic?: string;
  follower_count?: number;
  is_user_follow_business?: boolean;
  is_business_follow_user?: boolean;
  is_verified_user?: boolean;
};

export type MetaInstagramBusinessAccount = {
  id?: string;
  username?: string;
  name?: string;
  media_count?: number;
};
