export interface ToolInfo {
  name: string;
  description: string;
  /** "builtin" or "mcp:<server>" */
  source: string;
  internet: boolean;
  available: boolean;
}

export interface McpServerInfo {
  name: string;
  transport: "stdio" | "http";
  internet: boolean;
  status: "connected" | "error" | "disabled";
  error: string | null;
  tool_count: number;
}

export interface ToolsInfo {
  tools_enabled: boolean;
  internet_tools_enabled: boolean;
  chat_model: string;
  /** null when tools are off (not checked). */
  model_supports_tools: boolean | null;
  notice: string | null;
  tools: ToolInfo[];
  mcp_servers: McpServerInfo[];
  mcp_config_file: string;
}

export interface ToolSettings {
  tools_enabled: boolean;
  internet_tools_enabled: boolean;
}
