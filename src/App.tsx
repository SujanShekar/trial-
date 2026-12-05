import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import "./i18n";
import {
  HashRouter as Router,
  Routes,
  Route,
  Link,
  useLocation,
  useNavigate,
  Navigate,
} from "react-router-dom";
import {
  LayoutDashboard,
  BriefcaseMedical,
  Pill,
  HandHeart,
  PawPrint,
  Users,
  BarChart3,
  LogOut,
  Bell,
  Search,
  Menu,
  X,
  FileSignature,
  History,
  Bird,
  Dna,
  Sparkles,
  AlertCircle,
  UserLock,
  Truck,
} from "lucide-react";

import LoginPage from "./pages/LoginPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import DashboardPage from "./pages/DashboardPage";
import CasesPage from "./pages/CasesPage";
import InventoryPage from "./pages/InventoryPage";
import DonationsPage from "./pages/DonationsPage";
import AdoptionsPage from "./pages/AdoptionsPage";
import StaffPage from "./pages/StaffPage";
import ReportsPage from "./pages/ReportsPage";
import NewCasePage from "./pages/NewCasePage";
import EditCasePage from "./pages/EditCasePage";
import QrCodesPage from "./pages/QrCodesPage";
import DriverFieldReportPage from "./pages/DriverFieldReportPage";
import DriverReportsPage from "./pages/DriverReportsPage";
import LanguageToggle from "./components/LanguageToggle";
import ABCPage from "./pages/ABCPage";
import NewClinicalEntryPage from "./pages/NewClinicalEntryPage";
import NewMedicinePage from "./pages/NewMedicinePage";
import WildlifePage from "./pages/WildlifePage";
import HousekeepingPage from "./pages/HousekeepingPage";
import AnimalDeclarationPage from "./pages/AnimalDeclarationPage";
import CensusReportPage from "./pages/CensusReportPage";
import HistoryPage from "./pages/HistoryPage";
import SearchResultsPage from "./pages/SearchResultsPage";

import { User } from "./types";
import { AppProvider, useAppContext } from "./context/AppContext";
import { NotificationProvider } from "./context/NotificationContext";
import AdminProfilesPage from "./pages/AdminProfilesPage";
import { apiFetch, clearAuthToken, getAuthToken } from "./lib/api";

interface SidebarLinkProps {
  to: string;
  icon: any;
  label: string;
  collapsed: boolean;
  badgeCount?: number;
  onNavigate?: () => void;
}

const RequireRole: React.FC<{ user: User; allowedRoles: User['role'][]; children: React.ReactElement }> = ({ user, allowedRoles, children }) => {
  return allowedRoles.includes(user.role) ? children : <Navigate to="/" replace />;
};

const SidebarLink: React.FC<SidebarLinkProps> = ({
  to,
  icon: Icon,
  label,
  collapsed,
  badgeCount,
  onNavigate,
}) => {
  const location = useLocation();
  const isActive = location.pathname === to;

  return (
    <Link
      to={to}
      onClick={onNavigate}
      className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 ${
        isActive
          ? "bg-[#005F54] text-white shadow-md"
          : "text-gray-600 hover:bg-emerald-50 hover:text-[#005F54]"
      }`}
    >
      <Icon size={20} />
      {!collapsed && (
        <span className="font-medium flex-1 flex items-center justify-between gap-2">
          <span>{label}</span>
          {typeof badgeCount === "number" && badgeCount > 0 && (
            <span className="rounded-full bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 leading-none">
              {badgeCount}
            </span>
          )}
        </span>
      )}
    </Link>
  );
};

const navigationItems = [
  { to: "/", icon: LayoutDashboard, label: "Home", roles: ["Admin", "Doctor", "Data Entry"] },
  { to: "/cases", icon: BriefcaseMedical, label: "Rescues", roles: ["Admin", "Doctor"] },
  { to: "/field-reports", icon: Truck, label: "Driver Reports", roles: ["Admin", "Doctor", "Data Entry"] },
  { to: "/declaration", icon: FileSignature, label: "Declaration Form", roles: ["Admin", "Data Entry"] },
  { to: "/inventory", icon: Pill, label: "Medicines", roles: ["Admin", "Doctor", "Data Entry"] },
  { to: "/housekeeping", icon: Sparkles, label: "Housekeeping", roles: ["Admin", "Data Entry"] },
  { to: "/staff", icon: Users, label: "Staff List", roles: ["Admin"] },
  { to: "/wildlife", icon: Bird, label: "Wildlife", roles: ["Admin", "Doctor", "Data Entry"] },
  { to: "/abc", icon: Dna, label: "Birth Control", roles: ["Admin", "Doctor", "Data Entry"] },
  { to: "/donations", icon: HandHeart, label: "Donations", roles: ["Admin"] },
  { to: "/adoptions", icon: PawPrint, label: "Adoptions", roles: ["Admin", "Doctor"] },
  { to: "/analytics", icon: BarChart3, label: "Reports", roles: ["Admin", "Doctor"] },
  { to: "/history-logs", icon: History, label: "History", roles: ["Admin"] },
  { to: "/admin", icon: UserLock, label: "Admin", roles: ["Admin"] },
];

const NavigationLinks: React.FC<{ user: User; collapsed?: boolean; onNavigate?: () => void }> = ({ user, collapsed = false, onNavigate }) => {
  const [fieldReportCount, setFieldReportCount] = useState<number>(0);
  const canSeeReports = ["Admin", "Doctor", "Data Entry"].includes(user.role);

  useEffect(() => {
    if (!canSeeReports) return;
    let active = true;
    const fetchCount = () => {
      apiFetch("/api/field-reports/count")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && typeof data?.count === "number") setFieldReportCount(data.count);
        })
        .catch(() => undefined);
    };
    fetchCount();
    window.addEventListener("pfa-field-reports-updated", fetchCount);
    return () => {
      active = false;
      window.removeEventListener("pfa-field-reports-updated", fetchCount);
    };
  }, [canSeeReports]);

  return (
    <>
      {navigationItems
        .filter((item) => item.roles.includes(user.role))
        .map((item) => (
          <SidebarLink
            key={item.to}
            {...item}
            badgeCount={item.to === "/field-reports" ? fieldReportCount : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
    </>
  );
};

export const MobileDrawer: React.FC<{ user: User; open: boolean; onClose: () => void; onLogout: () => void }> = ({ user, open, onClose, onLogout }) => {
  const location = useLocation();
  useEffect(() => onClose(), [location.pathname]);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  if (!open) return null;
  return <div className="fixed inset-0 z-[100] md:hidden" role="presentation">
    <button aria-label="Close navigation" className="absolute inset-0 w-full bg-slate-900/45 backdrop-blur-sm" onClick={onClose} />
    <aside className="relative flex h-dvh w-[min(85vw,320px)] flex-col bg-white shadow-2xl" role="dialog" aria-modal="true" aria-label="Navigation menu">
      <div className="flex h-16 items-center justify-between border-b border-slate-100 px-4"><div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#005F54] font-bold text-white">P</span><span className="font-bold text-slate-800">PFA Portal</span></div><button aria-label="Close navigation" onClick={onClose} className="min-h-11 min-w-11 p-2 text-slate-600"><X /></button></div>
      <div className="border-b border-slate-100 px-4 py-4"><p className="font-bold text-slate-800">{user.fullName}</p><p className="mt-1 text-xs font-black uppercase tracking-wider text-[#005F54]">{user.role}</p><button onClick={() => { window.dispatchEvent(new Event('pfa-open-profile')); onClose(); }} className="mt-2 min-h-11 text-sm font-semibold text-slate-500">My Profile</button></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4"><NavigationLinks user={user} onNavigate={onClose} /></nav>
      <div className="border-t border-slate-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"><button onClick={onLogout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-4 py-3 text-red-600 hover:bg-red-50"><LogOut size={20} /><span className="font-medium">Sign Out</span></button></div>
    </aside>
  </div>;
};

const AppHeader: React.FC<{
  user: User;
  onLogout: () => void;
  onMenuClick: () => void;
  menuOpen: boolean;
  onUserUpdated: (user: User) => void;
}> = ({ user, onLogout, onMenuClick, menuOpen, onUserUpdated }) => {
  const { t, i18n } = useTranslation();
  const isDriver = user.role === "Driver";

  useEffect(() => {
    if (!isDriver && i18n.language !== "en") {
      i18n.changeLanguage("en");
    }
  }, [isDriver, i18n]);
  const navigate = useNavigate();
  const [searchValue, setSearchValue] = useState("");
  const { lowStockMedicines } = useAppContext();
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [profileForm, setProfileForm] = useState({ fullName: user.fullName, phone: user.phone || "", currentPassword: "", newPassword: "", confirmPassword: "" });
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);

  const openProfile = () => {
    setProfileForm({ fullName: user.fullName, phone: user.phone || "", currentPassword: "", newPassword: "", confirmPassword: "" });
    setIsChangingPassword(false);
    setProfileError("");
    setIsProfileOpen(true);
  };

  useEffect(() => {
    window.addEventListener('pfa-open-profile', openProfile);
    return () => window.removeEventListener('pfa-open-profile', openProfile);
  });

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isChangingPassword) {
      if (!profileForm.currentPassword) {
        setProfileError('Enter your current password to make a password change.');
        return;
      }
      if (profileForm.newPassword.length < 8) {
        setProfileError('Your new password must be at least 8 characters.');
        return;
      }
      if (profileForm.newPassword !== profileForm.confirmPassword) {
        setProfileError('The new password and confirmation do not match.');
        return;
      }
    }
    setIsSavingProfile(true);
    setProfileError("");
    try {
      const payload = {
        fullName: profileForm.fullName,
        phone: profileForm.phone,
        ...(isChangingPassword ? { currentPassword: profileForm.currentPassword, password: profileForm.newPassword } : {}),
      };
      const response = await apiFetch('/api/users/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        setProfileError(error.error || 'Unable to update your profile.');
        return;
      }
      onUserUpdated(await response.json());
      setIsProfileOpen(false);
    } catch {
      setProfileError('Unable to connect to the server.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchValue.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchValue.trim())}`);
      setSearchValue("");
      setIsMobileSearchOpen(false);
    }
  };

  return (
    <header className="relative h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 md:px-8 z-10">
      {!isDriver && (
        <button
          aria-label="Open navigation"
          aria-expanded={menuOpen}
          className="md:hidden min-h-11 min-w-11 p-2 -ml-2 text-slate-600"
          onClick={onMenuClick}
        >
          <Menu size={24} />
        </button>
      )}
      <p className={`${isDriver ? 'flex items-center gap-2' : 'sm:hidden'} min-w-0 flex-1 truncate px-2 text-sm font-black text-slate-800`}>
        {isDriver && (
          <span className="w-7 h-7 bg-[#005F54] rounded-lg inline-flex items-center justify-center text-white font-bold text-xs shrink-0">
            P
          </span>
        )}
        <span className="truncate">{t("common.appName")}</span>
      </p>
      {!isDriver && (
        <form
          onSubmit={handleSearch}
          className="hidden sm:flex items-center bg-slate-100 border border-slate-200 rounded-lg px-3 py-1.5 w-1/3 group focus-within:ring-2 focus-within:ring-[#005F54]/20 focus-within:border-[#005F54] transition-all"
        >
          <Search
            size={16}
            className="text-slate-400 mr-2 group-focus-within:text-[#005F54]"
          />
          <input
            type="text"
            placeholder={t("header.searchPlaceholder")}
            className="bg-transparent border-none outline-none text-sm w-full placeholder-slate-400"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
          />
        </form>
      )}
      <div className="flex items-center gap-2 md:gap-4 shrink-0">
        {isDriver && <LanguageToggle />}
        {!isDriver && (
          <button aria-label="Search" onClick={() => setIsMobileSearchOpen(true)} className="sm:hidden min-h-11 min-w-11 p-2 text-slate-600"><Search size={20} /></button>
        )}
        {!isDriver && (
          <div className="relative">
          <button
            onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
            className={`relative p-2 rounded-full transition-colors ${isNotificationsOpen ? "bg-slate-100 text-[#005F54]" : "text-slate-500 hover:bg-slate-100"}`}
          >
            <Bell size={20} />
            {lowStockMedicines.length > 0 && (
              <span className="absolute top-2 right-2 w-4 h-4 bg-rose-500 text-white text-[10px] font-black flex items-center justify-center rounded-full border-2 border-white ring-1 ring-rose-200">
                {lowStockMedicines.length}
              </span>
            )}
          </button>

          {isNotificationsOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setIsNotificationsOpen(false)}
              ></div>
              <div className="absolute right-0 mt-3 w-80 bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-300">
                <div className="px-5 py-4 bg-slate-50/50 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                    Alerts & Notifications
                  </h3>
                  {lowStockMedicines.length > 0 && (
                    <span className="px-2 py-0.5 bg-rose-50 text-rose-600 text-[10px] font-black rounded-lg">
                      {lowStockMedicines.length} Urgent
                    </span>
                  )}
                </div>
                <div className="max-h-[350px] overflow-y-auto">
                  {lowStockMedicines.length > 0 ? (
                    <div className="divide-y divide-slate-50">
                      {lowStockMedicines.map((med) => (
                        <div
                          key={med.id}
                          className="p-4 hover:bg-slate-50 transition-colors flex gap-3"
                        >
                          <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center text-amber-600 border border-amber-100 shrink-0">
                            <AlertCircle size={20} />
                          </div>
                          <div>
                            <p className="text-xs font-black text-slate-800 leading-tight">
                              Low Stock: {med.name}
                            </p>
                            <p className="text-[10px] font-medium text-slate-400 mt-0.5">
                              Current level:{" "}
                              <span className="text-rose-500 font-bold">
                                {med.quantity} {med.unit}
                              </span>{" "}
                              (Min: {med.minStockLevel})
                            </p>
                            <Link
                              to="/inventory"
                              onClick={() => setIsNotificationsOpen(false)}
                              className="inline-block mt-2 text-[10px] font-black text-[#005F54] uppercase tracking-widest hover:underline"
                            >
                              Restock Now →
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-10 text-center flex flex-col items-center gap-3">
                      <div className="w-12 h-12 bg-emerald-50 rounded-full flex items-center justify-center text-emerald-300">
                        <Sparkles size={24} />
                      </div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        All caught up!
                      </p>
                      <p className="text-[10px] text-slate-400 font-medium">
                        No urgent stock alerts at the moment.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
        )}
        <div className="flex items-center gap-2 sm:gap-3 pl-2 sm:pl-4 border-l border-slate-200">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-bold text-slate-800 leading-none mb-1">
              {user.fullName}
            </p>
            <p className="text-[10px] text-[#005F54] font-black uppercase tracking-wider bg-emerald-50 px-1.5 py-0.5 rounded-md inline-block">
              {user.role}
            </p>
            <button onClick={openProfile} className="block ml-auto mt-1 text-[10px] font-bold text-slate-400 hover:text-[#005F54]">
              {t("common.myProfile")}
            </button>
          </div>
          <button onClick={openProfile} aria-label="Edit my profile" className="w-10 h-10 bg-slate-200 rounded-lg flex items-center justify-center text-[#005F54] font-bold border-2 border-white shadow-sm hover:scale-105 transition-transform">
            {(user.fullName || "U").charAt(0)}
          </button>
          {isDriver && (
            <button
              type="button"
              onClick={onLogout}
              aria-label={t("common.signOut")}
              className="min-h-10 px-2.5 py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5 text-xs font-bold"
            >
              <LogOut size={16} />
              <span className="hidden sm:inline">{t("common.signOut")}</span>
            </button>
          )}
        </div>
      </div>
      {isMobileSearchOpen && <form onSubmit={handleSearch} className="absolute inset-x-0 top-0 z-30 flex h-16 items-center gap-2 bg-white px-4 sm:hidden"><button type="button" aria-label="Close search" onClick={() => setIsMobileSearchOpen(false)} className="min-h-11 min-w-11 text-slate-600"><X /></button><input autoFocus value={searchValue} onChange={(e) => setSearchValue(e.target.value)} placeholder="Search cases, animals, wildlife" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-base outline-none focus:ring-2 focus:ring-[#005F54]/20" /><button aria-label="Submit search" className="min-h-11 min-w-11 text-[#005F54]"><Search /></button></form>}
      {isProfileOpen && createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="presentation" onMouseDown={() => setIsProfileOpen(false)}>
          <form onSubmit={saveProfile} onMouseDown={(event) => event.stopPropagation()} className="w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl space-y-5" role="dialog" aria-modal="true" aria-labelledby="profile-title">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="profile-title" className="text-xl font-black text-slate-800">My Profile</h2><p className="text-xs text-slate-500 mt-1">Your role cannot be changed here.</p></div>
              <button type="button" onClick={() => setIsProfileOpen(false)} className="p-2 text-slate-400 hover:text-slate-700"><X size={20} /></button>
            </div>
            {profileError && <p className="text-sm text-rose-600 bg-rose-50 p-3 rounded-xl">{profileError}</p>}
            <label className="block text-sm font-bold text-slate-700">Full name<input required value={profileForm.fullName} onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })} className="mt-1 w-full p-3 border rounded-xl" /></label>
            <label className="block text-sm font-bold text-slate-700">Phone<input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value.replace(/\D/g, '') })} className="mt-1 w-full p-3 border rounded-xl" inputMode="numeric" maxLength={10} /></label>
            {!isChangingPassword ? <button type="button" onClick={() => { setIsChangingPassword(true); setProfileError(""); }} className="w-full py-3 rounded-xl border border-[#005F54] text-[#005F54] font-bold hover:bg-emerald-50">Change password</button> : <div className="space-y-4 rounded-2xl bg-slate-50 p-4 border border-slate-100"><div className="flex items-center justify-between"><p className="text-sm font-bold text-slate-700">Change password</p><button type="button" onClick={() => { setIsChangingPassword(false); setProfileForm({ ...profileForm, currentPassword: "", newPassword: "", confirmPassword: "" }); }} className="text-xs font-bold text-slate-500 hover:text-[#005F54]">Cancel</button></div><label className="block text-sm font-bold text-slate-700">Current password<input required type="password" autoComplete="current-password" value={profileForm.currentPassword} onChange={(e) => setProfileForm({ ...profileForm, currentPassword: e.target.value })} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-sm font-bold text-slate-700">New password<input required type="password" autoComplete="new-password" value={profileForm.newPassword} onChange={(e) => setProfileForm({ ...profileForm, newPassword: e.target.value })} className="mt-1 w-full p-3 border rounded-xl" /></label><label className="block text-sm font-bold text-slate-700">Confirm new password<input required type="password" autoComplete="new-password" value={profileForm.confirmPassword} onChange={(e) => setProfileForm({ ...profileForm, confirmPassword: e.target.value })} className="mt-1 w-full p-3 border rounded-xl" /></label></div>}
            <button disabled={isSavingProfile} className="w-full py-3 rounded-xl bg-[#005F54] text-white font-bold disabled:opacity-50">{isSavingProfile ? 'Saving...' : 'Save changes'}</button>
          </form>
        </div>, document.body
      )}
    </header>
  );
};

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [globalSearchTerm, setGlobalSearchTerm] = useState("");

  useEffect(() => {
    // Check local session
    const savedUser = localStorage.getItem("pfa_user_session");
    if (savedUser && getAuthToken()) {
      try {
        setUser(JSON.parse(savedUser));
      } catch (e) {
        localStorage.removeItem("pfa_user_session");
        clearAuthToken();
      }
    } else if (savedUser) {
      localStorage.removeItem("pfa_user_session");
    }
    setIsAuthLoading(false);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("pfa_user_session");
    clearAuthToken();
    setUser(null);
  };

  const handleUserUpdated = (updatedUser: User) => {
    setUser(updatedUser);
    localStorage.setItem("pfa_user_session", JSON.stringify(updatedUser));
  };

  /*const allNavigation = [
    {
      to: "/",
      icon: LayoutDashboard,
      label: "Home",
      roles: ["Admin", "Doctor", "Data Entry"],
    },
    {
      to: "/cases",
      icon: BriefcaseMedical,
      label: "Rescues",
      roles: ["Admin", "Doctor"],
    },
    {
      to: "/declaration",
      icon: FileSignature,
      label: "Declaration Form",
      roles: ["Admin", "Data Entry"],
    },
    {
      to: "/inventory",
      icon: Pill,
      label: "Medicines",
      roles: ["Admin", "Doctor", "Data Entry"],
    },
    {
      to: "/housekeeping",
      icon: Sparkles,
      label: "Housekeeping",
      roles: ["Admin", "Data Entry"],
    },
    { to: "/staff", icon: Users, label: "Staff List", roles: ["Admin"] },
    {
      to: "/wildlife",
      icon: Bird,
      label: "Wildlife",
      roles: ["Admin", "Doctor", "Data Entry"],
    },
    {
      to: "/abc",
      icon: Dna,
      label: "Birth Control",
      roles: ["Admin", "Doctor", "Data Entry"],
    },
    { to: "/donations", icon: HandHeart, label: "Donations", roles: ["Admin"] },
    { to: "/adoptions", icon: PawPrint, label: "Adoptions", roles: ["Admin", "Doctor"] },
    {
      to: "/analytics",
      icon: BarChart3,
      label: "Reports",
      roles: ["Admin", "Doctor"],
    },
    { to: "/history-logs", icon: History, label: "History", roles: ["Admin"] },
    { to: "/admin", icon: UserLock, label: "Admin", roles: ["Admin"] },
  ];*/

  useEffect(() => {
    document.body.style.overflow = isMobileMenuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isMobileMenuOpen]);

  if (isAuthLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#005F54]"></div>
      </div>
    );
  }

  return (
    <NotificationProvider>
      <AppProvider enabled={Boolean(user)} userRole={user?.role}>
        <Router>
          {!user ? (
            <Routes>
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="*" element={<LoginPage onLogin={(loggedInUser) => {
                // A new session must not inherit the previous account's hash route.
                window.location.hash = "#/";
                setUser(loggedInUser);
              }} />} />
            </Routes>
          ) : (
            <div className="flex min-h-dvh overflow-hidden bg-[#F1F5F9]">
              {user.role !== "Driver" && (
                <>
                  <aside
                    className={`hidden md:flex flex-col bg-white border-r border-gray-200 transition-all duration-300 ease-in-out z-20 ${
                      collapsed ? "w-20" : "w-64"
                    }`}
                  >
                    <div className="p-4 flex items-center justify-between border-b border-gray-100 h-16">
                      {!collapsed && (
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 bg-[#005F54] rounded-lg flex items-center justify-center text-white font-bold text-sm">
                            P
                          </div>
                          <span className="font-bold text-slate-800 text-lg tracking-tight">
                            PFA Portal
                          </span>
                        </div>
                      )}
                      <button
                        onClick={() => setCollapsed(!collapsed)}
                        className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
                      >
                        {collapsed ? <Menu size={20} /> : <X size={20} />}
                      </button>
                    </div>
                    <nav className="flex-1 px-3 py-6 space-y-1.5 overflow-y-auto">
                      <NavigationLinks user={user} collapsed={collapsed} />
                    </nav>
                    <div className="p-4 border-t border-gray-100">
                      <button
                        onClick={handleLogout}
                        className="flex items-center gap-3 w-full px-4 py-3 text-red-600 hover:bg-red-50 rounded-lg transition-colors group"
                      >
                        <LogOut
                          size={20}
                          className="group-hover:translate-x-1 transition-transform"
                        />
                        {!collapsed && (
                          <span className="font-medium">Sign Out</span>
                        )}
                      </button>
                    </div>
                  </aside>

                  <MobileDrawer user={user} open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} onLogout={handleLogout} />
                </>
              )}

              <main className="flex-1 flex flex-col overflow-hidden">
                <AppHeader
                  user={user}
                  onLogout={handleLogout}
                  onMenuClick={() => setIsMobileMenuOpen(true)}
                  menuOpen={isMobileMenuOpen}
                  onUserUpdated={handleUserUpdated}
                />

                <div className="flex-1 overflow-y-auto p-4 md:p-8">
                  {user.role === "Driver" ? (
                    <Routes>
                      <Route path="/field-report" element={<DriverFieldReportPage />} />
                      <Route path="*" element={<Navigate to="/field-report" replace />} />
                    </Routes>
                  ) : (
                  <Routes>
                    <Route path="/" element={<DashboardPage user={user} />} />
                    <Route path="/search" element={<SearchResultsPage />} />
                    <Route path="/cases" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><CasesPage user={user} /></RequireRole>} />
                    <Route path="/field-reports" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><DriverReportsPage user={user} /></RequireRole>} />
                    <Route path="/qr" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><QrCodesPage /></RequireRole>} />
                    <Route path="/wildlife" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><WildlifePage /></RequireRole>} />
                    <Route
                      path="/housekeeping"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Data Entry']}><HousekeepingPage /></RequireRole>}
                    />
                    <Route
                      path="/declaration"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Data Entry']}><AnimalDeclarationPage /></RequireRole>}
                    />
                    <Route path="/cases/new" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><NewCasePage /></RequireRole>} />
                    <Route
                      path="/cases/:caseId/edit"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><EditCasePage /></RequireRole>}
                    />
                    <Route
                      path="/cases/:caseId/clinical/new"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><NewClinicalEntryPage /></RequireRole>}
                    />
                    <Route
                      path="/cases/:caseId/clinical/:logId/edit"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><NewClinicalEntryPage /></RequireRole>}
                    />
                    <Route path="/abc" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><ABCPage /></RequireRole>} />
                    <Route
                      path="/inventory"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><InventoryPage user={user} /></RequireRole>}
                    />
                    <Route
                      path="/inventory/new"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor', 'Data Entry']}><NewMedicinePage /></RequireRole>}
                    />
                    <Route path="/donations" element={<RequireRole user={user} allowedRoles={['Admin']}><DonationsPage /></RequireRole>} />
                    <Route path="/adoptions" element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><AdoptionsPage /></RequireRole>} />
                    <Route path="/staff" element={<RequireRole user={user} allowedRoles={['Admin']}><StaffPage /></RequireRole>} />
                    <Route
                      path="/analytics"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><ReportsPage user={user} /></RequireRole>}
                    />
                    <Route
                      path="/reports/census"
                      element={<RequireRole user={user} allowedRoles={['Admin', 'Doctor']}><CensusReportPage /></RequireRole>}
                    />
                    <Route path="/history-logs" element={<RequireRole user={user} allowedRoles={['Admin']}><HistoryPage /></RequireRole>} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                    <Route
                      path="/admin"
                      element={<RequireRole user={user} allowedRoles={['Admin']}><AdminProfilesPage /></RequireRole>}
                    />
                  </Routes>
                  )}
                </div>
              </main>
            </div>
          )}
        </Router>
      </AppProvider>
    </NotificationProvider>
  );
};

export default App;
