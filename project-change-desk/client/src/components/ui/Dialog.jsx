// Accessible modal dialog built on the native <dialog> element:
//  - showModal() traps focus inside and makes the rest of the page inert
//  - Esc closes it (unless busy), and focus returns to the element that opened it
//  - it has a labelled title and description for screen readers
import { useEffect, useId, useRef } from 'react';
import Button from './Button.jsx';

export default function Dialog({ open, onClose, title, description, children, footer, size, busy = false, initialFocusRef }) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Move focus to a meaningful control (e.g. the comment box).
      requestAnimationFrame(() => initialFocusRef?.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocusRef]);

  // Esc fires "cancel": let the parent decide (and ignore it while saving).
  function handleCancel(event) {
    event.preventDefault();
    if (!busy) onClose?.();
  }

  // Click on the backdrop (outside the dialog box) closes it.
  function handleClick(event) {
    if (event.target === ref.current && !busy) onClose?.();
  }

  return (
    <dialog
      ref={ref}
      className={`dialog${size === 'lg' ? ' dialog--lg' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      {open && (
        <>
          <div className="dialog__header">
            <div>
              <h2 id={titleId} className="dialog__title">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="dialog__description">
                  {description}
                </p>
              )}
            </div>
            <Button variant="ghost" size="sm" iconOnly icon="x" aria-label="Close dialog" onClick={onClose} disabled={busy} />
          </div>
          <div className="dialog__body">{children}</div>
          {footer && <div className="dialog__footer">{footer}</div>}
        </>
      )}
    </dialog>
  );
}

/**
 * A confirmation dialog: title, explanation, optional extra content (e.g. a
 * comment field), Cancel + Confirm. `busy` shows a spinner and blocks closing.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'primary',
  busy = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
  initialFocusRef,
  children,
}) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      busy={busy}
      initialFocusRef={initialFocusRef}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} loading={busy} disabled={confirmDisabled}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
