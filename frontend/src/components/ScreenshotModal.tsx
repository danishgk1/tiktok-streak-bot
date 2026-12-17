import React from 'react';
import { X, ExternalLink } from 'lucide-react';

interface ScreenshotModalProps {
  filename: string | null;
  onClose: () => void;
}

export const ScreenshotModal: React.FC<ScreenshotModalProps> = ({ filename, onClose }) => {
  if (!filename) return null;
  const imgUrl = `/api/screenshots/${encodeURIComponent(filename)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-2xl border border-zinc-800 bg-surface-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Debug Screenshot Playwright</h3>
            <p className="text-xs text-zinc-400">{filename}</p>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={imgUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-surface-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Buka Tab Baru
            </a>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="max-h-[78vh] overflow-auto bg-black p-4">
          <img src={imgUrl} alt={filename} className="mx-auto max-w-full rounded-lg border border-zinc-800" />
        </div>
      </div>
    </div>
  );
};
