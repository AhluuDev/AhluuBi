"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  Paperclip,
  Reply,
  Pin,
  Trash2,
  Search,
  X,
  Mic,
  Play,
  Pause,
  Download,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { Avatar } from "./Brand";
import { FilePreviewModal, PreviewFile } from "./FilePreviewModal";
import { formatChatTime } from "@/lib/utils";
import { getCached, setCached, useDebouncedValue } from "@/lib/clientCache";

export interface ChatAttachment {
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
  durationSec?: number;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  attachments: ChatAttachment[];
  author: {
    id: string;
    fullName: string;
    pseudo: string;
    avatarColor: string;
    avatarUrl: string | null;
    role: string;
  };
  replyTo?: {
    id: string;
    content: string;
    attachments?: string;
    author: { fullName: string; pseudo: string };
  } | null;
  reactions: { id: string; emoji: string; userId: string; user: { fullName: string } }[];
}

const MAX_VOICE_SECONDS = 180;
let activeAudioEl: HTMLAudioElement | null = null;

function formatAudioTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function getReplyPreviewText(reply: { content: string; attachments?: string }): string {
  if (reply.content?.trim()) return reply.content;
  if (reply.attachments?.includes("audio/")) return "Message vocal";
  return "Pièce jointe";
}

function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { mimeType: "", ext: ".webm" };
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: ".webm" },
    { mimeType: "audio/webm", ext: ".webm" },
    { mimeType: "audio/ogg;codecs=opus", ext: ".ogg" },
    { mimeType: "audio/mp4", ext: ".m4a" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: ".webm" };
}

function VoiceMessagePlayer({ att }: { att: ChatAttachment }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(att.durationSec || 0);

  useEffect(() => {
    const el = audioRef.current;
    return () => {
      if (el && activeAudioEl === el) activeAudioEl = null;
      el?.pause();
    };
  }, []);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      return;
    }
    if (activeAudioEl && activeAudioEl !== el) {
      activeAudioEl.pause();
    }
    activeAudioEl = el;
    try {
      await el.play();
    } catch {
      setPlaying(false);
    }
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const el = audioRef.current;
    if (!el) return;
    const next = Number(e.target.value);
    el.currentTime = next;
    setCurrent(next);
  }

  const effectiveDuration = duration > 0 ? duration : 1;
  const downloadHref = `${att.url}${att.url.includes("?") ? "&" : "?"}download=1`;

  return (
    <div className="inline-flex items-center gap-2.5 border-2 border-ink rounded-xl bg-bg px-3 py-2 w-full max-w-[300px] shadow-brut-sm">
      <audio
        ref={audioRef}
        src={att.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrent(e.currentTarget.currentTime);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause" : "Lire le message vocal"}
        className="w-8 h-8 rounded-full border-2 border-ink bg-av text-ink flex items-center justify-center shrink-0 hover:bg-yel transition-colors"
      >
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <input
          type="range"
          min={0}
          max={effectiveDuration}
          step={0.1}
          value={Math.min(current, effectiveDuration)}
          onChange={handleSeek}
          aria-label="Position dans le message vocal"
          className="w-full h-1.5 accent-[#FF6A1A] cursor-pointer block"
        />
        <div className="flex items-center justify-between text-[10px] font-bold text-mute">
          <span className="inline-flex items-center gap-1">
            <Mic size={10} /> Vocal
          </span>
          <span>
            {playing || current > 0
              ? `${formatAudioTime(current)} / ${formatAudioTime(duration)}`
              : formatAudioTime(duration)}
          </span>
        </div>
      </div>
      <a
        href={downloadHref}
        download={att.name}
        title="Télécharger le vocal"
        aria-label="Télécharger le vocal"
        className="p-1.5 rounded-lg text-mute hover:text-ink hover:bg-white transition-colors shrink-0"
      >
        <Download size={13} />
      </a>
    </div>
  );
}

const QUICK_EMOJIS = ["👍", "🔥", "🎉", "❤️", "✅"];

export function ChatPanel({
  channelId,
  channelTitle,
  channelDescription,
  compact = false,
}: {
  channelId: string;
  channelTitle: string;
  channelDescription?: string;
  compact?: boolean;
}) {
  const { user, toast } = useAuth();
  const [searchQ, setSearchQ] = useState("");
  const debouncedSearchQ = useDebouncedValue(searchQ, 220);
  const [messages, setMessages] = useState<ChatMessage[]>(() => getCached<ChatMessage[]>(`messages:${channelId}`) || []);
  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sendingVoice, setSendingVoice] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reqSeqRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const recordActionRef = useRef<"send" | "cancel">("cancel");
  const recordMimeRef = useRef<{ mimeType: string; ext: string }>({ mimeType: "audio/webm", ext: ".webm" });

  const [mentionPseudos, setMentionPseudos] = useState<string[]>(
    () => getCached<string[]>("chat-mention-pseudos") || []
  );
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number; query: string } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  useEffect(() => {
    fetch("/api/members")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.members) return;
        const pseudos = Array.from(
          new Set(
            (d.members as { pseudo: string }[])
              .map((m) => m.pseudo)
              .filter(Boolean)
          )
        ).sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }));
        setCached("chat-mention-pseudos", pseudos);
        setMentionPseudos(pseudos);
      })
      .catch(() => {
        // ignore transient mention fetch errors
      });
  }, []);

  const filteredMentions = mentionRange
    ? mentionPseudos.filter((p) =>
        p.toLowerCase().includes(mentionRange.query.toLowerCase())
      )
    : [];

  function updateMentionState(value: string, cursorPos: number | null) {
    const pos = cursorPos ?? value.length;
    const beforeCursor = value.slice(0, pos);
    const match = beforeCursor.match(/(?:^|\s)@([a-zA-Z0-9_.-]*)$/);
    if (!match) {
      setMentionRange(null);
      return;
    }
    const query = match[1];
    const start = pos - query.length - 1;
    setMentionRange({ start, end: pos, query });
    setMentionIndex(0);
  }

  function insertMention(pseudo: string) {
    if (!mentionRange) return;
    const before = text.slice(0, mentionRange.start);
    const after = text.slice(mentionRange.end);
    const insertion = `@${pseudo} `;
    const nextText = `${before}${insertion}${after}`;
    setText(nextText);
    setMentionRange(null);
    setMentionIndex(0);
    const nextCursor = before.length + insertion.length;
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  const loadMessages = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    const params = new URLSearchParams({ channelId });
    if (debouncedSearchQ.trim()) params.set("q", debouncedSearchQ.trim());
    const res = await fetch(`/api/messages?${params.toString()}`, { cache: "no-store" });
    if (seq !== reqSeqRef.current) return;
    if (res.ok) {
      const data = await res.json();
      if (seq !== reqSeqRef.current) return;
      const list: ChatMessage[] = data.messages || [];
      if (!debouncedSearchQ.trim()) {
        setCached(`messages:${channelId}`, list);
      }
      setMessages(list);
    }
  }, [channelId, debouncedSearchQ]);

  const loadMessagesRef = useRef(loadMessages);
  loadMessagesRef.current = loadMessages;

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Real-time SSE subscription for this channel (with polling fallback for serverless hosts like Vercel)
  useEffect(() => {
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (pollTimer) return;
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible") {
          loadMessagesRef.current();
        }
      }, 5000);
    };

    const es = new EventSource(`/api/messages/stream?channelId=${encodeURIComponent(channelId)}`);
    es.onopen = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    es.onmessage = (ev) => {
      try {
        const event = JSON.parse(ev.data);
        if (event.type === "message:new" && event.channelId === channelId) {
          setMessages((prev) =>
            prev.some((m) => m.id === event.payload.id) ? prev : [...prev, event.payload]
          );
        } else if (event.type === "message:delete" && event.channelId === channelId) {
          setMessages((prev) => prev.filter((m) => m.id !== event.payload.id));
        } else if (event.type === "reaction:update" && event.channelId === channelId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === event.payload.messageId ? { ...m, reactions: event.payload.reactions } : m
            )
          );
        } else if (event.type === "message:update" && event.channelId === channelId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === event.payload.id ? { ...m, isPinned: event.payload.isPinned } : m
            )
          );
        }
      } catch {
        // ignore ping
      }
    };
    es.onerror = () => {
      startPolling();
    };
    return () => {
      es.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [channelId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Erreur d'envoi du fichier.", "error");
        return;
      }
      setAttachments((prev) => [
        ...prev,
        { name: data.file.originalName, url: data.file.url, mimeType: data.file.mimeType, size: data.file.size },
      ]);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function cleanupRecordingResources() {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  }

  useEffect(() => {
    return () => {
      recordActionRef.current = "cancel";
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore cleanup stop errors
        }
      }
      cleanupRecordingResources();
    };
  }, []);

  async function startVoiceRecording() {
    if (recording || sendingVoice || uploading) return;
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast("L’enregistrement audio n’est pas supporté par ce navigateur.", "error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chosen = pickSupportedAudioMime();
      recordMimeRef.current = chosen;
      const recorder = chosen.mimeType
        ? new MediaRecorder(stream, { mimeType: chosen.mimeType })
        : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      recordActionRef.current = "send";
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        const shouldSend = recordActionRef.current === "send";
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blobType = (
          recorder.mimeType ||
          recordMimeRef.current.mimeType ||
          "audio/webm"
        ).split(";")[0];
        const blob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];
        cleanupRecordingResources();
        setRecording(false);
        setRecordSeconds(0);

        if (!shouldSend || blob.size === 0) return;
        setSendingVoice(true);
        try {
          const ext = blobType.includes("mp4")
            ? ".m4a"
            : blobType.includes("ogg")
            ? ".ogg"
            : recordMimeRef.current.ext || ".webm";
          const fileName = `vocal-${Date.now()}${ext}`;
          const file = new File([blob], fileName, { type: blobType });
          const fd = new FormData();
          fd.append("file", file);
          const upRes = await fetch("/api/upload", { method: "POST", body: fd });
          const upData = await upRes.json().catch(() => ({}));
          if (!upRes.ok) {
            toast(upData.error || "Erreur d’envoi du vocal.", "error");
            return;
          }
          const msgRes = await fetch("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              channelId,
              content: "",
              replyToId: replyTo?.id || null,
              attachments: [
                {
                  name: upData.file.originalName,
                  url: upData.file.url,
                  mimeType: upData.file.mimeType,
                  size: upData.file.size,
                  durationSec: elapsedSec,
                },
              ],
            }),
          });
          const msgData = await msgRes.json().catch(() => ({}));
          if (!msgRes.ok) {
            toast(msgData.error || "Envoi du vocal impossible.", "error");
            return;
          }
          setMessages((prev) =>
            prev.some((m) => m.id === msgData.message.id) ? prev : [...prev, msgData.message]
          );
          setReplyTo(null);
        } finally {
          setSendingVoice(false);
        }
      };

      recorder.start();
      recordTimerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSeconds(secs);
        if (secs >= MAX_VOICE_SECONDS) {
          stopVoiceRecording("send");
        }
      }, 250);
    } catch {
      cleanupRecordingResources();
      setRecording(false);
      toast("Accès au micro refusé ou indisponible.", "error");
    }
  }

  function stopVoiceRecording(mode: "send" | "cancel") {
    recordActionRef.current = mode;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupRecordingResources();
      setRecording(false);
      setRecordSeconds(0);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() && attachments.length === 0) return;
    setSending(true);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId,
          content: text,
          replyToId: replyTo?.id || null,
          attachments,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Envoi impossible.", "error");
        return;
      }
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
      );
      setText("");
      setMentionRange(null);
      setReplyTo(null);
      setAttachments([]);
    } finally {
      setSending(false);
    }
  }

  async function toggleReaction(messageId: string, emoji: string) {
    await fetch("/api/messages", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, emoji }),
    });
  }

  async function togglePin(messageId: string) {
    await fetch("/api/messages", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, togglePin: true }),
    });
  }

  async function deleteMessage(id: string) {
    await fetch(`/api/messages?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  function renderTextWithMentions(content: string) {
    const parts = content.split(/(@[a-zA-Z0-9_.-]+)/g);
    return parts.map((part, idx) =>
      part.startsWith("@") ? (
        <span key={idx} className="font-bold text-acc bg-dev-soft px-1 rounded">
          {part}
        </span>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  }

  const canPin = user?.role === "ADMIN" || user?.role === "COORDINATEUR";
  const pinnedMessages = messages.filter((m) => m.isPinned);

  return (
    <div
      className={`flex flex-col bg-white ${
        compact ? "border-2 border-ink rounded-2xl h-[540px]" : "h-full"
      }`}
    >
      {/* Header */}
      <div className="px-5 py-3.5 border-b-2 border-ink flex items-center justify-between gap-3 bg-bg rounded-t-2xl">
        <div className="min-w-0">
          <h2 className="font-bold text-base truncate">{channelTitle}</h2>
          {channelDescription && <p className="text-xs text-mute truncate">{channelDescription}</p>}
        </div>
        <div className="flex items-center gap-2">
          {showSearch && (
            <input
              autoFocus
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Rechercher..."
              className="brut-field !min-h-[34px] !text-xs !w-[160px]"
            />
          )}
          <button
            type="button"
            onClick={() => {
              setShowSearch((v) => !v);
              if (showSearch) setSearchQ("");
            }}
            className="p-2 rounded-lg border-2 border-ink bg-white hover:bg-tint"
            aria-label="Rechercher dans la discussion"
          >
            <Search size={15} />
          </button>
        </div>
      </div>

      {/* Pinned banner */}
      {pinnedMessages.length > 0 && (
        <div className="px-4 py-2 bg-yel/70 border-b border-ink text-xs flex items-center gap-2">
          <Pin size={13} className="flex-none" />
          <span className="font-semibold truncate">
            Épinglé ({pinnedMessages[pinnedMessages.length - 1].author.fullName}) :{" "}
            {pinnedMessages[pinnedMessages.length - 1].content?.trim() ||
              (pinnedMessages[pinnedMessages.length - 1].attachments?.some((a) =>
                a.mimeType?.startsWith("audio/")
              )
                ? "Message vocal"
                : "Pièce jointe")}
          </span>
        </div>
      )}

      {/* Messages feed */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
        {messages.length === 0 ? (
          <p className="text-sm text-mute text-center py-12">
            Aucun message ici pour l’instant. Lancez la discussion !
          </p>
        ) : (
          messages.map((m) => {
            // Group reactions by emoji
            const grouped = m.reactions.reduce<Record<string, { count: number; mine: boolean }>>(
              (acc, r) => {
                if (!acc[r.emoji]) acc[r.emoji] = { count: 0, mine: false };
                acc[r.emoji].count += 1;
                if (r.userId === user?.id) acc[r.emoji].mine = true;
                return acc;
              },
              {}
            );

            return (
              <div
                key={m.id}
                className="group flex items-start gap-3 hover:bg-bg/70 -mx-2 px-2 py-1.5 rounded-xl transition-colors"
              >
                <Avatar
                  name={m.author.fullName}
                  color={m.author.avatarColor}
                  url={m.author.avatarUrl}
                  size={34}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-bold text-[14px]">{m.author.fullName}</span>
                    <span className="text-[11px] text-mute">@{m.author.pseudo}</span>
                    <span className="text-[11px] text-mute">{formatChatTime(m.createdAt)}</span>
                    {m.isPinned && (
                      <span className="text-[10px] font-bold bg-yel border border-ink rounded-full px-1.5 py-0.2">
                        Épinglé
                      </span>
                    )}
                  </div>

                  {m.replyTo && (
                    <div className="mt-1 mb-1 pl-2.5 border-l-2 border-acc text-xs text-mute truncate">
                      <span className="font-bold text-ink">{m.replyTo.author.fullName} : </span>
                      {getReplyPreviewText(m.replyTo)}
                    </div>
                  )}

                  {m.content && (
                    <p className="text-[14px] mt-0.5 whitespace-pre-wrap break-words">
                      {renderTextWithMentions(m.content)}
                    </p>
                  )}

                  {m.attachments && m.attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {m.attachments.map((att, i) => {
                        const isImg = att.mimeType?.startsWith("image/");
                        const isAudio = att.mimeType?.startsWith("audio/");
                        if (isAudio) {
                          return <VoiceMessagePlayer key={i} att={att} />;
                        }
                        return isImg ? (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setPreviewFile({
                                name: att.name,
                                url: att.url,
                                mimeType: att.mimeType,
                                size: att.size,
                              })
                            }
                            className="block border-2 border-ink rounded-xl overflow-hidden max-w-[240px] cursor-pointer hover:shadow-brut-sm transition-shadow"
                            title={`Aperçu de ${att.name}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={att.url} alt={att.name} className="max-h-[160px] object-cover" />
                          </button>
                        ) : (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setPreviewFile({
                                name: att.name,
                                url: att.url,
                                mimeType: att.mimeType,
                                size: att.size,
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg border-2 border-ink bg-bg hover:bg-tint transition-colors"
                          >
                            <Paperclip size={13} />
                            {att.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Reactions row */}
                  {Object.keys(grouped).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {Object.entries(grouped).map(([emoji, info]) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => toggleReaction(m.id, emoji)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold ${
                            info.mine
                              ? "border-ink bg-yel"
                              : "border-line bg-white hover:border-ink"
                          }`}
                        >
                          <span>{emoji}</span>
                          <span>{info.count}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hover actions */}
                <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1 bg-white border border-ink rounded-lg p-0.5 shadow-brut-sm transition-opacity">
                  {QUICK_EMOJIS.slice(0, 3).map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => toggleReaction(m.id, em)}
                      className="px-1.5 py-0.5 text-xs hover:bg-tint rounded"
                    >
                      {em}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setReplyTo(m)}
                    className="p-1 hover:bg-tint rounded"
                    title="Répondre"
                  >
                    <Reply size={13} />
                  </button>
                  {canPin && (
                    <button
                      type="button"
                      onClick={() => togglePin(m.id)}
                      className="p-1 hover:bg-tint rounded"
                      title={m.isPinned ? "Désépingler" : "Épingler"}
                    >
                      <Pin size={13} />
                    </button>
                  )}
                  {(m.author.id === user?.id || user?.role === "ADMIN") && (
                    <button
                      type="button"
                      onClick={() => deleteMessage(m.id)}
                      className="p-1 hover:bg-[#FFD6E5] text-hi rounded"
                      title="Supprimer"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} className="p-3.5 border-t-2 border-ink bg-bg rounded-b-2xl space-y-2">
        {replyTo && (
          <div className="flex items-center justify-between gap-2 text-xs bg-white border border-ink rounded-lg px-2.5 py-1.5">
            <span className="truncate">
              Réponse à <b>{replyTo.author.fullName}</b> :{" "}
              {replyTo.content?.trim()
                ? replyTo.content
                : replyTo.attachments?.some((a) => a.mimeType?.startsWith("audio/"))
                ? "Message vocal"
                : "Pièce jointe"}
            </span>
            <button type="button" onClick={() => setReplyTo(null)}>
              <X size={14} />
            </button>
          </div>
        )}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((att, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 text-xs font-bold bg-yel border border-ink rounded-lg px-2 py-1"
              >
                <Paperclip size={12} />
                {att.name}
                <button
                  type="button"
                  onClick={() => setAttachments((p) => p.filter((_, i) => i !== idx))}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        {recording ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => stopVoiceRecording("cancel")}
              className="brut-btn brut-btn-sec !px-3 text-hi"
              title="Annuler l’enregistrement"
              aria-label="Annuler l’enregistrement"
            >
              <Trash2 size={17} />
            </button>
            <div className="flex-1 min-w-0 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border-2 border-ink bg-[#FFD6E5]">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                <span className="w-2.5 h-2.5 rounded-full bg-hi animate-pulse shrink-0" />
                Enregistrement...
              </span>
              <span className="text-sm font-bold tabular-nums text-ink">
                {formatAudioTime(recordSeconds)} / {formatAudioTime(MAX_VOICE_SECONDS)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => stopVoiceRecording("send")}
              className="brut-btn !px-4"
              title="Envoyer le message vocal"
            >
              <Send size={16} />
              <span className="hidden sm:inline">Envoyer</span>
            </button>
          </div>
        ) : (
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={handleFileSelect}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading || sendingVoice}
            className="brut-btn brut-btn-sec !px-3"
            title="Joindre une image ou un fichier"
          >
            <Paperclip size={17} />
          </button>
          <button
            type="button"
            onClick={startVoiceRecording}
            disabled={uploading || sending || sendingVoice}
            className="brut-btn brut-btn-sec !px-3"
            title="Enregistrer un message vocal"
            aria-label="Enregistrer un message vocal"
          >
            <Mic size={17} />
          </button>
          <div className="relative flex-1 min-w-0">
            {mentionRange && filteredMentions.length > 0 && (
              <div
                role="listbox"
                aria-label="Suggestions de mention"
                className="absolute bottom-full left-0 right-0 mb-2 z-30 max-h-[220px] overflow-y-auto bg-white border-2 border-ink rounded-xl shadow-brut p-1"
              >
                {filteredMentions.map((pseudo, idx) => (
                  <button
                    key={pseudo}
                    type="button"
                    role="option"
                    aria-selected={idx === mentionIndex}
                    onMouseEnter={() => setMentionIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(pseudo);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-bold transition-colors ${
                      idx === mentionIndex ? "bg-yel text-ink" : "text-ink hover:bg-tint"
                    }`}
                  >
                    @{pseudo}
                  </button>
                ))}
              </div>
            )}
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                updateMentionState(e.target.value, e.target.selectionStart);
              }}
              onClick={(e) => {
                updateMentionState(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onKeyUp={(e) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                  updateMentionState(e.currentTarget.value, e.currentTarget.selectionStart);
                }
              }}
              onKeyDown={(e) => {
                if (!mentionRange || filteredMentions.length === 0) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % filteredMentions.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((i) => (i - 1 + filteredMentions.length) % filteredMentions.length);
                } else if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  insertMention(filteredMentions[mentionIndex]);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionRange(null);
                }
              }}
              onBlur={() => setMentionRange(null)}
              placeholder={sendingVoice ? "Envoi du message vocal..." : "Écrire un message (@pseudo pour mentionner)..."}
              disabled={sendingVoice}
              className="brut-field"
            />
          </div>
          <button type="submit" disabled={sending || uploading || sendingVoice} className="brut-btn !px-4">
            <Send size={16} />
            <span className="hidden sm:inline">Envoyer</span>
          </button>
        </div>
        )}
      </form>
      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </div>
  );
}
