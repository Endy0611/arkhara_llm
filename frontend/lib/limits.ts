/** Mirrors backend/app/config/limits.py (RL-14). Keep both in sync. */
export const LIMITS = {
  temperature: { min: 0, max: 2 },
  topK: { min: 1, max: 10 },
  maxContextCharacters: { min: 1_000, max: 100_000 },
  chunkSize: { min: 200, max: 2_000 },
  systemPromptMax: 8_000,
  modelNameMax: 200,
  questionMax: 4_000,
  conversationTitleMax: 120,
  searchMax: 200,
  uploadMaxFiles: 5,
  uploadMaxMb: 20,
} as const;
