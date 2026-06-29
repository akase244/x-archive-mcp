// Raw archive entity types

export interface TweetMediaSize {
  readonly w: string;
  readonly h: string;
  readonly resize: string;
}

export interface TweetMediaSizes {
  readonly large?: TweetMediaSize;
  readonly thumb?: TweetMediaSize;
  readonly medium?: TweetMediaSize;
  readonly small?: TweetMediaSize;
}

export interface TweetMedia {
  readonly id_str: string;
  readonly id: string;
  readonly type: string;
  readonly url: string;
  readonly media_url: string;
  readonly media_url_https: string;
  readonly expanded_url: string;
  readonly display_url: string;
  readonly indices: readonly string[];
  readonly sizes: TweetMediaSizes;
}

export interface TweetUrl {
  readonly url: string;
  readonly expanded_url: string;
  readonly display_url: string;
  readonly indices: readonly string[];
}

export interface TweetUserMention {
  readonly id_str: string;
  readonly name: string;
  readonly screen_name: string;
  readonly indices: readonly string[];
}

export interface TweetHashtag {
  readonly text: string;
  readonly indices: readonly string[];
}

export interface TweetEntities {
  readonly media?: readonly TweetMedia[];
  readonly urls?: readonly TweetUrl[];
  readonly user_mentions?: readonly TweetUserMention[];
  readonly hashtags?: readonly TweetHashtag[];
  readonly symbols?: readonly unknown[];
}

export interface TweetEntity {
  readonly id: string;
  readonly id_str: string;
  readonly full_text: string;
  readonly created_at: string;
  readonly retweeted: boolean;
  readonly in_reply_to_status_id_str?: string;
  readonly in_reply_to_user_id_str?: string;
  readonly in_reply_to_screen_name?: string;
  readonly in_reply_to_status_id?: string;
  readonly in_reply_to_user_id?: string;
  readonly entities: TweetEntities;
  readonly extended_entities?: TweetEntities;
  readonly favorite_count: string;
  readonly retweet_count: string;
  readonly favorited: boolean;
  readonly truncated: boolean;
  readonly lang?: string;
  readonly source?: string;
  readonly possibly_sensitive?: boolean;
  readonly display_text_range?: readonly string[];
}

export interface LikeEntity {
  readonly tweetId: string;
  readonly fullText: string;
  readonly expandedUrl: string;
}

export interface DMReaction {
  readonly reactionKey: string;
  readonly senderId: string;
  readonly eventId: string;
}

export interface DMUrl {
  readonly url: string;
  readonly expanded: string;
  readonly display: string;
}

export interface DMMessageCreate {
  readonly recipientId?: string;
  readonly reactions: readonly DMReaction[];
  readonly urls: readonly DMUrl[];
  readonly text: string;
  readonly mediaUrls: readonly string[];
  readonly senderId: string;
  readonly id: string;
  readonly createdAt: string;
}

export interface DMConversationMessage {
  readonly messageCreate: DMMessageCreate;
}

export interface DMConversationEntity {
  readonly conversationId: string;
  readonly messages: readonly DMConversationMessage[];
}

export interface AccountEntity {
  readonly email: string;
  readonly createdVia: string;
  readonly username: string;
  readonly accountId: string;
  readonly createdAt: string;
  readonly accountDisplayName: string;
}

// Root data structure held by ArchiveStore
export interface ArchiveData {
  readonly tweets: ReadonlyMap<string, TweetEntity>;
  readonly likes: readonly LikeEntity[];
  readonly dmConversations: ReadonlyMap<string, DMConversationEntity>;
  readonly followers: readonly string[];
  readonly following: readonly string[];
  readonly account: AccountEntity | null;
}

// Pre-computed summary
export interface ArchiveSummary {
  readonly tweetCount: number;
  readonly likeCount: number;
  readonly dmConversationCount: number;
  readonly followerCount: number;
  readonly followingCount: number;
  readonly oldestTweetAt: string | null;
  readonly newestTweetAt: string | null;
}

// ArchiveStore query parameter types
export interface SearchTweetsParams {
  readonly keyword?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly hasMedia?: boolean;
  readonly limit: number;
}

export interface SearchLikesParams {
  readonly keyword?: string;
  readonly limit: number;
}

export interface GetLikesParams {
  readonly limit: number;
}

export interface SearchDMsParams {
  readonly keyword?: string;
  readonly limit: number;
}

export interface GetSocialParams {
  readonly limit: number;
}
