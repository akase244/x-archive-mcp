import { z } from 'zod';
import type { ArchiveStore } from '../store/index.js';
import type { ToolResponse } from '../types/tools.js';

// ---- Zod schemas ----

export const GetArchiveSummarySchema = z.object({});

export const getArchiveSummaryShape = GetArchiveSummarySchema.shape;

// ---- Response helper ----

function ok(data: unknown): ToolResponse {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] };
}

// ---- Tool handler ----

export function handleGetArchiveSummary(
  store: ArchiveStore,
  _input: z.infer<typeof GetArchiveSummarySchema>,
): ToolResponse {
  return ok(store.getArchiveSummary());
}
