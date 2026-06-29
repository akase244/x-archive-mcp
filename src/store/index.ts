import type {
  ArchiveData,
  ArchiveSummary,
  TweetEntity,
  LikeEntity,
  DMConversationEntity,
  AccountEntity,
  SearchTweetsParams,
  SearchLikesParams,
  GetLikesParams,
  SearchDMsParams,
  GetSocialParams,
} from '../types/archive.js';

interface TweetWithTs {
  readonly tweet: TweetEntity;
  readonly ts: number;
}

function hasMediaAttachment(tweet: TweetEntity): boolean {
  return (
    (tweet.entities.media !== undefined && tweet.entities.media.length > 0) ||
    (tweet.extended_entities?.media !== undefined && tweet.extended_entities.media.length > 0)
  );
}

export class ArchiveStore {
  private readonly _data: ArchiveData;
  private readonly _summary: Readonly<ArchiveSummary>;
  private readonly _sortedTweets: readonly TweetWithTs[];

  constructor(data: ArchiveData) {
    this._data = data;
    this._sortedTweets = this._buildSortedTweets();
    this._summary = Object.freeze(this._computeSummary());
  }

  private _buildSortedTweets(): readonly TweetWithTs[] {
    const entries: TweetWithTs[] = [];
    for (const tweet of this._data.tweets.values()) {
      const ts = Date.parse(tweet.created_at);
      entries.push({ tweet, ts: isNaN(ts) ? 0 : ts });
    }
    // Sort descending: newest first
    entries.sort((a, b) => b.ts - a.ts);
    return entries;
  }

  private _computeSummary(): ArchiveSummary {
    const oldest = this._sortedTweets[this._sortedTweets.length - 1];
    const newest = this._sortedTweets[0];
    const validOldest = oldest !== undefined && oldest.ts > 0 ? oldest : null;
    const validNewest = newest !== undefined && newest.ts > 0 ? newest : null;

    return {
      tweetCount: this._data.tweets.size,
      likeCount: this._data.likes.length,
      dmConversationCount: this._data.dmConversations.size,
      followerCount: this._data.followers.length,
      followingCount: this._data.following.length,
      oldestTweetAt: validOldest !== null ? new Date(validOldest.ts).toISOString() : null,
      newestTweetAt: validNewest !== null ? new Date(validNewest.ts).toISOString() : null,
    };
  }

  getArchiveSummary(): Readonly<ArchiveSummary> {
    return this._summary;
  }

  // --- Task 3.2: tweet queries ---

  searchTweets(params: SearchTweetsParams): readonly TweetEntity[] {
    const fromMs =
      params.fromDate !== undefined && params.fromDate !== ''
        ? Date.parse(params.fromDate)
        : null;
    const toMs =
      params.toDate !== undefined && params.toDate !== ''
        ? Date.parse(params.toDate)
        : null;

    const results: TweetEntity[] = [];

    for (const { tweet, ts } of this._sortedTweets) {
      if (params.keyword !== undefined && !tweet.full_text.includes(params.keyword)) continue;
      if (fromMs !== null && !isNaN(fromMs) && ts < fromMs) {
        // _sortedTweets is newest-first; once ts < fromMs all remaining are older → break
        break;
      }
      if (toMs !== null && !isNaN(toMs) && ts > toMs) continue;
      if (params.hasMedia !== undefined && hasMediaAttachment(tweet) !== params.hasMedia) continue;

      results.push(tweet);
      if (results.length >= params.limit) break;
    }

    return results;
  }

  getTweet(tweetId: string): TweetEntity | undefined {
    return this._data.tweets.get(tweetId);
  }

  // --- Task 3.3: likes / DM / social / account queries ---

  searchLikes(params: SearchLikesParams): readonly LikeEntity[] {
    const results: LikeEntity[] = [];
    for (const like of this._data.likes) {
      if (params.keyword !== undefined && !like.fullText.includes(params.keyword)) continue;
      results.push(like);
      if (results.length >= params.limit) break;
    }
    return results;
  }

  getLikes(params: GetLikesParams): readonly LikeEntity[] {
    return this._data.likes.slice(0, params.limit);
  }

  searchDMs(params: SearchDMsParams): readonly DMConversationEntity[] {
    const results: DMConversationEntity[] = [];
    for (const conv of this._data.dmConversations.values()) {
      if (params.keyword !== undefined) {
        const matched = conv.messages.some((m) =>
          m.messageCreate.text.includes(params.keyword!),
        );
        if (!matched) continue;
      }
      results.push(conv);
      if (results.length >= params.limit) break;
    }
    return results;
  }

  getDMConversation(conversationId: string): DMConversationEntity | undefined {
    return this._data.dmConversations.get(conversationId);
  }

  getFollowers(params: GetSocialParams): readonly string[] {
    return this._data.followers.slice(0, params.limit);
  }

  getFollowing(params: GetSocialParams): readonly string[] {
    return this._data.following.slice(0, params.limit);
  }

  getAccountInfo(): AccountEntity | undefined {
    return this._data.account ?? undefined;
  }
}
