import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Landmark, Plus, X } from "lucide-react";

export default function QuickAddActions({ onAddIncome, onAddExpense, onAddAccount, onAddTransfer }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const actions = [
    { label: "Income", icon: ArrowDownLeft, onSelect: onAddIncome },
    { label: "Expense", icon: ArrowUpRight, onSelect: onAddExpense },
    { label: "Account", icon: Landmark, onSelect: onAddAccount },
    { label: "Transfer", icon: ArrowLeftRight, onSelect: onAddTransfer },
  ];

  return (
    <div className="quick-add-root" ref={containerRef}>
      {open && (
        <div aria-label="Quick add actions" className="quick-add-menu" id="quick-add-menu" role="menu">
          {actions.map(({ label, icon: Icon, onSelect }) => (
            <button className="quick-add-item" key={label} onClick={() => { setOpen(false); onSelect(); }} role="menuitem" type="button">
              <Icon aria-hidden="true" size={17} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={open ? "Close quick add menu" : "Open quick add menu"}
        className="quick-add-trigger"
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        type="button"
      >
        {open ? <X size={23} /> : <Plus size={25} />}
      </button>
    </div>
  );
}
