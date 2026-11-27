import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, Landmark, Plus, ReceiptText, X } from "lucide-react";

export default function QuickAddActions({ onAddIncome, onAddExpense, onAddAccount, onAddTransfer, onPlanAction }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    menuRef.current.querySelector("button")?.focus();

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
    { label: "Add income", icon: ArrowDownLeft, onSelect: onAddIncome },
    { label: "Add expense", icon: ArrowUpRight, onSelect: onAddExpense },
    { label: "Add account", icon: Landmark, onSelect: onAddAccount },
    { label: "Transfer", icon: ArrowLeftRight, onSelect: onAddTransfer },
    { label: "Add debt", icon: ReceiptText, onSelect: () => onPlanAction("debt") },
    { label: "Schedule payment", icon: CalendarDays, onSelect: () => onPlanAction("rule") },
  ];

  function moveFocus(event) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = [...menuRef.current.querySelectorAll("button")];
    const current = items.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div className="quick-add-root" ref={containerRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      {open && (
        <div aria-label="Quick add actions" className="quick-add-menu" id="quick-add-menu" ref={menuRef} role="menu" onKeyDown={moveFocus}>
          {actions.map(({ label, icon: Icon, onSelect }) => (
            <button className="quick-add-item" key={label} onClick={() => {
              setOpen(false);
              triggerRef.current?.focus();
              onSelect();
            }} role="menuitem" tabIndex={-1} type="button">
              <Icon aria-hidden="true" size={17} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
      <button
        aria-expanded={open}
        aria-controls={open ? "quick-add-menu" : undefined}
        aria-haspopup="menu"
        aria-label={open ? "Close quick add menu" : "Open quick add menu"}
        className="quick-add-trigger"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          if (open) menuRef.current?.querySelector("button")?.focus();
          else setOpen(true);
        }}
        ref={triggerRef}
        type="button"
      >
        {open ? <X size={23} /> : <Plus size={25} />}
      </button>
    </div>
  );
}
