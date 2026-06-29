import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { getArchiveDir } from './config.js';
import { loadAllFiles } from './parser/index.js';
import { ArchiveStore } from './store/index.js';
import {
  searchTweetsShape, getTweetShape, handleSearchTweets, handleGetTweet,
  SearchTweetsSchema, GetTweetSchema,
} from './tools/tweets.js';
import {
  searchLikesShape, getLikesShape, handleSearchLikes, handleGetLikes,
  SearchLikesSchema, GetLikesSchema,
} from './tools/likes.js';
import {
  searchDMsShape, getDMConversationShape, handleSearchDMs, handleGetDMConversation,
  SearchDMsSchema, GetDMConversationSchema,
} from './tools/dms.js';
import {
  getFollowersShape, getFollowingShape, handleGetFollowers, handleGetFollowing,
  GetFollowersSchema, GetFollowingSchema,
} from './tools/social.js';
import { getAccountInfoShape, handleGetAccountInfo, GetAccountInfoSchema } from './tools/account.js';
import { getArchiveSummaryShape, handleGetArchiveSummary, GetArchiveSummarySchema } from './tools/summary.js';

function wrapHandler(toolName: string, handler: () => unknown): CallToolResult {
  try {
    return handler() as unknown as CallToolResult;
  } catch (err) {
    process.stderr.write(
      `[server] Error in ${toolName}: ${String(err)}\n` +
        `${err instanceof Error && err.stack ? err.stack : ''}\n`,
    );
    throw err;
  }
}

async function main(): Promise<void> {
  // Step 1: Resolve and validate archive directory
  const archiveDir = getArchiveDir();

  // Step 2: Load all archive files into memory
  process.stderr.write(`[server] Loading archive: ${archiveDir}\n`);
  const data = await loadAllFiles(archiveDir);

  // Step 3: Initialize in-memory store with pre-computed summary
  const store = new ArchiveStore(data);
  const summary = store.getArchiveSummary();
  process.stderr.write(
    `[server] Initialized — tweets: ${summary.tweetCount}, ` +
      `likes: ${summary.likeCount}, dm_conversations: ${summary.dmConversationCount}, ` +
      `followers: ${summary.followerCount}, following: ${summary.followingCount}\n`,
  );

  // Step 4: Create MCP server and register all 10 tools
  const server = new McpServer({ name: 'x-archive-mcp', version: '1.0.0' });

  server.registerTool('search_tweets', {
    description: 'Search tweets by keyword, date range, and/or media filter. Returns results sorted newest first.',
    inputSchema: searchTweetsShape,
  }, (input) => wrapHandler('search_tweets', () => handleSearchTweets(store, SearchTweetsSchema.parse(input))));

  server.registerTool('get_tweet', {
    description: 'Get a single tweet by its ID.',
    inputSchema: getTweetShape,
  }, (input) => wrapHandler('get_tweet', () => handleGetTweet(store, GetTweetSchema.parse(input))));

  server.registerTool('search_likes', {
    description: 'Search liked tweets by keyword.',
    inputSchema: searchLikesShape,
  }, (input) => wrapHandler('search_likes', () => handleSearchLikes(store, SearchLikesSchema.parse(input))));

  server.registerTool('get_likes', {
    description: 'Get a list of liked tweets.',
    inputSchema: getLikesShape,
  }, (input) => wrapHandler('get_likes', () => handleGetLikes(store, GetLikesSchema.parse(input))));

  server.registerTool('search_direct_messages', {
    description: 'Search direct messages (both 1-on-1 and group) by keyword.',
    inputSchema: searchDMsShape,
  }, (input) => wrapHandler('search_direct_messages', () => handleSearchDMs(store, SearchDMsSchema.parse(input))));

  server.registerTool('get_direct_message_conversation', {
    description: 'Get all messages in a DM conversation by conversation ID, sorted chronologically.',
    inputSchema: getDMConversationShape,
  }, (input) => wrapHandler('get_direct_message_conversation', () => handleGetDMConversation(store, GetDMConversationSchema.parse(input))));

  server.registerTool('get_followers', {
    description: 'Get the list of follower account IDs with total count.',
    inputSchema: getFollowersShape,
  }, (input) => wrapHandler('get_followers', () => handleGetFollowers(store, GetFollowersSchema.parse(input))));

  server.registerTool('get_following', {
    description: 'Get the list of following account IDs with total count.',
    inputSchema: getFollowingShape,
  }, (input) => wrapHandler('get_following', () => handleGetFollowing(store, GetFollowingSchema.parse(input))));

  server.registerTool('get_account_info', {
    description: 'Get account information (username, display name, creation date). Includes email if present (PII noted).',
    inputSchema: getAccountInfoShape,
  }, (input) => wrapHandler('get_account_info', () => handleGetAccountInfo(store, GetAccountInfoSchema.parse(input))));

  server.registerTool('get_archive_summary', {
    description: 'Get a summary of archive contents: counts per data type and date range of tweets.',
    inputSchema: getArchiveSummaryShape,
  }, (input) => wrapHandler('get_archive_summary', () => handleGetArchiveSummary(store, GetArchiveSummarySchema.parse(input))));

  // Step 5: Connect via stdio transport
  const transport = new StdioServerTransport();
  await server.connect(transport);

  process.stderr.write('[server] Ready — listening on stdio\n');
}

main().catch((err: unknown) => {
  process.stderr.write(`[server] Fatal error: ${String(err)}\n`);
  process.exit(1);
});
