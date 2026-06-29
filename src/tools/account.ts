import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const GetAccountInfoSchema = z.object({});

export const getAccountInfoShape = GetAccountInfoSchema.shape;

// ---- Response helpers ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function notFound(message: string): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }] };
}

// ---- Tool handler ----

export function handleGetAccountInfo(
  store: ArchiveStore,
  _input: z.infer<typeof GetAccountInfoSchema>,
): ToolResponse {
  const account = store.getAccountInfo();
  if (account === undefined) {
    return notFound('Account information not found in archive');
  }

  const response: Record<string, string | undefined> = {
    username: account.username,
    accountDisplayName: account.accountDisplayName,
    accountId: account.accountId,
    createdAt: account.createdAt,
    createdVia: account.createdVia,
    email: account.email,
  };

  if (account.email !== undefined && account.email !== '') {
    response['_piiNote'] =
      'This response contains personally identifiable information (email address).';
  }

  return ok(response);
}
