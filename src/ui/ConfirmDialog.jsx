import { useRef, useState } from "react";
import DialogShell from "./DialogShell.jsx";

export default function ConfirmDialog({ title, description, confirmLabel, onConfirm, onClose }) {
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const inFlight = useRef(false);

  async function handleConfirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setDeleting(true);

    try {
      await onConfirm();
    } catch (deleteError) {
      setError(deleteError.message || "The item could not be deleted.");
    } finally {
      inFlight.current = false;
      setDeleting(false);
    }
  }

  return (
    <DialogShell description={description} dismissible={!deleting} onClose={onClose} title={title}>
      <div className="dialog-form">
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="button button-secondary" disabled={deleting} onClick={onClose} type="button">Cancel</button>
          <button className="button button-danger" disabled={deleting} onClick={handleConfirm} type="button">{deleting ? "Deleting..." : confirmLabel}</button>
        </div>
      </div>
    </DialogShell>
  );
}
