import { CalendarDays, ChartNoAxesCombined, CircleDollarSign, LayoutDashboard, Wallet } from "lucide-react";

const navigation = [
  { id: "dashboard", label: "Home", icon: LayoutDashboard },
  { id: "wallet", label: "Wallet", icon: Wallet },
  { id: "transactions", label: "History", icon: CalendarDays },
  { id: "finance", label: "Plan", icon: ChartNoAxesCombined },
];

export default function Sidebar({ activePage, onNavigate }) {
  return (
    <aside className="sidebar">
      <div className="brand sidebar-brand" aria-label="Ledgerly">
        <span className="brand-mark"><CircleDollarSign size={22} strokeWidth={2.2} /></span>
        <span>ledgerly<span className="brand-dot">.</span></span>
      </div>
      <div className="sidebar-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button aria-current={activePage === id ? "page" : undefined} className={`nav-link${activePage === id ? " active" : ""}`} key={id} onClick={() => onNavigate(id)} type="button">
            <Icon size={18} strokeWidth={1.8} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <div className="security-note">
          <span className="security-icon"><ChartNoAxesCombined size={17} /></span>
          <div><strong>In your control</strong><span>Your overview, kept simple.</span></div>
        </div>
        <div className="sidebar-version">LEDGERLY FINANCE <span>•</span> 1.0</div>
      </div>
    </aside>
  );
}
