export type ComponentState = "UP" | "DOWN";
export type ModelAvailability = "AVAILABLE" | "MISSING" | "UNKNOWN";

export interface ComponentStatus {
  status: ComponentState;
  message: string | null;
}

export interface ModelStatus {
  name: string;
  availability: ModelAvailability;
  install_command: string | null;
}

export interface SystemStatus {
  api: { status: "UP" };
  sqlite: ComponentStatus;
  chroma: ComponentStatus;
  storage: ComponentStatus;
  ollama: ComponentStatus & { base_url: string };
  chat_model: ModelStatus;
  embedding_model: ModelStatus;
  checked_at: string;
}

export interface HealthInfo {
  status: "ok";
  app_name: string;
  version: string;
}

export interface InstalledModel {
  name: string;
  size_bytes: number | null;
  modified_at: string | null;
  family: string | null;
  parameter_size: string | null;
}

export interface ModelsInfo {
  models: InstalledModel[];
  chat_model: string;
  embedding_model: string;
}

export interface EditableSettings {
  chat_model: string;
  temperature: number;
  top_k: number;
  max_context_characters: number;
  chunk_size: number;
  chunk_overlap: number;
  system_prompt: string;
}

export interface AppSettings extends EditableSettings {
  embedding_model: string;
  context_window: number;
  similarity_metric: "cosine";
  max_top_k: number;
  ollama_base_url: string;
  updated_at: string;
}
