import { useEffect } from "react";
import { X } from "lucide-react";

export default function DialogShell({ title, description, onClose, children, className = "", dismissible = true }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape" && dismissible) onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, dismissible]);

  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && dismissible && onClose()}>
      <section aria-describedby="dialog-description" aria-labelledby="dialog-title" aria-modal="true" className={`dialog-panel ${className}`} role="dialog">
        <header className="dialog-header">
          <div>
            <h2 id="dialog-title">{title}</h2>
            <p id="dialog-description">{description}</p>
          </div>
          <button aria-label="Close dialog" className="icon-button" disabled={!dismissible} onClick={onClose} type="button"><X size={18} /></button>
        </header>
        {children}
      </section>
    </div>
  );
}
