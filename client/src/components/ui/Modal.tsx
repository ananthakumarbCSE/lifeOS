'use client';

import { ReactNode, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidth?: string;
}

export function Modal({ isOpen, onClose, title, children, maxWidth = '32rem' }: ModalProps) {
  const modalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }

    if (isOpen) {
      document.addEventListener('keydown', handleEsc);
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 bg-[#030712]/75 backdrop-blur-md"
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative aero-glass rounded-[var(--radius-xl)] shadow-[var(--shadow-lg)] w-full overflow-hidden"
            style={{ maxWidth }}
          >
            {/* Subtle Aero top refraction highlight */}
            <div
              className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-3/4 h-36 rounded-full opacity-35 blur-2xl"
              style={{
                background: 'radial-gradient(circle, rgba(56, 189, 248, 0.45), rgba(16, 185, 129, 0.2), transparent 70%)',
              }}
              aria-hidden="true"
            />
            <div className="relative flex items-center justify-between px-6 py-4 border-b border-[var(--color-border-default)] bg-white/[0.02]">
              <h2 className="text-base font-semibold tracking-tight text-[var(--color-text-primary)]">
                {title}
              </h2>
              <button
                onClick={onClose}
                className="p-1.5 rounded-full text-[var(--color-text-secondary)] hover:text-white hover:bg-white/[0.08] border border-transparent hover:border-white/[0.12] transition-all cursor-pointer"
                aria-label="Close dialog"
              >
                <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M3.72 3.72a.75.75 0 011.06 0L8 6.94l3.22-3.22a.75.75 0 111.06 1.06L9.06 8l3.22 3.22a.75.75 0 11-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 01-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 010-1.06z" />
                </svg>
              </button>
            </div>
            <div className="relative p-6 max-h-[72vh] overflow-y-auto">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
