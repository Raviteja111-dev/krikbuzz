import { useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { getExternalMatchShare, getMatchShare } from '../../services/api.js';

export default function MatchShareButton({ source = 'simulated', matchId }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('idle');
  const [share, setShare] = useState(null);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  async function openDialog() {
    setOpen(true);
    setError(null);
    setCopied(false);
    if (share) return;
    setStatus('loading');
    try {
      const data =
        source === 'external'
          ? await getExternalMatchShare(matchId)
          : await getMatchShare(matchId);
      if (!data?.available) {
        setError('Sharing is not available for this match yet.');
        setShare(null);
      } else {
        setShare(data);
      }
      setStatus('ready');
    } catch (shareError) {
      setShare(null);
      setError(shareError?.message || 'Unable to prepare a share summary right now.');
      setStatus('error');
    }
  }

  async function copyText() {
    if (!share?.text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(share.text);
        setCopied(true);
      } else {
        setError('Clipboard access is not available in this browser.');
      }
    } catch {
      setError('Unable to copy the summary. You can select and copy the text manually.');
    }
  }

  async function nativeShare() {
    if (!share || typeof navigator.share !== 'function') return;
    const url = `${window.location.origin}${share.path}`;
    try {
      await navigator.share({ title: share.title, text: share.text, url });
    } catch {
      // Share sheet cancellation is not an error worth surfacing.
    }
  }

  function downloadText() {
    if (!share?.text) return;
    try {
      const blob = new Blob([share.text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `krikbuzz-${matchId}-summary.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to download the summary in this browser.');
    }
  }

  const shareUrl =
    share?.path && typeof window !== 'undefined' ? `${window.location.origin}${share.path}` : '';

  return (
    <>
      <button type="button" onClick={openDialog} className="btn-secondary px-3 py-1.5 text-xs">
        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
        Share match
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share match summary"
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
                  Share match
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Built from the stored match data for this fixture.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close share dialog"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {status === 'loading' ? (
              <p className="mt-4 text-sm text-slate-500" role="status">
                Preparing match summary...
              </p>
            ) : null}

            {error ? (
              <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
                {error}
              </p>
            ) : null}

            {share ? (
              <div className="mt-4 space-y-3">
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 font-sans text-sm text-slate-700">
                  {share.text}
                </pre>
                <p className="break-all rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-500">
                  {shareUrl}
                </p>
                {share.note ? <p className="text-xs text-slate-400">{share.note}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={copyText} className="btn-primary px-3 py-2 text-xs">
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Copied' : 'Copy summary'}
                  </button>
                  {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                    <button type="button" onClick={nativeShare} className="btn-secondary px-3 py-2 text-xs">
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Share via device
                    </button>
                  ) : null}
                  <button type="button" onClick={downloadText} className="btn-secondary px-3 py-2 text-xs">
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download text
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
