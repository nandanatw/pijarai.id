/**
 * Chat storage for the playground. Conversations persist in localStorage so a
 * refresh does not lose the chat. Kept deliberately small and synchronous.
 */
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  /** Token usage reported for an assistant message. */
  usage?: { prompt: number; completion: number; total: number };
  /** Final gateway settlement, distinct from upstream token usage. */
  billing?: {
    requestId: string;
    promptTokens: number;
    completionTokens: number;
    multiplier: number;
    estimated: boolean;
    debitedTokens: number;
  };
  model?: string;
  error?: boolean;
  /** True while the assistant turn is still streaming. */
  streaming?: boolean;
  createdAt: number;
}

export interface ChatParams {
  temperature: number;
  topP: number;
  maxTokens: number;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  systemPrompt: string;
  params: ChatParams;
  messages: ChatMessage[];
  updatedAt: number;
}

const KEY = "pijarai_playground_v1";

export const DEFAULT_PARAMS: ChatParams = { temperature: 0.7, topP: 1, maxTokens: 1024 };

export function newId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function loadConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Conversation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveConversations(list: Conversation[]): void {
  if (typeof window === "undefined") return;
  try {
    // Cap history so storage does not grow without bound.
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // storage full / disabled: chat still works in-memory
  }
}

export function titleFrom(text: string): string {
  const first = text.trim().split("\n")[0] ?? "";
  return (first.slice(0, 48) || "Percakapan baru").trim();
}

export function exportMarkdown(convo: Conversation): string {
  const head = `# ${convo.title}\n\nModel: \`${convo.model}\`\n\n`;
  const body = convo.messages
    .map((m) => `## ${m.role === "user" ? "User" : "Assistant"}\n\n${m.content}\n`)
    .join("\n");
  return head + body;
}
