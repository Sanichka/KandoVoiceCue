import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface StudioDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  wide?: boolean;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Accessible native <dialog> modal following Modern Web Guidance:
 * - Uses showModal() for native top-layer, inert background, focus return, and Esc handling
 * - No redundant role="dialog", aria-modal, or manual focus trap
 * - Supports closedby="any" with a pointer fallback for browsers without closedBy
 */
export function StudioDialog({
  open,
  onClose,
  title,
  subtitle,
  wide = false,
  closeLabel = 'Close',
  children,
  footer,
}: StudioDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback when closedby="any" is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`studio-dialog ${wide ? 'studio-dialog-wide' : ''}`}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = '';
        }
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div
        className="flex items-start justify-between gap-4 px-5 py-4"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="min-w-0">
          <h1 id={titleId} className="m-0 text-base font-bold leading-snug">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 mb-0 text-xs" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn-studio shrink-0 px-2"
          aria-label={closeLabel}
          onClick={() => dialogRef.current?.close()}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="studio-scroll flex-1 overflow-y-auto px-5 py-4">{children}</div>

      {footer && (
        <div
          className="flex flex-wrap items-center justify-end gap-2 px-5 py-3"
          style={{
            borderTop: '1px solid var(--border)',
            background: 'var(--surface-2)',
          }}
        >
          {footer}
        </div>
      )}
    </dialog>
  );
}
