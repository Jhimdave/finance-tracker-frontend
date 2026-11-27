import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

export default function DialogShell({ title, description, onClose, children, className = "", dismissible = true }) {
  const panel = useRef(null);
  const id = useId();
  useEffect(() => {
    const element = panel.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog aria-describedby={description ? `${id}-description` : undefined} aria-labelledby={`${id}-title`}
      className={`dialog-panel ledgerly-modal ${className}`} ref={panel}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(event) => {
        if (!dismissible || event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      <header className="dialog-header">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p id={`${id}-description`}>{description}</p>}
        </div>
        <button aria-label="Close dialog" className="icon-button" disabled={!dismissible} onClick={onClose} type="button"><X size={18} /></button>
      </header>
      {children}
    </dialog>
  );
}
