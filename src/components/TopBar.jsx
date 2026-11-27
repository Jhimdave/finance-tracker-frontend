import { CircleDollarSign, LogOut, Search } from "lucide-react";

const pageTitles = {
  dashboard: ["Overview", "Here’s your money at a glance."],
  transactions: ["History", "Recent transactions and daily expenses."],
  wallet: ["Wallet", "Your accounts, balances and recent income."],
  finance: ["Plan", "Manage debts and scheduled payments."],
};

export default function TopBar({ activePage, user, search, onSearch, onLogout, notificationBell }) {
  const [title, subtitle] = pageTitles[activePage];
  const initials = user?.full_name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";

  return (
    <header className={`topbar${activePage === "transactions" ? " has-search" : ""}`}>
      <div className="topbar-identity">
        <div aria-label="Ledgerly" className="brand topbar-brand"><span className="brand-mark"><CircleDollarSign size={20} strokeWidth={2} /></span><span>ledgerly<span className="brand-dot">.</span></span></div>
        <div className="page-heading">
          <h1>{activePage === "dashboard" ? "Home" : title}</h1>
          <p>{subtitle}</p>
        </div>
      </div>
      {activePage === "transactions" && (
        <label className="search-field">
          <Search size={16} aria-hidden="true" />
          <input aria-label="Search transactions" onChange={(event) => onSearch(event.target.value)} placeholder="Search transactions" value={search} />
        </label>
      )}
      <div className="topbar-actions">
        {notificationBell}
        <div className="user-chip">
          <span className="avatar">{initials}</span>
          <span className="user-name">{user?.full_name || user?.email}</span>
        </div>
        <button aria-label="Sign out" className="icon-button logout-button" onClick={onLogout} title="Sign out" type="button">
          <LogOut size={17} />
        </button>
      </div>
    </header>
  );
}
