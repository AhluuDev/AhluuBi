"use client";

import React, { useEffect, useState } from "react";
import { Download, FileText, ExternalLink } from "lucide-react";
import { Modal } from "./Brand";

export interface PreviewFile {
  name: string;
  url: string;
  mimeType?: string | null;
  size?: number | null;
}

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

function isImageFile(file: PreviewFile): boolean {
  if (file.mimeType?.startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp)$/i.test(file.name || file.url);
}

function isPdfFile(file: PreviewFile): boolean {
  if (file.mimeType === "application/pdf") return true;
  return /\.pdf$/i.test(file.name || file.url);
}

function isHtmlFile(file: PreviewFile): boolean {
  if (file.mimeType?.split(";")[0].trim().toLowerCase() === "text/html") return true;
  return /\.html?$/i.test(file.name || file.url);
}

function isTextFile(file: PreviewFile): boolean {
  if (file.mimeType?.startsWith("text/") || file.mimeType === "application/json") return true;
  return /\.(txt|md|csv|json|html?)$/i.test(file.name || file.url);
}

function renderTextWithLinks(text: string) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) =>
    part.startsWith("http://") || part.startsWith("https://") ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="text-acc underline font-semibold break-all inline-flex items-center gap-1"
      >
        {part}
        <ExternalLink size={12} className="inline flex-none" />
      </a>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function FilePreviewModal({
  file,
  onClose,
}: {
  file: PreviewFile | null;
  onClose: () => void;
}) {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [textError, setTextError] = useState(false);
  const [htmlView, setHtmlView] = useState<"preview" | "code">("preview");

  useEffect(() => {
    setHtmlView("preview");
    if (!file || !isTextFile(file)) {
      setTextContent(null);
      setLoadingText(false);
      setTextError(false);
      return;
    }

    let cancelled = false;
    setLoadingText(true);
    setTextError(false);
    setTextContent(null);

    fetch(file.url)
      .then((res) => {
        if (!res.ok) throw new Error("fetch failed");
        return res.text();
      })
      .then((content) => {
        if (!cancelled) setTextContent(content);
      })
      .catch(() => {
        if (!cancelled) setTextError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingText(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  const downloadUrl = file
    ? `${file.url}${file.url.includes("?") ? "&" : "?"}download=1`
    : "#";

  const subtitle = file
    ? [file.mimeType || "Fichier", formatSize(file.size)].filter(Boolean).join(" · ")
    : undefined;

  return (
    <Modal
      open={!!file}
      onClose={onClose}
      title={file?.name || "Aperçu du fichier"}
      subtitle={subtitle}
      maxWidth={720}
    >
      {file && (
        <div className="space-y-4">
          {isImageFile(file) ? (
            <div className="border-2 border-ink rounded-2xl bg-white p-3 flex items-center justify-center max-h-[60vh] overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={file.url}
                alt={file.name}
                className="max-h-[54vh] max-w-full object-contain rounded-lg"
              />
            </div>
          ) : isPdfFile(file) ? (
            <div className="border-2 border-ink rounded-2xl bg-white overflow-hidden h-[60vh]">
              <iframe src={file.url} title={file.name} className="w-full h-full" />
            </div>
          ) : isHtmlFile(file) ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHtmlView("preview")}
                  className={`px-3 py-1.5 rounded-full border-2 border-ink text-xs font-bold transition-colors ${
                    htmlView === "preview" ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
                  }`}
                >
                  Aperçu isolé
                </button>
                <button
                  type="button"
                  onClick={() => setHtmlView("code")}
                  className={`px-3 py-1.5 rounded-full border-2 border-ink text-xs font-bold transition-colors ${
                    htmlView === "code" ? "bg-yel shadow-brut-sm" : "bg-white hover:bg-tint"
                  }`}
                >
                  Code source
                </button>
                <span className="text-[11px] text-mute ml-auto">
                  Scripts désactivés (sandbox)
                </span>
              </div>
              {loadingText ? (
                <div className="border-2 border-ink rounded-2xl bg-white p-6 text-sm text-mute">
                  Chargement de l’aperçu...
                </div>
              ) : textError ? (
                <div className="border-2 border-ink rounded-2xl bg-white p-6 text-sm text-hi font-semibold">
                  Impossible d’afficher l’aperçu. Utilisez le bouton Télécharger ci-dessous.
                </div>
              ) : htmlView === "preview" ? (
                <div className="border-2 border-ink rounded-2xl bg-white overflow-hidden h-[60vh]">
                  <iframe
                    sandbox=""
                    srcDoc={textContent || ""}
                    title={file.name}
                    className="w-full h-full bg-white"
                  />
                </div>
              ) : (
                <div className="border-2 border-ink rounded-2xl bg-white p-4 max-h-[55vh] overflow-auto">
                  <pre className="text-sm whitespace-pre-wrap break-words font-mono leading-relaxed m-0">
                    {textContent || ""}
                  </pre>
                </div>
              )}
            </div>
          ) : isTextFile(file) ? (
            <div className="border-2 border-ink rounded-2xl bg-white p-4 max-h-[55vh] overflow-auto">
              {loadingText ? (
                <p className="text-sm text-mute">Chargement de l’aperçu...</p>
              ) : textError ? (
                <p className="text-sm text-hi font-semibold">
                  Impossible d’afficher l’aperçu. Utilisez le bouton Télécharger ci-dessous.
                </p>
              ) : (
                <pre className="text-sm whitespace-pre-wrap break-words font-mono leading-relaxed m-0">
                  {renderTextWithLinks(textContent || "")}
                </pre>
              )}
            </div>
          ) : (
            <div className="border-2 border-ink rounded-2xl bg-white p-8 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl border-2 border-ink bg-yel flex items-center justify-center shadow-brut-sm">
                <FileText size={26} />
              </div>
              <p className="font-bold text-base break-all">{file.name}</p>
              <p className="text-sm text-mute">
                Aucun aperçu direct disponible pour ce format. Téléchargez le fichier pour l’ouvrir.
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line flex-wrap">
            <button type="button" onClick={onClose} className="brut-btn brut-btn-sec brut-btn-sm">
              Fermer
            </button>
            <a href={downloadUrl} download={file.name} className="brut-btn brut-btn-sm">
              <Download size={15} />
              Télécharger {file.name}
            </a>
          </div>
        </div>
      )}
    </Modal>
  );
}
