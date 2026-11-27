import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Landmark } from "lucide-react";
import { formatMoney } from "../utils/finance.js";

export default function AccountSelect({ label, accounts, name, value, onChange, disabled = false, floating = false }) {
  const id = useId();
  const root = useRef(null);
  const options = useRef(null);
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedIndex = accounts.findIndex((account) => String(account.id) === String(value));
  const selected = accounts[selectedIndex];
  const unavailable = disabled || !accounts.length;
  const expanded = open && !unavailable;
  const usePopover = floating && typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

  useLayoutEffect(() => {
    if (!expanded || !usePopover) return;
    const list = options.current;
    function position() {
      const anchor = trigger.current.getBoundingClientRect();
      const gap = 6;
      const viewportHeight = document.documentElement.clientHeight;
      const below = Math.max(0, viewportHeight - anchor.bottom - 2 * gap);
      const above = Math.max(0, anchor.top - 2 * gap);
      const openBelow = below >= Math.min(list.scrollHeight, 176) || below >= above;
      Object.assign(list.style, {
        left: `${anchor.left}px`,
        width: `${anchor.width}px`,
        maxHeight: `${Math.min(176, openBelow ? below : above)}px`,
        top: openBelow ? `${anchor.bottom + gap}px` : "auto",
        bottom: openBelow ? "auto" : `${viewportHeight - anchor.top + gap}px`,
      });
    }
    list.showPopover();
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      list.hidePopover();
    };
  }, [expanded, usePopover]);

  useEffect(() => {
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  useEffect(() => {
    const list = options.current;
    const option = document.getElementById(`${id}-option-${activeIndex}`);
    if (!expanded || !list || !option) return;
    // Scroll only the choices, keeping the modal in place.
    const listBounds = list.getBoundingClientRect();
    const optionBounds = option.getBoundingClientRect();
    if (optionBounds.top < listBounds.top + 5) {
      list.scrollTop -= listBounds.top + 5 - optionBounds.top;
    } else if (optionBounds.bottom > listBounds.bottom - 5) {
      list.scrollTop += optionBounds.bottom - listBounds.bottom + 5;
    }
  }, [expanded, activeIndex, id]);

  function choose(index) {
    if (!accounts[index]) return;
    onChange({ target: { name, value: String(accounts[index].id) } });
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (event.key === "Escape" && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => {
        if (event.key === "Home") return 0;
        if (event.key === "End") return accounts.length - 1;
        if (!expanded) return Math.max(selectedIndex, 0);
        return (current + (event.key === "ArrowDown" ? 1 : -1) + accounts.length) % accounts.length;
      });
    } else if ((event.key === "Enter" || event.key === " ") && expanded) {
      event.preventDefault();
      choose(activeIndex);
    } else if (event.key.length === 1 && /\S/.test(event.key)) {
      const match = accounts.findIndex((account, offset) => {
        const index = (activeIndex + offset + 1) % accounts.length;
        return accounts[index].account_name.toLowerCase().startsWith(event.key.toLowerCase());
      });
      if (match >= 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex((activeIndex + match + 1) % accounts.length);
      }
    }
  }

  return (
    <div className={`field account-select${expanded ? " is-open" : ""}`} ref={root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <span id={`${id}-label`}>{label}</span>
      <button
        aria-activedescendant={expanded ? `${id}-option-${activeIndex}` : undefined}
        aria-controls={expanded ? `${id}-options` : undefined}
        aria-expanded={expanded}
        aria-haspopup="listbox"
        aria-labelledby={`${id}-label ${id}-value`}
        className="account-select-trigger"
        disabled={unavailable}
        onClick={() => { setActiveIndex(Math.max(selectedIndex, 0)); setOpen(!expanded); }}
        onKeyDown={handleKeyDown}
        role="combobox"
        ref={trigger}
        type="button"
      >
        <span aria-hidden="true" className={`account-select-icon account-tone-${Math.max(selectedIndex, 0) % 4}`}><Landmark size={18} /></span>
        <span className="account-select-text" id={`${id}-value`}>
          <strong>{selected?.account_name || "No accounts available"}</strong>
          {selected && <small>{selected.currency} account</small>}
        </span>
        <ChevronDown aria-hidden="true" className={`account-select-chevron${expanded ? " is-open" : ""}`} size={16} />
      </button>
      {expanded && (
        <ul aria-labelledby={`${id}-label`} className={`account-select-options${floating ? usePopover ? " is-floating" : " is-inline" : ""}`}
          id={`${id}-options`} popover={usePopover ? "manual" : undefined} ref={options} role="listbox">
          {accounts.map((account, index) => (
            <li
              aria-selected={String(account.id) === String(value)}
              className={`account-select-option${index === activeIndex ? " is-active" : ""}`}
              id={`${id}-option-${index}`}
              key={account.id}
              onClick={() => choose(index)}
              onMouseDown={(event) => event.preventDefault()}
              onPointerMove={() => setActiveIndex(index)}
              role="option"
            >
              <span aria-hidden="true" className={`account-select-icon account-tone-${index % 4}`}><Landmark size={18} /></span>
              <span className="account-select-text"><strong>{account.account_name}</strong><small>{formatMoney(account.balance, account.currency)}</small></span>
              {String(account.id) === String(value) && <Check aria-hidden="true" className="account-select-check" size={16} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
