import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { IDashboard, ITickets, IMoney, ICut, IPayroll, IInventory, ICatalog, IReports, IAi, IShield, ICalendar, ISearch, ILogout, IPlus, ILock, IReceipt, IClients, } from './icons';
const NAV_OPS = [
    { id: 'dashboard', to: '/', label: 'Dashboard', icon: _jsx(IDashboard, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'new', to: '/tickets/nuevo', label: 'Nuevo ticket', icon: _jsx(IPlus, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'tickets', to: '/tickets', label: 'Tickets', icon: _jsx(ITickets, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'clientes', to: '/clientes', label: 'Clientes', icon: _jsx(IClients, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'gastos', to: '/gastos', label: 'Gastos', icon: _jsx(IReceipt, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'cierre', to: '/cierre-dia', label: 'Cierre del día', icon: _jsx(ILock, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'corte', to: '/corte', label: 'Corte', icon: _jsx(ICut, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
];
const NAV_MGMT = [
    { id: 'nomina', to: '/nomina', label: 'Nómina', icon: _jsx(IPayroll, {}), roles: ['GERENTE', 'DUENO'] },
    { id: 'inventario', to: '/inventario', label: 'Inventario', icon: _jsx(IInventory, {}), roles: ['GERENTE', 'DUENO'] },
    { id: 'catalogos', to: '/catalogos', label: 'Catálogos', icon: _jsx(ICatalog, {}), roles: ['GERENTE', 'DUENO'] },
    { id: 'lealtad', to: '/lealtad', label: 'Lealtad', icon: _jsx(IClients, {}), roles: ['GERENTE', 'DUENO'] },
    { id: 'asistencia', to: '/asistencia', label: 'Asistencia', icon: _jsx(ICalendar, {}), roles: ['OPERADOR', 'GERENTE', 'DUENO'] },
    { id: 'reportes', to: '/reportes', label: 'Reportes', icon: _jsx(IReports, {}), roles: ['GERENTE', 'DUENO'] },
];
const NAV_OWNER = [
    { id: 'ai', to: '/ai', label: 'AI', icon: _jsx(IAi, {}), roles: ['DUENO'] },
    { id: 'vigilancia', to: '/vigilancia', label: 'Vigilancia', icon: _jsx(IShield, {}), roles: ['DUENO'] },
];
const ROLE_RANK = { OPERADOR: 1, GERENTE: 2, DUENO: 3, ADMIN: 4 };
// Hierarchy-aware: a higher role sees everything its juniors can.
function inRole(role, allowed) {
    const min = Math.min(...allowed.map(r => ROLE_RANK[r]));
    return ROLE_RANK[role] >= min;
}
function roleDisplay(role) {
    return role === 'ADMIN' ? 'Admin'
        : role === 'DUENO' ? 'Dueño'
            : role === 'GERENTE' ? 'Gerente'
                : 'Operador';
}
function initialsOf(name) {
    return name.split(/[^\p{L}]+/u).filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase();
}
// Live HH:MM ticker for the brand subtitle. Updates every 30s so the minute
// flips without re-rendering every second.
function useLiveTime() {
    const [time, setTime] = useState(() => formatTime(new Date()));
    useEffect(() => {
        const id = setInterval(() => setTime(formatTime(new Date())), 30_000);
        return () => clearInterval(id);
    }, []);
    return time;
}
function formatTime(d) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
// ─── Sidebar ────────────────────────────────────────────────────────────
export function Sidebar({ role, userName, payrollAccess = true, flaggedCount = 0, liveStats, onLogout, }) {
    const ops = NAV_OPS.filter(it => inRole(role, it.roles));
    const mgmt = NAV_MGMT.filter(it => inRole(role, it.roles) && (it.id !== 'nomina' || payrollAccess));
    const owner = NAV_OWNER.filter(it => inRole(role, it.roles));
    const time = useLiveTime();
    const carsToday = liveStats?.carsToday;
    const cashLabel = liveStats?.cashLabel;
    return (_jsxs("aside", { className: "tl-sidebar", children: [_jsxs("div", { className: "tl-sb-brand", children: [_jsx("div", { className: "tl-sb-mark", children: _jsx("span", { children: "TL" }) }), _jsxs("div", { className: "tl-sb-wordmark", children: [_jsxs("div", { className: "name", children: ["TURBO", _jsx("span", { style: { color: 'var(--brand-green-bright)' }, children: "\u00B7" }), "LAVADO"] }), _jsxs("div", { className: "sub", children: [_jsx("span", { className: "tl-sb-pulse" }), "Operaci\u00F3n \u00B7 ", time] })] })] }), _jsx("div", { className: "tl-sb-quick", children: _jsxs(NavLink, { to: "/tickets/nuevo", className: "tl-sb-quick-btn", "data-testid": "sidebar-quick-new-ticket", children: [_jsx(IPlus, { size: 14, stroke: 2.6 }), _jsx("span", { children: "Nuevo ticket" }), _jsx("kbd", { children: "N" })] }) }), _jsxs("nav", { className: "tl-sb-nav", children: [_jsx("div", { className: "tl-sb-group", "data-group": "ops", children: ops.map(it => _jsx(SidebarLink, { item: it }, it.id)) }), mgmt.length > 0 && (_jsxs("div", { className: "tl-sb-group", "data-group": "mgmt", children: [_jsx("div", { className: "tl-sb-label", children: "Gesti\u00F3n" }), mgmt.map(it => _jsx(SidebarLink, { item: it }, it.id))] })), owner.length > 0 && (_jsxs("div", { className: "tl-sb-group", "data-group": "owner", children: [_jsx("div", { className: "tl-sb-label", children: "Due\u00F1o" }), owner.map(it => (_jsx(SidebarLink, { item: it, badge: it.id === 'vigilancia' && flaggedCount > 0 ? flaggedCount : undefined }, it.id)))] }))] }), (carsToday != null || cashLabel != null) && (_jsxs("div", { className: "tl-sb-stats", children: [_jsxs("div", { className: "tl-sb-stat", children: [_jsx("span", { className: "lbl", children: "HOY" }), _jsx("span", { className: "val", children: carsToday != null ? carsToday : '—' }), _jsx("span", { className: "sub", children: "carros" })] }), _jsxs("div", { className: "tl-sb-stat", children: [_jsx("span", { className: "lbl", children: "CAJA" }), _jsx("span", { className: "val", children: cashLabel ?? '—' }), _jsx("span", { className: "sub", children: "en turno" })] })] })), _jsxs("div", { className: "tl-sb-foot", children: [_jsx("div", { className: "tl-sb-avatar", children: initialsOf(userName) }), _jsxs("div", { className: "tl-sb-user", children: [_jsx("div", { className: "name", children: userName }), _jsx("div", { className: "role", children: roleDisplay(role) })] }), _jsx("button", { type: "button", onClick: onLogout, title: "Cerrar sesi\u00F3n", "aria-label": "Cerrar sesi\u00F3n", className: "tl-sb-logout", children: _jsx(ILogout, { size: 14 }) })] })] }));
}
function SidebarLink({ item, badge }) {
    return (_jsxs(NavLink, { to: item.to, end: item.to === '/', "data-testid": `nav-${item.id}`, className: ({ isActive }) => `tl-sb-link${isActive ? ' active' : ''}`, children: [_jsx("span", { className: "ico", children: item.icon }), _jsx("span", { className: "lbl elip", children: item.label }), typeof badge === 'number' && badge > 0 && (_jsx("span", { className: "badge ml-auto", children: badge > 99 ? '99+' : badge }))] }));
}
// ─── Topbar ─────────────────────────────────────────────────────────────
export function Topbar({ crumbs = [], title, userName, role, actions, }) {
    const navigate = useNavigate();
    return (_jsxs("div", { className: "tl-topbar hidden lg:flex", children: [_jsxs("div", { className: "tl-crumb", children: [crumbs.map((c, i) => (_jsxs("span", { className: "contents", children: [_jsx("span", { children: c }), _jsx("span", { className: "sep", children: "/" })] }, i))), _jsx("span", { className: "here", children: title })] }), _jsxs("button", { type: "button", className: "tl-search cursor-pointer hover:border-primary-500 hover:bg-white transition-colors", onClick: () => navigate('/tickets'), children: [_jsx(ISearch, { size: 14 }), _jsx("span", { className: "flex-1 text-left", children: "Buscar tickets, lavadores, gastos\u2026" })] }), actions, _jsx(NavLink, { to: "/asistencia", className: "tl-icon-btn", title: "Asistencia", "aria-label": "Asistencia", children: _jsx(ICalendar, { size: 16 }) }), _jsx("div", { className: "h-6 w-px bg-border-soft" }), _jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("div", { className: "tl-sb-avatar", style: { width: 30, height: 30, fontSize: 11 }, children: initialsOf(userName) }), _jsxs("div", { className: "leading-tight", children: [_jsx("div", { className: "text-[12.5px] font-semibold text-ink-900", children: userName }), _jsx("div", { className: "text-[11px] text-ink-500", children: roleDisplay(role) })] })] })] }));
}
// ─── Frame (desktop chrome) ─────────────────────────────────────────────
export function Frame({ sidebar, children }) {
    return (_jsxs("div", { className: "tl-frame", children: [sidebar, _jsx("div", { className: "tl-main", children: children })] }));
}
// ─── MobileTopbar ───────────────────────────────────────────────────────
export function MobileTopbar({ userName, pageTitle }) {
    return (_jsxs("header", { className: "sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border-soft bg-white/95 px-4 backdrop-blur lg:hidden", children: [_jsxs("div", { className: "flex items-center gap-2.5 min-w-0", children: [_jsx("div", { className: "tl-sb-logo", style: { width: 30, height: 30, flexShrink: 0 }, children: _jsx("img", { src: "/logo.png", alt: "" }) }), _jsx("span", { className: "text-sm font-bold tracking-tight text-ink-900 truncate", children: userName ? 'Turbo Lavado' : 'Turbo Lavado' })] }), pageTitle && (_jsx("span", { className: "tl-mob-page-label", children: pageTitle }))] }));
}
// ─── MobileNav (bottom tab bar with FAB) ────────────────────────────────
export function MobileNav({ role }) {
    const _ = role; // kept for future role-gated FAB swap
    return (_jsxs("nav", { className: "tl-mob-tabbar", children: [_jsxs(NavLink, { to: "/", end: true, className: ({ isActive }) => `tl-mob-tab${isActive ? ' active' : ''}`, "data-testid": "mobile-nav-inicio", children: [_jsx(IDashboard, { size: 20 }), _jsx("span", { children: "Inicio" })] }), _jsxs(NavLink, { to: "/tickets", className: ({ isActive }) => `tl-mob-tab${isActive ? ' active' : ''}`, "data-testid": "mobile-nav-tickets", children: [_jsx(ITickets, { size: 20 }), _jsx("span", { children: "Tickets" })] }), _jsx(NavLink, { to: "/tickets/nuevo", "data-testid": "mobile-nav-nuevo", className: "contents", children: _jsx("button", { type: "button", className: "tl-mob-fab", "aria-label": "Nuevo ticket", children: _jsx(IPlus, { size: 22, stroke: 2.4 }) }) }), _jsxs(NavLink, { to: "/gastos", className: ({ isActive }) => `tl-mob-tab${isActive ? ' active' : ''}`, "data-testid": "mobile-nav-gastos", children: [_jsx(IMoney, { size: 20 }), _jsx("span", { children: "Gastos" })] }), _jsxs(NavLink, { to: "/corte", className: ({ isActive }) => `tl-mob-tab${isActive ? ' active' : ''}`, "data-testid": "mobile-nav-corte", children: [_jsx(ICut, { size: 20 }), _jsx("span", { children: "Corte" })] })] }));
}
