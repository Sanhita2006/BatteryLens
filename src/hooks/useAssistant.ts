import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import { WELCOME, type AssistantPage } from "../lib/assistantTopics";

export interface ChatMsg {
  id: number;
  role: "user" | "assistant";
  content: string;
  /** welcome = local greeting (never sent to the model); error = failure notice (never sent). */
  kind?: "welcome" | "error";
  /** Question that failed, so the built-in help can match it. */
  failedQuestion?: string;
}

const MAX_SENT = 12;
let nextId = 1;
const welcome = (): ChatMsg => ({ id: nextId++, role: "assistant", content: WELCOME, kind: "welcome" });

/**
 * Conversation state lives in React memory. It survives page-to-page navigation (the hook is mounted once in App)
 * and is wiped on close, on sign-in/out and on page reload. Guests are never stored. For signed-in users the server also
 * saves each exchange to their account (chatId comes back in the reply) and the user can delete them from My Profile.
 */
export function useAssistant(userId: number | null | undefined) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>(() => [welcome()]);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);
  const chatId = useRef<number | null>(null);
  const [saved, setSaved] = useState(false);

  const reset = useCallback(() => {
    reqId.current++; // drops any answer still in flight
    chatId.current = null;
    setSaved(false);
    setMessages([welcome()]);
    setLoading(false);
  }, []);

  // Never carry one person's conversation into another session.
  const lastUser = useRef(userId);
  useEffect(() => {
    if (lastUser.current !== userId) {
      lastUser.current = userId;
      reset();
    }
  }, [userId, reset]);

  const send = useCallback(
    async (text: string, context: unknown) => {
      const q = text.trim().slice(0, 600);
      if (!q || loading) return;
      const history = [...messages.filter((m) => m.kind !== "welcome" && m.kind !== "error"), { id: 0, role: "user" as const, content: q }].slice(-MAX_SENT);
      setMessages((m) => [...m, { id: nextId++, role: "user", content: q }]);
      setLoading(true);
      const mine = ++reqId.current;
      try {
        const r = await api<{ reply: string; chatId?: number; saved?: boolean }>("POST", "/assistant", { messages: history.map(({ role, content }) => ({ role, content })), context, ...(chatId.current ? { chatId: chatId.current } : {}) });
        if (mine !== reqId.current) return;
        if (r.saved && r.chatId) chatId.current = r.chatId;
        setSaved(!!r.saved);
        setMessages((m) => [...m, { id: nextId++, role: "assistant", content: r.reply }]);
      } catch (e) {
        if (mine !== reqId.current) return;
        let msg = "Sorry, I could not generate an answer. Please try again.";
        if (e instanceof ApiError) {
          if (e.status === 0) msg = "The AI assistant is not reachable from here. It needs the BatteryLens server, which is not running in this view.";
          else if (e.status === 503) msg = "The AI assistant is not set up on this server yet (no Gemini API key is configured).";
          else if (e.status === 429) msg = e.message;
          else if (e.status === 502) msg = "The AI service did not respond. This is usually temporary, so please try again in a moment.";
          else msg = e.message || msg;
        }
        setMessages((m) => [...m, { id: nextId++, role: "assistant", content: msg, kind: "error", failedQuestion: q }]);
      } finally {
        if (mine === reqId.current) setLoading(false);
      }
    },
    [messages, loading],
  );

  const minimize = useCallback(() => setOpen(false), []);
  const close = useCallback(() => {
    setOpen(false);
    reset();
  }, [reset]);

  return { open, setOpen, messages, loading, send, minimize, close, saved, started: messages.some((m) => m.role === "user") };
}
export type AssistantState = ReturnType<typeof useAssistant>;
export type { AssistantPage };
