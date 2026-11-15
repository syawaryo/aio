import type { EngineId } from "../models";
import type { Engine } from "./types";
import { openaiEngine } from "./openai";
import { claudeEngine } from "./claude";
import { geminiEngine } from "./gemini";
import { perplexityEngine } from "./perplexity";
import { grokEngine } from "./grok";

export const ENGINES: Engine[] = [openaiEngine, geminiEngine, claudeEngine, perplexityEngine, grokEngine];

export function getEngine(id: EngineId): Engine | undefined {
  return ENGINES.find((e) => e.id === id);
}

export function configuredEngines(): Engine[] {
  return ENGINES.filter((e) => e.configured());
}
