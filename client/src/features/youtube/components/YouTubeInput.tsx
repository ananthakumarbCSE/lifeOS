'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { apiClient, getApiErrorMessage } from '@/lib/api-client';
import type { YouTubeExtractionResponse } from '@/types/api.types';

interface YouTubeInputProps {
  isOpen: boolean;
  onClose: () => void;
  onApproved: () => void;
}

type Phase = 'input' | 'extracting' | 'preview' | 'approving';

export function YouTubeInput({ isOpen, onClose, onApproved }: YouTubeInputProps) {
  const [url, setUrl] = useState('');
  const [phase, setPhase] = useState<Phase>('input');
  const [result, setResult] = useState<YouTubeExtractionResponse | null>(null);
  const [error, setError] = useState('');

  async function handleExtract() {
    setPhase('extracting');
    setError('');
    try {
      const { data } = await apiClient.post('/ai/youtube/extract', { url }, { timeout: 90000 });
      setResult(data);
      setPhase('preview');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to extract from video. Check the URL and try again.'));
      setPhase('input');
    }
  }

  async function handleApprove() {
    if (!result) return;
    setPhase('approving');
    try {
      await apiClient.post('/ai/youtube/approve', { analysisId: result.analysisId });
      onApproved();
      handleReset();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to create roadmap.'));
      setPhase('preview');
    }
  }

  function handleReset() {
    setUrl('');
    setPhase('input');
    setResult(null);
    setError('');
    onClose();
  }

  return (
    <Modal isOpen={isOpen} onClose={handleReset} title="YouTube Action Extractor" maxWidth="42rem">
      {phase === 'input' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 p-3.5 rounded-2xl aero-card">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border border-sky-300/40"
              style={{
                background: 'radial-gradient(circle at 30% 30%, rgba(56, 189, 248, 0.38), rgba(37, 99, 235, 0.22))',
                boxShadow: '0 0 16px rgba(56, 189, 248, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.35)',
              }}
              aria-hidden="true"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#7DD3FC">
                <polygon points="6 3 20 12 6 21 6 3" />
              </svg>
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              Paste a YouTube tutorial or lecture URL to extract a structured, step-by-step learning roadmap directly onto your visual canvas.
            </p>
          </div>

          <Input
            label="YouTube URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
          />
          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button onClick={handleExtract} disabled={!url.trim()}>
              Extract Roadmap
            </Button>
          </div>
        </div>
      )}

      {phase === 'extracting' && (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-11 h-11 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shadow-[0_0_16px_rgba(56,189,248,0.4)]" />
          <p className="text-sm font-medium text-white">Fetching transcript and building roadmap...</p>
          <p className="text-xs text-[var(--color-text-muted)]">This typically takes 5–15 seconds.</p>
        </div>
      )}

      {phase === 'preview' && result && (
        <div className="space-y-4">
          <div className="p-4 aero-card space-y-1.5 border-sky-400/30">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">{result.videoTitle}</h4>
              {result.transcriptLanguage && (
                <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30">
                  {result.transcriptLanguage}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">{result.summary}</p>
          </div>

          <p className="text-xs font-medium text-[var(--color-text-secondary)]">
            <strong className="text-sky-300 font-semibold">{result.steps.length}</strong> ordered learning steps extracted:
          </p>

          <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
            {result.steps.map((step) => (
              <div
                key={step.order}
                className="flex items-start gap-3 p-3.5 aero-card"
              >
                <span className="flex-shrink-0 w-7 h-7 rounded-full aero-pill-emerald text-xs font-bold flex items-center justify-center">
                  {step.order}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-sm font-semibold text-white">{step.title}</h5>
                    <span className="text-[10px] font-mono text-emerald-300/90 flex-shrink-0">
                      {step.estimatedHours}h est.
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-1 leading-relaxed">{step.description}</p>
                </div>
              </div>
            ))}
          </div>

          {error && (
            <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3.5 py-2 rounded-xl" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2.5 pt-1">
            <Button variant="secondary" onClick={() => { setPhase('input'); setResult(null); }}>
              Back
            </Button>
            <Button onClick={handleApprove}>
              Create Roadmap
            </Button>
          </div>
        </div>
      )}

      {phase === 'approving' && (
        <div className="flex flex-col items-center justify-center py-12 space-y-4">
          <div className="w-11 h-11 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin shadow-[0_0_16px_rgba(16,185,129,0.4)]" />
          <p className="text-sm font-medium text-white">Creating roadmap nodes and connections...</p>
        </div>
      )}
    </Modal>
  );
}
