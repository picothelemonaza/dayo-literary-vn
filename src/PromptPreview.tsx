import { useState } from 'react';
import {
  fetchPromptPreview,
  getLastRoleplayRequest,
  type PromptPreview as PromptPreviewData,
} from './directChatService';

const numberFormat = new Intl.NumberFormat('en-US');

/**
 * Prompt viewer (SillyTavern's "Prompt Itemization" in smallest form): shows the exact system
 * instruction and message list the server would send, plus a character/token estimate. The
 * prompt is rebuilt by the server from the last request, so it cannot drift from what is sent.
 */
export function PromptPreview() {
  const [data, setData] = useState<PromptPreviewData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  const load = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    const request = getLastRoleplayRequest();
    if (!request) {
      setError('Send one message first.');
      setOpen(true);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setData(await fetchPromptPreview(request));
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed.');
      setOpen(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
      <div className="flex justify-between items-center">
        <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7] text-xs">Prompt</span>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="text-[11px] text-[#C96990] dark:text-[#F2A7C6] hover:underline disabled:opacity-40 cursor-pointer"
        >
          {loading ? 'Building' : open ? 'Hide' : 'Show'}
        </button>
      </div>

      {open && (
        <div className="mt-1.5">
          {error && <p className="text-[11px] text-rose-600 dark:text-rose-300">{error}</p>}
          {data && !error && (
            <>
              <p className="text-[10px] text-[#A87289] mb-1">
                {numberFormat.format(data.chars.total)} chars · ~{numberFormat.format(data.approxTokens)} tokens ·{' '}
                {data.model || data.provider || 'unknown'}
              </p>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-[10px] leading-relaxed bg-white dark:bg-black/30 border border-[#F5C6DA] dark:border-[#523042] rounded-xl p-2 text-[#5C3244] dark:text-[#F4C2D7]">
                {data.system}
                {data.messages.map((m, i) => `\n\n[${i + 1}] ${m.role}\n${m.content}`).join('')}
              </pre>
            </>
          )}
        </div>
      )}
    </div>
  );
}
