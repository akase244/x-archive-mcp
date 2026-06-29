import type {
  TweetEntity,
  TweetEntities,
  LikeEntity,
  DMConversationEntity,
  DMConversationMessage,
  AccountEntity,
  ArchiveData,
  ArchiveSummary,
  SearchTweetsParams,
  SearchLikesParams,
  GetLikesParams,
  SearchDMsParams,
  GetSocialParams,
} from '../archive.js';
import type { ToolResponse, ToolContent } from '../tools.js';

// Type-level tests: verify each type accepts valid data

const _entities: TweetEntities = {
  user_mentions: [],
  urls: [],
  symbols: [],
  hashtags: [],
};

const _tweet: TweetEntity = {
  id: '123',
  id_str: '123',
  full_text: 'hello',
  created_at: 'Sun Jun 01 00:00:00 +0000 2025',
  retweeted: false,
  entities: _entities,
  favorite_count: '1',
  retweet_count: '0',
  favorited: false,
  truncated: false,
};

const _like: LikeEntity = {
  tweetId: '123',
  fullText: 'hello',
  expandedUrl: 'https://example.com',
};

const _dmMsg: DMConversationMessage = {
  messageCreate: {
    reactions: [],
    urls: [],
    text: 'hello',
    mediaUrls: [],
    senderId: '123',
    id: '456',
    createdAt: '2015-11-02T10:01:34.809Z',
  },
};

const _dm: DMConversationEntity = {
  conversationId: '12345-67890',
  messages: [_dmMsg],
};

const _account: AccountEntity = {
  email: 'test@example.com',
  createdVia: 'web',
  username: 'testuser',
  accountId: '12345',
  createdAt: '2009-11-20T18:17:18.000Z',
  accountDisplayName: 'Test User',
};

const _archiveData: ArchiveData = {
  tweets: new Map([[_tweet.id, _tweet]]),
  likes: [_like],
  dmConversations: new Map([[_dm.conversationId, _dm]]),
  followers: ['111'],
  following: ['222'],
  account: _account,
};

const _summary: ArchiveSummary = {
  tweetCount: 100000,
  likeCount: 100,
  dmConversationCount: 10,
  followerCount: 500,
  followingCount: 300,
  oldestTweetAt: '2009-11-20T18:17:18.000Z',
  newestTweetAt: '2025-06-01T00:00:00.000Z',
};

const _searchTweetsParams: SearchTweetsParams = {
  keyword: 'hello',
  fromDate: '2020-01-01',
  toDate: '2026-01-01',
  hasMedia: true,
  limit: 100,
};

const _searchLikesParams: SearchLikesParams = { keyword: 'test', limit: 50 };
const _getLikesParams: GetLikesParams = { limit: 100 };
const _searchDMsParams: SearchDMsParams = { keyword: 'hello', limit: 20 };
const _getSocialParams: GetSocialParams = { limit: 200 };

const _toolContent: ToolContent = { type: 'text', text: '{"ok":true}' };
const _toolResponse: ToolResponse = { content: [_toolContent] };

// Suppress unused variable warnings
void [
  _archiveData, _summary, _searchTweetsParams, _searchLikesParams,
  _getLikesParams, _searchDMsParams, _getSocialParams, _toolResponse,
];
