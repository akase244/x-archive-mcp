// MCP-compliant tool response types

export interface ToolContent {
  readonly type: 'text';
  readonly text: string;
}

// content は SDK の CallToolResult と互換性を保つため mutable 配列を使用
export interface ToolResponse {
  readonly content: ToolContent[];
}
