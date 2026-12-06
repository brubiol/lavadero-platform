import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Frame, MobileNav, MobileTopbar, Sidebar, Topbar } from './components/layout';
import { IAlert, IAudit, ICalendar, ICar, ICash, ICatalog, ICheck, IClients, ICut, IInfo, ILock, IMoney, IPayroll, IPlus, IReports, ISearch, ITickets, IX } from './components/icons';
import { Avatars, Banner, Button, EcoBadge, EmptyState, Field, Metric, PageHead, Panel, Pill, Sparkline, StatusPill, SummaryRow, } from './components/ui';
import { BrandHero, Card as CardV2, Kpi as KpiV2, PageHeader as PageHeaderV2, Sparkline as SparklineV2, UnderlineTabs, } from './components/v2';
function groupByMonth(days) {
    const map = new Map();
    for (const d of days) {
        const key = d.date.slice(0, 7);
        if (!map.has(key))
            map.set(key, { month: key, cars: 0, revenue: 0, expenses: 0, resultado: 0, sources: new Set() });
        const agg = map.get(key);
        agg.cars += d.totalCars ?? 0;
        agg.revenue += d.revenueMxn;
        agg.expenses += d.expensesMxn;
        agg.resultado += d.resultadoMxn;
        agg.sources.add(d.source);
    }
    return Array.from(map.values());
}
const expenseCategories = [
    'CFE',
    'TELMEX',
    'BASURA',
    'NOMINA',
    'MATERIAL',
    'GARRAFON_DE_AGUA',
    'TAXI',
    'COMISION_DEPOSITO',
    'OTHER',
];
const ticketSchema = z.object({
    businessDayId: z.coerce.number().positive('Abre un día de trabajo primero'),
    shiftId: z.coerce.number().positive('Selecciona un turno abierto'),
    serviceTypeId: z.coerce.number().positive('Selecciona un servicio'),
    vehicleSizeId: z.coerce.number().positive('Selecciona un tamaño'),
    paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER']).default('CASH'),
    vehicleDescription: z.string().max(160, 'Máximo 160 caracteres').optional(),
    notes: z.string().max(500, 'Máximo 500 caracteres').optional(),
    courtesy: z.boolean().default(false),
    courtesyReason: z.string().max(500, 'Máximo 500 caracteres').optional(),
    discountPercent: z.coerce.number().min(0, 'Mínimo 0').max(100, 'Máximo 100').default(0),
    employeeIds: z.array(z.coerce.number()).min(1, 'Selecciona al menos un lavador'),
    occurredAt: z.string().optional(),
    internalRef: z.string().max(40, 'Máximo 40 caracteres').optional(),
    priceOverride: z.coerce.number().min(0, 'Mínimo $0').optional().or(z.literal('')),
    surchargeAmount: z.coerce.number().min(0, 'Mínimo $0').optional().or(z.literal('')),
    surchargeReason: z.string().max(120, 'Máximo 120 caracteres').optional(),
    discountReason: z.string().max(120, 'Máximo 120 caracteres').optional(),
    // Prepago = redeeming a prepaid package nota. The base was already paid at
    // sale; we capture the nota (internalRef) and the extra to collect (priceOverride).
    prepagoActive: z.boolean().default(false),
    // Lealtad: optional customer link. When set, the punch card advances on save.
    customerId: z.coerce.number().int().positive().optional().or(z.literal('')),
}).refine((v) => !(!v.courtesy && (v.discountPercent ?? 0) > 0 && !v.discountReason?.trim()), {
    message: 'Captura el motivo del descuento',
    path: ['discountReason'],
}).refine((v) => !(v.prepagoActive && !v.internalRef?.trim()), {
    message: 'Captura la nota prepagada',
    path: ['internalRef'],
});
const voidSchema = z.object({
    reason: z.string().min(1, 'Escribe el motivo').max(500, 'Máximo 500 caracteres'),
});
const codeSchema = z.string()
    .min(1, 'Escribe un codigo')
    .max(40, 'Máximo 40 caracteres')
    .regex(/^[A-Z0-9_]+$/, 'Usa mayusculas, numeros o guion bajo');
const employeeSchema = z.object({
    fullName: z.string().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    phone: z.string().max(40, 'Máximo 40 caracteres').optional(),
    baseWeeklySalary: z.coerce.number().min(0, 'Mínimo 0'),
    payrollType: z.enum(['SALARY', 'COMMISSION']),
    commissionRate: z.coerce.number().min(0, 'Mínimo 0'),
    productivityBonusRate: z.coerce.number().min(0, 'Mínimo 0'),
});
const serviceTypeSchema = z.object({
    code: codeSchema,
    name: z.string().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    description: z.string().max(500, 'Máximo 500 caracteres').optional(),
    category: z.enum(['STANDARD', 'EXTRA']).default('STANDARD'),
});
const vehicleSizeSchema = z.object({
    code: codeSchema,
    name: z.string().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    sortOrder: z.coerce.number().int('Debe ser número entero').min(0, 'Mínimo 0'),
    category: z.enum(['AUTO', 'MOTO', 'RAZR', 'PERSONAL']).default('AUTO'),
});
const servicePriceSchema = z.object({
    serviceTypeId: z.coerce.number().positive('Selecciona servicio'),
    vehicleSizeId: z.coerce.number().positive('Selecciona tamaño'),
    amount: z.coerce.number().positive('El precio debe ser mayor que 0'),
    effectiveFrom: z.string().min(1, 'Selecciona fecha'),
});
const operationsSchema = z.object({
    businessDate: z.string().min(1, 'Selecciona fecha'),
    shiftType: z.enum(['MATUTINO', 'VESPERTINO']),
});
const expenseSchema = z.object({
    expenseDate: z.string().min(1, 'Selecciona fecha'),
    businessDayId: z.coerce.number().optional(),
    shiftId: z.coerce.number().optional(),
    category: z.enum(expenseCategories),
    amount: z.coerce.number().positive('El monto debe ser mayor que 0'),
    description: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const withdrawalSchema = z.object({
    withdrawalDate: z.string().min(1, 'Selecciona fecha'),
    businessDayId: z.coerce.number().optional(),
    shiftId: z.coerce.number().optional(),
    amount: z.coerce.number().positive('El monto debe ser mayor que 0'),
    reason: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const advanceSchema = z.object({
    advanceDate: z.string().min(1, 'Selecciona fecha'),
    businessDayId: z.coerce.number().optional(),
    shiftId: z.coerce.number().optional(),
    employeeId: z.coerce.number().positive('Selecciona lavador'),
    amount: z.coerce.number().positive('El monto debe ser mayor que 0'),
    reason: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const cashCountSchema = z.object({
    shiftId: z.coerce.number().positive('Selecciona turno'),
    bills1000: z.coerce.number().int().min(0),
    bills500: z.coerce.number().int().min(0),
    bills200: z.coerce.number().int().min(0),
    bills100: z.coerce.number().int().min(0),
    bills50: z.coerce.number().int().min(0),
    bills20: z.coerce.number().int().min(0),
    coins10: z.coerce.number().int().min(0),
    coins5: z.coerce.number().int().min(0),
    coins2: z.coerce.number().int().min(0),
    coins1: z.coerce.number().int().min(0),
    coins05: z.coerce.number().int().min(0),
    morrallaTotal: z.coerce.number().min(0),
});
const closeShiftSchema = z.object({
    closingReason: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const payrollPeriodSchema = z.object({
    startDate: z.string().min(1, 'Selecciona domingo'),
});
const payrollAdjustmentSchema = z.object({
    employeeId: z.coerce.number().positive('Selecciona lavador'),
    type: z.enum(['EARNING', 'DEDUCTION']),
    amount: z.coerce.number().positive('El monto debe ser mayor que 0'),
    concept: z.string().min(1, 'Selecciona concepto').max(80, 'Máximo 80 caracteres'),
    note: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const productSchema = z.object({
    name: z.string().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    sku: z.string().max(60, 'Máximo 60 caracteres').optional(),
    currentUnitPrice: z.coerce.number().min(0, 'Mínimo 0'),
    trackInventory: z.boolean().default(true),
    active: z.boolean().default(true),
    category: z.enum(['AROMA', 'SNACK', 'OTRO']).default('OTRO'),
    // Empty string = "use global default" (sent as null to backend); any
    // non-negative number sets the per-product threshold.
    minStock: z.union([z.literal(''), z.coerce.number().min(0, 'Mínimo 0')]).optional(),
    critStock: z.union([z.literal(''), z.coerce.number().min(0, 'Mínimo 0')]).optional(),
}).refine((v) => {
    const min = v.minStock === '' || v.minStock == null ? null : Number(v.minStock);
    const crit = v.critStock === '' || v.critStock == null ? null : Number(v.critStock);
    if (min == null || crit == null)
        return true;
    return crit <= min;
}, { message: 'Crítico debe ser ≤ mínimo', path: ['critStock'] });
const inventorySaleSchema = z.object({
    productId: z.coerce.number().positive('Selecciona producto'),
    quantity: z.coerce.number().positive('Cantidad mayor que 0'),
    unitPrice: z.coerce.number().min(0, 'Mínimo 0').optional(),
    movementDate: z.string().optional(),
    fiado: z.boolean().default(false),
    employeeId: z.coerce.number().optional(),
});
const inventoryPurchaseSchema = z.object({
    productId: z.coerce.number().positive('Selecciona producto'),
    quantity: z.coerce.number().positive('Cantidad mayor que 0'),
    unitPrice: z.coerce.number().min(0, 'Mínimo 0').optional(),
    movementDate: z.string().optional(),
});
const inventoryAdjustmentSchema = z.object({
    productId: z.coerce.number().positive('Selecciona producto'),
    quantity: z.coerce.number().refine((value) => value !== 0, 'Cantidad no puede ser 0'),
    reason: z.string().min(1, 'El ajuste requiere motivo').max(500, 'Máximo 500 caracteres'),
    movementDate: z.string().optional(),
});
const analystChatSchema = z.object({
    message: z.string().min(1, 'Escribe una pregunta').max(500, 'Máximo 500 caracteres'),
});
const investigationSchema = z.object({
    question: z.string().min(1, 'Escribe que investigar').max(500, 'Máximo 500 caracteres'),
});
// Use America/Monterrey (UTC-6, no DST) instead of toISOString() so the
// "today" rollover follows local business hours, not UTC midnight.
// Otherwise a cashier opening the day at 8pm would create tomorrow's row.
function monterreyToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Monterrey' }).format(new Date());
}
const today = monterreyToday();
const authStorageKey = 'lavadero.auth';
function readStoredAuth() {
    const raw = window.localStorage.getItem(authStorageKey);
    if (!raw)
        return null;
    try {
        return JSON.parse(raw);
    }
    catch {
        window.localStorage.removeItem(authStorageKey);
        return null;
    }
}
function writeStoredAuth(payload) {
    if (payload) {
        window.localStorage.setItem(authStorageKey, JSON.stringify(payload));
    }
    else {
        window.localStorage.removeItem(authStorageKey);
    }
}
async function api(path, init) {
    const auth = readStoredAuth();
    const headers = {
        'Content-Type': 'application/json',
        ...(auth?.accessToken ? { Authorization: `Bearer ${auth.accessToken}` } : {}),
        ...(init?.headers ?? {}),
    };
    let response = await fetch(path, {
        ...init,
        headers,
    });
    if (response.status === 401 && auth?.refreshToken && !path.includes('/api/v1/auth/refresh')) {
        const refreshed = await fetch('/api/v1/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: auth.refreshToken }),
        });
        if (refreshed.ok) {
            const nextAuth = await refreshed.json();
            writeStoredAuth(nextAuth);
            response = await fetch(path, {
                ...init,
                headers: {
                    ...headers,
                    Authorization: `Bearer ${nextAuth.accessToken}`,
                },
            });
        }
        else {
            writeStoredAuth(null);
            throw new Error('Sesión expirada. Por favor vuelve a iniciar sesión.');
        }
    }
    if (!response.ok) {
        if (response.status === 401) {
            writeStoredAuth(null);
            throw new Error('Sesión expirada. Por favor vuelve a iniciar sesión.');
        }
        const body = await response.json().catch(() => ({}));
        if (!body.error && response.status === 403) {
            throw new Error('No tienes permiso para hacer esto. Pide ayuda a un gerente.');
        }
        throw new Error(body.error || `Error ${response.status}`);
    }
    if (response.status === 204) {
        return undefined;
    }
    return response.json();
}
function money(value, currency) {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency ?? 'MXN' }).format(value);
}
function formatDateTime(value) {
    return new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false,
    }).format(new Date(value));
}
const AuthContext = createContext(null);
function AuthProvider({ children }) {
    const [auth, setAuth] = useState(() => readStoredAuth());
    const login = async (username, password) => {
        const payload = await api('/api/v1/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username, password }),
        });
        writeStoredAuth(payload);
        setAuth(payload);
    };
    const logout = async () => {
        const current = readStoredAuth();
        if (current?.refreshToken) {
            await fetch('/api/v1/auth/logout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${current.accessToken}`,
                },
                body: JSON.stringify({ refreshToken: current.refreshToken }),
            }).catch(() => undefined);
        }
        writeStoredAuth(null);
        setAuth(null);
    };
    const hasRole = (role) => {
        if (!auth)
            return false;
        const rank = { OPERADOR: 1, GERENTE: 2, DUENO: 3, ADMIN: 4 };
        return rank[auth.user.role] >= rank[role];
    };
    return (_jsx(AuthContext.Provider, { value: { auth, login, logout, hasRole }, children: children }));
}
function useAuth() {
    const context = useContext(AuthContext);
    if (!context)
        throw new Error('AuthProvider is missing');
    return context;
}
// Public, no token: decides whether this copy is the public demo.
function useInstanceInfo() {
    return useQuery({
        queryKey: ['instance-info'],
        queryFn: async () => {
            const response = await fetch('/api/v1/public/instance-info');
            if (!response.ok)
                return { demo: false, demoAccounts: [] };
            return response.json();
        },
        staleTime: Infinity,
        retry: false,
    });
}
function DemoBanner() {
    return (_jsx("div", { className: "tl-banner warn mb-4", role: "status", "data-testid": "demo-banner", children: _jsxs("div", { className: "b-body", children: [_jsx("div", { className: "b-title", children: "Demo con datos ficticios" }), _jsx("div", { className: "b-text", children: "Negocio, empleados y clientes son inventados. Puedes crear, editar y cerrar lo que quieras: todo se reinicia cada noche." })] }) }));
}
const DEMO_ROLE_LABEL = {
    DUENO: 'Dueño',
    GERENTE: 'Gerente',
    OPERADOR: 'Operador',
    ADMIN: 'Admin',
};
const ROUTE_META = {
    '/': { title: 'Dashboard', section: 'Operación' },
    '/tickets/nuevo': { title: 'Nuevo ticket', section: 'Operación' },
    '/tickets': { title: 'Tickets', section: 'Operación' },
    '/paquetes': { title: 'Paquetes', section: 'Operación' },
    '/gastos': { title: 'Gastos', section: 'Operación' },
    '/cierre-dia': { title: 'Cierre del día', section: 'Operación' },
    '/corte': { title: 'Corte', section: 'Operación' },
    '/nomina': { title: 'Nómina', section: 'Gestión' },
    '/inventario': { title: 'Inventario', section: 'Gestión' },
    '/catalogos': { title: 'Catálogos', section: 'Gestión' },
    '/asistencia': { title: 'Asistencia', section: 'Gestión' },
    '/asistencia-lab': { title: 'Asistencia (Lab)', section: 'Gestión' },
    '/reporte-personal': { title: 'Reporte de personal', section: 'Gestión' },
    '/vigilancia': { title: 'Operación y personal', section: 'Gestión' },
    '/reportes': { title: 'Reportes', section: 'Dueño' },
    '/ai': { title: 'Análisis IA', section: 'Dueño' },
    '/auditoria': { title: 'Auditoría', section: 'Dueño' },
};
function routeMeta(pathname) {
    return ROUTE_META[pathname] ?? { title: 'Turbo Lavado', section: 'Operación' };
}
function AppShell() {
    const { auth, logout } = useAuth();
    const location = useLocation();
    // `today` is fixed at page load; reload once the Monterrey date rolls over.
    useEffect(() => {
        const timer = window.setInterval(() => {
            if (monterreyToday() !== today)
                window.location.reload();
        }, 60_000);
        return () => window.clearInterval(timer);
    }, []);
    const instanceInfo = useInstanceInfo();
    const isOwner = auth?.user.role === 'DUENO' || auth?.user.role === 'ADMIN';
    const flaggedCount = useQuery({
        queryKey: ['audit-events', 'flagged'],
        queryFn: () => api('/api/v1/audit-events/flagged'),
        enabled: Boolean(isOwner),
        refetchInterval: 60_000,
    });
    // Live sidebar stats — works for any role (OPERADOR can hit both endpoints).
    // Counts today's ACTIVE tickets for the carros stat and sums CASH tickets
    // for an approximate "caja en turno" indicator.
    const sidebarDay = useQuery({
        queryKey: ['sidebar-business-day', today],
        enabled: Boolean(auth),
        queryFn: () => api(`/api/v1/business-days?from=${today}&to=${today}`),
        refetchInterval: 60_000,
    });
    const sidebarBdayId = sidebarDay.data?.find((d) => d.status === 'OPEN')?.id ?? sidebarDay.data?.[0]?.id;
    const sidebarTickets = useQuery({
        queryKey: ['sidebar-tickets', sidebarBdayId],
        enabled: Boolean(sidebarBdayId),
        queryFn: () => api(`/api/v1/tickets?business_day_id=${sidebarBdayId}`),
        refetchInterval: 30_000,
    });
    const carsToday = sidebarTickets.data?.filter((t) => t.status === 'ACTIVE').length;
    const cashSum = (sidebarTickets.data ?? [])
        .filter((t) => t.status === 'ACTIVE' && t.paymentMethod === 'CASH')
        .reduce((sum, t) => sum + Number(t.priceAmount ?? 0), 0);
    const cashLabel = cashSum > 0
        ? cashSum >= 1000 ? `$${(cashSum / 1000).toFixed(cashSum >= 10_000 ? 0 : 1)}k` : `$${Math.round(cashSum)}`
        : '—';
    if (!auth) {
        return _jsx(LoginScreen, {});
    }
    const role = auth.user.role;
    const meta = routeMeta(location.pathname);
    return (_jsxs(Frame, { sidebar: _jsx(Sidebar, { role: role, userName: auth.user.fullName, payrollAccess: auth.user.payrollAccess ?? true, flaggedCount: isOwner ? (flaggedCount.data?.length ?? 0) : 0, liveStats: { carsToday, cashLabel }, onLogout: () => void logout() }), children: [_jsx(Topbar, { crumbs: [meta.section], title: meta.title, userName: auth.user.fullName, role: role }), _jsx(MobileTopbar, { userName: auth.user.fullName, pageTitle: meta.title }), _jsxs("main", { className: "tl-page px-4 pb-24 lg:px-6 lg:pb-8", children: [instanceInfo.data?.demo && _jsx(DemoBanner, {}), _jsxs(Routes, { children: [_jsx(Route, { path: "/", element: _jsx(Dashboard, {}) }), _jsx(Route, { path: "/tickets/nuevo", element: _jsx(NewTicketScreen, {}) }), _jsx(Route, { path: "/tickets", element: _jsx(TicketsBrowser, {}) }), _jsx(Route, { path: "/gastos", element: _jsx(ExpenseLedgerScreen, {}) }), _jsx(Route, { path: "/cierre-dia", element: _jsx(EndOfDayScreen, {}) }), _jsx(Route, { path: "/corte", element: _jsx(ShiftCloseScreen, {}) }), _jsx(Route, { path: "/nomina", element: _jsx(RequirePayroll, { children: _jsx(PayrollScreen, {}) }) }), _jsx(Route, { path: "/inventario", element: _jsx(RequireRole, { role: "GERENTE", children: _jsx(InventoryScreen, {}) }) }), _jsx(Route, { path: "/clientes", element: _jsx(ClientesScreen, {}) }), _jsx(Route, { path: "/lealtad", element: _jsx(RequireRole, { role: "GERENTE", children: _jsx(LealtadScreen, {}) }) }), _jsx(Route, { path: "/ai", element: _jsx(RequireRole, { role: "DUENO", children: _jsx(AiScreen, {}) }) }), _jsx(Route, { path: "/reportes", element: _jsx(RequireRole, { role: "GERENTE", children: _jsx(ReportsScreen, {}) }) }), _jsx(Route, { path: "/auditoria", element: _jsx(RequireRole, { role: "DUENO", children: _jsx(AuditScreen, {}) }) }), _jsx(Route, { path: "/vigilancia", element: _jsx(RequireRole, { role: "DUENO", children: _jsx(VigilanciaScreen, {}) }) }), _jsx(Route, { path: "/catalogos", element: _jsx(RequireRole, { role: "GERENTE", children: _jsx(CatalogsScreen, {}) }) }), _jsx(Route, { path: "/asistencia", element: _jsx(RequireRole, { role: "OPERADOR", children: _jsx(AttendanceScreen, {}) }) })] })] }, location.pathname), _jsx(MobileNav, { role: role })] }));
}
function LoginScreen() {
    const { login } = useAuth();
    const [username, setUsername] = useState('dueno');
    const [password, setPassword] = useState('');
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const instanceInfo = useInstanceInfo();
    const isDemo = Boolean(instanceInfo.data?.demo);
    const demoAccounts = instanceInfo.data?.demoAccounts ?? [];
    const attemptLogin = async (user, pass) => {
        setError(null);
        setLoading(true);
        try {
            await login(user, pass);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo iniciar sesion');
        }
        finally {
            setLoading(false);
        }
    };
    const submit = async (event) => {
        event.preventDefault();
        await attemptLogin(username, password);
    };
    return (_jsxs("main", { className: "tl-login-bg", children: [_jsxs("div", { className: "relative hidden flex-col justify-between p-10 lg:flex", children: [_jsxs("div", { className: "relative flex items-center gap-3", children: [_jsx("div", { className: "tl-sb-logo", style: { width: 40, height: 40 }, children: _jsx("img", { src: "/logo.png", alt: "Turbo Lavado" }) }), _jsxs("div", { children: [_jsx("p", { className: "text-sm font-bold tracking-tight text-white", children: "Turbo Lavado" }), _jsxs("div", { className: "mt-0.5 flex items-center gap-1.5", children: [_jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-brand-green-bright shadow-[0_0_6px_rgba(34,197,94,0.7)]" }), _jsx("p", { className: "text-[11px] tracking-wide text-brand-green-soft", children: "Ecol\u00F3gico \u00B7 Reynosa" })] })] })] }), _jsxs("div", { className: "relative space-y-10 max-w-xl", children: [_jsxs("div", { children: [_jsx("div", { className: "mb-4", children: _jsx(EcoBadge, { children: "Operaci\u00F3n 2026" }) }), _jsxs("h2", { className: "text-white", style: { fontSize: 44, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.05 }, children: ["Cada coche cuenta.", _jsx("br", {}), "Cada peso, tambi\u00E9n."] }), _jsx("p", { className: "mt-4 text-[15px] leading-relaxed text-white/60", children: "Operaciones del d\u00EDa a d\u00EDa en un solo lugar. Tickets, n\u00F3mina, gastos e inventario \u2014 sin Excel, sin papel." })] }), _jsx("div", { className: "grid grid-cols-3 gap-3", children: [
                                    { k: 'Tickets', v: 'al instante', sub: 'sin Excel, sin papel' },
                                    { k: 'Nómina', v: 'automática', sub: 'domingo a sábado' },
                                    { k: 'Inventario', v: 'auditable', sub: 'cada movimiento' },
                                ].map(s => (_jsxs("div", { className: "rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur transition hover:border-white/20 hover:bg-white/[0.06]", children: [_jsx("div", { className: "text-[10.5px] font-semibold uppercase tracking-wider text-white/50", children: s.k }), _jsx("div", { className: "mt-1 text-[15px] font-bold tracking-tight text-white", children: s.v }), _jsx("div", { className: "mt-0.5 text-[11px] text-white/40", children: s.sub })] }, s.k))) })] }), _jsxs("p", { className: "relative text-[11px] text-white/35", children: ["\u00A9 ", new Date().getFullYear(), " Turbo Lavado \u00B7 Reynosa, Tamaulipas"] })] }), _jsx("div", { className: "relative flex items-center justify-center p-6 lg:p-10", children: _jsxs("div", { className: "tl-login-card w-full max-w-[400px]", children: [_jsx("div", { className: "tl-login-card-brand-bar", "aria-hidden": true }), _jsxs("div", { className: "p-8", children: [_jsxs("div", { className: "mb-7", children: [_jsx("div", { className: "tl-login-lock", children: _jsxs("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("rect", { x: "3", y: "11", width: "18", height: "11", rx: "2" }), _jsx("path", { d: "M7 11V7a5 5 0 0110 0v4" })] }) }), _jsx("h1", { className: "text-[22px] font-bold tracking-tight text-ink-900", style: { fontFamily: 'var(--font-display)', letterSpacing: '-0.025em' }, children: "Bienvenido de vuelta" }), _jsx("p", { className: "mt-1 text-[13px] text-ink-500", children: "Inicia sesi\u00F3n para continuar la operaci\u00F3n." })] }), isDemo && _jsx(DemoBanner, {}), _jsxs("form", { className: "space-y-4", onSubmit: submit, "data-testid": "login-form", children: [_jsx(Field, { label: "Usuario", children: _jsx("input", { className: "tl-input", value: username, onChange: (e) => setUsername(e.target.value), autoComplete: "username", "data-testid": "login-username" }) }), _jsx(Field, { label: "Contrase\u00F1a", children: _jsx("input", { type: "password", className: "tl-input", value: password, onChange: (e) => setPassword(e.target.value), autoComplete: "current-password", "data-testid": "login-password" }) }), error && _jsx(ErrorMessage, { message: error }), _jsx(Button, { kind: "primary", size: "lg", type: "submit", block: true, disabled: loading, testId: "login-submit", children: loading ? 'Entrando…' : 'Iniciar sesión' })] }), _jsxs("div", { className: "my-6 flex items-center gap-3 text-[11px] text-ink-400", children: [_jsx("div", { className: "h-px flex-1 bg-border-soft" }), _jsx("span", { className: "font-semibold uppercase tracking-wider", children: demoAccounts.length > 0 ? 'entrar a la demo como' : 'roles disponibles' }), _jsx("div", { className: "h-px flex-1 bg-border-soft" })] }), demoAccounts.length > 0 ? (_jsx("div", { className: "grid grid-cols-3 gap-2", "data-testid": "demo-logins", children: demoAccounts.map((account) => (_jsx(Button, { kind: "secondary", disabled: loading, onClick: () => void attemptLogin(account.username, account.password), testId: `demo-login-${account.role.toLowerCase()}`, children: DEMO_ROLE_LABEL[account.role] }, account.username))) })) : (_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Pill, { tone: "gray", children: "OPERADOR" }), _jsx(Pill, { tone: "purple", children: "GERENTE" }), _jsx(Pill, { tone: "good", children: "DUE\u00D1O" })] }))] })] }) })] }));
}
function roleLabel(role) {
    const labels = {
        OPERADOR: 'Operador',
        GERENTE: 'Gerente',
        DUENO: 'Dueno',
        ADMIN: 'Admin',
    };
    return labels[role];
}
function RequireRole({ role, children }) {
    const { hasRole } = useAuth();
    if (!hasRole(role)) {
        return (_jsx(Panel, { title: "Sin permiso", children: _jsx("p", { className: "text-[13.5px] text-ink-500 mt-0.5", children: "Tu usuario no tiene permiso para esta pantalla." }) }));
    }
    return _jsx(_Fragment, { children: children });
}
function RequirePayroll({ children }) {
    const { auth, hasRole } = useAuth();
    if (!hasRole('GERENTE') || !(auth?.user.payrollAccess ?? true)) {
        return (_jsx(Panel, { title: "Sin permiso", children: _jsx("p", { className: "text-[13.5px] text-ink-500 mt-0.5", children: "Tu usuario no tiene permiso para esta pantalla." }) }));
    }
    return _jsx(_Fragment, { children: children });
}
function DayStatusCard() {
    const { hasRole } = useAuth();
    const queryClient = useQueryClient();
    const data = usePhaseData();
    const [toast, setToast] = useState(null);
    const openShifts = (data.shifts.data ?? []).filter((s) => s.status === 'OPEN');
    const allShifts = data.shifts.data ?? [];
    const day = data.currentBusinessDay;
    const openDayMutation = useMutation({
        mutationFn: () => api('/api/v1/business-days/open', {
            method: 'POST',
            body: JSON.stringify({ businessDate: today }),
        }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['business-days'] });
            await queryClient.invalidateQueries({ queryKey: ['daily-summary'] });
            setToast('Día abierto');
            setTimeout(() => setToast(null), 2000);
        },
    });
    const openShiftMutation = useMutation({
        mutationFn: (type) => api('/api/v1/shifts/open', {
            method: 'POST',
            body: JSON.stringify({ businessDayId: day?.id, shiftType: type }),
        }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['shifts'] });
            await queryClient.invalidateQueries({ queryKey: ['daily-summary'] });
            setToast('Turno abierto');
            setTimeout(() => setToast(null), 2000);
        },
    });
    // The cashier usually arrives first; the server only lets them open today's day and shifts.
    const canAct = hasRole('OPERADOR');
    // ── State 1: No day open ────────────────────────────────────
    if (!day) {
        return (_jsxs(_Fragment, { children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "relative overflow-hidden rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-white to-amber-50/60 p-5", children: [_jsx("div", { className: "absolute -right-12 -top-12 h-32 w-32 rounded-full bg-amber-300/30 blur-2xl" }), _jsxs("div", { className: "relative flex flex-wrap items-center justify-between gap-4", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsx("div", { className: "flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700", children: _jsxs("svg", { className: "h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: [_jsx("circle", { cx: "12", cy: "12", r: "10" }), _jsx("path", { d: "M12 8v4M12 16h.01", strokeLinecap: "round" })] }) }), _jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.14em] text-amber-700", children: "Sin d\u00EDa abierto" }), _jsxs("p", { className: "mt-0.5 text-[15px] font-semibold text-ink-900", children: ["Hoy es ", _jsx("span", { className: "font-mono tabular-nums", children: today })] }), _jsx("p", { className: "text-[12.5px] text-ink-500", children: "Abre el d\u00EDa para poder capturar tickets." })] })] }), canAct && (_jsx(Button, { kind: "go", size: "sm", onClick: () => openDayMutation.mutate(), disabled: openDayMutation.isPending, children: openDayMutation.isPending ? 'Abriendo...' : 'Abrir día' }))] })] }), openDayMutation.error && _jsx("p", { className: "mt-2 text-sm text-rose-700", children: openDayMutation.error.message })] }));
    }
    // ── State 2: Day open but no active shift ────────────────────
    if (openShifts.length === 0) {
        const matiExists = allShifts.some((s) => s.shiftType === 'MATUTINO');
        const vespeExists = allShifts.some((s) => s.shiftType === 'VESPERTINO');
        return (_jsxs(_Fragment, { children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "relative overflow-hidden rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50 via-white to-violet-50/60 p-5", children: [_jsx("div", { className: "absolute -right-12 -top-12 h-32 w-32 rounded-full bg-violet-300/30 blur-2xl" }), _jsxs("div", { className: "relative flex flex-wrap items-center justify-between gap-4", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsx("div", { className: "flex h-11 w-11 items-center justify-center rounded-xl bg-violet-100 text-violet-700", children: _jsxs("svg", { className: "h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: [_jsx("circle", { cx: "12", cy: "12", r: "10" }), _jsx("path", { d: "M12 6v6l4 2", strokeLinecap: "round" })] }) }), _jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.14em] text-violet-700", children: "D\u00EDa abierto \u00B7 sin turno activo" }), _jsx("p", { className: "mt-0.5 text-[15px] font-semibold text-ink-900", children: allShifts.length === 0 ? 'Abre un turno para capturar tickets.' : 'Todos los turnos están cerrados.' }), _jsxs("p", { className: "text-[12.5px] text-ink-500", children: ["D\u00EDa ", _jsx("span", { className: "font-mono tabular-nums", children: day.businessDate })] })] })] }), canAct && (_jsxs("div", { className: "flex gap-2", children: [!matiExists && (_jsx(Button, { kind: "primary", size: "sm", onClick: () => openShiftMutation.mutate('MATUTINO'), disabled: openShiftMutation.isPending, children: openShiftMutation.isPending ? 'Abriendo...' : '+ Matutino' })), !vespeExists && (_jsx(Button, { kind: "secondary", size: "sm", onClick: () => openShiftMutation.mutate('VESPERTINO'), disabled: openShiftMutation.isPending, children: openShiftMutation.isPending ? 'Abriendo...' : '+ Vespertino' }))] }))] })] }), openShiftMutation.error && _jsx("p", { className: "mt-2 text-sm text-rose-700", children: openShiftMutation.error.message })] }));
    }
    // ── State 3: Day + shifts active ─────────────────────────────
    return (_jsxs(_Fragment, { children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "relative overflow-hidden rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/70 via-white to-emerald-50/40 p-5", children: [_jsx("div", { className: "absolute -right-12 -top-12 h-32 w-32 rounded-full bg-emerald-300/25 blur-2xl" }), _jsxs("div", { className: "relative flex flex-wrap items-center justify-between gap-4", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsxs("div", { className: "relative flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700", children: [_jsx("span", { className: "absolute inset-0 rounded-xl bg-emerald-400/30 animate-ping" }), _jsx("svg", { className: "relative h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 2.5, viewBox: "0 0 24 24", children: _jsx("path", { d: "M20 6L9 17l-5-5", strokeLinecap: "round", strokeLinejoin: "round" }) })] }), _jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.14em] text-emerald-700", children: "En operaci\u00F3n" }), _jsxs("p", { className: "mt-0.5 text-[15px] font-semibold text-ink-900", children: ["D\u00EDa ", _jsx("span", { className: "font-mono tabular-nums", children: day.businessDate })] }), _jsx("div", { className: "mt-1.5 flex flex-wrap items-center gap-1.5", children: openShifts.map((s) => (_jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700", children: [_jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-emerald-500" }), s.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino'] }, s.id))) })] })] }), _jsx("div", { className: "flex items-center gap-2", children: canAct && !allShifts.some((s) => s.shiftType === 'VESPERTINO') && (_jsx(Button, { kind: "secondary", size: "sm", onClick: () => openShiftMutation.mutate('VESPERTINO'), disabled: openShiftMutation.isPending, children: openShiftMutation.isPending ? 'Abriendo...' : '+ Vespertino' })) })] })] })] }));
}
function useCountUp(target, duration = 700) {
    const [value, setValue] = useState(target);
    const valueRef = useRef(target);
    useEffect(() => {
        const from = valueRef.current;
        if (from === target)
            return;
        const start = performance.now();
        let raf = 0;
        const tick = (t) => {
            const elapsed = t - start;
            const progress = Math.min(1, elapsed / duration);
            const eased = 1 - Math.pow(1 - progress, 3); // ease-out cubic
            const current = from + (target - from) * eased;
            valueRef.current = current;
            setValue(current);
            if (progress < 1)
                raf = requestAnimationFrame(tick);
            else
                valueRef.current = target;
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [target, duration]);
    return value;
}
function HeroDelta({ today, yesterday }) {
    if (yesterday == null)
        return null;
    if (yesterday === 0 && today === 0)
        return null;
    const diff = today - yesterday;
    if (yesterday === 0) {
        return (_jsx("span", { className: "inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-300", children: "nuevo" }));
    }
    const pct = Math.round((diff / Math.abs(yesterday)) * 100);
    if (pct === 0)
        return _jsx("span", { className: "text-[11px] text-white/40", children: "igual que ayer" });
    const up = diff > 0;
    return (_jsxs("span", { className: `inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${up ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`, children: [up ? '▲' : '▼', " ", Math.abs(pct), "% vs ayer"] }));
}
function cliInitials(name) {
    return name.split(/[^\p{L}]+/u).filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}
function cliColor(name) {
    const palette = ['#7c3aed', '#0891b2', '#16a34a', '#d97706', '#db2777', '#0ea5e9', '#dc2626', '#65a30d'];
    let h = 0;
    for (let i = 0; i < name.length; i++)
        h = (h * 31 + name.charCodeAt(i)) | 0;
    return palette[Math.abs(h) % palette.length];
}
function cliGroupPhone(phone) {
    if (!phone)
        return '';
    const d = phone.replace(/\D/g, '');
    if (d.length !== 10)
        return phone;
    return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}
function ClientesScreen() {
    const queryClient = useQueryClient();
    const [query, setQuery] = useState('');
    const [form, setForm] = useState({ name: '', phone: '', notes: '' });
    const [saved, setSaved] = useState(null);
    const [newIds, setNewIds] = useState([]);
    const phoneRef = useRef(null);
    const [editing, setEditing] = useState(null);
    const [editForm, setEditForm] = useState({ name: '', phone: '', notes: '', vehicleSizeId: '', vehicleDescription: '' });
    const [confirmDelete, setConfirmDelete] = useState(false);
    // Buy-package mini form (inside the edit modal)
    const [buyForm, setBuyForm] = useState({ serviceTypeId: '', vehicleSizeId: '', washesTotal: 10 });
    useEffect(() => { phoneRef.current?.focus(); }, []);
    useEffect(() => {
        if (editing) {
            setEditForm({
                name: editing.name, phone: editing.phone ?? '', notes: editing.notes ?? '',
                vehicleSizeId: editing.vehicleSizeId ?? '', vehicleDescription: editing.vehicleDescription ?? '',
            });
            setBuyForm({ serviceTypeId: '', vehicleSizeId: editing.vehicleSizeId ?? '', washesTotal: 10 });
            setConfirmDelete(false);
        }
    }, [editing?.id]);
    const vehicleSizesQ = useQuery({
        queryKey: ['vehicle-sizes'],
        queryFn: () => api('/api/v1/vehicle-sizes'),
    });
    const serviceTypesQ = useQuery({
        queryKey: ['service-types'],
        queryFn: () => api('/api/v1/service-types'),
    });
    const activeSizes = (vehicleSizesQ.data ?? []).filter((s) => s.active !== false).sort((a, b) => a.sortOrder - b.sortOrder);
    const standardServices = (serviceTypesQ.data ?? []).filter((s) => s.active !== false && s.category !== 'EXTRA');
    const packagesQ = useQuery({
        queryKey: ['customer-packages', editing?.id],
        enabled: Boolean(editing?.id),
        queryFn: () => api(`/api/v1/customers/${editing.id}/packages`),
    });
    const customersQ = useQuery({
        queryKey: ['customers', query],
        queryFn: () => api(`/api/v1/customers${query ? `?q=${encodeURIComponent(query)}` : ''}`),
    });
    const all = customersQ.data ?? [];
    const digits = form.phone.replace(/\D/g, '').slice(0, 10);
    // Look up by phone against the full directory so the dup warning isn't
    // limited to the current search results. Backend's q matches both name and
    // phone (LIKE), so we narrow to an exact 10-digit match after the round-trip.
    const phoneLookupQ = useQuery({
        queryKey: ['customers', 'phone-lookup', digits],
        enabled: digits.length === 10,
        queryFn: () => api(`/api/v1/customers?q=${digits}`),
    });
    const dup = digits.length === 10
        ? (phoneLookupQ.data ?? []).find((c) => (c.phone ?? '').replace(/\D/g, '') === digits)
        : undefined;
    // Phone is optional, but if the cashier started typing it has to be complete
    // (10 digits). 1–9 digits is almost always a paste-truncation or typo.
    const phoneValid = digits.length === 0 || digits.length === 10;
    const canSave = form.name.trim().length > 0 && !dup && phoneValid && !phoneLookupQ.isLoading;
    const createCustomer = useMutation({
        mutationFn: (body) => api('/api/v1/customers', { method: 'POST', body: JSON.stringify(body) }),
        onSuccess: (created) => {
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            setNewIds((ids) => [created.id, ...ids]);
            setSaved(created.name);
            setForm({ name: '', phone: '', notes: '' });
            phoneRef.current?.focus();
            window.setTimeout(() => setSaved(null), 4000);
        },
    });
    const updateCustomer = useMutation({
        mutationFn: (body) => api(`/api/v1/customers/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            setEditing(null);
        },
    });
    const buyPackage = useMutation({
        mutationFn: (body) => api(`/api/v1/customers/${editing.id}/packages`, { method: 'POST', body: JSON.stringify(body) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['customer-packages', editing?.id] });
        },
    });
    const deleteCustomer = useMutation({
        mutationFn: () => api(`/api/v1/customers/${editing.id}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            setEditing(null);
        },
    });
    // "Premio listo" = the customer has a redeemable premio waiting on their
    // current card. Past redemptions don't count — once they cash in, progress
    // resets to 0 and the next reward hasn't been earned yet.
    const rewardCount = all.filter((c) => c.loyaltyProgress >= 5).length;
    const onSubmit = (event) => {
        event.preventDefault();
        if (!canSave)
            return;
        createCustomer.mutate({
            name: form.name.trim(),
            phone: digits || undefined,
            notes: form.notes.trim() || undefined,
        });
    };
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHeaderV2, { eyebrow: "OPERACI\u00D3N \u00B7 CLIENTES", eyebrowDot: true, title: "Clientes", subtitle: "Directorio de clientes del programa de lealtad. Registra clientes nuevos para empezar a contar sus lavados.", actions: _jsxs("button", { type: "button", className: "cli-headcta", onClick: () => phoneRef.current?.focus(), children: [_jsx(IPlus, { size: 15 }), " Nuevo cliente"] }) }), _jsxs("div", { className: "cli-grid", children: [_jsxs("div", { className: "tl2-card t-purple", style: { overflow: 'hidden' }, children: [_jsxs("div", { className: "cli-dir-head", children: [_jsxs("div", { className: "cli-search", children: [_jsx(ISearch, { size: 16 }), _jsx("input", { className: "cli-search__input", placeholder: "Buscar por nombre o tel\u00E9fono\u2026", value: query, onChange: (e) => setQuery(e.target.value) }), query && (_jsx("button", { type: "button", className: "cli-search__clr", onClick: () => setQuery(''), "aria-label": "Limpiar", children: _jsx(IX, { size: 14 }) }))] }), _jsxs("div", { className: "cli-stats", children: [_jsxs("span", { children: [_jsx("b", { children: all.length }), " clientes"] }), _jsx("span", { className: "cli-stats__dot" }), _jsxs("span", { children: [_jsx("b", { children: rewardCount }), " con premio listo"] })] })] }), _jsxs("div", { className: "cli-tbl-head", children: [_jsx("span", { children: "Cliente" }), _jsx("span", { children: "Progreso de lealtad" }), _jsx("span", { className: "r", children: "Estado" })] }), _jsxs("div", { className: "cli-list", children: [customersQ.isLoading && (_jsx("div", { className: "cli-noresults", children: _jsx("p", { children: "Cargando clientes\u2026" }) })), !customersQ.isLoading && all.length === 0 && (_jsxs("div", { className: "cli-noresults", children: [_jsx("span", { className: "lz-empty__ico", children: _jsx(ISearch, { size: 22 }) }), _jsx("p", { children: query ? `Ningún cliente coincide con “${query}”.` : 'Sin clientes registrados todavía.' })] })), all.map((c) => {
                                        const isNew = newIds.includes(c.id);
                                        const punches = c.loyaltyProgress;
                                        const rewards = c.loyaltyRewardsEarned;
                                        return (_jsxs("div", { className: `cli-row ${isNew ? 'is-new' : ''}`, onClick: () => setEditing(c), style: { cursor: 'pointer' }, title: "Editar cliente", children: [_jsxs("div", { className: "cli-row__who", children: [_jsx("span", { className: "cli-avatar", style: { background: cliColor(c.name) }, children: cliInitials(c.name) }), _jsxs("div", { className: "cli-row__name", children: [_jsxs("span", { className: "nm", children: [c.name, isNew && _jsx("span", { className: "cli-newtag", children: "Nuevo" })] }), _jsxs("span", { className: "sb", children: [_jsx("span", { className: "font-mono", children: cliGroupPhone(c.phone) }), c.notes && _jsxs(_Fragment, { children: [_jsx("span", { className: "cli-row__sep", children: "\u00B7" }), c.notes] })] })] })] }), _jsxs("div", { className: "cli-row__prog", children: [_jsx("span", { className: "cli-dots", children: Array.from({ length: 10 }, (_, i) => {
                                                                const n = i + 1;
                                                                const cls = ['cli-dot', n <= punches ? 'done' : '', n === 5 ? 'm5' : '', n === 10 ? 'm10' : ''].filter(Boolean).join(' ');
                                                                return _jsx("span", { className: cls }, n);
                                                            }) }), _jsxs("span", { className: "cli-row__count", children: [punches, "/10", rewards > 0 && _jsxs(_Fragment, { children: [" \u00B7 ", rewards, "\u2B50"] })] })] }), _jsx("div", { className: "cli-row__state r", children: punches >= 9 ? (_jsx(Pill, { tone: "good", children: "Lavado gratis listo" })) : punches >= 5 ? (_jsx(Pill, { tone: "warn", children: "Mitad listo" })) : punches === 0 && rewards > 0 ? (_jsx(Pill, { tone: "good", children: "Premio canjeado" })) : (_jsx("span", { className: "cli-row__faltan", children: punches === 0 ? 'Sin lavados' : `Faltan ${5 - punches} p/ mitad` })) })] }, c.id));
                                    })] })] }), editing && (_jsx(Modal, { title: `Editar cliente · ${editing.name}`, onClose: () => setEditing(null), narrow: true, children: _jsxs("div", { className: "space-y-3 px-6 py-4", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Nombre" }), _jsx("input", { className: "tl-input", value: editForm.name, onChange: (e) => setEditForm((f) => ({ ...f, name: e.target.value })) })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Tel\u00E9fono \u00B7 10 d\u00EDgitos" }), _jsx("input", { className: "tl-input", inputMode: "numeric", value: editForm.phone, onChange: (e) => setEditForm((f) => ({ ...f, phone: e.target.value })), style: { fontFamily: 'var(--font-mono-display)', fontWeight: 700, letterSpacing: '0.04em' } })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Notas" }), _jsx("input", { className: "tl-input", value: editForm.notes, onChange: (e) => setEditForm((f) => ({ ...f, notes: e.target.value })) })] }), _jsxs("div", { className: "rounded-xl border border-border-soft bg-ink-50/40 p-3", children: [_jsx("p", { className: "mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Auto del cliente" }), _jsxs("div", { className: "grid grid-cols-2 gap-2", children: [_jsxs("select", { className: "tl-input", value: editForm.vehicleSizeId, onChange: (e) => setEditForm((f) => ({ ...f, vehicleSizeId: e.target.value ? Number(e.target.value) : '' })), children: [_jsx("option", { value: "", children: "Tama\u00F1o\u2026" }), activeSizes.map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsx("input", { className: "tl-input", placeholder: "Ej. Tsuru rojo", value: editForm.vehicleDescription, onChange: (e) => setEditForm((f) => ({ ...f, vehicleDescription: e.target.value })) })] })] }), _jsxs("div", { className: "rounded-xl border border-border-soft bg-white p-3", children: [_jsx("p", { className: "mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Paquetes prepagados" }), (packagesQ.data ?? []).filter((p) => p.status === 'ACTIVE').length === 0 ? (_jsx("p", { className: "text-[12px] text-ink-400", children: "Sin paquetes activos." })) : (_jsx("div", { className: "space-y-1.5", children: (packagesQ.data ?? []).filter((p) => p.status === 'ACTIVE').map((p) => (_jsxs("div", { className: "flex items-center justify-between gap-2 rounded-lg bg-emerald-50/60 px-2.5 py-1.5", children: [_jsxs("span", { className: "text-[12.5px] text-ink-700", children: [p.serviceTypeName, " \u00B7 ", p.vehicleSizeName] }), _jsxs("span", { className: "rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white", children: [p.remaining, "/", p.washesTotal, " restantes"] })] }, p.id))) })), _jsxs("div", { className: "mt-2.5 grid grid-cols-[1fr_1fr_64px_auto] gap-2", children: [_jsxs("select", { className: "tl-input", value: buyForm.serviceTypeId, onChange: (e) => setBuyForm((f) => ({ ...f, serviceTypeId: e.target.value ? Number(e.target.value) : '' })), children: [_jsx("option", { value: "", children: "Servicio\u2026" }), standardServices.map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsxs("select", { className: "tl-input", value: buyForm.vehicleSizeId, onChange: (e) => setBuyForm((f) => ({ ...f, vehicleSizeId: e.target.value ? Number(e.target.value) : '' })), children: [_jsx("option", { value: "", children: "Tama\u00F1o\u2026" }), activeSizes.map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsx("input", { className: "tl-input", type: "number", min: 1, value: buyForm.washesTotal, onChange: (e) => setBuyForm((f) => ({ ...f, washesTotal: Math.max(1, Number(e.target.value) || 1) })) }), _jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-primary", disabled: buyPackage.isPending || !buyForm.serviceTypeId || !buyForm.vehicleSizeId, onClick: () => buyPackage.mutate({
                                                        serviceTypeId: Number(buyForm.serviceTypeId),
                                                        vehicleSizeId: Number(buyForm.vehicleSizeId),
                                                        washesTotal: buyForm.washesTotal,
                                                    }), children: buyPackage.isPending ? '…' : 'Vender' })] }), buyPackage.error && _jsx("p", { className: "mt-1 text-[12px] text-rose-600", children: buyPackage.error.message })] }), updateCustomer.error && (_jsx("p", { className: "text-[12px] text-rose-600", children: updateCustomer.error.message })), deleteCustomer.error && (_jsx("p", { className: "text-[12px] text-rose-600", children: deleteCustomer.error.message })), _jsxs("div", { className: "flex items-center justify-between gap-2 border-t border-border-soft pt-3", children: [confirmDelete ? (_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-[12px] font-semibold text-rose-700", children: "\u00BFEliminar este cliente?" }), _jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-danger", onClick: () => deleteCustomer.mutate(), disabled: deleteCustomer.isPending, children: deleteCustomer.isPending ? 'Eliminando…' : 'Sí, eliminar' }), _jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-ghost", onClick: () => setConfirmDelete(false), children: "Cancelar" })] })) : (_jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-ghost", style: { color: 'var(--bad-600)' }, onClick: () => setConfirmDelete(true), children: "Eliminar cliente" })), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx("button", { type: "button", className: "tl-btn tl-btn-ghost", onClick: () => setEditing(null), children: "Cancelar" }), _jsxs("button", { type: "button", className: "tl-btn tl-btn-primary", disabled: updateCustomer.isPending || editForm.name.trim().length === 0, onClick: () => updateCustomer.mutate({
                                                        name: editForm.name.trim(),
                                                        phone: editForm.phone.replace(/\D/g, '').slice(0, 10) || undefined,
                                                        notes: editForm.notes.trim() || undefined,
                                                        vehicleSizeId: editForm.vehicleSizeId ? Number(editForm.vehicleSizeId) : null,
                                                        vehicleDescription: editForm.vehicleDescription.trim() || undefined,
                                                    }), children: [_jsx(ICheck, { size: 14 }), " ", updateCustomer.isPending ? 'Guardando…' : 'Guardar cambios'] })] })] })] }) })), _jsx("form", { className: "space-y-3", onSubmit: onSubmit, children: _jsxs("div", { className: "tl2-card t-ink", style: { position: 'sticky', top: 18 }, children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "Nuevo cliente" }), _jsx("p", { children: "Tel\u00E9fono y nombre \u2014 listo en segundos" })] }) }), _jsx("div", { className: "tl2-card__body", children: _jsxs("div", { style: { display: 'flex', flexDirection: 'column', gap: 14 }, children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Tel\u00E9fono \u00B7 10 d\u00EDgitos" }), _jsx("input", { ref: phoneRef, className: "tl-input", inputMode: "numeric", placeholder: "899 123 4567", value: form.phone, onChange: (e) => setForm((f) => ({ ...f, phone: e.target.value })), style: { fontFamily: 'var(--font-mono-display)', fontWeight: 700, letterSpacing: '0.04em', fontSize: 15 } }), _jsx("span", { className: "mt-1 block text-[10.5px] text-ink-400", children: "Es la identidad del cliente en lealtad" })] }), dup && (_jsxs("div", { className: "cli-dup", children: [_jsx(IAlert, { size: 15 }), _jsxs("span", { children: ["Ya existe ", _jsx("b", { children: dup.name }), " con este n\u00FAmero."] })] })), !dup && !phoneValid && (_jsxs("div", { className: "cli-dup", children: [_jsx(IAlert, { size: 15 }), _jsxs("span", { children: ["El tel\u00E9fono necesita 10 d\u00EDgitos (llevas ", digits.length, ")."] })] })), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: "Nombre del cliente" }), _jsx("input", { className: "tl-input", placeholder: "Ej. Juan P\u00E9rez", value: form.name, onChange: (e) => setForm((f) => ({ ...f, name: e.target.value })) })] }), _jsxs("label", { className: "block", children: [_jsxs("span", { className: "mb-1 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-500", children: ["Notas ", _jsx("span", { className: "text-ink-400 font-normal normal-case tracking-normal", children: "\u00B7 Opcional" })] }), _jsx("input", { className: "tl-input", placeholder: "Ej. Jetta gris \u00B7 ABC-12-34", value: form.notes, onChange: (e) => setForm((f) => ({ ...f, notes: e.target.value })) })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsxs("button", { type: "submit", className: "tl-btn tl-btn-primary", disabled: !canSave || createCustomer.isPending, children: [_jsx(ICheck, { size: 15 }), " ", createCustomer.isPending ? 'Guardando…' : 'Guardar cliente'] }), (form.phone || form.name || form.notes) && (_jsx("button", { type: "button", className: "tl-btn tl-btn-ghost", onClick: () => setForm({ name: '', phone: '', notes: '' }), children: "Limpiar" }))] }), createCustomer.error && (_jsx("p", { className: "text-[12px] text-rose-600", children: createCustomer.error.message })), saved && (_jsxs("div", { className: "cli-saved", children: [_jsx("span", { className: "cli-saved__ico", children: _jsx(ICheck, { size: 15 }) }), _jsxs("span", { children: [_jsx("b", { children: saved }), " guardado. Tarjeta de lealtad iniciada en 0 de 10."] })] })), _jsxs("div", { className: "cli-foot", children: [_jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "Tab" }), " Siguiente campo"] }), _jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "\u21B5" }), " Guardar"] })] })] }) })] }) })] })] }));
}
// ── Lealtad (loyalty / punch-card overview) ────────────────────────
// ── Lealtad: 10-slot punch card matching the kit's lz-punch design.
function LzPunchCard({ punches }) {
    const tier = punches >= 10 ? 'free' : punches >= 5 ? 'half' : 'none';
    return (_jsxs("div", { className: "lz-punch", children: [_jsxs("div", { className: "lz-punch__top", children: [_jsx("span", { className: "lz-punch__title", children: "Tarjeta de lavados" }), _jsxs("span", { className: "lz-punch__count", children: [_jsx("b", { children: punches }), " de 10"] })] }), _jsx("div", { className: "lz-slots", children: Array.from({ length: 10 }, (_, i) => {
                    const n = i + 1;
                    const done = n <= punches;
                    const isHalf = n === 5;
                    const isFree = n === 10;
                    const isNext = !done && n === punches + 1;
                    const readyHalf = isHalf && tier === 'half';
                    const readyFree = isFree && tier === 'free';
                    const cls = ['lz-slot',
                        done ? 'done' : '',
                        isHalf ? 'm-half' : '', isFree ? 'm-free' : '',
                        isNext ? 'next' : '',
                        readyHalf || readyFree ? 'ready' : '',
                    ].filter(Boolean).join(' ');
                    return (_jsxs("div", { className: cls, children: [done ? _jsx(ICheck, { size: 16, stroke: 2.6 }) : n, isHalf && _jsx("span", { className: "lz-slot__tag half", children: "\u00BD precio" }), isFree && _jsx("span", { className: "lz-slot__tag free", children: "Gratis" })] }, n));
                }) })] }));
}
function LzRewardCallout({ punches }) {
    if (punches >= 10) {
        return (_jsxs("div", { className: "lz-callout free", children: [_jsx("div", { className: "lz-callout__ico", children: _jsx(ICheck, { size: 22, stroke: 2.6 }) }), _jsxs("div", { className: "lz-callout__body", children: [_jsx("div", { className: "lz-callout__title", children: "Lavado gratis disponible" }), _jsx("div", { className: "lz-callout__sub", children: "Complet\u00F3 10 lavados \u2014 el siguiente va por la casa." })] })] }));
    }
    if (punches >= 5) {
        return (_jsxs("div", { className: "lz-callout half", children: [_jsx("div", { className: "lz-callout__ico", children: _jsx(ICheck, { size: 20, stroke: 2.4 }) }), _jsxs("div", { className: "lz-callout__body", children: [_jsx("div", { className: "lz-callout__title", children: "Medio precio disponible" }), _jsx("div", { className: "lz-callout__sub", children: "Lleg\u00F3 a 5 lavados \u2014 este lavado va a mitad de precio." })] })] }));
    }
    const faltanHalf = 5 - punches;
    return (_jsxs("div", { className: "lz-callout none", children: [_jsx("div", { className: "lz-callout__ico", children: _jsx(ICar, { size: 22 }) }), _jsxs("div", { className: "lz-callout__body", children: [_jsx("div", { className: "lz-callout__title", children: punches === 0 ? 'Tarjeta nueva' : `Te faltan ${faltanHalf} ${faltanHalf === 1 ? 'lavado' : 'lavados'} para medio precio` }), _jsx("div", { className: "lz-callout__sub", children: "A los 5 lavados: mitad de precio. A los 10: gratis." })] })] }));
}
function LealtadScreen() {
    const navigate = useNavigate();
    const [query, setQuery] = useState('');
    const [activeIdx, setActiveIdx] = useState(0);
    const [selected, setSelected] = useState(null);
    const inputRef = useRef(null);
    useEffect(() => { inputRef.current?.focus(); }, []);
    useEffect(() => { setActiveIdx(0); }, [query]);
    const customersQ = useQuery({
        queryKey: ['customers'],
        queryFn: () => api('/api/v1/customers'),
    });
    const all = customersQ.data ?? [];
    // Lookup: match by name or by phone digits (mirrors the kit's last-4 idea).
    const qDigits = query.replace(/\D/g, '');
    const qNorm = query.trim().toLowerCase();
    const results = !query.trim() ? [] : all
        .filter((c) => {
        const phoneDigits = (c.phone ?? '').replace(/\D/g, '');
        if (qDigits.length >= 2 && phoneDigits.endsWith(qDigits))
            return true;
        return c.name.toLowerCase().includes(qNorm);
    })
        .slice(0, 8);
    const clientesActivos = all.length;
    const conPremioListo = all.filter((c) => c.loyaltyProgress >= 5).length;
    const premiosCanjeados = all.reduce((sum, c) => sum + (c.loyaltyRewardsEarned ?? 0), 0);
    const conversionPct = clientesActivos > 0
        ? Math.round((all.filter((c) => c.loyaltyRewardsEarned > 0).length / clientesActivos) * 100)
        : 0;
    const proximosAlPremio = [...all]
        .filter((c) => c.loyaltyProgress >= 5)
        .sort((a, b) => b.loyaltyProgress - a.loyaltyProgress);
    const onLookupKey = (event) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIdx((i) => Math.min(i + 1, results.length - 1));
        }
        else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIdx((i) => Math.max(i - 1, 0));
        }
        else if (event.key === 'Enter') {
            event.preventDefault();
            if (results.length) {
                setSelected(results[activeIdx]);
                setQuery('');
            }
        }
        else if (event.key === 'Escape') {
            setSelected(null);
            setQuery('');
            inputRef.current?.focus();
        }
    };
    const punches = selected?.loyaltyProgress ?? 0;
    return (_jsxs("section", { className: "space-y-5", children: [_jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), "GESTI\u00D3N \u00B7 LEALTAD"] }), _jsx("h1", { className: "tl2-page-header__title", children: "Lealtad" }), _jsx("p", { className: "tl2-page-header__subtitle", children: "Tarjeta de lealtad de 10 lavados \u2014 al 5\u00B0 toca medio precio, al 10\u00B0 el lavado va por la casa." })] }), _jsx("div", { className: "tl2-page-header__right", children: _jsxs("button", { type: "button", className: "cli-headcta", onClick: () => navigate('/clientes'), children: [_jsx(IClients, { size: 15 }), " Ver clientes"] }) })] }), _jsxs("div", { className: "lz-grid", children: [_jsx("div", { className: "tl2-card t-purple", children: _jsxs("div", { className: "tl2-card__body", children: [!selected && (_jsxs("div", { children: [_jsxs("div", { className: "lz-seclabel", children: [_jsx("span", { className: "n", children: "1" }), "Buscar cliente"] }), _jsx("div", { className: "lz-lookup", children: _jsxs("div", { className: "lz-lookup__wrap", children: [_jsx("span", { className: "lz-lookup__ico", children: _jsx(ISearch, { size: 20 }) }), _jsx("input", { ref: inputRef, className: "lz-lookup__input", placeholder: "nombre o \u00FAltimos 4", value: query, onChange: (event) => setQuery(event.target.value), onKeyDown: onLookupKey, "aria-label": "Buscar cliente" }), _jsxs("span", { className: "lz-lookup__kbd", children: [_jsx("span", { className: "lz-key", children: "\u21B5" }), " abrir"] })] }) }), query.trim() && results.length > 0 && (_jsx("div", { className: "lz-results", children: results.map((c, idx) => (_jsxs("button", { type: "button", className: `lz-result ${idx === activeIdx ? 'active' : ''}`, onClick: () => { setSelected(c); setQuery(''); }, onMouseEnter: () => setActiveIdx(idx), children: [_jsx("span", { className: "lz-result__av", style: { background: cliColor(c.name) }, children: cliInitials(c.name) }), _jsxs("div", { className: "lz-result__body", children: [_jsx("div", { className: "lz-result__name", children: c.name }), _jsx("div", { className: "lz-result__sub", children: cliGroupPhone(c.phone) })] }), _jsxs("span", { className: "lz-result__meta", children: [c.loyaltyProgress, "/10"] })] }, c.id))) })), query.trim() && results.length === 0 && !customersQ.isLoading && (_jsxs("div", { className: "lz-empty", children: [_jsx("span", { className: "lz-empty__ico", children: _jsx(ISearch, { size: 22 }) }), _jsxs("h4", { children: ["Ning\u00FAn cliente coincide con \u201C", query, "\u201D."] }), _jsx("p", { children: "Registra el cliente desde la pantalla Clientes." }), _jsxs("button", { type: "button", className: "cli-headcta", onClick: () => navigate('/clientes'), children: [_jsx(IPlus, { size: 14 }), " Registrar nuevo"] })] })), !query.trim() && (_jsxs("div", { className: "lz-empty", children: [_jsx("span", { className: "lz-empty__ico", children: _jsx(IClients, { size: 22 }) }), _jsx("h4", { children: "Busca un cliente para ver su tarjeta de lealtad." }), _jsx("p", { children: "Escribe nombre completo o los \u00FAltimos 4 d\u00EDgitos del tel\u00E9fono." })] })), _jsxs("div", { className: "lz-foot", children: [_jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "\u2191" }), _jsx("span", { className: "lz-key", children: "\u2193" }), " Navegar"] }), _jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "\u21B5" }), " Abrir cliente"] }), _jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "Esc" }), " Limpiar"] })] })] })), selected && (_jsxs("div", { children: [_jsxs("div", { className: "lz-cust", children: [_jsx("span", { className: "lz-cust__av", style: { background: cliColor(selected.name) }, children: cliInitials(selected.name) }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "lz-cust__name", children: selected.name }), _jsxs("div", { className: "lz-cust__sub", children: [_jsx("span", { className: "font-mono", children: cliGroupPhone(selected.phone) }), selected.loyaltyRewardsEarned > 0 && _jsxs("span", { children: ["\u00B7 ", selected.loyaltyRewardsEarned, " premio", selected.loyaltyRewardsEarned === 1 ? '' : 's', " canjeado", selected.loyaltyRewardsEarned === 1 ? '' : 's'] })] })] }), _jsx("button", { type: "button", onClick: () => { setSelected(null); setQuery(''); inputRef.current?.focus(); }, className: "rounded-full bg-ink-50 px-3 py-1 text-[11.5px] font-bold uppercase tracking-wide text-ink-600 hover:bg-ink-100", children: "Cambiar" })] }), _jsxs("div", { className: "lz-seclabel", children: [_jsx("span", { className: "n", children: "2" }), "Progreso de la tarjeta"] }), _jsx(LzPunchCard, { punches: punches }), _jsx(LzRewardCallout, { punches: punches }), _jsxs("div", { className: "lz-actions", children: [_jsx("button", { type: "button", disabled: punches < 9, onClick: () => navigate('/tickets/nuevo'), className: "inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-500 px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-ink-100 disabled:text-ink-400", "data-testid": "lealtad-apply-free", children: "Aplicar gratis (10/10)" }), _jsx("button", { type: "button", disabled: punches < 5, onClick: () => navigate('/tickets/nuevo'), className: "inline-flex items-center justify-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-[12.5px] font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:bg-ink-100 disabled:text-ink-400", "data-testid": "lealtad-apply-half", children: "Aplicar mitad (50% off)" })] }), _jsxs("div", { className: "lz-foot", children: [_jsxs("span", { children: [_jsx("span", { className: "lz-key", children: "Esc" }), " Volver a buscar"] }), _jsx("span", { children: "Aplicar premio te lleva a Nuevo ticket \u2014 selecciona al cliente ah\u00ED para canjear." })] })] }))] }) }), _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsxs("div", { className: "tl2-kpi", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Clientes activos"] }), _jsx("div", { className: "tl2-kpi__value", children: clientesActivos }), _jsx("div", { className: "tl2-kpi__foot", children: _jsx("span", { children: "en directorio" }) })] }), _jsxs("div", { className: "tl2-kpi t-warn", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Premio listo"] }), _jsx("div", { className: "tl2-kpi__value", children: conPremioListo }), _jsx("div", { className: "tl2-kpi__foot", children: _jsx("span", { children: "\u2265 5 lavados" }) })] }), _jsxs("div", { className: "tl2-kpi t-good", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Premios canjeados"] }), _jsx("div", { className: "tl2-kpi__value", children: premiosCanjeados }), _jsx("div", { className: "tl2-kpi__foot", children: _jsx("span", { children: "hist\u00F3rico" }) })] }), _jsxs("div", { className: "tl2-kpi t-info", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Conversi\u00F3n"] }), _jsxs("div", { className: "tl2-kpi__value", children: [conversionPct, "%"] }), _jsx("div", { className: "tl2-kpi__foot", children: _jsx("span", { children: "al menos 1 premio" }) })] })] }), _jsxs("div", { className: "tl2-card t-purple", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "Pr\u00F3ximos al premio" }), _jsxs("p", { children: [proximosAlPremio.length, " cliente", proximosAlPremio.length === 1 ? '' : 's'] })] }) }), _jsxs("div", { className: "tl2-card__body flush", children: [customersQ.isLoading && _jsx("div", { className: "cli-noresults", children: _jsx("p", { children: "Cargando\u2026" }) }), !customersQ.isLoading && proximosAlPremio.length === 0 && (_jsx("div", { className: "cli-noresults", children: _jsx("p", { children: "Nadie ha llegado a 5 lavados todav\u00EDa." }) })), proximosAlPremio.slice(0, 8).map((c) => (_jsxs("button", { type: "button", onClick: () => setSelected(c), className: "cli-row w-full text-left", style: { background: 'transparent', cursor: 'pointer' }, children: [_jsxs("div", { className: "cli-row__who", children: [_jsx("span", { className: "cli-avatar", style: { background: cliColor(c.name) }, children: cliInitials(c.name) }), _jsxs("div", { className: "cli-row__name", children: [_jsx("span", { className: "nm", children: c.name }), _jsx("span", { className: "sb", children: _jsx("span", { className: "font-mono", children: cliGroupPhone(c.phone) }) })] })] }), _jsx("div", { className: "cli-row__prog", children: _jsxs("span", { className: "cli-row__count", children: [c.loyaltyProgress, "/10"] }) }), _jsx("div", { className: "cli-row__state r", children: c.loyaltyProgress >= 9 ? _jsx(Pill, { tone: "good", children: "Gratis" }) : _jsx(Pill, { tone: "warn", children: "Mitad" }) })] }, c.id)))] })] })] })] })] }));
}
// Dashboard hero big metric — kit v3's HeroBigMetric. Lives inside BrandHero.
function DashHeroMetric({ icon, label, value, badges = [], spark, sparkColor = '#86efac', valueColor = '#fff', sepLeft, testId, }) {
    return (_jsxs("div", { "data-testid": testId, style: {
            borderLeft: sepLeft ? '1px solid rgba(255,255,255,0.08)' : 'none',
            paddingLeft: sepLeft ? 28 : 0,
            position: 'relative',
        }, children: [_jsxs("div", { style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 10.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.14em',
                    color: 'rgba(255,255,255,0.50)',
                }, children: [icon, label] }), _jsx("div", { className: "tl2-mono-display", style: {
                    marginTop: 10,
                    fontFamily: 'var(--font-display)',
                    fontSize: 46,
                    fontWeight: 800,
                    letterSpacing: '-0.04em',
                    color: valueColor,
                    lineHeight: 1,
                }, children: value }), _jsx("div", { style: { marginTop: 10, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }, children: badges.map(([txt, tone]) => (_jsx("span", { style: {
                        background: tone === 'good' ? 'rgba(34,197,94,0.18)'
                            : tone === 'warn' ? 'rgba(245,158,11,0.18)'
                                : tone === 'info' ? 'rgba(139,92,246,0.18)'
                                    : 'rgba(255,255,255,0.12)',
                        color: tone === 'good' ? '#86efac'
                            : tone === 'warn' ? '#fcd34d'
                                : tone === 'info' ? '#c4b5fd'
                                    : '#fff',
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: 10.5,
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                    }, children: txt }, txt))) }), spark && spark.length >= 2 && (_jsx("div", { style: { marginTop: 14, color: sparkColor }, children: _jsx(SparklineV2, { data: spark, width: 160, height: 32, color: sparkColor }) }))] }));
}
function Dashboard() {
    const [date, setDate] = useState(today);
    const navigate = useNavigate();
    const summary = useQuery({
        queryKey: ['daily-summary', date],
        queryFn: () => api(`/api/v1/reports/daily-summary?date=${date}`),
    });
    const yesterdayDateObj = new Date(date + 'T00:00:00');
    yesterdayDateObj.setDate(yesterdayDateObj.getDate() - 1);
    const yesterday = yesterdayDateObj.toISOString().slice(0, 10);
    const yestSummary = useQuery({
        queryKey: ['daily-summary', yesterday],
        queryFn: () => api(`/api/v1/reports/daily-summary?date=${yesterday}`),
    });
    const { auth, hasRole } = useAuth();
    const isOwner = hasRole('DUENO');
    // Month-to-date totals are GERENTE+ only — the cashier sees day-to-day numbers only.
    const canSeeMonthTotals = hasRole('GERENTE');
    const monthStart = today.slice(0, 7) + '-01';
    const monthHist = useQuery({
        queryKey: ['historical-month', monthStart],
        queryFn: () => api(`/api/v1/reports/historical?from=${monthStart}&to=${today}`),
        enabled: canSeeMonthTotals,
    });
    // 7-day window for the BrandHero sparklines.
    const sparkFrom = (() => {
        const d = new Date(date + 'T00:00:00');
        d.setDate(d.getDate() - 6);
        return d.toISOString().slice(0, 10);
    })();
    const sparkHist = useQuery({
        queryKey: ['historical-7d', sparkFrom, date],
        queryFn: () => api(`/api/v1/reports/historical?from=${sparkFrom}&to=${date}`),
        enabled: canSeeMonthTotals,
    });
    const sparkCarros = (sparkHist.data?.days ?? []).map((d) => Number(d.totalCars ?? 0));
    const sparkIngresos = (sparkHist.data?.days ?? []).map((d) => Number(d.revenueMxn ?? 0));
    const sparkResult = (sparkHist.data?.days ?? []).map((d) => Number(d.resultadoMxn ?? 0));
    const data = summary.data;
    const yest = yestSummary.data;
    const phaseData = usePhaseData();
    const openShifts = (phaseData.shifts.data ?? []).filter((s) => s.status === 'OPEN');
    const flagged = useQuery({
        queryKey: ['audit-events', 'flagged'],
        queryFn: () => api('/api/v1/audit-events/flagged'),
        enabled: isOwner,
    });
    const pendingFlagged = flagged.data ?? [];
    const isLoading = summary.isLoading;
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
    const firstName = auth?.user.fullName.split(' ')[0] ?? '';
    const dateObj = new Date(date + 'T00:00:00');
    const weekday = dateObj.toLocaleDateString('es-MX', { weekday: 'long' });
    const dayMonth = dateObj.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const dateLong = `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${dayMonth}`;
    const monthDate = new Date();
    const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
    // Operating-profit derived values (kit's "utilidad operativa" model).
    // Nómina is computed weekly, not daily — so we render it as "Pendiente"
    // in the cost panel and leave it out of the utilidad math entirely (rather
    // than pretending it's $0 and inflating today's apparent profit).
    const ingresos = (data?.ticketRevenue ?? 0) + (data?.prepaidSalesRevenue ?? 0) + (data?.inventorySalesRevenue ?? 0);
    const gastos = data?.expensesTotal ?? 0;
    const utilidad = ingresos - gastos;
    const margin = ingresos > 0 ? Math.round((utilidad / ingresos) * 100) : 0;
    const carros = data?.carsWashed ?? 0;
    const sources = [
        { key: 'tickets', name: 'Lavados (tickets)', sub: `${carros} carros`, amount: data?.ticketRevenue ?? 0, color: '#7c3aed' },
        { key: 'paquetes', name: 'Paquetes prepago', sub: 'paquetes vendidos hoy', amount: data?.prepaidSalesRevenue ?? 0, color: '#0891b2' },
        { key: 'misc', name: 'Miscelánea', sub: 'aromas, tapetes', amount: data?.inventorySalesRevenue ?? 0, color: '#d97706' },
    ];
    const maxSrc = Math.max(...sources.map((source) => source.amount), 1);
    const costs = [
        { key: 'nomina', name: 'Nómina del día', sub: 'se calcula al cerrar la semana', amount: 0, color: '#f59e0b', pending: true },
        { key: 'gastos', name: 'Gastos operativos', sub: 'material + agua + CFE', amount: gastos, color: '#ef4444' },
    ];
    const maxCost = Math.max(...costs.map((cost) => cost.amount), 1);
    return (_jsxs("section", { className: "db-wrap", children: [_jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), dateLong, " \u00B7 TURBO LAVADO"] }), _jsxs("h1", { className: "tl2-page-header__title", children: [greeting, firstName ? `, ${firstName}` : '', "."] }), _jsx("p", { className: "tl2-page-header__subtitle", children: "Todo lo del d\u00EDa entra aqu\u00ED \u2014 ingresos, costos y utilidad operativa." })] }), _jsx("div", { className: "tl2-page-header__right", children: _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-400", children: "Ver fecha" }), _jsx("input", { type: "date", value: date, onChange: (event) => setDate(event.target.value), className: "tl-input", style: { width: 180 } })] }) })] }), isOwner && pendingFlagged.length > 0 && (_jsx(NavLink, { to: "/auditoria", className: "block no-underline", children: _jsx(Banner, { tone: "warn", title: `${pendingFlagged.length} cambio${pendingFlagged.length === 1 ? '' : 's'} irregular${pendingFlagged.length === 1 ? '' : 'es'} por revisar`, text: "Cambios grandes de nomina o de pago del personal. Toca para revisar.", cta: _jsx("span", { className: "tl-btn tl-btn-sm tl-btn-secondary", style: { pointerEvents: 'none' }, children: "Revisar" }) }) })), _jsx(DayStatusCard, {}), summary.error && _jsx(ErrorMessage, { message: summary.error.message }), _jsxs(BrandHero, { watermark: "TURBO", corner: _jsxs(_Fragment, { children: ["TURBO LAVADO", _jsx("span", { className: "sep", children: "\u00B7" }), "RESUMEN"] }), children: [_jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 28, marginTop: 22 }, children: [_jsx(DashHeroMetric, { testId: "metric-carros-lavados", icon: _jsx(ICar, { size: 14 }), label: "Carros lavados", value: _jsx("span", { "data-testid": "metric-carros-lavados-value", children: isLoading ? _jsx("span", { className: "tl-metric-skeleton narrow" }) : carros }), badges: [
                                    ...(data?.courtesyCount ? [[`${data.courtesyCount} cortesía${data.courtesyCount === 1 ? '' : 's'}`, 'warn']] : []),
                                    ...(openShifts.length > 0 ? [[`${openShifts.length} turno${openShifts.length === 1 ? '' : 's'} activo${openShifts.length === 1 ? '' : 's'}`, 'good']] : []),
                                ], spark: sparkCarros }), _jsx(DashHeroMetric, { testId: "metric-ingresos-autos", icon: _jsx(IMoney, { size: 14 }), label: "Ingresos", value: _jsx("span", { "data-testid": "metric-ingresos-autos-value", children: isLoading ? _jsx("span", { className: "tl-metric-skeleton wide" }) : money(ingresos, 'MXN') }), badges: yest ? [[`vs ayer ${money(yest.ticketRevenue + yest.prepaidSalesRevenue + yest.inventorySalesRevenue, 'MXN')}`, 'ghost']] : [], spark: sparkIngresos, sepLeft: true }), _jsx(DashHeroMetric, { icon: _jsx(IReports, { size: 14 }), label: "Resultado", value: isLoading ? _jsx("span", { className: "tl-metric-skeleton wide" }) : money(utilidad, 'MXN'), valueColor: utilidad >= 0 ? '#86efac' : '#fda4af', badges: [[`${margin}% margen`, margin >= 0 ? 'good' : 'warn']], spark: sparkResult, sparkColor: utilidad >= 0 ? '#86efac' : '#fca5a5', sepLeft: true })] }), _jsxs("div", { style: { marginTop: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }, children: [_jsxs("div", { style: { display: 'flex', gap: 8 }, children: [_jsxs("button", { type: "button", onClick: () => navigate('/tickets/nuevo'), className: "tl2-press tl2-focus", style: { background: '#fff', color: '#0f172a', height: 40, padding: '0 18px', borderRadius: 10, fontWeight: 700, fontSize: 13.5, border: 0, fontFamily: 'var(--font-display)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }, disabled: openShifts.length === 0, children: [_jsx(IPlus, { size: 14, stroke: 2.4 }), " Nuevo ticket"] }), _jsx("button", { type: "button", onClick: () => navigate('/corte'), className: "tl2-press tl2-focus", style: { background: 'rgba(255,255,255,0.08)', color: '#fff', height: 40, padding: '0 18px', borderRadius: 10, fontWeight: 700, fontSize: 13.5, border: '1px solid rgba(255,255,255,0.12)', fontFamily: 'var(--font-display)', cursor: 'pointer' }, children: "Hacer corte" })] }), _jsxs("div", { style: { fontSize: 11.5, color: 'rgba(255,255,255,0.45)', display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsx("span", { style: { width: 6, height: 6, borderRadius: 999, background: 'var(--brand-green-bright)', boxShadow: '0 0 6px rgba(34,197,94,0.7)' } }), openShifts.length > 0
                                        ? `${openShifts.length} turno${openShifts.length === 1 ? '' : 's'} activo${openShifts.length === 1 ? '' : 's'}`
                                        : 'Sin turno abierto'] })] })] }), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12 }, children: [_jsx(KpiV2, { label: "Efectivo", value: money(data?.cashRevenue ?? 0, 'MXN'), tone: "good", sub: "ingreso en caja" }), _jsx(KpiV2, { label: "Dep\u00F3sito", value: money((data?.transferRevenue ?? 0) + (data?.cardRevenue ?? 0), 'MXN'), tone: "warn", sub: "transferencia + tarjeta" }), _jsx(KpiV2, { label: "Miscel\u00E1nea", value: money(data?.inventorySalesRevenue ?? 0, 'MXN'), sub: "aromas + tapetes" }), _jsx(KpiV2, { label: "Gastos", value: money(data?.expensesTotal ?? 0, 'MXN'), tone: "bad", sub: "material + agua + CFE" }), _jsx(KpiV2, { label: "Sobrante / faltante", value: data?.cashVariance == null
                            ? 'Pendiente'
                            : Number(data.cashVariance) === 0
                                ? 'Cuadrada'
                                : `${Number(data.cashVariance) > 0 ? '+' : ''}${money(Number(data.cashVariance), 'MXN')}`, tone: data?.cashVariance == null ? undefined : Number(data.cashVariance) === 0 ? 'good' : Number(data.cashVariance) < 0 ? 'bad' : 'good', sub: data?.cashVariance == null ? 'por confirmar en corte' : 'vs efectivo esperado' })] }), _jsxs("div", { className: "db-cols", children: [_jsxs("div", { className: "tl2-card t-purple", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "De d\u00F3nde entr\u00F3 el dinero" }), _jsx("p", { children: "Todas las fuentes de ingreso del d\u00EDa" })] }) }), _jsxs("div", { className: "tl2-card__body flush", children: [_jsx("div", { className: "db-bars", children: sources.map((source) => (_jsxs("div", { className: "db-bar", children: [_jsxs("div", { className: "db-bar__lbl", children: [_jsx("span", { className: "db-bar__dot", style: { background: source.color } }), _jsxs("div", { children: [_jsx("div", { className: "db-bar__name", children: source.name }), _jsx("div", { className: "db-bar__sub", children: source.sub })] })] }), _jsx("div", { className: "db-bar__track", children: _jsx("div", { className: "db-bar__fill", style: { width: `${(source.amount / maxSrc) * 100}%`, background: source.color } }) }), _jsxs("div", { className: "db-bar__amt", children: [money(source.amount, 'MXN'), _jsxs("span", { className: "pct", children: [ingresos > 0 ? Math.round((source.amount / ingresos) * 100) : 0, "%"] })] })] }, source.key))) }), _jsxs("div", { className: "db-cardfoot", children: [_jsxs("span", { className: "db-cardfoot__tot", children: ["Ingresos totales ", _jsx("b", { children: money(ingresos, 'MXN') })] }), _jsx(Pill, { tone: "good", children: "+ entra a utilidad" })] })] })] }), _jsxs("div", { className: "tl2-card t-amber", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "A d\u00F3nde se fue" }), _jsx("p", { children: "Costos que bajan la utilidad" })] }) }), _jsxs("div", { className: "tl2-card__body flush", children: [_jsx("div", { className: "db-bars", children: costs.map((cost) => (_jsxs("div", { className: "db-bar", children: [_jsxs("div", { className: "db-bar__lbl", children: [_jsx("span", { className: "db-bar__dot", style: { background: cost.color } }), _jsxs("div", { children: [_jsx("div", { className: "db-bar__name", children: cost.name }), _jsx("div", { className: "db-bar__sub", children: cost.sub })] })] }), _jsx("div", { className: "db-bar__track", children: _jsx("div", { className: "db-bar__fill", style: { width: `${(cost.amount / maxCost) * 100}%`, background: cost.color } }) }), _jsxs("div", { className: "db-bar__amt", children: [cost.pending ? _jsx("span", { style: { color: 'var(--ink-400)', fontWeight: 600 }, children: "Pendiente" }) : money(cost.amount, 'MXN'), !cost.pending && (_jsxs("span", { className: "pct", children: [ingresos > 0 ? Math.round((cost.amount / ingresos) * 100) : 0, "%"] }))] })] }, cost.key))) }), _jsxs("div", { className: "db-cardfoot", children: [_jsxs("span", { className: "db-cardfoot__tot", children: ["Costos totales ", _jsx("b", { children: money(gastos, 'MXN') })] }), _jsx(Pill, { tone: "bad", children: "\u2212 baja utilidad" })] })] })] })] }), canSeeMonthTotals && monthHist.data && (_jsxs("div", { className: "relative overflow-hidden rounded-2xl border border-border-soft bg-gradient-to-r from-ink-50 via-white to-violet-50/40 px-5 py-4", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-4", children: [_jsxs("div", { className: "flex items-center gap-4", children: [_jsx("div", { className: "flex h-11 w-11 items-center justify-center rounded-xl bg-ink-900 text-white font-display text-[13px] font-bold tracking-tight", children: dateObj.toLocaleDateString('es-MX', { month: 'short' }).slice(0, 3).toUpperCase() }), _jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-400", children: "Acumulado del mes" }), _jsxs("p", { className: "mt-0.5 text-[14px] font-semibold text-ink-900", children: [monthHist.data.totalCars, " carros", _jsx("span", { className: "mx-1.5 text-ink-300", children: "\u00B7" }), money(Number(monthHist.data.totalRevenue), 'MXN'), " ingresos"] }), _jsxs("p", { className: "mt-1 text-[11px] text-ink-400", children: ["D\u00EDa ", monthDate.getDate(), " de ", daysInMonth] })] })] }), _jsxs("div", { className: `flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-bold ${monthHist.data.totalResultado >= 0
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-rose-50 text-rose-700'}`, children: [_jsx("span", { className: `h-2 w-2 rounded-full ${monthHist.data.totalResultado >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}` }), money(Number(monthHist.data.totalResultado), 'MXN'), _jsx("span", { className: "text-[11px] font-semibold uppercase tracking-wide opacity-70", children: "resultado" })] })] }), _jsx("div", { className: "mt-3 h-1 w-full overflow-hidden rounded-full bg-ink-100", children: _jsx("div", { className: "h-full rounded-full bg-gradient-to-r from-violet-400 to-emerald-400", style: { width: `${Math.min(100, Math.round((monthDate.getDate() / daysInMonth) * 100))}%` } }) })] })), _jsxs("div", { className: "tl2-card t-purple", "data-testid": "panel-tickets-recientes", children: [_jsxs("div", { className: "tl2-card__head", children: [_jsxs("div", { children: [_jsx("h3", { children: "Movimientos de hoy" }), _jsxs("p", { children: [(data?.recentTickets ?? []).length, " registros"] })] }), _jsx(NavLink, { to: "/tickets", className: "text-[12px] font-semibold text-violet-600 no-underline hover:text-violet-700", children: "Ver todos \u2192" })] }), _jsx("div", { className: "tl2-card__body flush", children: _jsxs("div", { className: "db-feed", children: [(data?.recentTickets ?? []).map((ticket) => {
                                    const occurred = ticket.occurredAt ?? ticket.createdAt;
                                    const timeStr = new Date(occurred).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
                                    const lavadorNames = ticket.assignments.map((a) => a.employeeName);
                                    const firstLavador = lavadorNames[0]?.split(' ')[0];
                                    return (_jsxs("div", { className: "db-mv", children: [_jsx("span", { className: "db-mv__time", children: timeStr }), _jsxs("div", { className: "db-mv__mid", children: [_jsx("span", { className: "db-mv__icon", style: { background: 'var(--ink-100)', color: 'var(--ink-600)' }, children: _jsx(ITickets, { size: 16 }) }), _jsxs("div", { className: "db-mv__txt", children: [_jsxs("div", { className: "db-mv__title", children: [ticket.serviceTypeName, " \u00B7 ", ticket.vehicleSizeName, _jsx("span", { className: "db-tag tk", children: "Lavado" })] }), _jsxs("div", { className: "db-mv__sub", children: [ticket.vehicleDescription || '—', firstLavador && ` · ${firstLavador}${lavadorNames.length > 1 ? ` +${lavadorNames.length - 1}` : ''}`] })] })] }), _jsx("span", { className: "db-mv__amt", children: ticket.courtesy ? _jsx("span", { className: "italic text-amber-600", children: "GRATIS" }) : `+${money(Number(ticket.priceAmount), 'MXN')}` })] }, ticket.id));
                                }), !summary.isLoading && (data?.recentTickets.length ?? 0) === 0 && (_jsx("div", { className: "py-10 text-center text-[13px] text-ink-400", children: "Sin movimientos para esta fecha. Crea tickets desde Nuevo ticket." }))] }) })] })] }));
}
function EndOfDayScreen() {
    const navigate = useNavigate();
    const data = usePhaseData();
    const [salidasReviewed, setSalidasReviewed] = useState(false);
    const summary = useQuery({
        queryKey: ['daily-summary', today],
        queryFn: () => api(`/api/v1/reports/daily-summary?date=${today}`),
    });
    const shifts = data.shifts.data ?? [];
    const openShifts = shifts.filter((shift) => shift.status === 'OPEN');
    const closedShifts = shifts.filter((shift) => shift.status === 'CLOSED');
    const daily = summary.data;
    const result = daily ? Number(daily.result) : null;
    const cashVar = daily?.cashVariance == null ? null : Number(daily.cashVariance);
    // Per-shift carros + efectivo from the day's recent tickets — kit Turnos cards
    // need both, computed locally rather than via a separate per-shift endpoint.
    const tickets = daily?.recentTickets ?? [];
    const ticketsByShift = new Map();
    for (const t of tickets) {
        const arr = ticketsByShift.get(t.shiftId) ?? [];
        arr.push(t);
        ticketsByShift.set(t.shiftId, arr);
    }
    const shiftStats = (shiftId) => {
        const ts = ticketsByShift.get(shiftId) ?? [];
        return {
            cars: ts.filter((t) => t.status !== 'VOIDED').length,
            cash: ts.filter((t) => t.status !== 'VOIDED' && t.paymentMethod === 'CASH').reduce((s, t) => s + Number(t.priceAmount), 0),
        };
    };
    // Lista de cierre — kit's 4-item checklist, wired to real shift + ticket
    // + expense data. Each row maps to a destination + status.
    const matMorning = shifts.find((s) => s.shiftType === 'MATUTINO');
    const matEvening = shifts.find((s) => s.shiftType === 'VESPERTINO');
    const ticketsSinLavador = tickets.filter((t) => t.status !== 'VOIDED' && t.assignments.length === 0);
    const totalSalidas = (daily?.expensesTotal ?? 0) + (daily?.withdrawalsTotal ?? 0) + (daily?.advancesTotal ?? 0);
    const salidasCount = (daily ? (daily.expensesTotal > 0 ? 1 : 0) : 0)
        + (daily ? (daily.withdrawalsTotal > 0 ? 1 : 0) : 0)
        + (daily ? (daily.advancesTotal > 0 ? 1 : 0) : 0);
    const checklist = [
        {
            id: 'matutino',
            title: 'Corte del turno matutino',
            sub: matMorning
                ? matMorning.status === 'CLOSED'
                    ? 'Cerrado · sin pendientes'
                    : 'Pendiente · cuenta el efectivo antes de cerrar'
                : 'Sin turno matutino abierto hoy',
            icon: _jsx(ICut, { size: 16 }),
            ok: Boolean(matMorning && matMorning.status === 'CLOSED'),
            pending: Boolean(matMorning && matMorning.status === 'OPEN'),
            urgent: Boolean(matMorning && matMorning.status === 'OPEN'),
            actionLabel: matMorning && matMorning.status === 'OPEN' ? 'Hacer corte' : 'Ver corte',
            onAction: () => navigate('/corte'),
        },
        {
            id: 'vespertino',
            title: 'Corte del turno vespertino',
            sub: matEvening
                ? matEvening.status === 'CLOSED'
                    ? 'Cerrado · sin pendientes'
                    : 'Pendiente · cuenta el efectivo antes de cerrar'
                : 'Sin turno vespertino abierto hoy',
            icon: _jsx(ICut, { size: 16 }),
            ok: Boolean(matEvening && matEvening.status === 'CLOSED'),
            pending: Boolean(matEvening && matEvening.status === 'OPEN'),
            urgent: Boolean(matEvening && matEvening.status === 'OPEN'),
            actionLabel: matEvening && matEvening.status === 'OPEN' ? 'Hacer corte' : 'Ver corte',
            onAction: () => navigate('/corte'),
        },
        {
            id: 'tickets',
            title: 'Tickets sin lavador',
            sub: ticketsSinLavador.length === 0
                ? 'Todos los tickets tienen lavador asignado'
                : `${ticketsSinLavador.length} ticket${ticketsSinLavador.length === 1 ? '' : 's'} sin asignar`,
            icon: _jsx(ITickets, { size: 16 }),
            ok: ticketsSinLavador.length === 0,
            pending: ticketsSinLavador.length > 0,
            actionLabel: 'Revisar',
            onAction: () => navigate('/tickets'),
        },
        {
            id: 'salidas',
            title: 'Salidas del día revisadas',
            sub: salidasReviewed
                ? `${salidasCount} salida${salidasCount === 1 ? '' : 's'} · ${money(totalSalidas, 'MXN')} en total`
                : totalSalidas > 0
                    ? `${salidasCount} salida${salidasCount === 1 ? '' : 's'} · ${money(totalSalidas, 'MXN')} sin revisar`
                    : 'Sin gastos, retiros ni préstamos hoy',
            icon: _jsx(IMoney, { size: 16 }),
            ok: salidasReviewed || totalSalidas === 0,
            pending: !salidasReviewed && totalSalidas > 0,
            actionLabel: salidasReviewed || totalSalidas === 0 ? 'Revisar' : 'Marcar revisado',
            onAction: () => {
                if (!salidasReviewed && totalSalidas > 0)
                    setSalidasReviewed(true);
                else
                    navigate('/gastos');
            },
        },
    ];
    const readyCount = checklist.filter((c) => c.ok).length;
    const allReady = readyCount === checklist.length;
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHead, { title: "Cierre del d\u00EDa", subtitle: "Revisa el trabajo de hoy y cierra los turnos abiertos." }), _jsxs("div", { style: {
                    position: 'relative', overflow: 'hidden', borderRadius: 20,
                    background: 'radial-gradient(120% 130% at 100% 0%, rgba(34,197,94,0.22), transparent 55%), linear-gradient(135deg, #0f0820, #1a0f2e 45%, #16281f)',
                    padding: '22px 26px', color: '#fff',
                    boxShadow: '0 24px 48px -22px rgba(15,23,42,0.5)',
                }, children: [_jsx("div", { style: { position: 'absolute', inset: 0, opacity: 0.06, pointerEvents: 'none', backgroundImage: 'radial-gradient(rgba(255,255,255,0.85) 1px, transparent 1px)', backgroundSize: '22px 22px' } }), _jsxs("div", { style: { position: 'relative', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 24, flexWrap: 'wrap' }, children: [_jsxs("div", { children: [_jsxs("div", { style: { display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(255,255,255,0.72)' }, children: [_jsx("span", { style: { width: 7, height: 7, borderRadius: 999, background: 'var(--brand-green-bright)', boxShadow: '0 0 8px rgba(34,197,94,0.7)' } }), data.currentBusinessDay ? 'EN OPERACIÓN' : 'SIN DÍA ABIERTO', " \u00B7 ", today] }), _jsx("div", { style: { fontSize: 11, color: 'rgba(255,255,255,0.72)', marginTop: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }, children: "Resultado de hoy" }), _jsxs("div", { style: { marginTop: 4, display: 'flex', alignItems: 'baseline', gap: 4 }, children: [daily && result != null && result < 0 && (_jsx("span", { "aria-hidden": true, style: { fontFamily: 'var(--font-display)', fontSize: 52, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1, color: '#fda4af' }, children: "\u2212" })), _jsx("span", { style: {
                                                    fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700,
                                                    color: result == null ? 'rgba(255,255,255,0.45)' : result >= 0 ? 'rgba(134,239,172,0.85)' : 'rgba(252,165,165,0.85)',
                                                }, children: "$" }), _jsx("span", { className: "tl2-mono-display", style: {
                                                    fontFamily: 'var(--font-display)', fontSize: 52, fontWeight: 800,
                                                    letterSpacing: '-0.04em', lineHeight: 1,
                                                    color: result == null ? 'rgba(255,255,255,0.55)' : result >= 0 ? '#86efac' : '#fda4af',
                                                }, children: daily ? Math.round(Math.abs(result ?? 0)).toLocaleString('es-MX') : '—' }), daily && result != null && (_jsxs("span", { style: {
                                                    display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'center', marginLeft: 8,
                                                    padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 800,
                                                    textTransform: 'uppercase', letterSpacing: '0.06em',
                                                    background: result >= 0 ? 'rgba(134,239,172,0.16)' : 'rgba(252,165,165,0.16)',
                                                    border: `1px solid ${result >= 0 ? 'rgba(134,239,172,0.4)' : 'rgba(252,165,165,0.4)'}`,
                                                    color: result >= 0 ? '#bbf7d0' : '#fecaca',
                                                }, children: [_jsx("span", { "aria-hidden": true, style: { fontSize: 12, lineHeight: 1 }, children: result >= 0 ? '▲' : '▼' }), result >= 0 ? 'Ganancia' : 'Pérdida'] }))] })] }), _jsx("div", { style: { display: 'flex', gap: 26, flexWrap: 'wrap' }, children: [
                                    { k: 'Carros', v: daily ? String(daily.carsWashed) : '—', c: '#fff' },
                                    { k: 'Efectivo', v: daily ? money(daily.cashRevenue, 'MXN') : '—', c: '#86efac' },
                                    { k: 'Tarjeta + dep.', v: daily ? money((daily.cardRevenue ?? 0) + (daily.transferRevenue ?? 0), 'MXN') : '—', c: '#93c5fd' },
                                    { k: 'Salidas', v: daily ? `${totalSalidas > 0 ? '−' : ''}${money(totalSalidas, 'MXN')}` : '—', c: '#fda4af' },
                                ].map((s) => (_jsxs("div", { style: { textAlign: 'right' }, children: [_jsx("div", { className: "tl2-mono-display", style: { fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 800, color: s.c }, children: s.v }), _jsx("div", { style: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.10em', color: 'rgba(255,255,255,0.7)' }, children: s.k })] }, s.k))) })] })] }), _jsxs("div", { className: "grid gap-5 xl:grid-cols-[1fr_340px] xl:items-start", children: [_jsxs("div", { className: "space-y-5", children: [_jsxs(Panel, { flush: true, title: "Lista de cierre", subtitle: `${readyCount} de ${checklist.length} listos`, children: [checklist.map((c, i) => (_jsxs("div", { style: {
                                            display: 'flex', alignItems: 'center', gap: 12,
                                            padding: '13px 18px',
                                            borderTop: i === 0 ? 0 : '1px solid var(--ink-100)',
                                            background: c.ok
                                                ? 'linear-gradient(90deg, rgba(220,252,231,0.3), #fff 50%)'
                                                : c.urgent
                                                    ? 'linear-gradient(90deg, rgba(254,243,199,0.35), #fff 50%)'
                                                    : '#fff',
                                        }, children: [_jsx("span", { style: {
                                                    width: 30, height: 30, borderRadius: 9,
                                                    display: 'grid', placeItems: 'center', flex: '0 0 auto',
                                                    background: c.ok ? 'var(--brand-green)' : c.urgent ? 'var(--warn-100)' : 'var(--ink-100)',
                                                    color: c.ok ? '#fff' : c.urgent ? 'var(--warn-700)' : 'var(--ink-500)',
                                                }, children: c.ok ? _jsx(ICheck, { size: 16, stroke: 2.6 }) : c.icon }), _jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [_jsx("div", { style: { fontSize: 13.5, fontWeight: 700, color: 'var(--ink-900)' }, children: c.title }), _jsx("div", { style: { fontSize: 11.5, color: 'var(--ink-500)' }, children: c.sub })] }), c.ok ? (_jsx("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--good-700)' }, children: "Listo" })) : (_jsx("span", { style: {
                                                    background: c.urgent ? 'var(--warn-100)' : 'var(--ink-100)',
                                                    color: c.urgent ? 'var(--warn-700)' : 'var(--ink-600)',
                                                    fontSize: 10, fontWeight: 800, padding: '2px 8px',
                                                    borderRadius: 999, letterSpacing: '0.04em',
                                                }, children: c.urgent ? 'PENDIENTE' : 'POR REVISAR' })), _jsx("button", { type: "button", onClick: c.onAction, className: "tl2-press", style: {
                                                    height: 32, padding: '0 14px', borderRadius: 8,
                                                    cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
                                                    background: c.urgent ? 'var(--ink-900)' : '#fff',
                                                    color: c.urgent ? '#fff' : 'var(--ink-800)',
                                                    border: c.urgent ? 0 : '1px solid var(--border-strong)',
                                                }, children: c.ok ? 'Ver' : c.actionLabel })] }, c.id))), checklist.length === 0 && (_jsx(EmptyState, { icon: _jsx(ICheck, { size: 20 }), title: "Sin pendientes", description: "No hay turnos ni movimientos para revisar hoy.", tone: "info" }))] }), _jsx(Panel, { title: "Turnos", children: _jsxs("div", { className: "grid gap-3 md:grid-cols-2", children: [shifts.map((shift) => {
                                            const open = shift.status === 'OPEN';
                                            const stats = shiftStats(shift.id);
                                            return (_jsxs("div", { style: {
                                                    background: '#fff',
                                                    border: `1px solid ${open ? 'var(--warn-100)' : 'var(--border-soft)'}`,
                                                    borderRadius: 14,
                                                    padding: '14px 16px',
                                                }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }, children: [_jsx("strong", { style: { fontFamily: 'var(--font-display)', fontSize: 14 }, children: shift.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino' }), _jsx(StatusPill, { kind: open ? 'Abierto' : 'Cerrado' })] }), _jsxs("div", { style: { display: 'flex', gap: 16, marginBottom: 12 }, children: [_jsxs("div", { children: [_jsx("div", { className: "tl2-mono-display", style: { fontSize: 18, fontWeight: 800, color: 'var(--ink-900)' }, children: stats.cars }), _jsx("div", { style: { fontSize: 10, color: 'var(--ink-500)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }, children: "carros" })] }), _jsxs("div", { children: [_jsx("div", { className: "tl2-mono-display", style: { fontSize: 18, fontWeight: 800, color: 'var(--ink-900)' }, children: money(stats.cash, 'MXN') }), _jsx("div", { style: { fontSize: 10, color: 'var(--ink-500)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }, children: "efectivo" })] })] }), _jsx(Button, { kind: open ? 'primary' : 'secondary', size: "sm", block: true, onClick: () => navigate('/corte'), children: open ? 'Hacer corte' : 'Ver corte' })] }, shift.id));
                                        }), !data.currentBusinessDay && (_jsx(Banner, { tone: "warn", title: "Abre el d\u00EDa para comenzar." })), data.currentBusinessDay && shifts.length === 0 && (_jsx(Banner, { tone: "info", title: "Abre un turno para capturar tickets." }))] }) })] }), _jsx("aside", { style: { position: 'sticky', top: 76 }, children: _jsxs(Panel, { tone: "feature", title: "Resumen final", children: [_jsx(SummaryRow, { label: "Turnos cerrados", value: `${closedShifts.length} de ${shifts.length}` }), _jsx(SummaryRow, { label: "Lista de cierre", value: `${readyCount} / ${checklist.length}`, vTone: allReady ? 'good' : undefined }), _jsx(SummaryRow, { label: "Resultado", value: daily ? money(daily.result, 'MXN') : _jsx("span", { className: "tl-skeleton-dark sm" }), vTone: result == null ? undefined : result >= 0 ? 'good' : 'bad' }), _jsx(SummaryRow, { label: "Diferencia caja", value: !daily ? _jsx("span", { className: "tl-skeleton-dark sm" }) : cashVar == null ? 'Pendiente' : money(daily.cashVariance, 'MXN'), vTone: cashVar == null ? undefined : cashVar >= 0 ? 'good' : 'bad' }), _jsxs("div", { className: "mt-4", children: [_jsx(Button, { kind: "primary", size: "lg", block: true, disabled: openShifts.length === 0, onClick: () => navigate('/corte'), children: allReady ? 'Cerrar día' : 'Cerrar turno abierto' }), !allReady && openShifts.length > 0 && (_jsxs("div", { style: { marginTop: 8, fontSize: 11, color: 'var(--ink-500)', textAlign: 'center' }, children: ["Falta cerrar ", openShifts.length === 1 ? 'un turno.' : `${openShifts.length} turnos.`] }))] })] }) })] })] }));
}
function testidSlug(label) {
    return label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
function AiScreen() {
    const queryClient = useQueryClient();
    const [date, setDate] = useState(today);
    const [chatMode, setChatMode] = useState('quick');
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [showPrompts, setShowPrompts] = useState(false);
    const scrollRef = useRef(null);
    // Aggregated today endpoint — brief + alerts + day summary in one call
    const todayData = useQuery({
        queryKey: ['ai-today', date],
        queryFn: () => api(`/api/v1/ai/today?date=${date}`),
    });
    // Recent history (last 30 days, capped to 20 displayed)
    const history = useQuery({
        queryKey: ['ai-insights', 'history', date],
        queryFn: () => {
            const from = new Date(date + 'T00:00:00');
            from.setDate(from.getDate() - 30);
            const fromIso = from.toISOString().slice(0, 10);
            return api(`/api/v1/ai/insights?from=${fromIso}&to=${date}`);
        },
    });
    // Quick-prompt library
    const prompts = useQuery({
        queryKey: ['ai-quick-prompts'],
        queryFn: () => api('/api/v1/ai/quick-prompts'),
    });
    // Provider health — drives the "AI degraded" banner so we never silently
    // serve fallback responses without telling the operator.
    const aiStatus = useQuery({
        queryKey: ['ai-status'],
        queryFn: () => api('/api/v1/ai/status'),
        refetchInterval: 30_000,
        refetchOnWindowFocus: true,
    });
    // 7-day demand forecast — DUENO-only; surfaced above the chat panel.
    const forecast = useQuery({
        queryKey: ['ai-forecast', 'upcoming'],
        queryFn: () => api('/api/v1/ai/forecast/upcoming?days=7'),
        retry: false,
    });
    const recomputeForecast = useMutation({
        mutationFn: () => api('/api/v1/ai/forecast/run?days=7', { method: 'POST' }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['ai-forecast'] });
            await invalidateAi(queryClient);
        },
    });
    const deepPromptCategories = [
        {
            key: 'caja',
            name: 'Caja y diferencias',
            icon: '🔍',
            prompts: [
                '¿Por qué hay diferencia de caja recurrente en el turno vespertino?',
                '¿Hay un patrón en los días con faltante?',
                '¿Qué turno tiene más inconsistencias de caja históricamente?',
            ],
        },
        {
            key: 'fraude',
            name: 'Fraude y anomalías',
            icon: '🚨',
            prompts: [
                '¿Hay lavadores con cortesías inusuales esta semana?',
                '¿Hay concentración sospechosa de tickets anulados en algún turno?',
                '¿Algún lavador tiene tickets de precio muy bajo comparado con los demás?',
                '¿Hay tickets con descuentos altos que no tienen autorización clara?',
            ],
        },
        {
            key: 'ingresos',
            name: 'Ingresos y tendencias',
            icon: '📉',
            prompts: [
                '¿Qué explica la caída de ingresos comparando este mes con el anterior?',
                '¿Por qué bajaron los carros lavados esta semana?',
                'Investiga si los ingresos bajan en días específicos y por qué.',
                '¿Hay servicios que se dejaron de vender o bajaron mucho?',
            ],
        },
        {
            key: 'lavadores',
            name: 'Rendimiento de lavadores',
            icon: '👤',
            prompts: [
                '¿Hay lavadores cuyo rendimiento bajó significativamente?',
                '¿Qué lavador tiene más ausencias y cómo afecta los ingresos?',
                'Compara el rendimiento por turno e identifica irregularidades.',
            ],
        },
    ];
    const refreshBrief = useMutation({
        mutationFn: () => api(`/api/v1/ai/briefs/daily?date=${date}&force=true`, { method: 'POST' }),
        onSuccess: async () => {
            await invalidateAi(queryClient);
        },
    });
    const ask = useMutation({
        mutationFn: async ({ message, mode }) => {
            if (mode === 'quick') {
                return { mode, data: await api('/api/v1/ai/chat', {
                        method: 'POST',
                        body: JSON.stringify({ message, from: date, to: date }),
                    }) };
            }
            return { mode, data: await api('/api/v1/ai/investigations', {
                    method: 'POST',
                    body: JSON.stringify({ question: message, from: date, to: date }),
                }) };
        },
        onSuccess: async (result) => {
            setMessages((prev) => [...prev, {
                    id: `a-${Date.now()}`,
                    role: 'assistant',
                    mode: result.mode,
                    // Cast is fine — discriminated union by mode handles the rest
                    data: result.data,
                    ts: Date.now(),
                }]);
            await invalidateAi(queryClient);
        },
        onError: (err) => {
            setMessages((prev) => [...prev, {
                    id: `e-${Date.now()}`,
                    role: 'assistant',
                    mode: 'error',
                    text: err.message,
                    ts: Date.now(),
                }]);
        },
    });
    // Auto-scroll on new messages
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages.length, ask.isPending]);
    const submitMessage = (text) => {
        const trimmed = text.trim();
        if (!trimmed || ask.isPending)
            return;
        const mode = chatMode;
        setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: trimmed, mode, ts: Date.now() }]);
        setInput('');
        setShowPrompts(false);
        ask.mutate({ message: trimmed, mode });
    };
    const today_ = todayData.data;
    const alerts = today_?.alerts ?? [];
    const critical = today_?.criticalCount ?? 0;
    const warnings = today_?.warningCount ?? 0;
    const historyRows = (history.data ?? []).filter((i) => i.featureType !== 'ANOMALY_ALERT' && i.featureType !== 'DAILY_BRIEF');
    const revisedAlerts = (history.data ?? [])
        .filter((i) => i.featureType === 'ANOMALY_ALERT' && i.status !== 'NEW')
        .slice(0, 20);
    return (_jsxs("section", { className: "space-y-5", children: [_jsxs("div", { className: "flex flex-wrap items-end justify-between gap-4", children: [_jsxs("div", { children: [_jsxs("p", { className: "flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400", children: [_jsx("span", { className: "inline-block h-1.5 w-1.5 rounded-full bg-violet-500" }), "DUE\u00D1O \u00B7 INTELIGENCIA \u00B7 ", today_?.date ?? date] }), _jsx("h2", { className: "font-display mt-1 text-[28px] font-bold leading-[1.1] tracking-[-0.03em] text-ink-900", children: "An\u00E1lisis IA" }), _jsx("p", { className: "mt-1 text-[12.5px] text-ink-500 max-w-xl", children: "Brief diario, alertas activas y un analista que responde con datos del negocio." })] }), _jsxs("div", { className: "flex items-end gap-3", children: [(critical > 0 || warnings > 0) && (_jsxs("div", { className: `flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12px] font-bold ${critical > 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`, children: [_jsxs("span", { className: `relative flex h-2 w-2`, children: [_jsx("span", { className: `absolute inline-flex h-full w-full animate-ping rounded-full ${critical > 0 ? 'bg-rose-400' : 'bg-amber-400'} opacity-75` }), _jsx("span", { className: `relative inline-flex h-2 w-2 rounded-full ${critical > 0 ? 'bg-rose-500' : 'bg-amber-500'}` })] }), critical > 0 ? `${critical} crítica${critical === 1 ? '' : 's'}` : `${warnings} alerta${warnings === 1 ? '' : 's'}`] })), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-400", children: "Fecha" }), _jsx("input", { type: "date", value: date, onChange: (e) => setDate(e.target.value), className: "tl-input" })] })] })] }), _jsx(AiBriefHero, { today: today_, loading: todayData.isLoading, onReloadBrief: () => refreshBrief.mutate(), reloading: refreshBrief.isPending, briefError: refreshBrief.error?.message, onAskQuestion: (q) => submitMessage(q) }), _jsx(ForecastPanel, { data: forecast.data, isLoading: forecast.isLoading, error: forecast.error, onRecompute: () => recomputeForecast.mutate(), isRecomputing: recomputeForecast.isPending }), aiStatus.data?.degraded && _jsx(AiDegradedBanner, { status: aiStatus.data }), _jsxs("div", { className: "grid gap-5 xl:grid-cols-[1fr_380px]", children: [_jsxs("div", { className: "tl-panel overflow-hidden flex flex-col", style: { minHeight: 580 }, children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 via-violet-600 to-violet-800 text-white shadow-[0_2px_8px_rgba(124,58,237,0.30)]", children: _jsxs("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-4-4-1.6 4-1.6L12 3z" }), _jsx("path", { d: "M19 14l.8 2 2 .8-2 .8L19 20l-.8-2-2-.8 2-.8z" })] }) }), _jsxs("div", { children: [_jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Asistente" }), _jsx("p", { className: "text-[10.5px] text-ink-500", children: chatMode === 'quick' ? 'Respuestas rápidas con números visibles' : 'Investigación profunda con evidencia y pasos' })] })] }), _jsxs("div", { className: "flex items-center gap-1 rounded-full bg-white border border-border-soft p-1", children: [_jsxs("button", { type: "button", onClick: () => setChatMode('quick'), title: "Respuestas r\u00E1pidas", className: `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${chatMode === 'quick' ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50'}`, children: [_jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M13 2L4 14h7l-1 8 9-12h-7l1-8z" }) }), "R\u00E1pido"] }), _jsxs("button", { type: "button", onClick: () => setChatMode('deep'), title: "Investigaci\u00F3n con evidencia", className: `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold transition-colors ${chatMode === 'deep' ? 'bg-ink-900 text-white' : 'text-ink-600 hover:bg-ink-50'}`, children: [_jsxs("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("circle", { cx: "11", cy: "11", r: "7" }), _jsx("path", { d: "M21 21l-4.3-4.3" })] }), "Profundo"] }), messages.length > 0 && (_jsx("button", { type: "button", onClick: () => { setMessages([]); setInput(''); }, title: "Limpiar conversaci\u00F3n", "aria-label": "Limpiar conversaci\u00F3n", className: "ml-2 inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700", children: _jsx("svg", { className: "h-3.5 w-3.5", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: _jsx("path", { d: "M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z", strokeLinecap: "round", strokeLinejoin: "round" }) }) }))] })] }), _jsxs("div", { ref: scrollRef, className: "flex-1 overflow-y-auto p-5 space-y-4", style: { maxHeight: 520 }, children: [messages.length === 0 && !ask.isPending && (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-col items-center text-center py-3", children: [_jsx("div", { className: "mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-violet-600 to-violet-800 text-white shadow-[0_8px_24px_-8px_rgba(124,58,237,0.5)]", children: _jsxs("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-4-4-1.6 4-1.6L12 3z" }), _jsx("path", { d: "M19 14l.8 2 2 .8-2 .8L19 20l-.8-2-2-.8 2-.8z" })] }) }), _jsx("p", { className: "text-[15px] font-bold text-ink-900", children: "\u00BFEn qu\u00E9 te puedo ayudar hoy?" }), _jsxs("p", { className: "mt-1 max-w-sm text-[12.5px] text-ink-500", children: ["Pregunta sobre ventas, lavadores, caja o inventario. Usa ", _jsx("strong", { children: "Profundo" }), " para investigaci\u00F3n con evidencia paso a paso."] })] }), (chatMode === 'deep' ? deepPromptCategories : prompts.data?.categories) && (_jsx("div", { className: "space-y-3.5", children: (chatMode === 'deep' ? deepPromptCategories : prompts.data.categories).map((cat) => (_jsxs("div", { children: [_jsxs("p", { className: "mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: [_jsx("span", { className: "mr-1", children: cat.icon }), cat.name] }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: cat.prompts.map((p) => (_jsx("button", { type: "button", onClick: () => submitMessage(p), disabled: ask.isPending, className: "rounded-full border border-border-soft bg-white px-3 py-1 text-[11.5px] text-ink-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50", children: p }, p))) })] }, cat.key))) }))] })), messages.map((m) => (_jsx(AiChatMessage, { msg: m, onAskAgain: (q) => { setInput(q); setShowPrompts(false); } }, m.id))), ask.isPending && (_jsxs("div", { className: "flex items-center gap-2 text-[12.5px] text-ink-500", children: [_jsxs("span", { className: "flex gap-1", children: [_jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-violet-500 animate-bounce", style: { animationDelay: '0ms' } }), _jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-violet-500 animate-bounce", style: { animationDelay: '120ms' } }), _jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-violet-500 animate-bounce", style: { animationDelay: '240ms' } })] }), "Asistente est\u00E1 pensando\u2026"] }))] }), showPrompts && messages.length > 0 && (chatMode === 'deep' || prompts.data) && (_jsx("div", { className: "border-t border-border-soft bg-ink-50/40 p-4 space-y-3 max-h-[260px] overflow-y-auto", children: (chatMode === 'deep' ? deepPromptCategories : prompts.data.categories).map((cat) => (_jsxs("div", { children: [_jsxs("p", { className: "mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: [_jsx("span", { className: "mr-1", children: cat.icon }), cat.name] }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: cat.prompts.map((p) => (_jsx("button", { type: "button", onClick: () => submitMessage(p), disabled: ask.isPending, className: "rounded-full border border-border-soft bg-white px-3 py-1 text-[11.5px] text-ink-700 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50", children: p }, p))) })] }, cat.key))) })), _jsxs("form", { onSubmit: (e) => { e.preventDefault(); submitMessage(input); }, className: "border-t border-border-soft bg-ink-50/60 p-4 space-y-3", children: [_jsxs("div", { children: [_jsxs("div", { className: "mb-2 flex items-baseline justify-between", children: [_jsx("span", { className: "text-[10.5px] font-bold uppercase tracking-[0.10em] text-ink-500", children: "SUGERENCIAS" }), _jsx("span", { className: "text-[11px] text-ink-400", children: "Toca para empezar" })] }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: [
                                                    ['📊', '¿Cómo fue el día?'],
                                                    ['👤', '¿Quién lavó más carros?'],
                                                    ['💰', '¿Hubo faltante o sobrante?'],
                                                    ['📦', '¿Qué productos están bajos?'],
                                                    ['📈', '¿Cómo va el mes vs. el anterior?'],
                                                ].map(([emoji, q]) => (_jsxs("button", { type: "button", onClick: () => submitMessage(q), disabled: ask.isPending, className: "inline-flex items-center gap-1.5 rounded-full border border-border-soft bg-white px-3 py-1 text-[12px] font-semibold text-ink-700 transition-colors hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-50", children: [_jsx("span", { className: "text-[13px]", children: emoji }), q] }, q))) })] }), _jsxs("div", { className: "flex items-end gap-2", children: [_jsx(AutoTextarea, { value: input, onChange: setInput, onKeyDown: (e) => {
                                                    if (e.key === 'Enter' && !e.shiftKey) {
                                                        e.preventDefault();
                                                        submitMessage(input);
                                                    }
                                                }, placeholder: chatMode === 'quick' ? 'Pregunta rápida — ej. ¿Cómo fue el día?' : 'Pregunta profunda — ej. ¿Qué explica la diferencia de caja?', disabled: ask.isPending, minRows: 2, maxRows: 6, className: "flex-1" }), _jsx(Button, { kind: chatMode === 'deep' ? 'go' : 'primary', type: "submit", loading: ask.isPending, disabled: !input.trim(), children: chatMode === 'quick' ? 'Preguntar' : 'Investigar' })] }), _jsxs("div", { className: "flex items-center justify-between text-[11px] text-ink-400", children: [messages.length > 0 ? (_jsx("button", { type: "button", onClick: () => setShowPrompts((v) => !v), className: "font-semibold text-primary-600 hover:text-primary-700", children: showPrompts ? 'Cerrar sugerencias' : 'Mostrar sugerencias' })) : _jsx("span", {}), _jsxs("span", { className: "flex items-center gap-1.5", children: [_jsx("kbd", { className: "rounded border border-border-soft bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-700 shadow-sm", children: "Enter" }), "enviar", _jsx("span", { className: "text-ink-300", children: "\u00B7" }), _jsx("kbd", { className: "rounded border border-border-soft bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-700 shadow-sm", children: "\u21E7+Enter" }), "salto"] })] })] })] }), _jsxs("aside", { className: "space-y-4", children: [_jsx(AiAlertsCard, { alerts: alerts, revisedAlerts: revisedAlerts, loading: todayData.isLoading, onAskQuestion: (q) => submitMessage(q) }), _jsx(AiHistoryCard, { rows: historyRows, loading: history.isLoading })] })] })] }));
}
// ── Demand forecast panel ──────────────────────────────────────
// Renders 7 day-cards with predicted cars and revenue plus a low/high band.
// Backtest MAPE is shown when at least 5 prior days of forecasts exist to compare.
const FORECAST_DOW_LABELS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
function ForecastPanel({ data, isLoading, error, onRecompute, isRecomputing, }) {
    const empty = !isLoading && !data && error;
    return (_jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 via-sky-600 to-indigo-700 text-white shadow-[0_2px_8px_rgba(2,132,199,0.30)]", children: _jsxs("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M3 17l6-6 4 4 8-8" }), _jsx("path", { d: "M14 7h7v7" })] }) }), _jsxs("div", { children: [_jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Pron\u00F3stico de demanda" }), _jsx("p", { className: "text-[10.5px] text-ink-500", children: data
                                            ? `7 días desde ${data.snapshotDate} · ${formatForecastAccuracy(data)}`
                                            : 'Aún no se ha generado un pronóstico' })] })] }), _jsx("button", { type: "button", onClick: onRecompute, disabled: isRecomputing, className: "inline-flex items-center gap-1.5 rounded-full bg-ink-900 px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-sm transition-colors hover:bg-ink-800 disabled:opacity-50", children: isRecomputing ? 'Recalculando…' : 'Recalcular' })] }), _jsx("div", { className: "px-5 py-4", children: isLoading ? (_jsx("p", { className: "text-[12px] text-ink-500", children: "Cargando pron\u00F3stico\u2026" })) : empty ? (_jsxs("p", { className: "text-[12px] text-ink-500", children: ["No hay datos suficientes todav\u00EDa. Presiona ", _jsx("span", { className: "font-semibold", children: "Recalcular" }), " para generar el primer pron\u00F3stico."] })) : data ? (_jsx("div", { className: "-mx-1 flex gap-2 overflow-x-auto px-1 pb-1", children: data.points.map((p) => (_jsx(ForecastDayCard, { point: p }, p.date))) })) : null })] }));
}
function ForecastDayCard({ point }) {
    const d = new Date(point.date + 'T00:00:00');
    const dow = FORECAST_DOW_LABELS[(d.getDay() + 6) % 7];
    const day = d.getDate();
    const precip = point.expectedPrecipitationMm ?? null;
    const tempMax = point.expectedTempMaxC ?? null;
    const hasRain = precip != null && precip >= 1;
    return (_jsxs("div", { className: "min-w-[120px] flex-1 rounded-xl border border-border-soft bg-white px-3 py-3 shadow-sm", children: [_jsxs("div", { className: "flex items-baseline justify-between", children: [_jsx("span", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: dow }), _jsx("span", { className: "text-[11px] font-semibold text-ink-500", children: day })] }), _jsx("div", { className: "mt-2 text-[24px] font-bold leading-none tracking-[-0.02em] text-ink-900", children: point.predictedCars }), _jsx("div", { className: "text-[10.5px] text-ink-400", children: "carros estimados" }), _jsxs("div", { className: "mt-2 text-[12px] font-semibold text-ink-700", children: ["$", formatPesos(point.predictedRevenueMxn)] }), _jsxs("div", { className: "mt-1 text-[10px] text-ink-400", children: [point.predictedCarsLow, "\u2013", point.predictedCarsHigh, " \u00B7 $", formatPesosShort(point.predictedRevenueMxnLow), "\u2013$", formatPesosShort(point.predictedRevenueMxnHigh)] }), (hasRain || tempMax != null) && (_jsxs("div", { className: "mt-2 flex items-center gap-1.5 border-t border-border-soft pt-1.5 text-[10px] text-ink-500", children: [hasRain && (_jsxs("span", { className: "inline-flex items-center gap-0.5 font-semibold text-sky-600", children: [_jsx("span", { "aria-hidden": true, children: "\uD83C\uDF27" }), " ", precip.toFixed(1), "mm"] })), tempMax != null && (_jsxs("span", { className: "inline-flex items-center text-ink-400", children: [hasRain ? '·' : '', " ", Math.round(tempMax), "\u00B0C"] }))] }))] }));
}
function formatPesos(value) {
    return Math.round(value).toLocaleString('es-MX');
}
function formatPesosShort(value) {
    if (value >= 1000)
        return (value / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return Math.round(value).toString();
}
function formatForecastAccuracy(data) {
    const carsMape = data.carsBacktestMape;
    if (carsMape == null)
        return 'precisión: aún sin historial';
    return `precisión últimos 30 días: ±${Math.round(carsMape * 100)}%`;
}
// ── Single chat message ────────────────────────────────────────
// Lightweight markdown renderer — **bold**, *italic*, `- ` bullets at line start.
// No external dependency; HTML-escapes the input first.
function AiMarkdown({ text }) {
    const esc = (s) => s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    // Bold
    const inline = (s) => esc(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    const lines = text.split(/\n/);
    const blocks = [];
    let currentUl = null;
    for (const raw of lines) {
        const m = raw.match(/^\s*[-•]\s+(.*)$/);
        if (m) {
            if (!currentUl) {
                currentUl = [];
                blocks.push({ type: 'ul', items: currentUl });
            }
            currentUl.push(m[1]);
        }
        else {
            currentUl = null;
            if (raw.trim())
                blocks.push({ type: 'p', items: [raw] });
        }
    }
    return (_jsx("div", { className: "space-y-2", children: blocks.map((b, i) => b.type === 'p' ? (_jsx("p", { className: "text-[13.5px] leading-6 text-ink-800", dangerouslySetInnerHTML: { __html: inline(b.items[0]) } }, i)) : (_jsx("ul", { className: "space-y-1 text-[12.5px] leading-5 text-ink-700", children: b.items.map((item, j) => (_jsxs("li", { className: "flex items-start gap-1.5", children: [_jsx("span", { className: "text-violet-400 mt-0.5", children: "\u00B7" }), _jsx("span", { dangerouslySetInnerHTML: { __html: inline(item) } })] }, j))) }, i))) }));
}
// Auto-resize textarea — grows from minRows to maxRows as content grows
function AutoTextarea({ value, onChange, onKeyDown, placeholder, disabled, minRows = 2, maxRows = 6, className = '', }) {
    const ref = useRef(null);
    useEffect(() => {
        const el = ref.current;
        if (!el)
            return;
        el.style.height = 'auto';
        const lineHeight = 20;
        const minH = minRows * lineHeight + 16;
        const maxH = maxRows * lineHeight + 16;
        const next = Math.min(maxH, Math.max(minH, el.scrollHeight));
        el.style.height = `${next}px`;
    }, [value, minRows, maxRows]);
    return (_jsx("textarea", { ref: ref, value: value, onChange: (e) => onChange(e.target.value), onKeyDown: onKeyDown, placeholder: placeholder, disabled: disabled, rows: minRows, className: `tl-input resize-none ${className}`, style: { overflow: 'hidden' } }));
}
// Delta chip for "vs ayer" comparisons
function AiVsYesterday({ today, yesterday }) {
    if (yesterday == null)
        return null;
    if (yesterday === 0 && today === 0)
        return null;
    if (yesterday === 0) {
        return _jsx("span", { className: "inline-flex items-center gap-1 rounded-full bg-good-100 px-1.5 py-0.5 text-[9.5px] font-bold text-good-700", children: "nuevo" });
    }
    const diff = today - yesterday;
    const pct = Math.round((diff / Math.abs(yesterday)) * 100);
    if (pct === 0)
        return _jsx("span", { className: "text-[10px] text-ink-400", children: "igual" });
    const up = diff > 0;
    // Caller decides whether "up" is good or bad — we just show direction.
    // For result/cars (up=good), the colors read naturally. Expenses are not
    // currently shown with this chip; if added, the caller can wrap with a
    // sign flip.
    return (_jsxs("span", { className: `inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${up ? 'bg-good-100 text-good-700' : 'bg-bad-100 text-bad-700'}`, children: [up ? '▲' : '▼', " ", Math.abs(pct), "%"] }));
}
// Shared trace card used by both chat answers and investigations. Renders a
// collapsed badge ("3 consultas — Llamó a Resumen del día, Diferencia de caja")
// and an expanded per-call breakdown. Uses the friendly tool labels so the
// owner sees "Inventario" rather than "get_inventory_snapshot".
function AiToolCallTrace({ toolCalls }) {
    if (toolCalls.length === 0)
        return null;
    const labels = toolCalls.map((t) => toolLabel(t.name));
    return (_jsxs("details", { className: "rounded-xl bg-white p-3 ring-1 ring-border-soft", children: [_jsxs("summary", { className: "cursor-pointer list-none text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-400 hover:text-ink-700", children: [_jsxs("span", { className: "mr-1.5 inline-flex items-center gap-1 rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-bold text-primary-700 ring-1 ring-primary-100", children: [_jsx("svg", { width: "9", height: "9", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M9.4 16.6L4.8 12l4.6-4.6M14.6 7.4l4.6 4.6-4.6 4.6" }) }), toolCalls.length, " ", toolCalls.length === 1 ? 'consulta' : 'consultas'] }), "Llam\u00F3 a ", labels.join(', ')] }), _jsx("ul", { className: "mt-2.5 space-y-2 text-[11.5px] leading-5 text-ink-700", children: toolCalls.map((t, i) => (_jsxs("li", { className: "rounded-lg bg-ink-50/60 p-2", children: [_jsxs("div", { className: "flex items-baseline gap-2", children: [_jsx("span", { className: "text-[11.5px] font-semibold text-primary-700", children: toolLabel(t.name) }), _jsx("span", { className: "font-mono text-[10px] text-ink-400", children: t.name })] }), _jsxs("div", { className: "mt-0.5 font-mono text-[10.5px] text-ink-500 break-all", children: ["args ", JSON.stringify(t.arguments)] }), _jsx("div", { className: "mt-1 font-mono text-[10.5px] text-ink-600 break-all", children: t.resultPreview })] }, i))) })] }));
}
function AiChatMessage({ msg, onAskAgain }) {
    const time = new Date(msg.ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    if (msg.role === 'user') {
        return (_jsx("div", { className: "flex items-start justify-end gap-2.5", children: _jsxs("div", { className: "max-w-[80%] rounded-2xl rounded-tr-md bg-gradient-to-br from-primary-600 to-primary-700 px-4 py-2.5 text-[13.5px] text-white shadow-[0_2px_8px_-2px_rgba(124,58,237,0.35)]", children: [_jsx("p", { className: "whitespace-pre-wrap leading-6", children: msg.text }), _jsxs("p", { className: "mt-1 text-[10px] text-white/55 text-right", children: [_jsx("span", { className: "font-semibold uppercase tracking-wider", children: msg.mode === 'quick' ? 'Rápido' : 'Profundo' }), " \u00B7 ", time] })] }) }));
    }
    if (msg.mode === 'error') {
        return (_jsxs("div", { className: "flex items-start gap-2.5", children: [_jsx("div", { className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700", children: "!" }), _jsxs("div", { className: "max-w-[80%] rounded-2xl rounded-tl-md bg-rose-50 px-4 py-2.5 text-[13.5px] text-rose-700 ring-1 ring-rose-100", children: [_jsx("p", { children: msg.text }), _jsxs("p", { className: "mt-1 text-[10px] text-rose-500", children: ["Error \u00B7 ", time] })] })] }));
    }
    return (_jsxs("div", { className: "flex items-start gap-2.5", children: [_jsx("div", { className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-500 via-violet-600 to-violet-800 text-white shadow-[0_2px_8px_rgba(124,58,237,0.35)]", children: _jsxs("svg", { width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-4-4-1.6 4-1.6L12 3z" }), _jsx("path", { d: "M19 14l.8 2 2 .8-2 .8L19 20l-.8-2-2-.8 2-.8z" })] }) }), _jsxs("div", { className: "max-w-[88%] flex-1 space-y-3 rounded-2xl rounded-tl-md bg-ink-50 px-4 py-3 ring-1 ring-border-soft", children: [msg.mode === 'quick' ? (_jsxs(_Fragment, { children: [_jsx(AiMarkdown, { text: msg.data.answer }), msg.data.toolCalls && _jsx(AiToolCallTrace, { toolCalls: msg.data.toolCalls }), msg.data.supportingNumbers.length > 0 && (_jsxs("div", { className: "rounded-xl bg-white p-3 ring-1 ring-border-soft", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "N\u00FAmeros usados" }), _jsx("ul", { className: "mt-1.5 space-y-1 text-[12.5px] leading-5 text-ink-700", children: msg.data.supportingNumbers.map((n, i) => (_jsxs("li", { className: "flex items-start gap-1.5", children: [_jsx("span", { className: "text-violet-400 mt-0.5", children: "\u00B7" }), n] }, i))) })] })), msg.data.suggestedFollowUps.length > 0 && (_jsxs("div", { children: [_jsx("p", { className: "mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "Siguiente pregunta" }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: msg.data.suggestedFollowUps.map((q) => (_jsx("button", { type: "button", onClick: () => onAskAgain(q), className: "rounded-full border border-border-soft bg-white px-3 py-1 text-[11.5px] text-ink-700 transition hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700", children: q }, q))) })] }))] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsx("div", { className: "flex-1", children: _jsx(AiMarkdown, { text: msg.data.conclusion }) }), _jsx("div", { className: "shrink-0", children: _jsxs(Pill, { tone: msg.data.confidence === 'HIGH' ? 'good' : msg.data.confidence === 'MEDIUM' ? 'warn' : 'bad', children: [msg.data.confidence === 'HIGH' ? 'Alta' : msg.data.confidence === 'MEDIUM' ? 'Media' : 'Baja', " confianza"] }) })] }), msg.data.toolCalls && msg.data.toolCalls.length > 0 ? (_jsx(AiToolCallTrace, { toolCalls: msg.data.toolCalls })) : msg.data.steps.length > 0 ? (
                            // Fallback path (no LLM key configured) — toolCalls is empty and the
                            // backend seeds steps[0] with a "Sin acceso al LLM" marker. Show it as a
                            // small note so the user knows why the trace is bare.
                            _jsx("p", { className: "rounded-xl bg-ink-50/60 p-3 text-[11.5px] italic text-ink-500 ring-1 ring-border-soft", children: msg.data.steps[0] })) : null] })), _jsx("p", { className: "text-[10px] text-ink-400", children: time })] })] }));
}
// Shared right-rail card chrome. The three AI rail cards (Today, Alerts,
// History) all share the same border-bottom header with a colored rail,
// title, and optional right-side slot.
// Banner shown when the upstream AI provider is degraded. Polled every 30s
// from /api/v1/ai/status. Without this, the deterministic local fallback
// served generic template responses silently and the operator had no way to
// know the real LLM was down.
function AiDegradedBanner({ status }) {
    const reason = (() => {
        switch (status.reasonCode) {
            case 'disabled': return 'AI deshabilitada en la configuración.';
            case 'no-api-key': return 'Falta la API key del proveedor.';
            case 'misconfigured': return 'Proveedor mal configurado.';
            case 'empty-response': return 'El proveedor respondió vacío.';
            default: {
                if (!status.reasonCode)
                    return 'Usando respuestas locales.';
                if (status.reasonCode.startsWith('http-')) {
                    const code = status.reasonCode.slice(5);
                    if (code === '401' || code === '403')
                        return 'Clave de API inválida o sin permisos.';
                    if (code === '404')
                        return 'El modelo configurado no existe o no tienes acceso.';
                    if (code === '429')
                        return 'Sin crédito o límite de uso alcanzado en el proveedor.';
                    if (code.startsWith('5'))
                        return 'El proveedor está caído (error ' + code + ').';
                    return 'El proveedor respondió con error ' + code + '.';
                }
                return 'Falla del proveedor (' + status.reasonCode + ').';
            }
        }
    })();
    return (_jsxs("div", { className: "flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-[12.5px] text-amber-900", children: [_jsx("span", { className: "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-200 text-amber-900 font-bold", children: "!" }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("p", { className: "font-semibold", children: "AI fuera de l\u00EDnea \u2014 usando respuestas locales." }), _jsxs("p", { className: "mt-0.5 text-amber-800", children: [reason, status.providerLabel && _jsxs("span", { className: "ml-1.5 text-[11px] text-amber-700", children: ["\u00B7 ", status.providerLabel] })] }), status.detail && (_jsx("p", { className: "mt-1 text-[11px] font-mono text-amber-700 break-all opacity-80", children: status.detail }))] })] }));
}
function AiRailCard({ title, subtitle, rail, action, children, className = '', }) {
    return (_jsxs("div", { className: `tl-panel overflow-hidden ${className}`.trim(), children: [_jsxs("div", { className: "flex items-start justify-between gap-2.5 border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-start gap-2.5", children: [_jsx("span", { className: `mt-1 h-[18px] w-[3px] rounded-full bg-gradient-to-b ${rail}` }), _jsxs("div", { className: "min-w-0", children: [_jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: title }), subtitle && _jsx("p", { className: "mt-0.5 text-[11px] text-ink-500", children: subtitle })] })] }), action] }), children] }));
}
// ── Today / Brief rail card ─────────────────────────────────────
// ── Featured brief hero ─────────────────────────────────────────
// Dark gradient full-width "BRIEF DEL DÍA" rail at the top of /ai. Pulls KPIs
// from `today.summary` and the day's narrative from `today.brief.summary`. The
// 3 follow-up question chips on the bottom-left submit straight into the chat
// composer via `onAskQuestion`.
// Build a data-driven headline that mirrors the design exactly:
//   "Día {tone}: {N} carros contra promedio de {X}. Ingresos {±Y%} vs. ayer."
// Numbers are embedded as colored spans up-front so there's no regex
// post-processing to mangle dates or stray digits in AI-generated text.
function buildBriefHeadline(opts) {
    const { cars, recentAvgCars, revDelta } = opts;
    const num = (s, color) => (_jsx("span", { className: "tabular-nums", style: { color, fontWeight: 800 }, children: s }));
    const tone = cars === 0
        ? 'sin actividad'
        : recentAvgCars != null && cars < recentAvgCars * 0.5
            ? 'tranquilo'
            : recentAvgCars != null && cars > recentAvgCars * 1.25
                ? 'fuerte'
                : 'estable';
    return (_jsxs(_Fragment, { children: ["D\u00EDa ", tone, ": ", num(`${cars} carro${cars === 1 ? '' : 's'}`, '#86efac'), recentAvgCars != null && (_jsxs(_Fragment, { children: [' ', "contra promedio de ", num(Math.round(recentAvgCars), '#fcd34d')] })), ".", revDelta != null && (_jsxs(_Fragment, { children: [' ', "Ingresos ", num(`${revDelta < 0 ? '−' : '+'}${Math.abs(revDelta)}%`, revDelta < 0 ? '#fca5a5' : '#86efac'), " vs. ayer."] }))] }));
}
// Pull "promedio reciente de X" out of the AI brief bullets so the headline can
// reference the real 30-day average rather than just yesterday's number.
function parseRecentAverage(summary) {
    if (!summary)
        return null;
    const m = summary.match(/promedio reciente de\s+\$?([\d,]+\.?\d*)/i);
    if (!m)
        return null;
    const n = Number(m[1].replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
}
function AiBriefHero({ today, loading, onReloadBrief, reloading, briefError, onAskQuestion, }) {
    const summaryLines = today?.brief ? aiSummaryLines(today.brief.summary) : [];
    const updatedAt = today?.brief?.createdAt
        ? new Date(today.brief.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })
        : null;
    const cars = today?.summary?.carsWashed ?? 0;
    const revenue = today?.summary?.ticketRevenue ?? 0;
    const result = today?.summary?.result ?? 0;
    const variance = today?.summary?.cashVariance ?? null;
    const pct = (curr, prev) => prev == null || prev === 0 ? null : Math.round(((curr - prev) / Math.abs(prev)) * 100);
    const carsDelta = pct(cars, today?.previousDay?.carsWashed);
    const revDelta = pct(revenue, today?.previousDay?.ticketRevenue);
    const resDelta = pct(result, today?.previousDay?.result);
    // Headline: built from data so date strings and AI title lines never sneak
    // into the colorizer. Falls back to yesterday's number when the AI brief
    // hasn't surfaced a recent average yet.
    const recentAvgCars = parseRecentAverage(today?.brief?.summary) ?? today?.previousDay?.carsWashed ?? null;
    const headlineNode = buildBriefHeadline({ cars, recentAvgCars, revDelta });
    // Fallback bullets used when AI brief is unavailable — keeps the hero populated
    // with the same narrative density the design shows.
    const fallbackBullets = [
        ['Carros lavados', `${cars} contra promedio reciente${today?.previousDay ? ` de ${today.previousDay.carsWashed}` : ''}`],
        ['Ingresos autos', `${money(revenue, 'MXN')}${today?.previousDay ? ` contra ${money(today.previousDay.ticketRevenue, 'MXN')}` : ''}`],
        ['Resultado', `${money(result, 'MXN')}${result < 0 ? ' · día en rojo' : ''}`],
        ['Diferencia caja', variance == null ? 'Pendiente de corte' : `${money(variance, 'MXN')} ${variance >= 0 ? 'sobrante' : 'faltante'}`],
    ];
    // Suggested questions — static for now; designs show 3 chips.
    const followUps = [
        '¿Por qué bajaron los ingresos hoy?',
        '¿Qué turno rindió mejor?',
        'Compara con el mismo día la semana pasada',
    ];
    return (_jsxs("div", { className: "relative overflow-hidden border border-white/[0.06] px-8 py-7 text-white", style: {
            borderRadius: 20,
            background: 'radial-gradient(120% 100% at 100% 0%, rgba(34,197,94,0.18), transparent 55%), linear-gradient(135deg, #0f0820 0%, #1a0f2e 40%, #1f3a2e 100%)',
            boxShadow: '0 24px 48px -20px rgba(15,23,42,0.45)',
        }, children: [_jsx("span", { "aria-hidden": true, className: "pointer-events-none absolute select-none uppercase", style: {
                    right: 28,
                    bottom: 18,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 900,
                    fontSize: 88,
                    letterSpacing: '-0.04em',
                    lineHeight: 1,
                    color: 'rgba(255,255,255,0.06)',
                }, children: "BRIEF" }), _jsx("span", { "aria-hidden": true, className: "pointer-events-none absolute inset-0", style: {
                    opacity: 0.06,
                    backgroundImage: 'radial-gradient(rgba(255,255,255,0.85) 1px, transparent 1px)',
                    backgroundSize: '22px 22px',
                } }), _jsxs("div", { className: "absolute flex items-center text-[10.5px] font-bold uppercase", style: { top: 22, right: 28, letterSpacing: '0.16em', color: 'rgba(255,255,255,0.32)' }, children: [_jsx("span", { children: "BRIEF" }), _jsx("span", { className: "mx-1.5 opacity-50", children: "\u00B7" }), _jsx("span", { children: "DEL D\u00CDA" })] }), _jsxs("div", { className: "relative grid items-start gap-7 lg:grid-cols-[1fr_320px]", children: [_jsxs("div", { children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-white/55", children: [_jsxs("span", { className: "relative flex h-2 w-2", children: [_jsx("span", { className: "absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/70" }), _jsx("span", { className: "relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(74,222,128,0.7)]" })] }), loading && !today
                                        ? 'GENERANDO BRIEF…'
                                        : updatedAt
                                            ? `NUEVO · ACTUALIZADO ${updatedAt}`
                                            : 'BRIEF EN ESPERA', _jsx("button", { type: "button", onClick: onReloadBrief, disabled: reloading, className: "ml-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-white/70 transition hover:bg-white/10 disabled:opacity-50", children: reloading ? 'Generando…' : '↻ Recargar' })] }), _jsx("h2", { className: "mt-3 text-white", style: {
                                    fontFamily: 'var(--font-display)',
                                    fontSize: 26,
                                    fontWeight: 800,
                                    lineHeight: 1.15,
                                    letterSpacing: '-0.025em',
                                    maxWidth: 560,
                                }, children: headlineNode }), _jsx("ul", { className: "mt-4 space-y-1.5 text-[12.5px] leading-relaxed text-white/80", children: (summaryLines.length > 0
                                    ? summaryLines.slice(0, 4).map((line) => {
                                        const idx = line.indexOf('·');
                                        return idx > 0
                                            ? [line.slice(0, idx).trim(), line.slice(idx + 1).trim()]
                                            : ['', line];
                                    })
                                    : fallbackBullets).map(([head, tail], i) => (_jsxs("li", { className: "flex items-start gap-2.5", children: [_jsx("span", { className: "mt-2 inline-block h-1 w-1 flex-none rounded-full bg-white/45" }), _jsxs("span", { children: [head && (_jsxs(_Fragment, { children: [_jsx("b", { className: "text-white", children: head }), _jsx("span", { className: "text-white/55", children: " \u00B7 " })] })), _jsx("span", { className: "text-white/75", children: tail })] })] }, i))) }), _jsx("div", { className: "mt-4 flex flex-wrap gap-1.5", children: followUps.map((q) => (_jsx("button", { type: "button", onClick: () => onAskQuestion(q), className: "rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[11.5px] font-semibold text-white transition hover:bg-white/15", children: q }, q))) }), briefError && (_jsx("p", { className: "mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-[11.5px] text-rose-200", children: briefError }))] }), _jsx("div", { className: "flex flex-col gap-2.5", children: [
                            { lbl: 'CARROS', val: String(cars), delta: carsDelta },
                            { lbl: 'INGRESOS', val: money(revenue, 'MXN'), delta: revDelta },
                            { lbl: 'RESULTADO', val: money(result, 'MXN'), delta: resDelta, valueColor: result >= 0 ? '#86efac' : '#fda4af' },
                            {
                                lbl: 'DIF. CAJA',
                                val: variance == null ? 'Pendiente' : money(variance, 'MXN'),
                                delta: null,
                                valueColor: variance == null ? 'rgba(255,255,255,0.55)' : variance >= 0 ? '#86efac' : '#fda4af',
                            },
                        ].map((r) => (_jsxs("div", { className: "flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2.5", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "text-[9.5px] font-bold uppercase tracking-[0.11em] text-white/55", children: r.lbl }), _jsx("div", { className: "font-display mt-0.5 text-[17px] font-extrabold tabular-nums tracking-[-0.02em]", style: { color: r.valueColor ?? '#fff' }, children: r.val })] }), _jsx("span", { className: `rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${r.delta == null
                                        ? 'bg-white/[0.08] text-white/55'
                                        : r.delta >= 0
                                            ? 'bg-emerald-500/20 text-emerald-200'
                                            : 'bg-rose-400/20 text-rose-200'}`, children: r.delta == null ? '—' : `${r.delta >= 0 ? '↑' : '↓'} ${Math.abs(r.delta)}%` })] }, r.lbl))) })] })] }));
}
function AiTodayCard({ today, loading, onReloadBrief, reloading, briefError, }) {
    const summaryLines = today?.brief ? aiSummaryLines(today.brief.summary) : [];
    return (_jsx(AiRailCard, { title: "Brief del d\u00EDa", rail: "from-violet-500 to-violet-700", action: (_jsx("button", { type: "button", onClick: onReloadBrief, disabled: reloading, className: "text-[11px] font-semibold text-primary-600 hover:text-primary-700 disabled:opacity-50", children: reloading ? 'Generando…' : '↻ Recargar' })), children: _jsxs("div", { className: "p-4 space-y-3", children: [loading && !today && (_jsxs(_Fragment, { children: [_jsx("div", { className: "grid grid-cols-2 gap-2", children: [0, 1, 2, 3].map((i) => (_jsxs("div", { className: "rounded-lg bg-ink-50/60 px-3 py-2", children: [_jsx("span", { className: "tl-metric-skeleton narrow" }), _jsx("div", { className: "mt-1.5", children: _jsx("span", { className: "tl-metric-skeleton wide" }) })] }, i))) }), _jsx("div", { className: "space-y-1.5", children: [0, 1, 2].map((i) => (_jsx("span", { className: "tl-metric-skeleton", style: { width: `${80 - i * 10}%`, display: 'block' } }, i))) })] })), briefError && _jsx("p", { className: "rounded-lg bg-bad-50 p-2 text-[12px] text-bad-700", children: briefError }), today && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-2 gap-2", children: [_jsxs("div", { className: "rounded-lg bg-ink-50/60 px-3 py-2", children: [_jsxs("div", { className: "flex items-center justify-between gap-1", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "Carros" }), _jsx(AiVsYesterday, { today: today.summary.carsWashed, yesterday: today.previousDay?.carsWashed })] }), _jsx("p", { className: "font-display text-[18px] font-bold leading-none tabular-nums text-ink-900 mt-0.5", children: today.summary.carsWashed })] }), _jsxs("div", { className: "rounded-lg bg-ink-50/60 px-3 py-2", children: [_jsxs("div", { className: "flex items-center justify-between gap-1", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "Resultado" }), _jsx(AiVsYesterday, { today: today.summary.result, yesterday: today.previousDay?.result, isMoney: true })] }), _jsx("p", { className: `font-display text-[18px] font-bold leading-none tabular-nums mt-0.5 ${today.summary.result >= 0 ? 'text-emerald-700' : 'text-rose-700'}`, children: money(today.summary.result, 'MXN') })] }), _jsxs("div", { className: "rounded-lg bg-ink-50/60 px-3 py-2", children: [_jsxs("div", { className: "flex items-center justify-between gap-1", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "Ingresos" }), _jsx(AiVsYesterday, { today: today.summary.ticketRevenue, yesterday: today.previousDay?.ticketRevenue, isMoney: true })] }), _jsx("p", { className: "font-display text-[18px] font-bold leading-none tabular-nums text-ink-900 mt-0.5", children: money(today.summary.ticketRevenue, 'MXN') })] }), _jsxs("div", { className: "rounded-lg bg-ink-50/60 px-3 py-2", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-400", children: "Dif. Caja" }), today.summary.cashVariance == null
                                            ? _jsx("p", { className: "font-display text-[15px] font-bold leading-none tabular-nums text-ink-400 mt-0.5", children: "Pendiente" })
                                            : _jsx("p", { className: `font-display text-[18px] font-bold leading-none tabular-nums mt-0.5 ${today.summary.cashVariance >= 0 ? 'text-emerald-700' : 'text-rose-700'}`, children: money(today.summary.cashVariance, 'MXN') })] })] }), summaryLines.length > 0 && (_jsx("ul", { className: "space-y-1 text-[12.5px] leading-5 text-ink-700", children: summaryLines.slice(0, 5).map((line, i) => (_jsxs("li", { className: "flex items-start gap-1.5", children: [_jsx("span", { className: "text-violet-400 mt-0.5", children: "\u00B7" }), line] }, i))) }))] }))] }) }));
}
// ── Alerts rail card ───────────────────────────────────────────
// Renders NEW + REVISED (acknowledged/dismissed) alerts behind a 4-tab filter
// (Todas / Críticas / Avisos / Revisadas) with tonal-gradient item cards.
// Each item has acknowledge/dismiss icon buttons and a "Preguntar al
// asistente →" link that pipes the alert title into the chat composer.
function AiAlertsCard({ alerts, revisedAlerts, loading, onAskQuestion, }) {
    const [filter, setFilter] = useState('ALL');
    if (loading && alerts.length === 0 && revisedAlerts.length === 0)
        return null;
    const newSorted = [...alerts].sort((a, b) => {
        const order = { CRITICAL: 0, WARNING: 1, INFO: 2 };
        return order[a.severity] - order[b.severity];
    });
    const counts = {
        ALL: newSorted.length,
        CRITICAL: newSorted.filter((a) => a.severity === 'CRITICAL').length,
        WARNING: newSorted.filter((a) => a.severity === 'WARNING').length,
        REVISED: revisedAlerts.length,
    };
    const visible = filter === 'ALL' ? newSorted
        : filter === 'REVISED' ? revisedAlerts
            : newSorted.filter((a) => a.severity === filter);
    if (!loading && counts.ALL === 0 && counts.REVISED === 0) {
        return (_jsx(AiRailCard, { title: "Alertas", rail: "from-emerald-400 to-emerald-600", children: _jsxs("div", { className: "p-4 flex items-center gap-2 text-[12.5px] text-good-700", children: [_jsx("span", { className: "flex h-5 w-5 items-center justify-center rounded-full bg-good-100 text-good-700", children: "\u2713" }), "Sin alertas para hoy."] }) }));
    }
    return (_jsxs(AiRailCard, { title: "Alertas", rail: "from-rose-400 to-rose-600", action: counts.ALL > 0 ? (_jsx("span", { className: "inline-flex items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10.5px] font-bold text-white tabular-nums", children: counts.ALL })) : null, children: [_jsx("div", { className: "flex flex-wrap items-center gap-1 border-b border-border-soft px-4 py-2.5", children: ([
                    { id: 'ALL', label: 'Todas', count: counts.ALL },
                    { id: 'CRITICAL', label: 'Críticas', count: counts.CRITICAL },
                    { id: 'WARNING', label: 'Avisos', count: counts.WARNING },
                    { id: 'REVISED', label: 'Revisadas', count: counts.REVISED },
                ]).map((t) => (_jsxs("button", { type: "button", onClick: () => setFilter(t.id), disabled: t.count === 0 && t.id !== 'ALL', className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${filter === t.id
                        ? 'bg-ink-900 text-white'
                        : 'bg-ink-50 text-ink-600 border border-border-soft hover:bg-ink-100 disabled:opacity-40 disabled:hover:bg-ink-50'}`, children: [t.label, _jsx("span", { className: `text-[10px] font-bold ${filter === t.id ? 'opacity-65' : 'opacity-60'}`, children: t.count })] }, t.id))) }), _jsxs("div", { className: "p-3 space-y-2 max-h-[460px] overflow-y-auto", children: [visible.map((a) => (_jsx(AiAlertItem, { insight: a, onAskQuestion: onAskQuestion }, a.id))), visible.length === 0 && (_jsx("p", { className: "px-2 py-6 text-center text-[12px] text-ink-400", children: filter === 'REVISED' ? 'Aún no hay alertas revisadas.' : 'Sin alertas de este tipo.' }))] })] }));
}
// Compact alert item with severity-tonal gradient, tag, title, summary, and the
// trio of actions: acknowledge (✓), dismiss (×), ask-the-assistant link. Used
// inside AiAlertsCard only.
function AiAlertItem({ insight, onAskQuestion }) {
    const queryClient = useQueryClient();
    const acknowledge = useMutation({
        mutationFn: () => api(`/api/v1/ai/insights/${insight.id}/acknowledge`, { method: 'POST' }),
        onSuccess: () => invalidateAi(queryClient),
    });
    const dismiss = useMutation({
        mutationFn: () => api(`/api/v1/ai/insights/${insight.id}/dismiss`, { method: 'POST' }),
        onSuccess: () => invalidateAi(queryClient),
    });
    const summaryLines = aiSummaryLines(insight.summary);
    const firstLine = summaryLines[0] ?? '';
    const busy = acknowledge.isPending || dismiss.isPending;
    const isRevised = insight.status !== 'NEW';
    const tone = insight.severity === 'CRITICAL' ? 'crit' :
        insight.severity === 'WARNING' ? 'warn' :
            'info';
    const toneStyles = {
        crit: {
            bg: 'linear-gradient(180deg, rgba(254,226,226,0.55), #fff 72%)',
            border: 'var(--bad-100, #fecaca)',
            tagBg: 'transparent',
            tagText: 'var(--bad-700, #b91c1c)',
        },
        warn: {
            bg: 'linear-gradient(180deg, rgba(254,243,199,0.55), #fff 72%)',
            border: 'var(--warn-100, #fde68a)',
            tagBg: 'transparent',
            tagText: 'var(--warn-700, #b45309)',
        },
        info: {
            bg: 'linear-gradient(180deg, rgba(219,234,254,0.55), #fff 72%)',
            border: 'var(--info-100, #bfdbfe)',
            tagBg: 'transparent',
            tagText: 'var(--info-700, #1d4ed8)',
        },
    };
    const s = toneStyles[tone];
    return (_jsxs("article", { className: "relative rounded-xl px-3.5 py-3", style: { background: s.bg, border: `1px solid ${s.border}` }, children: [_jsxs("div", { className: "mb-1 flex items-center justify-between gap-2", children: [_jsxs("span", { className: "text-[9.5px] font-bold uppercase tracking-[0.11em]", style: { color: s.tagText }, children: [featureLabel(insight.featureType), isRevised && _jsxs("span", { className: "ml-1 opacity-60", children: ["\u00B7 ", statusLabel(insight.status).toUpperCase()] }), !isRevised && _jsx("span", { className: "ml-1 opacity-60", children: "\u00B7 NUEVO" })] }), !isRevised && (_jsxs("div", { className: "flex gap-1", children: [_jsx("button", { type: "button", onClick: () => acknowledge.mutate(), disabled: busy, title: "Marcar como revisada", "aria-label": "Marcar como revisada", className: "inline-flex h-5 w-5 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-white hover:text-emerald-700 disabled:opacity-40", children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("polyline", { points: "20 6 9 17 4 12" }) }) }), _jsx("button", { type: "button", onClick: () => dismiss.mutate(), disabled: busy, title: "Descartar", "aria-label": "Descartar", className: "inline-flex h-5 w-5 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-white hover:text-rose-700 disabled:opacity-40", children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M18 6L6 18M6 6l12 12" }) }) })] }))] }), _jsx("h4", { className: "font-display text-[13px] font-extrabold tracking-[-0.01em] text-ink-900 leading-snug", children: insight.title }), firstLine && (_jsx("p", { className: "mt-1 text-[11.5px] leading-snug text-ink-700", children: firstLine })), onAskQuestion && (_jsx("button", { type: "button", onClick: () => onAskQuestion(`Explícame esta alerta: ${insight.title}`), className: "mt-1.5 inline-flex items-center bg-transparent p-0 text-[11px] font-bold text-primary-700 transition-colors hover:text-primary-800", children: "Preguntar al asistente \u2192" })), (acknowledge.error || dismiss.error) && (_jsx("p", { className: "mt-2 rounded bg-bad-50 px-2 py-1 text-[11px] text-bad-700", children: (acknowledge.error || dismiss.error).message }))] }));
}
// ── Insights guardados rail card ───────────────────────────────
// Replaces the prior "Bitácora reciente". Shows recent non-alert insights with
// a mono date badge + title + meta + star toggle, separated by dashed rules.
function AiHistoryCard({ rows, loading }) {
    if (loading || rows.length === 0)
        return null;
    const items = rows.slice(0, 8);
    return (_jsx(AiRailCard, { title: "Insights guardados", subtitle: "Briefs y respuestas marcadas para revisar luego", rail: "from-emerald-400 to-emerald-600", action: _jsx("span", { className: "inline-flex items-center justify-center rounded-full bg-ink-100 px-1.5 py-0.5 text-[10.5px] font-bold text-ink-700 tabular-nums", children: items.length }), children: _jsx("ul", { className: "px-4 py-2", children: items.map((insight, i) => {
                const d = new Date(insight.createdAt);
                const day = String(d.getDate()).padStart(2, '0');
                const month = d.toLocaleString('es-MX', { month: 'short' }).replace('.', '').toUpperCase();
                const summaryFirst = aiSummaryLines(insight.summary)[0] ?? '';
                return (_jsxs("li", { className: "flex items-start gap-3 py-2.5", style: { borderBottom: i === items.length - 1 ? 'none' : '1px dashed var(--border-soft)' }, children: [_jsxs("span", { className: "font-mono tabular-nums shrink-0 text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-500", style: { width: 48 }, children: [day, " ", month] }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-[12.5px] font-bold leading-snug text-ink-900", children: insight.title }), summaryFirst && (_jsx("p", { className: "mt-0.5 truncate text-[11px] text-ink-500", children: summaryFirst }))] }), _jsx("button", { type: "button", title: "Destacar", "aria-label": "Destacar insight", className: "shrink-0 bg-transparent text-[13px] text-ink-400 transition-colors hover:text-amber-500", children: "\u2605" })] }, insight.id));
            }) }) }));
}
function NewTicketScreen() {
    const navigate = useNavigate();
    return (_jsx(TicketWorkspace, { mode: "create", onSaved: () => navigate('/tickets') }));
}
function usePhaseData() {
    const businessDays = useQuery({
        queryKey: ['business-days', today],
        queryFn: () => api(`/api/v1/business-days?from=${today}&to=${today}`),
    });
    const currentBusinessDay = businessDays.data?.find((day) => day.status === 'OPEN');
    const shifts = useQuery({
        queryKey: ['shifts', currentBusinessDay?.id],
        enabled: Boolean(currentBusinessDay?.id),
        queryFn: () => api(`/api/v1/shifts?business_day_id=${currentBusinessDay.id}`),
    });
    const services = useQuery({
        queryKey: ['service-types'],
        queryFn: () => api('/api/v1/service-types'),
    });
    const sizes = useQuery({
        queryKey: ['vehicle-sizes'],
        queryFn: () => api('/api/v1/vehicle-sizes'),
    });
    const prices = useQuery({
        queryKey: ['service-prices', currentBusinessDay?.businessDate ?? today],
        queryFn: () => api(`/api/v1/service-prices?effective_on=${currentBusinessDay?.businessDate ?? today}`),
    });
    const employees = useQuery({
        queryKey: ['employees', 'active'],
        queryFn: () => api('/api/v1/employees?active=true'),
    });
    return {
        businessDays,
        currentBusinessDay,
        shifts,
        services,
        sizes,
        prices,
        employees,
    };
}
function toLocalTimeValue(isoString) {
    const d = isoString ? new Date(isoString) : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localTimeToIso(timeStr, baseDate) {
    return new Date(`${baseDate}T${timeStr}:00`).toISOString();
}
function paymentLabel(method) {
    if (method === 'CARD')
        return 'Tarjeta';
    if (method === 'TRANSFER')
        return 'Depósito';
    return 'Efectivo';
}
/**
 * Read-only summary of a saved ticket. Hero + Panel-wrapped detail sections.
 * The Desglose section uses the same `tl-receipt` markup as the create form's
 * live preview so the saved ticket feels like the printed version of what was
 * captured. Managers get an "Editar" button that flips the parent modal into
 * edit mode.
 */
function TicketDetail({ ticket, onEdit, onVoid, canEdit, }) {
    const lavadores = ticket.assignments.map((a) => a.employeeName);
    const basePrice = ticket.originalPriceAmount != null
        ? Number(ticket.originalPriceAmount)
        : Number(ticket.priceAmount);
    const override = ticket.priceOverride != null ? Number(ticket.priceOverride) : null;
    const surcharge = ticket.surchargeAmount != null ? Number(ticket.surchargeAmount) : 0;
    const discountPct = Number(ticket.discountPercent ?? 0);
    const finalAmount = Number(ticket.priceAmount);
    const extras = ticket.extras ?? [];
    const extrasSum = extras.reduce((sum, e) => sum + Number(e.amount), 0);
    // Anything the base + listed extras don't account for (a discount, a manual
    // tweak). Shown as its own signed line so base + extras + residual = total.
    const extrasResidual = Math.round((finalAmount - basePrice - extrasSum) * 100) / 100;
    const isVoid = ticket.status === 'VOIDED';
    const hasMotivos = ticket.courtesy
        || (ticket.courtesyReason && ticket.courtesyReason.trim().length > 0)
        || (ticket.discountReason && ticket.discountReason.trim().length > 0 && discountPct > 0)
        || (ticket.surchargeReason && ticket.surchargeReason.trim().length > 0 && surcharge > 0);
    const heroGradient = isVoid
        ? 'radial-gradient(circle at 100% 0%, rgba(248,113,113,0.12), transparent 55%), linear-gradient(140deg, #1f2937 0%, #374151 60%, #4b5563 130%)'
        : ticket.courtesy
            ? 'radial-gradient(circle at 100% 0%, rgba(251,191,36,0.18), transparent 55%), linear-gradient(140deg, #5a3210 0%, #8a4d10 60%, #b8731c 130%)'
            : 'radial-gradient(circle at 100% 0%, rgba(34,197,94,0.16), transparent 55%), linear-gradient(140deg, #15091f 0%, #2f164a 55%, #1a6f2f 130%)';
    return (_jsxs("section", { className: "space-y-3", "data-testid": "ticket-detail", children: [_jsxs("header", { className: "relative overflow-hidden rounded-2xl px-6 py-5 text-white shadow-md", style: { background: heroGradient }, children: [_jsx("div", { "aria-hidden": true, className: "pointer-events-none absolute inset-0 opacity-[0.07]", style: {
                            backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.95) 1px, transparent 1px)',
                            backgroundSize: '18px 18px',
                        } }), _jsxs("div", { className: "relative flex items-start justify-between gap-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/55", children: ["Ticket ", ticket.internalRef ? `· Nº ${ticket.internalRef}` : `· ${ticket.notaNumber}`] }), _jsxs("h2", { className: "mt-1.5 truncate font-display text-[22px] font-bold leading-[1.15] tracking-[-0.025em]", children: [ticket.serviceTypeName, " ", _jsx("span", { className: "text-white/50", children: "\u00B7" }), " ", ticket.vehicleSizeName] }), _jsx("p", { className: "mt-1.5 text-[12.5px] font-medium text-white/65", children: formatDateTime(ticket.occurredAt ?? ticket.createdAt) })] }), _jsx("span", { className: `shrink-0 rounded-full px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.1em] backdrop-blur-sm ${isVoid ? 'bg-red-500/25 text-red-100 ring-1 ring-red-300/40'
                                    : ticket.courtesy ? 'bg-amber-200/25 text-amber-50 ring-1 ring-amber-200/40'
                                        : 'bg-emerald-400/20 text-emerald-50 ring-1 ring-emerald-300/40'}`, children: isVoid ? 'Cancelado' : ticket.courtesy ? 'Cortesía' : 'Activo' })] }), _jsxs("div", { className: "relative my-4", children: [_jsx("div", { className: "absolute -left-7 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-ink-50" }), _jsx("div", { className: "absolute -right-7 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-ink-50" }), _jsx("div", { className: "border-t border-dashed border-white/25" })] }), _jsxs("div", { className: "relative flex items-end justify-between gap-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/55", children: ticket.courtesy ? 'Sin cobro' : 'Total cobrado' }), _jsx("p", { className: "font-display text-[40px] font-black leading-none tracking-[-0.035em]", style: { fontVariantNumeric: 'tabular-nums' }, children: ticket.courtesy ? 'GRATIS' : money(finalAmount, ticket.currency) })] }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/55", children: "Pago" }), _jsx("p", { className: "mt-0.5 text-[14px] font-semibold", children: ticket.courtesy ? 'N/A' : paymentLabel(ticket.paymentMethod) })] })] })] }), _jsxs(Panel, { title: "Detalles del servicio", children: [_jsxs("div", { className: "tl-srow", children: [_jsx("span", { className: "k", children: "Lavadores" }), _jsx("span", { className: "v", children: lavadores.length > 0 ? (_jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(Avatars, { names: lavadores, max: 5 }), _jsx("span", { className: "text-[12.5px] font-medium text-ink-700", children: lavadores.join(', ') })] })) : (_jsx("span", { className: "italic text-ink-400", children: "Ninguno" })) })] }), _jsxs("div", { className: "tl-srow", children: [_jsx("span", { className: "k", children: "Descripci\u00F3n del veh\u00EDculo" }), _jsx("span", { className: "v", children: ticket.vehicleDescription || _jsx("span", { className: "italic text-ink-400", children: "\u2014" }) })] }), ticket.internalRef && (_jsxs("div", { className: "tl-srow", children: [_jsx("span", { className: "k", children: "No. de nota" }), _jsx("span", { className: "v font-mono", children: ticket.internalRef })] }))] }), !ticket.courtesy && (_jsxs("div", { className: "tl-receipt", children: [_jsxs("div", { className: "head", children: [_jsx("h4", { children: "Desglose del precio" }), _jsx("span", { children: ticket.currency })] }), _jsx("hr", {}), extras.length > 0 ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ln", children: [_jsx("span", { children: "Precio base" }), _jsx("b", { children: money(basePrice, ticket.currency) })] }), extras.map((e) => (_jsxs("div", { className: "ln", children: [_jsxs("span", { children: ["+ ", e.name] }), _jsxs("b", { style: { color: 'var(--warn-700)' }, children: ["+", money(Number(e.amount), ticket.currency)] })] }, e.serviceTypeId))), extrasResidual !== 0 && (_jsxs("div", { className: "ln", children: [_jsx("span", { children: extrasResidual < 0 ? 'Descuento / ajuste' : 'Cargo extra' }), _jsxs("b", { style: { color: extrasResidual < 0 ? 'var(--good-700)' : 'var(--warn-700)' }, children: [extrasResidual < 0 ? '−' : '+', money(Math.abs(extrasResidual), ticket.currency)] })] }))] })) : override != null ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ln", children: [_jsx("span", { children: "Precio especial" }), _jsx("b", { children: money(override, ticket.currency) })] }), _jsx("p", { className: "text-[10.5px] italic text-ink-400", children: "Override manual \u2014 sin descuento/cargo aplicado" })] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ln", children: [_jsx("span", { children: "Precio base" }), _jsx("b", { children: money(basePrice, ticket.currency) })] }), discountPct > 0 && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ln", children: [_jsxs("span", { children: ["Descuento ", discountPct, "%"] }), _jsxs("b", { style: { color: 'var(--good-700)' }, children: ["\u2212", money(basePrice * discountPct / 100, ticket.currency)] })] }), ticket.discountReason && (_jsxs("p", { className: "-mt-1 pl-1 text-[10.5px] italic text-ink-400", children: ["\u21B3 ", ticket.discountReason] }))] })), surcharge > 0 && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ln", children: [_jsx("span", { children: "Cargo extra" }), _jsxs("b", { style: { color: 'var(--warn-700)' }, children: ["+", money(surcharge, ticket.currency)] })] }), ticket.surchargeReason && (_jsxs("p", { className: "-mt-1 pl-1 text-[10.5px] italic text-ink-400", children: ["\u21B3 ", ticket.surchargeReason] }))] }))] })), _jsx("hr", {}), _jsxs("div", { className: "ln tot", children: [_jsx("span", { children: "Total" }), _jsx("b", { children: money(finalAmount, ticket.currency) })] })] })), ticket.assignments.length > 0 && ticket.assignments.some((a) => a.estimatedEarning != null) && (_jsxs(Panel, { title: "Pago a lavadores \u00B7 estimado", children: [_jsx("div", { className: "space-y-1.5", children: ticket.assignments.map((a) => (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsxs("span", { className: "inline-flex min-w-0 items-center gap-2", children: [_jsx(Avatars, { names: [a.employeeName], max: 1 }), _jsx("span", { className: "truncate text-[12.5px] font-medium text-ink-700", children: a.employeeName }), _jsxs("span", { className: "shrink-0 text-[11px] text-ink-400", children: ["\u00B7 ", Number(a.sharePct), "% del carro"] })] }), _jsx("b", { className: "shrink-0 text-[13px] text-ink-800", style: { fontVariantNumeric: 'tabular-nums' }, children: a.estimatedEarning != null
                                        ? `~${money(Number(a.estimatedEarning), ticket.currency)}`
                                        : '—' })] }, a.employeeId))) }), _jsx("p", { className: "mt-2 text-[10.5px] italic leading-snug text-ink-400", children: "Pago fijo por carro, no porcentaje. Estimado \u2014 las faltas de la semana pueden bajar la tarifa (a $15 o $10 por carro)." })] })), hasMotivos && (_jsx(Panel, { title: "Motivos registrados", children: _jsxs("div", { className: "space-y-2.5", children: [ticket.courtesy && (_jsxs("div", { className: "flex gap-3 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3.5 py-2.5", children: [_jsx("div", { className: "w-0.5 self-stretch rounded-full bg-amber-400" }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "text-[10.5px] font-bold uppercase tracking-[0.1em] text-amber-700", children: "Cortes\u00EDa" }), _jsx("p", { className: "mt-0.5 text-[13px] leading-snug text-amber-900", children: ticket.courtesyReason || _jsx("span", { className: "italic text-amber-600", children: "Sin motivo registrado" }) })] })] })), ticket.discountReason && discountPct > 0 && (_jsxs("div", { className: "flex gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3.5 py-2.5", children: [_jsx("div", { className: "w-0.5 self-stretch rounded-full bg-emerald-500" }), _jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "text-[10.5px] font-bold uppercase tracking-[0.1em] text-emerald-700", children: ["Motivo del descuento \u00B7 ", discountPct, "%"] }), _jsx("p", { className: "mt-0.5 text-[13px] leading-snug text-emerald-900", children: ticket.discountReason })] })] })), ticket.surchargeReason && surcharge > 0 && (_jsxs("div", { className: "flex gap-3 rounded-xl border border-amber-200/70 bg-amber-50/50 px-3.5 py-2.5", children: [_jsx("div", { className: "w-0.5 self-stretch rounded-full bg-amber-500" }), _jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "text-[10.5px] font-bold uppercase tracking-[0.1em] text-amber-700", children: ["Motivo del cargo \u00B7 ", money(surcharge, ticket.currency)] }), _jsx("p", { className: "mt-0.5 text-[13px] leading-snug text-amber-900", children: ticket.surchargeReason })] })] }))] }) })), ticket.notes && (_jsx(Panel, { title: "Notas internas", children: _jsx("p", { className: "whitespace-pre-wrap text-[13px] leading-relaxed text-ink-800", children: ticket.notes }) })), isVoid && (_jsxs("div", { className: "flex gap-3 rounded-2xl border border-red-200 bg-red-50/60 px-4 py-3", children: [_jsx("div", { className: "w-0.5 self-stretch rounded-full bg-red-500" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-[10.5px] font-bold uppercase tracking-[0.1em] text-red-700", children: "Ticket cancelado" }), _jsx("p", { className: "mt-0.5 text-[13px] leading-snug text-red-900", children: ticket.voidReason || _jsx("span", { className: "italic text-red-500", children: "Sin motivo registrado" }) }), ticket.voidedAt && (_jsxs("p", { className: "mt-1 text-[11px] text-red-600", children: ["Cancelado el ", formatDateTime(ticket.voidedAt)] }))] })] })), _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border-soft bg-ink-50/40 px-4 py-2.5 text-[11px] text-ink-500", children: [_jsxs("span", { className: "inline-flex items-center gap-1.5", children: [_jsx("span", { className: "h-1 w-1 rounded-full bg-ink-400" }), "Capturado \u00B7 ", formatDateTime(ticket.createdAt)] }), ticket.updatedAt && ticket.updatedAt !== ticket.createdAt && (_jsxs("span", { className: "inline-flex items-center gap-1.5", children: [_jsx("span", { className: "h-1 w-1 rounded-full bg-ink-400" }), "\u00DAltima edici\u00F3n \u00B7 ", formatDateTime(ticket.updatedAt)] }))] }), canEdit && (onEdit || onVoid) && !isVoid && (_jsxs("div", { className: "flex flex-wrap justify-end gap-2 border-t border-border-soft pt-3", children: [onVoid && _jsx(Button, { kind: "ghost", onClick: onVoid, children: "Cancelar ticket" }), onEdit && _jsx(Button, { kind: "primary", onClick: onEdit, children: "Editar ticket" })] }))] }));
}
/** Small accent-rail + numbered chip + label used by TicketWorkspace sections. */
function SectionLabel({ num, text, extra, accent = 'purple' }) {
    const accentColor = accent === 'purple' ? 'var(--primary-600)'
        : accent === 'emerald' ? 'var(--brand-green)'
            : accent === 'amber' ? 'var(--warn-500)'
                : 'var(--ink-700)';
    return (_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "h-4 w-0.5 rounded", style: { background: accentColor } }), _jsx("span", { className: "flex h-[18px] w-[18px] items-center justify-center rounded-[5px] font-display text-[10px] font-bold text-white", style: { background: accentColor }, children: num }), _jsx("span", { className: "text-[10.5px] font-bold uppercase tracking-[0.10em] text-ink-700", children: text }), extra && _jsx("span", { className: "text-[11px] font-medium text-ink-500", children: extra })] }));
}
/** A k/v row inside the dark TicketWorkspace sidecar ledger. */
function SidecarLine({ k, v }) {
    return (_jsxs("div", { className: "flex items-center justify-between gap-3 text-[12.5px]", children: [_jsx("span", { className: "text-white/55", children: k }), _jsx("span", { className: "min-w-0 text-right", children: v })] }));
}
/** Keyboard shortcut hint with one or more <kbd> pills + a label. */
function KbdHint({ keys, label, sep }) {
    return (_jsxs("span", { className: "inline-flex items-center gap-1", children: [keys.map((k, i) => (_jsxs("span", { className: "inline-flex items-center gap-1", children: [i > 0 && _jsx("span", { className: "text-ink-300", children: sep ?? '/' }), _jsx("kbd", { className: "inline-block min-w-[14px] rounded border border-border-soft bg-white px-1.5 text-center font-mono text-[10px] font-semibold text-ink-700", children: k })] }, i))), _jsx("span", { className: "text-ink-500", children: label })] }));
}
const PROMO_OPTS = [
    { id: 'cortesia', label: 'Cortesía', dot: '#f59e0b', bg: 'var(--warn-50)', tx: 'var(--warn-700)', br: '#f59e0b' },
    { id: 'frecuente', label: 'Cliente frecuente', dot: '#8b5cf6', bg: 'var(--primary-50)', tx: 'var(--primary-700)', br: '#8b5cf6' },
];
function TicketPromoSelector({ active, onPick }) {
    const [open, setOpen] = useState(false);
    const activeOpt = PROMO_OPTS.find((o) => o.id === active) ?? null;
    return (_jsxs("div", { style: { display: 'inline-flex', alignItems: 'center', gap: 6 }, children: [_jsxs("button", { type: "button", onClick: () => setOpen((v) => !v), className: "tl2-press", style: {
                    display: 'inline-flex', alignItems: 'center', gap: 7,
                    padding: '7px 13px', borderRadius: 999, flex: '0 0 auto',
                    border: `1px solid ${activeOpt ? activeOpt.br : 'var(--border-strong)'}`,
                    background: activeOpt ? activeOpt.bg : '#fff',
                    color: activeOpt ? activeOpt.tx : 'var(--ink-700)',
                    fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                    boxShadow: open ? '0 6px 16px -8px rgba(15,23,42,0.3)' : 'none',
                    transition: 'all .22s ease',
                }, children: [_jsx("span", { style: { display: 'inline-flex', gap: 3, alignItems: 'center' }, children: activeOpt
                            ? _jsx("span", { style: { width: 8, height: 8, borderRadius: 999, background: activeOpt.dot } })
                            : PROMO_OPTS.map((o) => _jsx("span", { style: { width: 5, height: 5, borderRadius: 999, background: o.dot } }, o.id)) }), activeOpt ? activeOpt.label : 'Promos', _jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round", style: { transition: 'transform .25s ease', transform: open ? 'rotate(180deg)' : 'none', opacity: 0.6 }, children: _jsx("path", { d: "M6 9l6 6 6-6" }) })] }), PROMO_OPTS.map((o, i) => {
                const isActive = o.id === active;
                return (_jsxs("button", { type: "button", onClick: () => { onPick(o.id); setOpen(false); }, className: "tl2-press", style: {
                        display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, borderRadius: 999, flex: '0 0 auto',
                        whiteSpace: 'nowrap', overflow: 'hidden', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                        border: `1px solid ${isActive ? o.br : 'transparent'}`,
                        background: isActive ? o.dot : o.bg,
                        color: isActive ? '#fff' : o.tx,
                        maxWidth: open ? 150 : 0,
                        paddingLeft: open ? 13 : 0,
                        paddingRight: open ? 13 : 0,
                        marginLeft: open ? 0 : -6,
                        opacity: open ? 1 : 0,
                        transform: open ? 'translateX(0) scale(1)' : 'translateX(-10px) scale(0.7)',
                        pointerEvents: open ? 'auto' : 'none',
                        boxShadow: isActive && open ? `0 6px 16px -8px ${o.dot}` : 'none',
                        transition: `all .32s cubic-bezier(.34,1.56,.64,1) ${open ? i * 60 : (2 - i) * 45}ms`,
                    }, children: [_jsx("span", { style: { width: 7, height: 7, borderRadius: 999, background: isActive ? '#fff' : o.dot, flex: '0 0 auto' } }), o.label, isActive && (_jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round", style: { marginLeft: -1 }, children: _jsx("path", { d: "M5 12l5 5L20 7" }) }))] }, o.id));
            })] }));
}
function TicketWorkspace({ mode, ticket, onSaved, readOnly, }) {
    const queryClient = useQueryClient();
    const [toast, setToast] = useState(null);
    const [lavadorQuery, setLavadorQuery] = useState('');
    const [washerFocus, setWasherFocus] = useState(false);
    // Oferta = loyalty stamp card. Customer brings back N previous nota
    // receipts; 5 notas = half wash off, 10 notas = full wash free. We store
    // the mode locally and translate to discount/courtesy on the underlying
    // form fields so the backend stays unchanged. (Legacy tickets used a
    // "Prepago:" reason prefix for this — parse it for back-compat on load.)
    const [ofertaMode, setOfertaMode] = useState(() => {
        const dr = ticket?.discountReason ?? '';
        const cr = ticket?.courtesyReason ?? '';
        if (cr.startsWith('Oferta') || cr.startsWith('Prepago'))
            return '10';
        if (dr.startsWith('Oferta') || (dr.startsWith('Prepago') && !dr.startsWith('Prepago: nota')))
            return '5';
        return 'none';
    });
    const [ofertaOpen, setOfertaOpen] = useState(false);
    // Lealtad — customer search picker on the ticket form. Search state lives
    // here; the form-dependent selection lookup happens below after `form` is built.
    const [cliQuery, setCliQuery] = useState('');
    const cliResultsQ = useQuery({
        queryKey: ['customers', 'ticket-picker', cliQuery],
        enabled: cliQuery.trim().length >= 2,
        queryFn: () => api(`/api/v1/customers?q=${encodeURIComponent(cliQuery.trim())}`),
    });
    // Precio Especial multi-pick. Cashier ticks N extras (Encerado, Pulido,
    // Lav.Interior) and the picker accumulates base + sum(extras) into
    // priceOverride. Selecting nothing = no override = catalog price applies.
    // No round-trip yet for edits: when editing an existing ticket the
    // override is preserved as a single number; the cashier can re-pick if
    // they want to itemize again.
    const [selectedExtraIds, setSelectedExtraIds] = useState(new Set());
    const [showAdvanced, setShowAdvanced] = useState(() => Boolean(ticket && ((ticket.discountPercent ?? 0) > 0 ||
        ticket.courtesy ||
        ticket.priceOverride != null)));
    const data = usePhaseData();
    const openShifts = (data.shifts.data ?? []).filter((shift) => shift.status === 'OPEN');
    const defaultShift = openShifts[0];
    // Stable defaults — only recomputed when ticket.id changes to prevent form reset on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const formDefaults = useMemo(() => ({
        businessDayId: ticket?.businessDayId ?? data.currentBusinessDay?.id ?? 0,
        shiftId: ticket?.shiftId ?? defaultShift?.id ?? 0,
        serviceTypeId: ticket?.serviceTypeId ?? 0,
        vehicleSizeId: ticket?.vehicleSizeId ?? 0,
        paymentMethod: (ticket?.paymentMethod ?? 'CASH'),
        vehicleDescription: ticket?.vehicleDescription ?? '',
        notes: ticket?.notes ?? '',
        courtesy: ticket?.courtesy ?? false,
        courtesyReason: ticket?.courtesyReason ?? '',
        discountPercent: ticket?.discountPercent ?? 0,
        employeeIds: ticket?.assignments.map((a) => a.employeeId) ?? [],
        occurredAt: toLocalTimeValue(ticket?.occurredAt),
        internalRef: ticket?.internalRef ?? '',
        priceOverride: (ticket?.priceOverride ? Number(ticket.priceOverride) : ''),
        surchargeAmount: (ticket?.surchargeAmount && Number(ticket.surchargeAmount) > 0
            ? Number(ticket.surchargeAmount) : ''),
        surchargeReason: ticket?.surchargeReason ?? '',
        discountReason: ticket?.discountReason ?? '',
        prepagoActive: Boolean(ticket?.discountReason?.startsWith('Prepago: nota')),
        customerId: (ticket?.customerId ?? ''),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [ticket?.id]);
    const form = useForm({
        resolver: zodResolver(ticketSchema),
        defaultValues: formDefaults,
    });
    // Lealtad — read the currently selected customer so we can render its
    // punch progress and surface "Aplicar mitad" / "Aplicar gratis" suggestions.
    const selectedCustomerId = form.watch('customerId') || null;
    const selectedCustomerQ = useQuery({
        queryKey: ['customers', 'detail', selectedCustomerId],
        enabled: Boolean(selectedCustomerId),
        queryFn: () => api('/api/v1/customers').then((rows) => rows.find((c) => c.id === selectedCustomerId) ?? null),
    });
    const selectedCustomer = selectedCustomerQ.data ?? null;
    // Prepaid packages for the selected customer + which one (if any) is being redeemed.
    const [redeemPackageId, setRedeemPackageId] = useState(null);
    const customerPackagesQ = useQuery({
        queryKey: ['customer-packages', selectedCustomerId],
        enabled: Boolean(selectedCustomerId),
        queryFn: () => api(`/api/v1/customers/${selectedCustomerId}/packages`),
    });
    const activePackages = (customerPackagesQ.data ?? []).filter((p) => p.status === 'ACTIVE' && p.remaining > 0);
    const redeemPackage = activePackages.find((p) => p.id === redeemPackageId) ?? null;
    // Drop the redemption if the customer changes/clears.
    useEffect(() => { setRedeemPackageId(null); }, [selectedCustomerId]);
    // Reset when navigating between tickets in edit mode
    useEffect(() => {
        form.reset(formDefaults);
        // Re-seed the extras chip selection from the notes markers ("+ Encerado",
        // "+ Pulido", …) that the chip picker writes on save. Empty Set when
        // loading a legacy ticket without markers — the cashier can re-pick if
        // they want to itemize. Without this, the lit chips from a prior ticket
        // would persist into the next one.
        const markers = ticket?.notes ?? '';
        const extras = (data.services.data ?? []).filter((s) => s.category === 'EXTRA');
        const next = new Set();
        for (const e of extras) {
            const re = new RegExp(`\\+\\s*${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
            if (re.test(markers))
                next.add(e.id);
        }
        setSelectedExtraIds(next);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ticket?.id, data.services.data]);
    // Populate async catalog IDs for create mode once queries resolve
    useEffect(() => {
        if (mode !== 'create')
            return;
        if (data.currentBusinessDay?.id && !form.getValues('businessDayId')) {
            form.setValue('businessDayId', data.currentBusinessDay.id);
        }
        if (defaultShift?.id && !form.getValues('shiftId')) {
            form.setValue('shiftId', defaultShift.id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data.currentBusinessDay?.id, defaultShift?.id]);
    const watched = form.watch();
    const livePrice = useMemo(() => {
        if (watched.courtesy)
            return 0;
        // Package redemption: base wash is prepaid; charge only the size difference
        // when today's car is bigger than the package's locked size (else $0).
        if (redeemPackage) {
            const base = (data.prices.data ?? []).find((price) => price.serviceTypeId === Number(watched.serviceTypeId) &&
                price.vehicleSizeId === Number(watched.vehicleSizeId) &&
                price.currency === 'MXN')?.amount;
            if (base === undefined)
                return undefined;
            return Math.max(0, Math.round((base - redeemPackage.unitPrice) * 100) / 100);
        }
        // Prepago: only the typed extra is charged (the base was paid at sale). 0 = fully covered.
        if (watched.prepagoActive) {
            const extra = watched.priceOverride !== '' && watched.priceOverride != null
                ? Number(watched.priceOverride) : 0;
            return Math.round(extra * 100) / 100;
        }
        // Price override wins outright — backend uses it as-is, no discount or surcharge applied.
        const override = watched.priceOverride !== '' && watched.priceOverride != null
            ? Number(watched.priceOverride) : undefined;
        if (override !== undefined && override > 0) {
            return Math.round(override * 100) / 100;
        }
        const base = (data.prices.data ?? []).find((price) => price.serviceTypeId === Number(watched.serviceTypeId) &&
            price.vehicleSizeId === Number(watched.vehicleSizeId) &&
            price.currency === 'MXN')?.amount;
        if (base === undefined)
            return undefined;
        const pct = watched.discountPercent ?? 0;
        const afterDiscount = pct > 0 ? base * (1 - pct / 100) : base;
        const surcharge = watched.surchargeAmount !== '' && watched.surchargeAmount != null
            ? Number(watched.surchargeAmount) : 0;
        return Math.round((afterDiscount + (surcharge > 0 ? surcharge : 0)) * 100) / 100;
    }, [data.prices.data, watched.courtesy, watched.prepagoActive, watched.serviceTypeId, watched.vehicleSizeId,
        watched.discountPercent, watched.surchargeAmount, watched.priceOverride, redeemPackage]);
    const save = useMutation({
        mutationFn: (values) => {
            const prepago = values.prepagoActive === true;
            const prepagoNota = (values.internalRef ?? '').trim();
            const prepagoExtra = values.priceOverride !== '' && values.priceOverride != null ? Number(values.priceOverride) : 0;
            // An empty priceOverride coerces to 0 via the schema, so only a positive
            // value counts as a real manual override. Normal tickets must omit it and
            // keep the server-resolved price — a 0 override would force the ticket to
            // $0.00 under the backend's `>= 0` guard. (Prepago intentionally sends 0.)
            const override = prepago
                ? prepagoExtra
                : (values.priceOverride !== '' && values.priceOverride != null && Number(values.priceOverride) > 0
                    ? Number(values.priceOverride) : undefined);
            const surcharge = !values.courtesy && !prepago && values.surchargeAmount !== '' && values.surchargeAmount != null
                ? Number(values.surchargeAmount) : 0;
            const baseDate = mode === 'edit' && ticket?.occurredAt
                ? (() => { const d = new Date(ticket.occurredAt); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })()
                : (data.currentBusinessDay?.businessDate ?? today);
            const payload = {
                businessDayId: Number(values.businessDayId),
                shiftId: Number(values.shiftId),
                serviceTypeId: Number(values.serviceTypeId),
                vehicleSizeId: Number(values.vehicleSizeId),
                currency: 'MXN',
                paymentMethod: values.courtesy ? 'CASH' : values.paymentMethod,
                vehicleDescription: values.vehicleDescription || undefined,
                courtesy: prepago ? false : values.courtesy,
                courtesyReason: prepago ? undefined : (values.courtesyReason || undefined),
                discountPercent: (values.courtesy || prepago) ? 0 : (values.discountPercent ?? 0),
                employeeIds: values.employeeIds.map(Number),
                occurredAt: values.occurredAt ? localTimeToIso(values.occurredAt, baseDate) : undefined,
                internalRef: values.internalRef?.trim() || undefined,
                priceOverride: override,
                surchargeAmount: surcharge > 0 ? surcharge : 0,
                surchargeReason: !values.courtesy && surcharge > 0
                    ? (values.surchargeReason?.trim() || undefined) : undefined,
                discountReason: prepago
                    ? `Prepago: nota #${prepagoNota}`
                    : (!values.courtesy && (values.discountPercent ?? 0) > 0
                        ? (values.discountReason?.trim() || undefined) : undefined),
                notes: values.notes?.trim() || undefined,
                customerId: values.customerId ? Number(values.customerId) : undefined,
                // Persist ticked add-ons as structured lines so the ticket view can show
                // the real price math. Courtesy/prepago never carry extras. Always sent
                // (empty array clears them on edit); the server re-prices each from the
                // catalog — client amounts are never trusted.
                extraServiceTypeIds: (values.courtesy || prepago || redeemPackage) ? [] : Array.from(selectedExtraIds),
                // Redeem one wash from the customer's prepaid package. Server validates
                // ownership/size and computes the (possibly bigger-car) charge.
                redeemCustomerPackageId: redeemPackage ? redeemPackage.id : undefined,
            };
            if (mode === 'edit' && ticket) {
                return api(`/api/v1/tickets/${ticket.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify(payload),
                });
            }
            return api('/api/v1/tickets', {
                method: 'POST',
                body: JSON.stringify(payload),
            });
        },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['tickets'] });
            setToast(mode === 'edit' ? 'Ticket actualizado' : 'Ticket guardado');
            setLavadorQuery('');
            setTimeout(onSaved, 500);
        },
    });
    const disabledReason = mode === 'edit' ? null : (!data.currentBusinessDay
        ? 'No hay dia de trabajo abierto para hoy.'
        : openShifts.length === 0
            ? 'No hay turno abierto.'
            : null);
    const hasAdvancedError = ['priceOverride', 'discountPercent']
        .some((field) => form.formState.errors[field]);
    const effectiveShowAdvanced = showAdvanced || hasAdvancedError;
    // Three mutually-exclusive top-of-ticket modes: Cortesía / Oferta / Prepago.
    // Oferta maps 5/10 notas presets onto discountPercent/courtesy (the encoded
    // reason round-trips the mode on edit). Prepago captures a prepaid nota
    // (internalRef) + extra to collect (priceOverride); the base was already paid.
    const clearPrepagoFields = () => {
        form.setValue('prepagoActive', false, { shouldValidate: true });
        form.setValue('internalRef', '', { shouldValidate: true });
        form.setValue('priceOverride', '', { shouldValidate: true });
    };
    const clearOferta = () => {
        setOfertaMode('none');
        setOfertaOpen(false);
        form.setValue('discountPercent', 0, { shouldValidate: true });
        form.setValue('discountReason', '', { shouldValidate: true });
        form.setValue('courtesy', false, { shouldValidate: true });
        form.setValue('courtesyReason', '', { shouldValidate: true });
    };
    const applyOferta = (m) => {
        clearPrepagoFields();
        setOfertaMode(m);
        setOfertaOpen(false);
        if (m === '5') {
            form.setValue('courtesy', false, { shouldValidate: true });
            form.setValue('courtesyReason', '');
            form.setValue('discountPercent', 50, { shouldValidate: true });
            form.setValue('discountReason', 'Oferta: 5 notas (medio lavado)', { shouldValidate: true });
        }
        else {
            form.setValue('discountPercent', 0, { shouldValidate: true });
            form.setValue('discountReason', '');
            form.setValue('courtesy', true, { shouldValidate: true });
            form.setValue('courtesyReason', 'Oferta: 10 notas (lavado completo)', { shouldValidate: true });
        }
    };
    const activatePrepago = () => {
        setOfertaMode('none');
        setOfertaOpen(false);
        form.setValue('courtesy', false, { shouldValidate: true });
        form.setValue('courtesyReason', '');
        form.setValue('discountPercent', 0, { shouldValidate: true });
        form.setValue('discountReason', '', { shouldValidate: true });
        form.setValue('prepagoActive', true, { shouldValidate: true });
        const ov = form.getValues('priceOverride');
        if (ov === '' || ov == null)
            form.setValue('priceOverride', 0, { shouldValidate: true });
    };
    const setCortesia = (on) => {
        if (on) {
            clearPrepagoFields();
            setOfertaMode('none');
            setOfertaOpen(false);
            form.setValue('discountPercent', 0, { shouldValidate: true });
            form.setValue('discountReason', '', { shouldValidate: true });
            form.setValue('courtesy', true, { shouldValidate: true });
        }
        else {
            form.setValue('courtesy', false, { shouldValidate: true });
            form.setValue('courtesyReason', '');
        }
    };
    // Live clock for header (updates every minute)
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 60_000);
        return () => clearInterval(id);
    }, []);
    const clockStr = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    // Tickets today counter
    const ticketsTodayCount = useQuery({
        queryKey: ['daily-summary', today],
        queryFn: () => api(`/api/v1/reports/daily-summary?date=${today}`),
        enabled: mode === 'create',
    });
    // Auto-select the appropriate shift by current time when creating a ticket.
    // (Edit mode keeps whatever shift the ticket was originally captured under.)
    useEffect(() => {
        if (mode !== 'create')
            return;
        if (openShifts.length === 0)
            return;
        const preferred = now.getHours() < 14 ? 'MATUTINO' : 'VESPERTINO';
        const match = openShifts.find((s) => s.shiftType === preferred) ?? openShifts[0];
        if (match && Number(form.getValues('shiftId')) !== match.id) {
            form.setValue('shiftId', match.id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openShifts.length, now.getHours()]);
    // Keyboard shortcuts the Atajos strip advertises: 1-4 picks one of the
    // first four service tiles, Q/W/E/R picks one of the first four vehicle
    // tiles, Cmd/Ctrl+Enter submits. Skipped when the focused element is
    // editable so typing "1" inside the Nota / Notas fields doesn't fire.
    const formRef = useRef(null);
    useEffect(() => {
        if (readOnly)
            return;
        const handler = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                formRef.current?.requestSubmit();
                return;
            }
            const t = e.target;
            const tag = t?.tagName;
            const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable;
            if (editable)
                return;
            if (e.metaKey || e.ctrlKey || e.altKey)
                return;
            const services = (data.services.data ?? [])
                .filter((s) => s.active !== false && s.category !== 'EXTRA');
            const sizes = (data.sizes.data ?? [])
                .filter((s) => s.active !== false)
                .sort((a, b) => a.sortOrder - b.sortOrder);
            if (/^[1-9]$/.test(e.key)) {
                const svc = services[Number(e.key) - 1];
                if (svc) {
                    e.preventDefault();
                    form.setValue('serviceTypeId', svc.id, { shouldValidate: true });
                }
                return;
            }
            const sizeIdx = { q: 0, w: 1, e: 2, r: 3, t: 4 };
            const k = e.key.toLowerCase();
            if (k in sizeIdx) {
                const size = sizes[sizeIdx[k]];
                if (size) {
                    e.preventDefault();
                    form.setValue('vehicleSizeId', size.id, { shouldValidate: true });
                }
            }
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [data.services.data, data.sizes.data, form, readOnly]);
    // SectionHeader helper — numbered chip + color rail + title + optional aside.
    // Compact padding so the operator's whole form fits in the viewport.
    const SectionHeader = ({ num, color, title, aside }) => (_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-4 py-2.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: `flex h-5 w-5 items-center justify-center rounded text-[10.5px] font-bold text-white shadow-sm ${color}`, children: num }), _jsx("h3", { className: "text-[13px] font-semibold tracking-[-0.01em] text-ink-900", children: title })] }), aside] }));
    return (_jsxs("section", { className: "space-y-3", children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), mode === 'edit' ? 'Edición' : 'Captura', " \u00B7 ", data.currentBusinessDay?.businessDate ?? 'Sin día abierto'] }), _jsx("h1", { className: "tl2-page-header__title", children: mode === 'edit' ? 'Editar ticket' : 'Nuevo ticket' }), mode === 'create' && (_jsxs("p", { className: "tl2-page-header__subtitle", children: ["Captura el lavado: auto, importe, lavador.", ticketsTodayCount.data ? ` · ${ticketsTodayCount.data.recentTickets.length} ticket${ticketsTodayCount.data.recentTickets.length === 1 ? '' : 's'} hoy` : ''] }))] }), _jsxs("div", { className: "tl2-page-header__right", children: [_jsx(TicketPromoSelector, { active: watched.courtesy && ofertaMode === 'none' && !ofertaOpen && !watched.prepagoActive ? 'cortesia'
                                    : ofertaOpen || ofertaMode !== 'none' || watched.prepagoActive ? 'frecuente'
                                        : null, onPick: (m) => {
                                    if (m === 'cortesia') {
                                        const cortesiaOn = watched.courtesy && ofertaMode === 'none' && !ofertaOpen && !watched.prepagoActive;
                                        setCortesia(!cortesiaOn);
                                    }
                                    else {
                                        // Cliente frecuente — umbrella over Oferta (notas) + Prepago.
                                        const frecuenteOn = ofertaOpen || ofertaMode !== 'none' || watched.prepagoActive;
                                        if (frecuenteOn) {
                                            clearOferta();
                                            clearPrepagoFields();
                                        }
                                        else {
                                            // Default benefit is Oferta por notas; the nested selector
                                            // switches to Prepago. Clear any comped/prepago state first.
                                            form.setValue('courtesy', false, { shouldValidate: true });
                                            form.setValue('courtesyReason', '');
                                            clearPrepagoFields();
                                            setOfertaOpen(true);
                                        }
                                    }
                                } }), _jsxs("div", { style: {
                                    display: 'inline-flex', alignItems: 'center', gap: 8,
                                    padding: '6px 12px', borderRadius: 999,
                                    background: 'linear-gradient(180deg, var(--good-50), #fff)',
                                    border: '1px solid var(--good-100)',
                                }, children: [_jsx("span", { style: { width: 8, height: 8, borderRadius: 999, background: 'var(--brand-green-bright)', boxShadow: '0 0 8px rgba(34,197,94,0.7)' } }), _jsx("span", { style: { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--good-700)' }, children: openShifts[0]?.shiftType === 'MATUTINO' ? 'MATUTINO' : openShifts[0]?.shiftType === 'VESPERTINO' ? 'VESPERTINO' : 'SIN TURNO' }), _jsx("span", { className: "tl2-mono-display", style: { fontSize: 13, fontWeight: 800, color: 'var(--ink-900)' }, children: clockStr })] })] })] }), disabledReason && (_jsx(Banner, { tone: "warn", title: disabledReason, text: "Abre el dia y el turno desde el Dashboard antes de capturar tickets." })), _jsxs("form", { ref: formRef, className: "grid gap-4 xl:grid-cols-[1fr_360px]", onSubmit: form.handleSubmit((values) => save.mutate(values)), "data-testid": "ticket-form", children: [_jsx("div", { className: "space-y-3", children: _jsxs("div", { className: `tl2-card${watched.courtesy ? ' t-amber' : watched.prepagoActive ? ' t-purple' : ofertaMode !== 'none' ? ' t-emerald' : ' t-purple'}`, style: {
                                background: watched.courtesy
                                    ? 'linear-gradient(180deg, rgba(254,243,199,0.20), #fff 40%)'
                                    : watched.prepagoActive
                                        ? 'linear-gradient(180deg, rgba(237,233,254,0.30), #fff 40%)'
                                        : undefined,
                            }, children: [(ofertaOpen || ofertaMode !== 'none' || watched.prepagoActive) && (_jsxs("div", { className: "flex flex-wrap items-center gap-2.5 border-b border-border-soft px-4 pt-3 pb-3", style: { background: 'linear-gradient(180deg, rgba(237,233,254,0.5), #fff 85%)' }, children: [_jsx("span", { className: "h-[7px] w-[7px] shrink-0 rounded-full bg-primary-500" }), _jsx("span", { className: "text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-primary-700", children: "Cliente frecuente" }), _jsx("span", { className: "text-[11px] text-ink-500", children: "\u00BFqu\u00E9 beneficio usa?" }), _jsx("div", { className: "ml-auto inline-flex gap-0.5 rounded-full border border-primary-100 bg-white p-[3px]", children: [['oferta', 'Oferta por notas'], ['prepago', 'Prepago']].map(([k, lbl]) => {
                                                const on = k === 'prepago' ? watched.prepagoActive : !watched.prepagoActive;
                                                return (_jsx("button", { type: "button", className: "tl2-press", onClick: () => {
                                                        if (k === 'prepago') {
                                                            if (!watched.prepagoActive)
                                                                activatePrepago();
                                                        }
                                                        else if (watched.prepagoActive) {
                                                            clearPrepagoFields();
                                                            form.setValue('courtesy', false, { shouldValidate: true });
                                                            form.setValue('courtesyReason', '');
                                                            setOfertaOpen(true);
                                                        }
                                                    }, style: {
                                                        padding: '5px 14px', borderRadius: 999, border: 0, cursor: 'pointer',
                                                        fontFamily: 'inherit', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                        background: on ? 'var(--primary-600)' : 'transparent',
                                                        color: on ? '#fff' : 'var(--primary-700)',
                                                        boxShadow: on ? '0 4px 10px -4px rgba(124,58,237,0.5)' : 'none',
                                                        transition: 'all .2s ease',
                                                    }, children: lbl }, k));
                                            }) })] })), ofertaOpen && ofertaMode === 'none' && (_jsxs("div", { className: "border-b border-border-soft px-4 pt-3 pb-3", style: { background: 'rgba(220,252,231,0.45)' }, children: [_jsx("p", { className: "mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-good-700", children: "\u00BFCu\u00E1ntas notas trae el cliente?" }), _jsxs("div", { className: "grid gap-1.5 sm:grid-cols-2", children: [_jsxs("button", { type: "button", onClick: () => applyOferta('5'), className: "flex w-full items-center justify-between rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-left text-[12.5px] font-semibold text-sky-800 hover:bg-sky-100", children: [_jsx("span", { children: "5 notas \u2014 medio lavado" }), _jsx("span", { className: "rounded-full bg-sky-200 px-1.5 text-[10.5px] font-bold text-sky-800", children: "-50%" })] }), _jsxs("button", { type: "button", onClick: () => applyOferta('10'), className: "flex w-full items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-[12.5px] font-semibold text-emerald-800 hover:bg-emerald-100", children: [_jsx("span", { children: "10 notas \u2014 lavado completo" }), _jsx("span", { className: "rounded-full bg-emerald-200 px-1.5 text-[10.5px] font-bold text-emerald-800", children: "GRATIS" })] })] }), _jsx("button", { type: "button", onClick: () => setOfertaOpen(false), className: "mt-2 text-[10.5px] text-ink-400 hover:text-ink-600", children: "Cancelar" })] })), _jsxs("div", { className: "flex flex-col gap-3 p-4", children: [_jsxs("div", { className: "rounded-xl border border-emerald-100 bg-emerald-50/40 p-3", "data-testid": "ticket-cliente-picker", children: [_jsx("p", { className: "mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-700", children: "Cliente (opcional \u00B7 lealtad)" }), !selectedCustomer && (_jsxs("div", { children: [_jsx("input", { type: "text", className: "tl-input", placeholder: "Buscar por nombre o tel\u00E9fono\u2026", value: cliQuery, onChange: (e) => setCliQuery(e.target.value), "data-testid": "ticket-cliente-search" }), cliQuery.trim().length >= 2 && (cliResultsQ.data ?? []).length > 0 && (_jsx("div", { className: "mt-2 max-h-48 overflow-auto rounded-lg border border-border-soft bg-white shadow-sm", children: (cliResultsQ.data ?? []).slice(0, 6).map((c) => (_jsxs("button", { type: "button", onClick: () => {
                                                                    form.setValue('customerId', c.id, { shouldValidate: true });
                                                                    setCliQuery('');
                                                                }, className: "flex w-full items-center gap-2 border-b border-border-soft px-3 py-2 text-left text-[12.5px] hover:bg-ink-50 last:border-b-0", children: [_jsx("span", { className: "cli-avatar", style: { background: cliColor(c.name), width: 28, height: 28, fontSize: 11 }, children: cliInitials(c.name) }), _jsxs("span", { className: "flex-1", children: [_jsx("span", { className: "font-semibold text-ink-900", children: c.name }), _jsx("span", { className: "ml-2 font-mono text-[11px] text-ink-500", children: cliGroupPhone(c.phone) })] }), _jsxs("span", { className: "text-[10.5px] font-bold uppercase tracking-wide text-violet-700", children: [c.loyaltyProgress, "/10"] })] }, c.id))) })), cliQuery.trim().length >= 2 && (cliResultsQ.data ?? []).length === 0 && !cliResultsQ.isLoading && (_jsx("p", { className: "mt-2 text-[11.5px] text-ink-400", children: "Ning\u00FAn cliente coincide. Reg\u00EDstralo en Clientes." }))] })), selectedCustomer && (() => {
                                                    const punches = selectedCustomer.loyaltyProgress;
                                                    const canHalf = punches >= 5;
                                                    const canFree = punches >= 9;
                                                    return (_jsxs("div", { children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "cli-avatar", style: { background: cliColor(selectedCustomer.name), width: 32, height: 32 }, children: cliInitials(selectedCustomer.name) }), _jsxs("div", { className: "flex-1 min-w-0", children: [_jsx("div", { className: "text-[13px] font-semibold text-ink-900", children: selectedCustomer.name }), _jsx("div", { className: "font-mono text-[11px] text-ink-500", children: cliGroupPhone(selectedCustomer.phone) })] }), _jsx("span", { className: "cli-dots", children: Array.from({ length: 10 }, (_, i) => {
                                                                            const n = i + 1;
                                                                            const cls = ['cli-dot', n <= punches ? 'done' : '', n === 5 ? 'm5' : '', n === 10 ? 'm10' : ''].filter(Boolean).join(' ');
                                                                            return _jsx("span", { className: cls }, n);
                                                                        }) }), _jsxs("span", { className: "text-[11.5px] font-mono font-semibold text-ink-700", children: [punches, "/10"] }), _jsx("button", { type: "button", onClick: () => { form.setValue('customerId', '', { shouldValidate: true }); setCliQuery(''); }, className: "rounded-full bg-white px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-ink-500 hover:bg-ink-50", "aria-label": "Quitar cliente", children: "Quitar" })] }), selectedCustomer.vehicleSizeId && Number(watched.vehicleSizeId) > 0
                                                                && Number(watched.vehicleSizeId) !== selectedCustomer.vehicleSizeId && (_jsxs("p", { className: "mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-700", children: ["\u26A0 Auto distinto al registrado (", selectedCustomer.vehicleSizeName, selectedCustomer.vehicleDescription ? ` · ${selectedCustomer.vehicleDescription}` : '', ")."] })), activePackages.length > 0 && (_jsxs("div", { className: "mt-2.5 border-t border-emerald-100 pt-2.5", children: [_jsx("span", { className: "text-[10.5px] font-bold uppercase tracking-wide text-emerald-700", children: "Paquetes prepagados" }), _jsx("div", { className: "mt-1.5 flex flex-wrap gap-1.5", children: activePackages.map((p) => {
                                                                            const on = redeemPackageId === p.id;
                                                                            return (_jsxs("button", { type: "button", onClick: () => {
                                                                                    if (on) {
                                                                                        setRedeemPackageId(null);
                                                                                        return;
                                                                                    }
                                                                                    setRedeemPackageId(p.id);
                                                                                    form.setValue('courtesy', false, { shouldValidate: true });
                                                                                    form.setValue('prepagoActive', false, { shouldValidate: true });
                                                                                    setOfertaMode('none');
                                                                                    form.setValue('discountPercent', 0, { shouldValidate: true });
                                                                                    form.setValue('discountReason', '', { shouldValidate: true });
                                                                                    form.setValue('priceOverride', '', { shouldValidate: true });
                                                                                    form.setValue('serviceTypeId', p.serviceTypeId, { shouldValidate: true });
                                                                                    if (!Number(watched.vehicleSizeId)) {
                                                                                        form.setValue('vehicleSizeId', p.vehicleSizeId, { shouldValidate: true });
                                                                                    }
                                                                                }, className: `rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${on ? 'bg-emerald-600 text-white' : 'border border-emerald-200 bg-emerald-50 text-emerald-700'}`, children: [p.serviceTypeName, " \u00B7 ", p.vehicleSizeName, " \u00B7 ", p.remaining, "/", p.washesTotal] }, p.id));
                                                                        }) }), redeemPackage && (() => {
                                                                        const sizes = data.sizes.data ?? [];
                                                                        const pkgSize = sizes.find((s) => s.id === redeemPackage.vehicleSizeId);
                                                                        const curSize = sizes.find((s) => s.id === Number(watched.vehicleSizeId));
                                                                        const bigger = pkgSize && curSize && curSize.sortOrder > pkgSize.sortOrder;
                                                                        return (_jsx("p", { className: `mt-1.5 text-[11px] ${bigger ? 'text-amber-700' : 'text-emerald-700'}`, children: bigger
                                                                                ? `Auto más grande que el paquete (${pkgSize?.name}). Se cobra la diferencia.`
                                                                                : 'Cubierto por el paquete · se descuenta 1 lavado.' }));
                                                                    })()] })), (canHalf || canFree) && (_jsxs("div", { className: "mt-2.5 flex flex-wrap items-center gap-2 border-t border-emerald-100 pt-2.5", children: [_jsx("span", { className: "text-[10.5px] font-bold uppercase tracking-wide text-emerald-700", children: "Premio listo" }), canFree && (_jsx("button", { type: "button", onClick: () => {
                                                                            form.setValue('prepagoActive', false, { shouldValidate: true });
                                                                            setOfertaMode('none');
                                                                            form.setValue('discountPercent', 0, { shouldValidate: true });
                                                                            form.setValue('discountReason', '', { shouldValidate: true });
                                                                            form.setValue('courtesy', true, { shouldValidate: true });
                                                                            form.setValue('courtesyReason', 'Lealtad: lavado 10/10', { shouldValidate: true });
                                                                        }, className: "inline-flex items-center gap-1 rounded-full bg-emerald-500 px-3 py-1 text-[11.5px] font-semibold text-white shadow-sm hover:bg-emerald-600", "data-testid": "ticket-loyalty-apply-free", children: "Aplicar gratis (10/10)" })), canHalf && (_jsx("button", { type: "button", onClick: () => {
                                                                            form.setValue('prepagoActive', false, { shouldValidate: true });
                                                                            setOfertaMode('none');
                                                                            form.setValue('courtesy', false, { shouldValidate: true });
                                                                            form.setValue('courtesyReason', '', { shouldValidate: true });
                                                                            form.setValue('discountPercent', 50, { shouldValidate: true });
                                                                            form.setValue('discountReason', `Lealtad: mitad ${punches}/10`, { shouldValidate: true });
                                                                        }, className: "inline-flex items-center gap-1 rounded-full bg-amber-500 px-3 py-1 text-[11.5px] font-semibold text-white shadow-sm hover:bg-amber-600", "data-testid": "ticket-loyalty-apply-half", children: "Aplicar mitad (50% off)" }))] }))] }));
                                                })()] }), watched.prepagoActive && (_jsxs("div", { className: "rounded-xl border border-violet-200 bg-violet-50/60 p-3", "data-testid": "ticket-prepago-fields", children: [_jsx("p", { className: "mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-violet-700", children: "Prepago \u2014 redime paquete" }), _jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsx(TextField, { label: "Nota prepagada", error: form.formState.errors.internalRef?.message, children: _jsx("input", { placeholder: "# de nota", ...form.register('internalRef'), "data-testid": "ticket-prepago-nota" }) }), _jsx(TextField, { label: "Extra a cobrar", error: form.formState.errors.priceOverride?.message, children: _jsx("input", { type: "number", step: "0.01", min: "0", placeholder: "0", ...form.register('priceOverride'), "data-testid": "ticket-prepago-extra" }) })] }), _jsx("p", { className: "mt-2 text-[10.5px] text-violet-500", children: "El lavado ya se pag\u00F3 al comprar el paquete. Cobra solo la diferencia (0 = cubierto)." })] })), _jsxs("select", { ...form.register('shiftId'), disabled: Boolean(disabledReason), "aria-label": "Turno", className: "sr-only", children: [_jsx("option", { value: 0, children: "Selecciona turno" }), openShifts.map((shift) => (_jsx("option", { value: shift.id, children: shift.shiftType === 'MATUTINO' ? 'Mañana' : 'Tarde' }, shift.id)))] }), (() => {
                                            const allServices = (data.services.data ?? []).filter((s) => s.active !== false && s.category !== 'EXTRA');
                                            const selectedSvc = allServices.find((s) => s.id === Number(watched.serviceTypeId));
                                            return (_jsxs("div", { children: [_jsx(SectionLabel, { num: 1, text: "SERVICIO", accent: "purple", extra: selectedSvc ? `· ${selectedSvc.name}` : '' }), _jsx("div", { className: "mt-2 grid grid-cols-2 gap-1.5 md:grid-cols-3 xl:grid-cols-4", children: allServices.map((s) => {
                                                            const selected = Number(watched.serviceTypeId) === s.id;
                                                            return (_jsxs("button", { type: "button", onClick: () => form.setValue('serviceTypeId', s.id, { shouldValidate: true }), className: `flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${selected
                                                                    ? 'border-violet-500 bg-gradient-to-b from-violet-50 to-white shadow-[0_6px_16px_-10px_rgba(124,58,237,0.45)]'
                                                                    : 'border-border-soft bg-white hover:border-violet-200 hover:bg-violet-50/30'}`, children: [_jsx("span", { className: `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-violet-600 text-white' : 'bg-ink-100 text-ink-600'}`, children: _jsxs("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.85", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M12 3l1.6 4 4 1.6-4 1.6L12 14l-1.6-4-4-1.6 4-1.6L12 3z" }), _jsx("path", { d: "M19 14l.8 2 2 .8-2 .8L19 20l-.8-2-2-.8 2-.8z" })] }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: `truncate font-display text-[13px] font-bold tracking-[-0.01em] ${selected ? 'text-violet-700' : 'text-ink-900'}`, children: s.name }), s.description && _jsx("p", { className: "truncate text-[10.5px] text-ink-500", children: s.description })] }), selected && (_jsx("svg", { className: "ml-auto h-3.5 w-3.5 shrink-0 text-violet-600", fill: "none", stroke: "currentColor", strokeWidth: "2.5", viewBox: "0 0 24 24", children: _jsx("path", { d: "M5 12l5 5L20 7", strokeLinecap: "round", strokeLinejoin: "round" }) }))] }, s.id));
                                                        }) }), form.formState.errors.serviceTypeId?.message && (_jsx("p", { className: "mt-1.5 text-xs text-red-600", children: form.formState.errors.serviceTypeId.message }))] }));
                                        })(), (() => {
                                            const allSizes = (data.sizes.data ?? []).filter((s) => s.active !== false).sort((a, b) => a.sortOrder - b.sortOrder);
                                            const selectedSize = allSizes.find((s) => s.id === Number(watched.vehicleSizeId));
                                            const prices = data.prices.data ?? [];
                                            const priceFor = (sizeId) => {
                                                const svcId = Number(watched.serviceTypeId);
                                                if (!svcId || !sizeId)
                                                    return null;
                                                return prices.find((p) => p.serviceTypeId === svcId && p.vehicleSizeId === sizeId && p.currency === 'MXN')?.amount ?? null;
                                            };
                                            return (_jsxs("div", { children: [_jsx(SectionLabel, { num: 2, text: "VEH\u00CDCULO", accent: "emerald", extra: selectedSize ? `· ${selectedSize.name}` : '' }), _jsx("div", { className: "mt-2 grid grid-cols-2 gap-1.5 md:grid-cols-3 xl:grid-cols-4", children: allSizes.map((s) => {
                                                            const selected = Number(watched.vehicleSizeId) === s.id;
                                                            const price = priceFor(s.id);
                                                            return (_jsxs("button", { type: "button", onClick: () => form.setValue('vehicleSizeId', s.id, { shouldValidate: true }), className: `flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${selected
                                                                    ? 'border-emerald-500 bg-gradient-to-b from-emerald-50 to-white shadow-[0_6px_16px_-10px_rgba(31,138,61,0.45)]'
                                                                    : 'border-border-soft bg-white hover:border-emerald-200 hover:bg-emerald-50/30'}`, children: [_jsx("span", { className: `flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-emerald-600 text-white' : 'bg-ink-100 text-ink-600'}`, children: _jsxs("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.85", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M3 17h18M4 13h16M5 13l2-5h10l2 5" }), _jsx("circle", { cx: "7.5", cy: "17", r: "1.5" }), _jsx("circle", { cx: "16.5", cy: "17", r: "1.5" })] }) }), _jsx("div", { className: "min-w-0 flex-1", children: _jsxs("div", { className: "flex items-baseline gap-1.5", children: [_jsx("span", { className: `truncate font-display text-[13px] font-bold tracking-[-0.01em] ${selected ? 'text-emerald-700' : 'text-ink-900'}`, children: s.name }), price != null && (_jsxs("span", { className: `shrink-0 font-mono text-[11.5px] font-bold tabular-nums ${selected ? 'text-emerald-700' : 'text-ink-500'}`, children: ["$", price] }))] }) }), selected && (_jsx("svg", { className: "ml-auto h-3.5 w-3.5 shrink-0 text-emerald-600", fill: "none", stroke: "currentColor", strokeWidth: "2.5", viewBox: "0 0 24 24", children: _jsx("path", { d: "M5 12l5 5L20 7", strokeLinecap: "round", strokeLinejoin: "round" }) }))] }, s.id));
                                                        }) }), form.formState.errors.vehicleSizeId?.message && (_jsx("p", { className: "mt-1.5 text-xs text-red-600", children: form.formState.errors.vehicleSizeId.message }))] }));
                                        })(), _jsxs("select", { ...form.register('serviceTypeId'), "aria-label": "Servicio", className: "sr-only", tabIndex: -1, children: [_jsx("option", { value: 0, children: "Selecciona" }), (data.services.data ?? [])
                                                    .filter((s) => s.active !== false && s.category !== 'EXTRA')
                                                    .map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsxs("select", { ...form.register('vehicleSizeId'), "aria-label": "Veh\u00EDculo", className: "sr-only", tabIndex: -1, children: [_jsx("option", { value: 0, children: "Selecciona" }), (data.sizes.data ?? [])
                                                    .filter((s) => s.active !== false)
                                                    .sort((a, b) => a.sortOrder - b.sortOrder)
                                                    .map((s) => _jsx("option", { value: s.id, children: s.name }, s.id))] }), _jsxs("select", { ...form.register('paymentMethod'), "aria-label": "Forma de pago", className: "sr-only", tabIndex: -1, children: [_jsx("option", { value: "CASH", children: "Efectivo" }), _jsx("option", { value: "TRANSFER", children: "Dep\u00F3sito" })] }), _jsx("div", { className: "rounded-xl border border-amber-200/70 bg-gradient-to-br from-amber-50/60 via-white to-white p-3", children: _jsx("div", { children: (() => {
                                                    if (watched.courtesy)
                                                        return null;
                                                    const currentSvc = (data.services.data ?? []).find((s) => s.id === Number(watched.serviceTypeId));
                                                    const sizeId = Number(watched.vehicleSizeId);
                                                    // Hide chips entirely when the primary service IS an extra
                                                    // (would be nonsense to stack Encerado on Encerado).
                                                    if (currentSvc && currentSvc.category === 'EXTRA')
                                                        return null;
                                                    // Prepago drives priceOverride itself — don't let extras clobber it.
                                                    if (watched.prepagoActive)
                                                        return null;
                                                    const prices = data.prices.data ?? [];
                                                    const baseAmount = currentSvc && sizeId
                                                        ? (prices.find((pr) => pr.serviceTypeId === currentSvc.id && pr.vehicleSizeId === sizeId && pr.currency === 'MXN')?.amount ?? 0)
                                                        : 0;
                                                    // All ACTIVE extras in the catalog — always shown, prices
                                                    // resolved per current vehicle (null until vehicle is picked
                                                    // or if no price row exists for this size).
                                                    const allExtras = (data.services.data ?? [])
                                                        .filter((s) => s.active !== false && s.category === 'EXTRA')
                                                        .map((s) => ({
                                                        service: s,
                                                        price: sizeId
                                                            ? prices.find((pr) => pr.serviceTypeId === s.id && pr.vehicleSizeId === sizeId && pr.currency === 'MXN')?.amount ?? null
                                                            : null,
                                                    }));
                                                    if (allExtras.length === 0)
                                                        return null;
                                                    const priceable = baseAmount > 0;
                                                    const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                                                    const recompute = (nextIds) => {
                                                        const nextSum = allExtras
                                                            .filter((x) => nextIds.has(x.service.id) && x.price != null)
                                                            .reduce((s, x) => s + x.price, 0);
                                                        const next = nextIds.size === 0
                                                            ? '' // No override -> catalog price applies
                                                            : baseAmount + nextSum;
                                                        form.setValue('priceOverride', next, { shouldValidate: true });
                                                        // Sync notes — strip prior extra markers, re-add for picked
                                                        const extraNames = allExtras.map((x) => x.service.name);
                                                        let cleanNotes = (watched.notes ?? '').trim();
                                                        for (const name of extraNames) {
                                                            const re = new RegExp(`\\s*\\+\\s*${escapeRe(name)}`, 'gi');
                                                            cleanNotes = cleanNotes.replace(re, '').trim();
                                                        }
                                                        const markers = allExtras
                                                            .filter((x) => nextIds.has(x.service.id))
                                                            .map((x) => `+ ${x.service.name}`)
                                                            .join(' ');
                                                        const finalNotes = [cleanNotes, markers].filter(Boolean).join(' ').trim();
                                                        form.setValue('notes', finalNotes, { shouldValidate: true });
                                                    };
                                                    const toggleExtra = (id) => {
                                                        const target = allExtras.find((x) => x.service.id === id);
                                                        if (!target || target.price == null)
                                                            return; // not priceable yet
                                                        const next = new Set(selectedExtraIds);
                                                        if (next.has(id))
                                                            next.delete(id);
                                                        else
                                                            next.add(id);
                                                        setSelectedExtraIds(next);
                                                        recompute(next);
                                                    };
                                                    return (_jsxs("div", { children: [_jsxs("p", { className: "mb-1 text-[12px] font-semibold text-ink-700", children: ["Sumar al precio base", !priceable && (_jsx("span", { className: "ml-1.5 text-[10.5px] font-medium text-ink-400", children: sizeId === 0 || !currentSvc
                                                                            ? '— elige servicio y vehículo'
                                                                            : '— sin precio para este vehículo' }))] }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: allExtras.map(({ service, price }) => {
                                                                    const picked = selectedExtraIds.has(service.id);
                                                                    const canPrice = price != null && priceable;
                                                                    const onClick = () => toggleExtra(service.id);
                                                                    return (_jsxs("button", { type: "button", onClick: onClick, disabled: !canPrice, title: canPrice
                                                                            ? `Suma ${service.name} (+$${price}) al precio base $${baseAmount}`
                                                                            : 'Elige servicio y vehículo primero', className: `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${picked
                                                                            ? 'border-amber-400 bg-amber-100 text-amber-900 shadow-[0_0_0_3px_rgba(251,191,36,0.15)]'
                                                                            : canPrice
                                                                                ? 'border-amber-300 bg-white text-amber-800 hover:bg-amber-50'
                                                                                : 'cursor-not-allowed border-dashed border-ink-200 bg-white/40 text-ink-400'}`, children: [picked && _jsx("span", { className: "text-amber-600", children: "\u2713" }), service.name, canPrice && (_jsxs("span", { className: `rounded-full px-1.5 text-[10.5px] font-bold ${picked ? 'bg-amber-300 text-amber-900' : 'bg-amber-100 text-amber-800'}`, children: [picked ? '−' : '+', "$", price] }))] }, service.id));
                                                                }) })] }));
                                                })() }) }), _jsxs("div", { children: [_jsx(SectionLabel, { num: 3, text: "IDENTIFICACI\u00D3N", accent: "amber" }), _jsxs("div", { className: "mt-2 grid gap-2 md:grid-cols-[120px_1fr_168px]", children: [_jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-600", children: "Nota" }), _jsx("input", { placeholder: "Ej. 41703", disabled: watched.courtesy, ...form.register('internalRef'), className: "tl-input", style: { height: 36, fontSize: 13 } }), form.formState.errors.internalRef?.message && (_jsx("p", { className: "mt-1 text-xs text-red-600", children: form.formState.errors.internalRef.message }))] }), _jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-600", children: "Descripci\u00F3n del veh\u00EDculo" }), _jsx("input", { placeholder: "Ej. Tsuru rojo, Tacoma blanca", ...form.register('vehicleDescription'), className: "tl-input", style: { height: 36, fontSize: 13 } }), form.formState.errors.vehicleDescription?.message && (_jsx("p", { className: "mt-1 text-xs text-red-600", children: form.formState.errors.vehicleDescription.message }))] }), _jsxs("div", { children: [_jsx("label", { className: "mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-600", children: "Hora" }), _jsxs("div", { className: "flex items-center gap-1", children: [_jsx("input", { type: "time", step: 60, lang: "es-MX", ...form.register('occurredAt'), className: "tl-input min-w-0 flex-1", style: { height: 36, fontSize: 13 } }), _jsx("button", { type: "button", onClick: () => form.setValue('occurredAt', toLocalTimeValue(), { shouldValidate: true }), className: "shrink-0 rounded-md border border-border-soft px-2 text-[11px] font-semibold text-ink-600 transition hover:bg-ink-50", style: { height: 36 }, title: "Poner la hora actual", children: "Ahora" })] })] })] })] }), (() => {
                                            const allLavadores = (data.employees.data ?? [])
                                                .filter((e) => e.active)
                                                .filter((e) => !/tia\s*gabi/i.test(e.fullName))
                                                .sort((a, b) => a.fullName.localeCompare(b.fullName));
                                            const selectedIds = (watched.employeeIds ?? []).map(Number);
                                            const toggle = (id) => {
                                                const next = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
                                                form.setValue('employeeIds', next, { shouldValidate: true });
                                            };
                                            // The lavador search input keeps the e2e selector alive. The
                                            // visible row list filters from this query so the cashier can
                                            // still narrow down a long roster.
                                            const filtered = lavadorQuery.trim()
                                                ? allLavadores.filter((e) => e.fullName.toLowerCase().includes(lavadorQuery.toLowerCase()))
                                                : allLavadores;
                                            return (_jsxs("div", { children: [_jsx(SectionLabel, { num: 4, text: "LAVADORES", accent: "emerald", extra: selectedIds.length > 0 ? `· ${selectedIds.length} asignados` : '· escribe para buscar' }), selectedIds.length > 0 && (_jsx("div", { className: "mt-2 flex flex-wrap gap-1.5", children: selectedIds.map((id) => {
                                                            const emp = allLavadores.find((e) => e.id === id);
                                                            if (!emp)
                                                                return null;
                                                            return (_jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full border border-emerald-600 bg-emerald-50 py-1 pl-3 pr-1 text-[12px] font-bold text-emerald-700", children: [emp.fullName.split(' ').slice(0, 2).join(' '), _jsx("button", { type: "button", onClick: () => toggle(id), title: "Quitar", "aria-label": `Quitar ${emp.fullName}`, className: "grid h-4 w-4 place-items-center rounded-full border-0 bg-emerald-600 p-0 text-white", children: _jsx("svg", { className: "h-2.5 w-2.5", fill: "none", stroke: "currentColor", strokeWidth: "3", viewBox: "0 0 24 24", children: _jsx("path", { d: "M6 6l12 12M18 6L6 18", strokeLinecap: "round" }) }) })] }, id));
                                                        }) })), _jsxs("div", { className: "mt-2 flex items-center gap-2 rounded-lg border border-border-soft bg-white px-3 py-1.5", children: [_jsxs("svg", { className: "h-3.5 w-3.5 text-ink-400", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: [_jsx("circle", { cx: "11", cy: "11", r: "7" }), _jsx("path", { d: "M21 21l-4.35-4.35", strokeLinecap: "round" })] }), _jsx("input", { type: "text", value: lavadorQuery, onChange: (e) => setLavadorQuery(e.target.value), onFocus: () => setWasherFocus(true), onBlur: () => setTimeout(() => setWasherFocus(false), 150), placeholder: "Escribe un nombre para asignar lavador\u2026", "data-testid": "ticket-lavador-search", className: "min-w-0 flex-1 border-0 bg-transparent text-[12.5px] outline-none focus:ring-0" }), lavadorQuery && (_jsx("button", { type: "button", onClick: () => setLavadorQuery(''), className: "text-[11px] text-ink-400 hover:text-ink-700", children: "limpiar" }))] }), (washerFocus || lavadorQuery.trim()) && (_jsxs("div", { className: "mt-1.5 overflow-hidden rounded-xl border border-border-soft bg-white shadow-lg", style: { maxHeight: 240, overflowY: 'auto' }, children: [filtered.length === 0 && (_jsx("div", { className: "px-4 py-6 text-center text-[12px] text-ink-400", children: lavadorQuery.trim() ? `Sin coincidencias para "${lavadorQuery.trim()}"` : 'Sin lavadores activos' })), filtered.map((emp, i) => {
                                                                const on = selectedIds.includes(emp.id);
                                                                const initials = emp.fullName.split(/[^\p{L}]+/u).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
                                                                return (_jsxs("button", { type: "button", onMouseDown: (e) => e.preventDefault(), onClick: () => toggle(emp.id), "aria-pressed": on, className: `flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors ${i === 0 ? '' : 'border-t border-ink-100'} ${on ? 'bg-gradient-to-r from-emerald-50/60 to-white' : 'hover:bg-ink-50/60'}`, children: [_jsx("span", { className: `flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded ${on ? 'border-[1.5px] border-emerald-600 bg-emerald-600 text-white' : 'border-[1.5px] border-ink-300 bg-white'}`, children: on && (_jsx("svg", { className: "h-2.5 w-2.5", fill: "none", stroke: "currentColor", strokeWidth: "3", viewBox: "0 0 24 24", children: _jsx("path", { d: "M5 12l5 5L20 7", strokeLinecap: "round", strokeLinejoin: "round" }) })) }), _jsx("span", { className: `flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[10.5px] font-bold ${on ? 'bg-emerald-600 text-white' : 'bg-ink-100 text-ink-700'}`, children: initials || '?' }), _jsx("span", { className: `flex-1 truncate text-[12.5px] font-semibold ${on ? 'text-emerald-700' : 'text-ink-900'}`, children: emp.fullName }), on && (_jsx("span", { className: "text-[9.5px] font-bold uppercase tracking-[0.06em] text-emerald-700", children: "asignado" }))] }, emp.id));
                                                            })] })), form.formState.errors.employeeIds?.message && (_jsx("p", { className: "mt-1 text-xs text-red-600", children: form.formState.errors.employeeIds.message }))] }));
                                        })(), _jsx("div", { className: "h-px bg-border-soft" }), _jsxs("div", { className: `grid gap-2.5 ${mode === 'edit' ? 'md:grid-cols-3' : 'md:grid-cols-2'}`, children: [_jsxs("div", { className: "rounded-xl border border-dashed border-border-strong bg-white px-3 py-2", children: [_jsxs("p", { className: "flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-amber-700", children: [_jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-amber-500" }), " CARGO"] }), _jsxs("div", { className: "mt-1.5 grid grid-cols-[60px_1fr] gap-1.5", children: [_jsx("input", { type: "number", min: 0, step: 1, placeholder: "$", "aria-label": "Cargo", disabled: watched.courtesy, "data-testid": "ticket-surcharge-amount", ...form.register('surchargeAmount'), className: "tl-input", style: { height: 30, fontSize: 12 } }), _jsx("input", { type: "text", placeholder: Number(watched.surchargeAmount) > 0 ? 'Motivo' : '— monto primero', "aria-label": "Motivo del cargo", maxLength: 120, disabled: watched.courtesy || !(Number(watched.surchargeAmount) > 0), ...form.register('surchargeReason'), className: "tl-input", style: { height: 30, fontSize: 12 } })] }), form.formState.errors.surchargeReason?.message && (_jsx("p", { className: "mt-1 text-xs text-red-600", children: form.formState.errors.surchargeReason.message }))] }), mode === 'edit' && (_jsxs("div", { className: "rounded-xl border border-dashed border-border-strong bg-white px-3 py-2", children: [_jsxs("p", { className: "flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.08em] text-emerald-700", children: [_jsx("span", { className: "h-1.5 w-1.5 rounded-full bg-emerald-500" }), " DESCUENTO \u00B7 GERENTE"] }), _jsxs("div", { className: "mt-1.5 grid grid-cols-[54px_1fr] gap-1.5", children: [_jsx("input", { type: "number", min: 0, max: 100, step: 1, placeholder: "%", "aria-label": "Descuento (%)", disabled: watched.courtesy, ...form.register('discountPercent'), className: "tl-input", style: { height: 30, fontSize: 12 } }), _jsx("input", { type: "text", placeholder: watched.discountPercent > 0 ? 'Motivo' : '— % primero', "aria-label": "Motivo del descuento", maxLength: 120, disabled: watched.courtesy || !(watched.discountPercent > 0), ...form.register('discountReason'), className: "tl-input", style: { height: 30, fontSize: 12 } })] }), form.formState.errors.discountReason?.message && (_jsx("p", { className: "mt-1 text-xs text-red-600", children: form.formState.errors.discountReason.message }))] })), _jsxs("div", { children: [_jsx("label", { className: "block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-600", children: "Notas internas" }), _jsx("input", { type: "text", placeholder: "Cliente frecuente, billete grande\u2026", ...form.register('notes'), className: "tl-input mt-1", style: { height: 30, fontSize: 12 } })] })] }), _jsxs("div", { className: "mt-1 flex flex-wrap items-center gap-3 rounded-lg bg-ink-50 px-3 py-2 text-[10.5px] text-ink-500", children: [_jsx("span", { className: "font-bold uppercase tracking-[0.08em] text-ink-700", children: "Atajos" }), _jsx(KbdHint, { keys: ['1', '2', '3', '4'], label: "servicio" }), _jsx(KbdHint, { keys: ['Q', 'W', 'E', 'R'], label: "veh\u00EDculo" }), _jsx(KbdHint, { keys: ['Tab'], label: "siguiente campo" }), _jsx(KbdHint, { keys: ['⌘', '↵'], label: "guardar", sep: "+" })] })] })] }) }), _jsx("aside", { children: (() => {
                            const selectedSvc = (data.services.data ?? []).find((s) => s.id === Number(watched.serviceTypeId));
                            const selectedSize = (data.sizes.data ?? []).find((s) => s.id === Number(watched.vehicleSizeId));
                            const svcSelected = Boolean(selectedSvc && selectedSize);
                            const lavadorNames = (data.employees.data ?? [])
                                .filter((e) => (watched.employeeIds ?? []).map(Number).includes(e.id))
                                .map((e) => e.fullName);
                            const surchargeNum = Number(watched.surchargeAmount) || 0;
                            const discountNum = Number(watched.discountPercent) || 0;
                            const overrideNum = Number(watched.priceOverride) || 0;
                            const baseAmount = (data.prices.data ?? []).find((p) => p.serviceTypeId === Number(watched.serviceTypeId)
                                && p.vehicleSizeId === Number(watched.vehicleSizeId)
                                && p.currency === 'MXN')?.amount ?? 0;
                            const subTotal = livePrice ?? 0;
                            const integerPart = Math.floor(subTotal);
                            const decimalPart = Math.round((subTotal - integerPart) * 100).toString().padStart(2, '0');
                            const showTotal = svcSelected || watched.courtesy;
                            // svcSelected + no override + no override-equivalents (courtesy / prepago)
                            // + livePrice came back undefined means there's no service_prices row
                            // for this combo. Block save so the cashier doesn't capture a phantom $0
                            // ticket — they need to either pick a Precio especial or ask the gerente
                            // to add the tarifa first.
                            const missingCatalogPrice = svcSelected && !watched.courtesy && !watched.prepagoActive && livePrice === undefined;
                            return (_jsxs("div", { className: `tl-receipt overflow-hidden text-white shadow-[0_24px_48px_-20px_rgba(15,23,42,0.45)] xl:sticky xl:top-4${watched.courtesy ? ' is-courtesy' : watched.prepagoActive ? ' is-prepago' : ''}`, style: {
                                    borderRadius: 18,
                                    background: 'radial-gradient(120% 100% at 100% 0%, rgba(34,197,94,0.18), transparent 55%), linear-gradient(135deg, #0f0820 0%, #1a0f2e 40%, #1f3a2e 100%)',
                                }, children: [_jsxs("div", { className: "relative flex items-center justify-between border-b border-white/[0.08] px-5 py-3", children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "relative inline-flex h-2 w-2 rounded-full", style: { background: 'var(--brand-green-bright)', boxShadow: '0 0 8px rgba(34,197,94,0.7)' } }), _jsx("span", { className: "text-[10px] font-bold uppercase tracking-[0.16em] text-white/65", children: "EN CAPTURA" })] }), _jsx("span", { className: "font-mono text-[10px] font-bold tracking-[0.10em] text-white/45 tabular-nums", children: watched.internalRef ? `#${watched.internalRef}` : '#PENDIENTE' })] }), _jsxs("div", { className: "relative px-5 pb-3 pt-5", children: [_jsx("span", { "aria-hidden": true, className: "pointer-events-none absolute bottom-0 right-5 font-display font-black uppercase leading-none text-white/[0.05]", style: { fontSize: 88, letterSpacing: '-0.04em' }, children: "$" }), _jsx("p", { className: "text-[10px] font-bold uppercase tracking-[0.16em] text-white/55", children: "Total a cobrar" }), showTotal ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mt-1.5 flex items-baseline gap-1", children: [_jsx("span", { className: "font-display font-bold", style: {
                                                                    fontSize: 20,
                                                                    color: watched.courtesy ? 'rgba(252,211,77,0.55)' : 'rgba(255,255,255,0.45)',
                                                                }, children: "$" }), _jsx("span", { className: `tl-bigtotal__num font-display font-extrabold leading-none tl-fade-in${watched.courtesy ? ' amber' : ''}`, style: {
                                                                    fontSize: 48,
                                                                    letterSpacing: '-0.04em',
                                                                    fontVariantNumeric: 'tabular-nums',
                                                                }, children: watched.courtesy ? '0' : integerPart.toLocaleString('es-MX') }, subTotal), _jsxs("span", { className: "ml-0.5 font-display font-bold", style: {
                                                                    fontSize: 18,
                                                                    color: watched.courtesy ? 'rgba(252,211,77,0.55)' : 'rgba(255,255,255,0.45)',
                                                                }, children: [".", watched.courtesy ? '00' : decimalPart] })] }), discountNum > 0 && !watched.courtesy && baseAmount > 0 && (_jsxs("div", { className: "mt-1 text-[11.5px] text-white/55", children: ["antes ", _jsx("span", { className: "font-mono line-through", children: money(baseAmount, 'MXN') }), _jsxs("span", { className: "ml-1.5 font-bold text-emerald-300", children: ["ahorra ", money(baseAmount * discountNum / 100, 'MXN')] })] }))] })) : (_jsxs("p", { className: "mt-1.5 font-display font-bold leading-tight text-white/45", style: { fontSize: 18, letterSpacing: '-0.02em' }, children: ["Selecciona servicio", _jsx("br", {}), "y veh\u00EDculo\u2026"] })), _jsxs("div", { className: "mt-2 flex flex-wrap gap-1.5", children: [watched.courtesy && (_jsx("span", { className: "rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-amber-200", children: "CORTES\u00CDA" })), ofertaMode !== 'none' && (_jsx("span", { className: "rounded-full bg-sky-400/25 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-sky-200", children: "OFERTA" })), watched.prepagoActive && (_jsx("span", { className: "rounded-full bg-violet-400/25 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-violet-200", children: "PREPAGO" })), svcSelected && !watched.courtesy && discountNum > 0 && (_jsxs("span", { className: "rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-emerald-300", children: ["\u2212", discountNum, "% DESCUENTO"] })), svcSelected && surchargeNum > 0 && (_jsx("span", { className: "rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold tracking-[0.06em] text-amber-200", children: "+CARGO" }))] }), _jsx("span", { "data-testid": "summary-precio-preview-value", className: "sr-only", children: livePrice === undefined
                                                    ? 'Sin precio'
                                                    : watched.courtesy
                                                        ? money(0, 'MXN')
                                                        : watched.discountPercent > 0
                                                            ? `${money(livePrice, 'MXN')} (-${watched.discountPercent}%)`
                                                            : money(livePrice, 'MXN') })] }), _jsxs("div", { className: "flex flex-col gap-[7px] border-t border-dashed border-white/10 px-5 py-3", children: [svcSelected && (_jsxs(_Fragment, { children: [_jsx(SidecarLine, { k: "Servicio", v: _jsx("span", { className: "text-[12px] font-semibold text-white", children: selectedSvc.name }) }), _jsx(SidecarLine, { k: "Veh\u00EDculo", v: _jsx("span", { className: "text-[12px] font-semibold text-white", children: selectedSize.name }) }), _jsx(SidecarLine, { k: "Base", v: _jsx("span", { className: "font-mono text-white tabular-nums", children: money(baseAmount, 'MXN') }) }), overrideNum > 0 && overrideNum !== baseAmount && (_jsx(SidecarLine, { k: "Precio especial", v: _jsx("span", { className: "font-mono text-violet-300 tabular-nums", children: money(overrideNum, 'MXN') }) })), surchargeNum > 0 && (_jsx(SidecarLine, { k: "Cargo", v: _jsxs("span", { className: "font-mono text-amber-300 tabular-nums", children: ["+", money(surchargeNum, 'MXN')] }) })), discountNum > 0 && !watched.courtesy && (_jsx(SidecarLine, { k: `Descuento · ${discountNum}%`, v: _jsxs("span", { className: "font-mono text-emerald-300 tabular-nums", children: ["\u2212", money(baseAmount * discountNum / 100, 'MXN')] }) }))] })), lavadorNames.length > 0 && (_jsx(SidecarLine, { k: `Lavadores · ${lavadorNames.length}`, v: _jsx("span", { className: "flex flex-wrap justify-end gap-1", children: lavadorNames.map((name) => (_jsx("span", { className: "rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10.5px] font-bold text-emerald-300", children: name.split(' ')[0] }, name))) }) })), watched.vehicleDescription?.trim() && (_jsx(SidecarLine, { k: "Descripci\u00F3n", v: _jsx("span", { className: "text-[11.5px] text-white/80", children: watched.vehicleDescription.trim() }) })), watched.notes?.trim() && (_jsx(SidecarLine, { k: "Notas", v: _jsx("span", { className: "text-[11.5px] text-white/70", children: watched.notes.trim().length > 36 ? `${watched.notes.trim().slice(0, 36)}…` : watched.notes.trim() }) })), _jsx("div", { className: "my-1 border-t border-dashed border-white/10" }), _jsx(SidecarLine, { k: "Pago", v: 
                                                // Controlled mirror of the sr-only Forma de pago select
                                                // (which holds the RHF ref). Both write through setValue
                                                // so the form state stays in sync.
                                                _jsxs("select", { value: watched.paymentMethod, onChange: (e) => form.setValue('paymentMethod', e.target.value, { shouldValidate: true }), disabled: watched.courtesy, className: "rounded-md px-2 py-0.5 text-[12px] font-semibold text-white outline-none focus:ring-2 focus:ring-emerald-400/40", style: { background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)' }, children: [_jsx("option", { value: "CASH", style: { color: 'var(--ink-900)' }, children: "Efectivo" }), _jsx("option", { value: "TRANSFER", style: { color: 'var(--ink-900)' }, children: "Dep\u00F3sito" })] }) })] }), _jsxs("div", { className: "px-5 pb-4 pt-1", children: [save.error && (_jsx("p", { className: "mb-2.5 rounded-lg bg-red-500/15 px-3 py-2 text-[12px] font-medium text-red-200 ring-1 ring-red-300/30", children: save.error.message })), missingCatalogPrice && (_jsx("p", { className: "mb-2.5 rounded-lg bg-amber-500/15 px-3 py-2 text-[12px] font-medium text-amber-200 ring-1 ring-amber-300/30", children: "Sin precio para esta combinaci\u00F3n. Captura un Precio especial o pide al gerente que agregue la tarifa." })), readOnly ? (_jsx("div", { className: "rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-[11.5px] font-semibold text-amber-200", children: "Turno cerrado \u2014 solo lectura" })) : (_jsx("button", { type: "submit", disabled: save.isPending || Boolean(disabledReason) || (!svcSelected && !watched.courtesy) || missingCatalogPrice, "data-testid": "ticket-submit", className: `tl-cta-sexy tl2-focus${watched.courtesy ? ' amber' : watched.prepagoActive ? ' purple' : ''}`, children: save.isPending ? (_jsx("span", { children: "Guardando\u2026" })) : (_jsxs(_Fragment, { children: [_jsx("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M5 12l5 5L20 7" }) }), _jsx("span", { children: mode === 'edit' ? 'Guardar cambios' : watched.courtesy ? 'Guardar cortesía' : 'Guardar ticket' }), showTotal && livePrice !== undefined && (_jsxs("span", { className: "tl2-mono-display", style: { marginLeft: 2, opacity: 0.92, fontWeight: 700 }, children: ["\u00B7 ", watched.courtesy ? 'GRATIS' : money(livePrice, 'MXN')] }))] })) })), _jsx("button", { type: "button", onClick: () => onSaved(), className: "mt-1.5 w-full bg-transparent text-[11.5px] font-semibold text-white/45 hover:text-white/70", children: "Cancelar" })] })] }));
                        })() })] })] }));
}
const employeeEditSchema = z.object({
    fullName: z.string().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
    phone: z.string().max(40, 'Máximo 40 caracteres').optional(),
    active: z.boolean(),
    baseWeeklySalary: z.coerce.number().min(0, 'Mínimo 0'),
    payrollType: z.enum(['SALARY', 'COMMISSION']),
    commissionRate: z.coerce.number().min(0, 'Mínimo 0'),
    productivityBonusRate: z.coerce.number().min(0, 'Mínimo 0'),
    deactivationReason: z.string().max(500, 'Máximo 500 caracteres').optional(),
    primaryShift: z.enum(['MATUTINO', 'VESPERTINO', '']).optional(),
    outOfShiftCommissionRate: z.coerce.number().min(0, 'Mínimo 0'),
    restDayPremium: z.coerce.number().min(0, 'Mínimo 0'),
    absenceDayPenalty: z.coerce.number().min(0, 'Mínimo 0'),
    doNotRehire: z.boolean().optional(),
    doNotRehireNote: z.string().max(500, 'Máximo 500 caracteres').optional(),
});
const DISCOUNT_TONE = {
    warn: { bg: 'var(--warn-50)', tx: 'var(--warn-700)' },
    purple: { bg: 'var(--primary-50)', tx: 'var(--primary-700)' },
    good: { bg: 'var(--good-50)', tx: 'var(--good-700)' },
    info: { bg: '#eff6ff', tx: '#1d4ed8' },
    amber: { bg: '#fffbeb', tx: '#b45309' },
};
const DISCOUNT_COLORS = ['warn', 'purple', 'good', 'info', 'amber'];
// Manager-only discount catalog (Catálogos › Descuentos). Discounts live here,
// not in the cashier's ticket flow — they auto-apply at shift start on the days
// they cover, or a manager applies one to a single ticket from Tickets.
function DescuentosTab() {
    const qc = useQueryClient();
    const discounts = useQuery({ queryKey: ['discounts'], queryFn: () => api('/api/v1/discounts') }).data ?? [];
    const [editing, setEditing] = useState(null);
    const [creating, setCreating] = useState(false);
    const save = useMutation({
        mutationFn: (v) => v.id
            ? api(`/api/v1/discounts/${v.id}`, { method: 'PATCH', body: JSON.stringify(v.body) })
            : api('/api/v1/discounts', { method: 'POST', body: JSON.stringify(v.body) }),
        onSuccess: () => { qc.invalidateQueries({ queryKey: ['discounts'] }); setEditing(null); setCreating(false); },
    });
    const patch = useMutation({
        mutationFn: (v) => api(`/api/v1/discounts/${v.id}`, { method: 'PATCH', body: JSON.stringify(v.body) }),
        onSuccess: () => qc.invalidateQueries({ queryKey: ['discounts'] }),
    });
    return (_jsxs("div", { className: "space-y-5", children: [_jsx(Banner, { tone: "info", title: "Los descuentos se aplican al inicio del turno", text: 'Si marcas "Auto al iniciar turno", el cajero los ve activos por defecto al abrir su turno. Un descuento también puede aplicarse manualmente a un ticket desde Tickets — solo el gerente.' }), _jsx(CardV2, { tone: "amber", title: "Descuentos del cat\u00E1logo", subtitle: "Configura los descuentos disponibles. Marca AUTO para que se enciendan solos al iniciar turno los d\u00EDas que apliquen.", actions: _jsx(Button, { kind: "primary", size: "sm", onClick: () => setCreating(true), children: "+ Nuevo descuento" }), children: _jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }, children: [discounts.map((d) => {
                            const tone = DISCOUNT_TONE[d.color] ?? DISCOUNT_TONE.warn;
                            const days = d.daysLabel ? d.daysLabel.split(',').map((s) => s.trim()).filter(Boolean) : [];
                            return (_jsxs("div", { style: { overflow: 'hidden', background: d.active ? '#fff' : 'var(--ink-50)', border: '1px solid var(--border-soft)', borderRadius: 14, opacity: d.active ? 1 : 0.72 }, children: [_jsx("div", { style: { background: tone.bg, padding: '12px 14px 14px' }, children: _jsxs("div", { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }, children: [_jsxs("div", { style: { minWidth: 0 }, children: [_jsx("div", { className: "tl2-mono-display", style: { fontSize: 10.5, fontWeight: 700, color: tone.tx, letterSpacing: '0.06em', opacity: 0.8 }, children: d.code }), _jsx("div", { style: { marginTop: 2, fontSize: 15, fontWeight: 800, color: tone.tx, fontFamily: 'var(--font-display)', letterSpacing: '-0.02em' }, children: d.name })] }), _jsxs("div", { className: "tl2-mono-display", style: { fontSize: 32, fontWeight: 800, color: tone.tx, letterSpacing: '-0.03em', lineHeight: 1 }, children: ["\u2212", Math.round(d.percent), "%"] })] }) }), _jsxs("div", { style: { padding: 14 }, children: [_jsx("div", { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10, minHeight: 18 }, children: days.map((day) => (_jsx("span", { style: { background: 'var(--ink-100)', color: 'var(--ink-700)', fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 4, letterSpacing: '0.04em' }, children: day }, day))) }), _jsxs("button", { type: "button", onClick: () => patch.mutate({ id: d.id, body: { applyAtShiftStart: !d.applyAtShiftStart } }), style: { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px dashed var(--border-soft)', cursor: 'pointer', width: '100%', background: 'none', textAlign: 'left' }, children: [_jsx("span", { "aria-hidden": true, style: { width: 34, height: 20, borderRadius: 999, background: d.applyAtShiftStart ? 'var(--brand-green)' : 'var(--ink-300)', position: 'relative', flex: '0 0 auto', transition: 'background .15s' }, children: _jsx("span", { style: { position: 'absolute', top: 2, left: d.applyAtShiftStart ? 16 : 2, width: 16, height: 16, borderRadius: 999, background: '#fff', transition: 'left .15s' } }) }), _jsxs("span", { style: { flex: 1, minWidth: 0 }, children: [_jsx("span", { style: { display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--ink-900)' }, children: "Auto al iniciar turno" }), _jsx("span", { style: { display: 'block', fontSize: 10.5, color: 'var(--ink-500)' }, children: "Se enciende solo los d\u00EDas que aplica" })] })] }), _jsxs("div", { style: { marginTop: 6, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, children: [_jsxs("span", { style: { fontSize: 11, color: 'var(--ink-500)' }, children: [d.usesThisMonth, " usos este mes \u00B7 ", d.active ? 'Activa' : 'Pausada'] }), _jsxs("div", { style: { display: 'flex', gap: 4 }, children: [_jsx(Button, { kind: "ghost", size: "sm", onClick: () => setEditing(d), children: "Editar" }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => patch.mutate({ id: d.id, body: { active: !d.active } }), children: d.active ? 'Pausar' : 'Activar' })] })] })] })] }, d.id));
                        }), _jsx("button", { type: "button", onClick: () => setCreating(true), style: { background: 'transparent', border: '2px dashed var(--border-strong)', borderRadius: 14, padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--ink-500)', cursor: 'pointer', fontSize: 13, fontWeight: 600, minHeight: 178 }, children: "+ Crear descuento" })] }) }), _jsx(CardV2, { tone: "purple", title: "Calendario de descuentos \u00B7 pr\u00F3ximos 14 d\u00EDas", subtitle: "Los descuentos marcados como AUTO se aplican al iniciar el turno del d\u00EDa correspondiente.", children: _jsx("div", { className: "grid grid-cols-7 gap-1.5", children: Array.from({ length: 14 }).map((_, i) => {
                        const dt = new Date();
                        dt.setDate(dt.getDate() + i);
                        const dow = ['DOM', 'LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB'][dt.getDay()];
                        const hits = discounts.filter((x) => x.active && x.applyAtShiftStart && x.daysLabel.split(',').map((s) => s.trim()).includes(dow));
                        return (_jsxs("div", { className: "flex min-h-[90px] flex-col gap-1 rounded-lg border px-2.5 py-2", style: { background: hits.length ? 'linear-gradient(180deg, rgba(254,243,199,0.4), #fff 70%)' : '#fff', borderColor: hits.length ? 'var(--warn-100)' : 'var(--border-soft)' }, children: [_jsx("div", { className: "text-[9.5px] font-bold uppercase tracking-[0.06em] text-ink-500", children: dow }), _jsx("div", { className: "tl2-mono-display font-display text-[18px] font-extrabold leading-none text-ink-900", children: dt.getDate() }), _jsxs("div", { className: "mt-auto flex flex-col gap-1", children: [hits.length === 0 && _jsx("span", { className: "text-[10px] italic text-ink-300", children: "sin descuentos" }), hits.map((h) => (_jsxs("span", { style: { alignSelf: 'flex-start', background: 'var(--warn-100)', color: 'var(--warn-700)', fontSize: 9.5, fontWeight: 700, padding: '2px 6px', borderRadius: 4, letterSpacing: '0.04em' }, children: [h.code, " \u00B7 \u2212", Math.round(h.percent), "%"] }, h.id)))] })] }, i));
                    }) }) }), (creating || editing) && (_jsx(DiscountModal, { discount: editing, saving: save.isPending, onClose: () => { setCreating(false); setEditing(null); }, onSave: (body, id) => save.mutate({ id, body }) }))] }));
}
function DiscountModal({ discount, onClose, onSave, saving }) {
    const isEdit = !!discount;
    const [code, setCode] = useState(discount?.code ?? '');
    const [name, setName] = useState(discount?.name ?? '');
    const [percent, setPercent] = useState(String(discount?.percent ?? 10));
    const [daysLabel, setDaysLabel] = useState(discount?.daysLabel ?? '');
    const [applyAtShiftStart, setApplyAtShiftStart] = useState(discount?.applyAtShiftStart ?? false);
    const [color, setColor] = useState(discount?.color ?? 'warn');
    const submit = () => {
        const body = { name: name.trim(), percent: Number(percent), daysLabel: daysLabel.trim(), applyAtShiftStart, color };
        if (!isEdit)
            body.code = code.trim().toUpperCase();
        onSave(body, discount?.id);
    };
    return (_jsx(Modal, { title: isEdit ? `Editar descuento · ${discount.code}` : 'Nuevo descuento', narrow: true, onClose: onClose, children: _jsxs("div", { className: "space-y-3", children: [!isEdit && (_jsx(Field, { label: "C\u00F3digo (may\u00FAsculas, sin espacios)", children: _jsx("input", { className: "tl-input", value: code, onChange: (e) => setCode(e.target.value.toUpperCase()), placeholder: "LUN15" }) })), _jsx(Field, { label: "Nombre", children: _jsx("input", { className: "tl-input", value: name, onChange: (e) => setName(e.target.value), placeholder: "Lunes de descuento", autoFocus: isEdit }) }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(Field, { label: "Porcentaje (%)", children: _jsx("input", { className: "tl-input", type: "number", min: 0, max: 100, value: percent, onChange: (e) => setPercent(e.target.value) }) }), _jsx(Field, { label: "Color", children: _jsx("select", { className: "tl-input", value: color, onChange: (e) => setColor(e.target.value), children: DISCOUNT_COLORS.map((c) => _jsx("option", { value: c, children: c }, c)) }) })] }), _jsx(Field, { label: "D\u00EDas / vigencia (separa con comas)", children: _jsx("input", { className: "tl-input", value: daysLabel, onChange: (e) => setDaysLabel(e.target.value), placeholder: "LUN, MAR  \u00B7  o  \u00B7  12 MAY  \u00B7  o  \u00B7  Jun - Ago" }) }), _jsxs("label", { className: "flex items-center gap-2.5 cursor-pointer pt-1", children: [_jsx("input", { type: "checkbox", checked: applyAtShiftStart, onChange: (e) => setApplyAtShiftStart(e.target.checked) }), _jsx("span", { className: "text-[13px] font-semibold text-ink-800", children: "Auto al iniciar turno \u2014 se enciende solo los d\u00EDas que aplica" })] }), _jsxs("div", { className: "flex justify-end gap-2 pt-2", children: [_jsx(Button, { kind: "ghost", onClick: onClose, children: "Cancelar" }), _jsx(Button, { kind: "primary", disabled: saving || !name.trim() || (!isEdit && !code.trim()), onClick: submit, children: saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear descuento' })] })] }) }));
}
function CatalogsScreen() {
    const queryClient = useQueryClient();
    const [tab, setTab] = useState('precios');
    const [toast, setToast] = useState(null);
    const [editingEmployee, setEditingEmployee] = useState(null);
    const [showInactiveEmployees, setShowInactiveEmployees] = useState(false);
    const [showAddService, setShowAddService] = useState(false);
    const [showAddSize, setShowAddSize] = useState(false);
    const [showAddPrice, setShowAddPrice] = useState(false);
    const [editingPrices, setEditingPrices] = useState(false);
    const [pendingAmounts, setPendingAmounts] = useState(new Map());
    const [quickAdjustInput, setQuickAdjustInput] = useState('');
    const [savingAll, setSavingAll] = useState(false);
    const { hasRole } = useAuth();
    const data = usePhaseData();
    const showToast = (message) => {
        setToast(message);
        window.setTimeout(() => setToast(null), 1800);
    };
    const employeeForm = useForm({
        resolver: zodResolver(employeeSchema),
        defaultValues: {
            fullName: '',
            phone: '',
            baseWeeklySalary: 0,
            payrollType: 'COMMISSION',
            commissionRate: 30,
            productivityBonusRate: 0,
        },
    });
    const serviceForm = useForm({
        resolver: zodResolver(serviceTypeSchema),
        defaultValues: { code: '', name: '', description: '', category: 'STANDARD' },
    });
    const sizeForm = useForm({
        resolver: zodResolver(vehicleSizeSchema),
        defaultValues: { code: '', name: '', sortOrder: 0, category: 'AUTO' },
    });
    const priceForm = useForm({
        resolver: zodResolver(servicePriceSchema),
        defaultValues: { serviceTypeId: 0, vehicleSizeId: 0, amount: 0, effectiveFrom: today },
    });
    const employees = data.employees.data ?? [];
    const services = data.services.data ?? [];
    const sizes = data.sizes.data ?? [];
    const prices = data.prices.data ?? [];
    const discountsData = useQuery({ queryKey: ['discounts'], queryFn: () => api('/api/v1/discounts') }).data ?? [];
    const sizeById = Object.fromEntries(sizes.map(s => [s.id, s]));
    const mxnPrices = prices.filter(p => p.currency === 'MXN');
    const CAT_LABEL = { AUTO: 'Autos y camionetas', MOTO: 'Motos', RAZR: 'RAZR', PERSONAL: 'Cam. de personal' };
    const mxnGroups = ['AUTO', 'MOTO', 'RAZR', 'PERSONAL'].flatMap(cat => {
        const catPrices = mxnPrices.filter(p => (sizeById[p.vehicleSizeId]?.category ?? 'AUTO') === cat);
        if (catPrices.length === 0)
            return [];
        const svcIds = [];
        const svcName = {};
        catPrices.forEach(p => { if (!svcIds.includes(p.serviceTypeId)) {
            svcIds.push(p.serviceTypeId);
            svcName[p.serviceTypeId] = p.serviceTypeName;
        } });
        const szIds = [...new Set(catPrices.map(p => p.vehicleSizeId))].sort((a, b) => (sizeById[a]?.sortOrder ?? 0) - (sizeById[b]?.sortOrder ?? 0));
        const szName = {};
        szIds.forEach(id => { szName[id] = catPrices.find(p => p.vehicleSizeId === id).vehicleSizeName; });
        const priceMap = {};
        catPrices.forEach(p => { priceMap[`${p.serviceTypeId}-${p.vehicleSizeId}`] = p.amount; });
        return [{ cat, label: CAT_LABEL[cat] ?? cat, svcIds, svcName, szIds, szName, priceMap }];
    });
    const createEmployee = useMutation({
        mutationFn: (values) => api('/api/v1/employees', {
            method: 'POST',
            body: JSON.stringify({
                fullName: values.fullName.trim(),
                phone: values.phone?.trim() || undefined,
                baseWeeklySalary: Number(values.baseWeeklySalary),
                payrollType: values.payrollType,
                commissionRate: Number(values.commissionRate),
                productivityBonusRate: Number(values.productivityBonusRate),
            }),
        }),
        onSuccess: async () => {
            employeeForm.reset({
                fullName: '',
                phone: '',
                baseWeeklySalary: 0,
                payrollType: 'COMMISSION',
                commissionRate: 30,
                productivityBonusRate: 0,
            });
            await queryClient.invalidateQueries({ queryKey: ['employees'] });
            showToast('Lavador guardado');
        },
    });
    const updateEmployee = useMutation({
        mutationFn: ({ id, values }) => api(`/api/v1/employees/${id}`, {
            method: 'PATCH',
            body: JSON.stringify({
                fullName: values.fullName.trim(),
                phone: values.phone?.trim() || undefined,
                active: values.active,
                baseWeeklySalary: Number(values.baseWeeklySalary),
                payrollType: values.payrollType,
                commissionRate: Number(values.commissionRate),
                productivityBonusRate: Number(values.productivityBonusRate),
                deactivationReason: !values.active ? (values.deactivationReason?.trim() || undefined) : undefined,
                primaryShift: values.primaryShift || undefined,
                outOfShiftCommissionRate: Number(values.outOfShiftCommissionRate),
                restDayPremium: Number(values.restDayPremium),
                absenceDayPenalty: Number(values.absenceDayPenalty),
                doNotRehire: values.doNotRehire ?? false,
                doNotRehireNote: values.doNotRehire ? (values.doNotRehireNote?.trim() || undefined) : undefined,
            }),
        }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['employees'] });
            setEditingEmployee(null);
            showToast('Lavador actualizado');
        },
    });
    const createService = useMutation({
        mutationFn: (values) => api('/api/v1/service-types', {
            method: 'POST',
            body: JSON.stringify({
                code: values.code.trim().toUpperCase(),
                name: values.name.trim(),
                description: values.description?.trim() || undefined,
                category: values.category,
            }),
        }),
        onSuccess: async () => {
            serviceForm.reset({ code: '', name: '', description: '', category: 'STANDARD' });
            await queryClient.invalidateQueries({ queryKey: ['service-types'] });
            showToast('Servicio guardado');
            setShowAddService(false);
        },
    });
    const createSize = useMutation({
        mutationFn: (values) => api('/api/v1/vehicle-sizes', {
            method: 'POST',
            body: JSON.stringify({
                code: values.code.trim().toUpperCase(),
                name: values.name.trim(),
                sortOrder: Number(values.sortOrder),
            }),
        }),
        onSuccess: async () => {
            sizeForm.reset({ code: '', name: '', sortOrder: 0, category: 'AUTO' });
            await queryClient.invalidateQueries({ queryKey: ['vehicle-sizes'] });
            showToast('Tamaño guardado');
            setShowAddSize(false);
        },
    });
    const createPrice = useMutation({
        mutationFn: (values) => api('/api/v1/service-prices', {
            method: 'POST',
            body: JSON.stringify({
                serviceTypeId: Number(values.serviceTypeId),
                vehicleSizeId: Number(values.vehicleSizeId),
                amount: Number(values.amount),
                currency: 'MXN',
                effectiveFrom: values.effectiveFrom,
            }),
        }),
        onSuccess: async () => {
            priceForm.reset({ serviceTypeId: 0, vehicleSizeId: 0, amount: 0, effectiveFrom: today });
            await queryClient.invalidateQueries({ queryKey: ['service-prices'] });
            showToast('Precio guardado');
            setShowAddPrice(false);
        },
    });
    const quickUpdatePrice = useMutation({
        mutationFn: (values) => api('/api/v1/service-prices/quick-update', {
            method: 'POST',
            body: JSON.stringify({ serviceTypeId: values.serviceTypeId, vehicleSizeId: values.vehicleSizeId, amount: values.amount, currency: 'MXN' }),
        }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['service-prices'] });
        },
    });
    function exitEditMode() {
        setEditingPrices(false);
        setPendingAmounts(new Map());
        setQuickAdjustInput('');
    }
    function applyQuickAdjust(direction) {
        const delta = Number(quickAdjustInput);
        if (!delta || isNaN(delta))
            return;
        const next = new Map(pendingAmounts);
        mxnGroups.forEach(group => {
            group.szIds.forEach(szId => {
                group.svcIds.forEach(svcId => {
                    const key = `${svcId}-${szId}`;
                    const base = next.get(key) ?? group.priceMap[key];
                    if (base !== undefined)
                        next.set(key, Math.max(1, base + direction * delta));
                });
            });
        });
        setPendingAmounts(next);
    }
    async function saveAllPending() {
        const dirty = [];
        mxnGroups.forEach(group => {
            group.szIds.forEach(szId => {
                group.svcIds.forEach(svcId => {
                    const key = `${svcId}-${szId}`;
                    const pending = pendingAmounts.get(key);
                    if (pending !== undefined && pending > 0) {
                        dirty.push({ serviceTypeId: svcId, vehicleSizeId: szId, amount: pending });
                    }
                });
            });
        });
        if (dirty.length === 0) {
            exitEditMode();
            return;
        }
        setSavingAll(true);
        try {
            await Promise.all(dirty.map(e => quickUpdatePrice.mutateAsync(e)));
            showToast(`${dirty.length} precio${dirty.length !== 1 ? 's' : ''} guardado${dirty.length !== 1 ? 's' : ''}`);
            exitEditMode();
        }
        catch {
            showToast('Error al guardar algunos precios');
        }
        finally {
            setSavingAll(false);
        }
    }
    return (_jsxs("section", { className: "space-y-5", children: [toast && _jsx(Toast, { message: toast }), _jsx(PageHeaderV2, { eyebrow: "CONFIGURACI\u00D3N \u00B7 CAT\u00C1LOGOS", eyebrowDot: true, title: "Cat\u00E1logos", subtitle: "Servicios, tama\u00F1os, precios, lavadores y descuentos del d\u00EDa.", actions: _jsx(NavLink, { to: "/tickets/nuevo", className: "tl-btn tl-btn-primary", children: "+ Nuevo ticket" }) }), _jsx(UnderlineTabs, { value: tab, onChange: setTab, items: [
                    { id: 'precios', label: 'Precios', count: prices.length },
                    { id: 'servicios', label: 'Servicios', count: services.length },
                    { id: 'tamanos', label: 'Tamaños', count: sizes.length },
                    { id: 'lavadores', label: 'Lavadores', count: employees.filter((e) => e.active).length },
                    { id: 'descuentos', label: 'Descuentos', count: discountsData.filter((d) => d.active).length },
                ].filter((it) => it.id !== 'descuentos' || hasRole('GERENTE')) }), _jsx("div", { className: "grid gap-5", children: _jsxs("div", { className: "space-y-5", children: [tab === 'descuentos' && _jsx(DescuentosTab, {}), tab === 'lavadores' && (_jsxs(CardV2, { tone: "purple", title: "Lavadores activos", subtitle: "Comisi\u00F3n y sueldo que usa la N\u00F3mina. Editar para ajustar \u00B7 Agregar para dar de alta.", children: [_jsxs("form", { className: "space-y-3", onSubmit: employeeForm.handleSubmit((values) => createEmployee.mutate(values)), children: [_jsxs("div", { className: "grid gap-3 sm:grid-cols-2", children: [_jsx(TextField, { label: "Nombre", error: employeeForm.formState.errors.fullName?.message, children: _jsx("input", { placeholder: "Ej. Juan Perez", ...employeeForm.register('fullName') }) }), _jsx(TextField, { label: "Tel\u00E9fono", error: employeeForm.formState.errors.phone?.message, children: _jsx("input", { type: "tel", inputMode: "tel", autoComplete: "tel", placeholder: "Opcional", ...employeeForm.register('phone') }) })] }), _jsxs("p", { className: "text-[12px] text-ink-400", children: ["Los ajustes de n\u00F3mina (comisi\u00F3n, sueldo, bonos) se configuran en el bot\u00F3n ", _jsx("span", { className: "font-medium text-ink-600", children: "Editar" }), " de cada lavador."] }), createEmployee.error && _jsx(ErrorMessage, { message: createEmployee.error.message }), _jsx("div", { className: "flex justify-end", children: _jsx(Button, { kind: "go", type: "submit", disabled: createEmployee.isPending, children: createEmployee.isPending ? 'Guardando…' : '+ Agregar lavador' }) })] }), _jsx("div", { className: "my-4 border-t border-border-soft" }), _jsxs("div", { className: "flex items-center justify-between mb-2", children: [_jsx("span", { className: "text-sm font-medium text-ink-600", children: "Lavadores registrados" }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => setShowInactiveEmployees(!showInactiveEmployees), children: showInactiveEmployees ? 'Solo activos' : 'Ver todos' })] }), _jsxs("div", { className: "divide-y divide-border-soft overflow-hidden rounded-xl border border-border-soft", children: [employees.filter(e => showInactiveEmployees || e.active).length === 0 && (_jsx("div", { className: "rounded-xl bg-ink-50/60 px-4 py-5 text-center text-[13px] text-ink-500", children: showInactiveEmployees
                                                ? 'No hay lavadores en el catálogo.'
                                                : 'No hay lavadores activos. Marca "Ver inactivos" para revisarlos.' })), employees.filter(e => showInactiveEmployees || e.active).map((employee) => (_jsxs("div", { className: `flex items-center justify-between gap-4 px-3 py-2 text-sm ${!employee.active ? 'opacity-50' : ''}`, children: [_jsxs("div", { children: [_jsx("span", { className: "font-medium", children: employee.fullName }), !employee.active && _jsx("span", { className: "ml-2 text-xs text-red-500", children: "Baja" }), employee.doNotRehire && (_jsx("span", { className: "ml-2 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700", title: employee.doNotRehireNote ?? 'No recontratar', children: "No recontratar" })), _jsx("p", { className: "text-xs text-ink-400", children: employee.payrollType === 'COMMISSION'
                                                                ? `Comision ${money(employee.commissionRate, 'MXN')}/carro`
                                                                : `Sueldo ${money(employee.baseWeeklySalary, 'MXN')}/sem` }), employee.doNotRehire && employee.doNotRehireNote && (_jsxs("p", { className: "text-[11px] text-red-600", children: ["\u26A0 ", employee.doNotRehireNote] }))] }), _jsx("button", { type: "button", onClick: () => setEditingEmployee(employee), className: "shrink-0 rounded-md border border-border-soft px-2 py-1 text-xs text-ink-600 hover:bg-ink-50", children: "Editar" })] }, employee.id)))] }), editingEmployee && (_jsx(EmployeeEditModal, { employee: editingEmployee, onSave: (values) => updateEmployee.mutate({ id: editingEmployee.id, values }), onClose: () => setEditingEmployee(null), saving: updateEmployee.isPending, error: updateEmployee.error?.message }))] })), tab === 'servicios' && (_jsxs(CardV2, { tone: "purple", title: "Servicios", subtitle: "Lavados y extras disponibles al crear un ticket. Toca Editar para cambiar \u00B7 Agregar para crear uno nuevo.", actions: _jsx(Button, { kind: "primary", size: "sm", onClick: () => setShowAddService(true), children: "+ Agregar servicio" }), children: [_jsxs("div", { className: "mb-3 flex items-center justify-between", style: { display: 'none' }, children: [_jsx("p", { className: "text-[12.5px] text-ink-500", children: "Lavados y extras disponibles al crear un ticket." }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => setShowAddService(true), children: "+ Agregar" })] }), _jsx(SimpleList, { empty: "No hay servicios.", rows: [...services]
                                        .sort((a, b) => {
                                        const ac = a.category === 'EXTRA' ? 1 : 0;
                                        const bc = b.category === 'EXTRA' ? 1 : 0;
                                        return ac - bc || a.name.localeCompare(b.name);
                                    })
                                        .map((service) => ({
                                        id: service.id,
                                        title: (_jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx("span", { children: service.name }), service.category === 'EXTRA' && (_jsx("span", { className: "rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-800", children: "Extra" }))] })),
                                        detail: service.code,
                                    })) })] })), tab === 'tamanos' && (_jsx(CardV2, { tone: "purple", title: "Tama\u00F1os de veh\u00EDculo", subtitle: "Las categor\u00EDas que definen el precio. Editar para renombrar \u00B7 Agregar para crear.", actions: _jsx(Button, { kind: "primary", size: "sm", onClick: () => setShowAddSize(true), children: "+ Agregar tama\u00F1o" }), children: _jsx(SimpleList, { empty: "No hay tama\u00F1os.", rows: sizes.map((size) => {
                                    const catLabel = { AUTO: 'Auto', MOTO: 'Moto', RAZR: 'RAZR', PERSONAL: 'Personal' }[size.category ?? 'AUTO'] ?? 'Auto';
                                    return {
                                        id: size.id,
                                        title: size.name,
                                        detail: catLabel,
                                    };
                                }) }) })), tab === 'precios' && (_jsxs(CardV2, { tone: "purple", title: "Matriz de precios \u00B7 Autos y camionetas", subtitle: "Toca cualquier precio para editarlo en su lugar.", children: [_jsxs("div", { className: "mb-4 flex items-center justify-between", children: [_jsx("p", { className: "text-[12.5px] text-ink-500", children: "Precios vigentes hoy, agrupados por tipo de veh\u00EDculo." }), _jsxs("div", { className: "flex items-center gap-2", children: [hasRole('DUENO') && (_jsx(Button, { kind: "ghost", size: "sm", onClick: () => setEditingPrices(true), children: "Editar precios" })), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => setShowAddPrice(true), children: "+ Agregar precio" })] })] }), prices.length === 0 && (_jsx(EmptyState, { icon: _jsx(IMoney, { size: 20 }), title: "No hay precios vigentes para hoy", description: "Agrega un precio con la fecha de hoy o anterior.", tone: "info" })), mxnGroups.map(group => (_jsxs("div", { className: "mb-5", children: [_jsx("p", { className: "mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: group.label }), _jsx("div", { className: "overflow-auto rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl min-w-full", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Veh\u00EDculo" }), group.svcIds.map(id => _jsx("th", { className: "r whitespace-nowrap", children: group.svcName[id] }, id))] }) }), _jsx("tbody", { children: group.szIds.map(szId => (_jsxs("tr", { children: [_jsx("td", { className: "font-medium", children: group.szName[szId] }), group.svcIds.map(svcId => {
                                                                    const currentAmount = group.priceMap[`${svcId}-${szId}`];
                                                                    return (_jsx("td", { className: "r p-1", children: currentAmount !== undefined
                                                                            ? money(currentAmount, 'MXN')
                                                                            : _jsx("span", { className: "text-ink-300", children: "\u2014" }) }, svcId));
                                                                })] }, szId))) })] }) })] }, group.cat)))] }))] }) }), showAddService && (_jsx(Modal, { title: "Nuevo servicio", onClose: () => setShowAddService(false), narrow: true, children: _jsxs("form", { className: "space-y-4 px-6 py-5", onSubmit: serviceForm.handleSubmit((values) => createService.mutate(values)), children: [_jsx(TextField, { label: "C\u00F3digo", error: serviceForm.formState.errors.code?.message, children: _jsx("input", { placeholder: "LAV_MOTOR", ...serviceForm.register('code') }) }), _jsx(TextField, { label: "Nombre", error: serviceForm.formState.errors.name?.message, children: _jsx("input", { placeholder: "Lavado de motor", ...serviceForm.register('name') }) }), _jsx(SelectField, { label: "Tipo", error: serviceForm.formState.errors.category?.message, children: _jsxs("select", { ...serviceForm.register('category'), children: [_jsx("option", { value: "STANDARD", children: "Lavado (servicio principal)" }), _jsx("option", { value: "EXTRA", children: "Extra (se suma a un lavado, p.ej. Encerado)" })] }) }), _jsx("p", { className: "text-[11.5px] leading-snug text-ink-500", children: "Los Extras aparecen como botones en el ticket para sumar al precio del lavado base. Despu\u00E9s de crearlo, agrega un precio por cada tama\u00F1o de veh\u00EDculo en el panel de Precios." }), createService.error && _jsx(ErrorMessage, { message: createService.error.message }), _jsx(ModalActions, { onClose: () => setShowAddService(false), submitLabel: createService.isPending ? 'Guardando…' : 'Guardar servicio' })] }) })), showAddSize && (_jsx(Modal, { title: "Nuevo tama\u00F1o de veh\u00EDculo", onClose: () => setShowAddSize(false), narrow: true, children: _jsxs("form", { className: "space-y-4 px-6 py-5", onSubmit: sizeForm.handleSubmit((values) => createSize.mutate(values)), children: [_jsx(TextField, { label: "C\u00F3digo", error: sizeForm.formState.errors.code?.message, children: _jsx("input", { placeholder: "CHICO", ...sizeForm.register('code') }) }), _jsx(TextField, { label: "Nombre", error: sizeForm.formState.errors.name?.message, children: _jsx("input", { placeholder: "Carro", ...sizeForm.register('name') }) }), _jsx(SelectField, { label: "Categor\u00EDa", error: sizeForm.formState.errors.category?.message, children: _jsxs("select", { ...sizeForm.register('category'), children: [_jsx("option", { value: "AUTO", children: "Autos y camionetas" }), _jsx("option", { value: "MOTO", children: "Motos" }), _jsx("option", { value: "RAZR", children: "RAZR" }), _jsx("option", { value: "PERSONAL", children: "Cam. de personal" })] }) }), _jsx(TextField, { label: "Orden de aparici\u00F3n", error: sizeForm.formState.errors.sortOrder?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, ...sizeForm.register('sortOrder') }) }), createSize.error && _jsx(ErrorMessage, { message: createSize.error.message }), _jsx(ModalActions, { onClose: () => setShowAddSize(false), submitLabel: createSize.isPending ? 'Guardando…' : 'Guardar tamaño' })] }) })), showAddPrice && (_jsx(Modal, { title: "Nuevo precio de servicio", onClose: () => setShowAddPrice(false), narrow: true, children: _jsxs("form", { className: "space-y-4 px-6 py-5", onSubmit: priceForm.handleSubmit((values) => createPrice.mutate(values)), children: [_jsx(SelectField, { label: "Servicio", error: priceForm.formState.errors.serviceTypeId?.message, children: _jsxs("select", { ...priceForm.register('serviceTypeId'), children: [_jsx("option", { value: 0, children: "Seleccionar" }), services.map((service) => (_jsx("option", { value: service.id, children: service.name }, service.id)))] }) }), _jsx(SelectField, { label: "Tama\u00F1o de veh\u00EDculo", error: priceForm.formState.errors.vehicleSizeId?.message, children: _jsxs("select", { ...priceForm.register('vehicleSizeId'), children: [_jsx("option", { value: 0, children: "Seleccionar" }), sizes.map((size) => (_jsx("option", { value: size.id, children: size.name }, size.id)))] }) }), _jsx(TextField, { label: "Precio $", error: priceForm.formState.errors.amount?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...priceForm.register('amount') }) }), _jsx(TextField, { label: "V\u00E1lido desde", error: priceForm.formState.errors.effectiveFrom?.message, children: _jsx("input", { type: "date", ...priceForm.register('effectiveFrom') }) }), createPrice.error && _jsx(ErrorMessage, { message: createPrice.error.message }), _jsx(ModalActions, { onClose: () => setShowAddPrice(false), submitLabel: createPrice.isPending ? 'Guardando…' : 'Guardar precio' })] }) })), editingPrices && (_jsxs(Modal, { title: "Editar precios", onClose: savingAll ? () => { } : exitEditMode, children: [_jsxs("div", { className: "space-y-5 px-6 py-5", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2", children: [_jsx("span", { className: "text-[12px] font-semibold text-amber-800", children: "Ajuste r\u00E1pido" }), _jsx("input", { type: "number", inputMode: "decimal", min: "1", step: "1", placeholder: "$10", value: quickAdjustInput, onChange: (e) => setQuickAdjustInput(e.target.value), className: "w-20 rounded border border-amber-300 bg-white px-2 py-1 text-sm tabular-nums focus:outline-none" }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => applyQuickAdjust(1), children: "+ Subir a todos" }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => applyQuickAdjust(-1), children: "\u2212 Bajar a todos" }), _jsx("span", { className: "ml-auto text-[11px] text-amber-600", children: pendingAmounts.size > 0
                                            ? `${pendingAmounts.size} cambio${pendingAmounts.size !== 1 ? 's' : ''} pendiente${pendingAmounts.size !== 1 ? 's' : ''}`
                                            : 'Sin cambios' })] }), mxnGroups.map(group => (_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: group.label }), _jsx("div", { className: "overflow-auto rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl min-w-full", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Veh\u00EDculo" }), group.svcIds.map(id => _jsx("th", { className: "r whitespace-nowrap", children: group.svcName[id] }, id))] }) }), _jsx("tbody", { children: group.szIds.map(szId => (_jsxs("tr", { children: [_jsx("td", { className: "font-medium", children: group.szName[szId] }), group.svcIds.map(svcId => {
                                                                const currentAmount = group.priceMap[`${svcId}-${szId}`];
                                                                const key = `${svcId}-${szId}`;
                                                                const pendingVal = pendingAmounts.get(key);
                                                                const isDirty = pendingVal !== undefined && pendingVal !== currentAmount;
                                                                const displayVal = pendingVal ?? currentAmount;
                                                                // Kit's inline price cell: "changed" shows warm amber tint;
                                                                // "big" (>25% delta) shows rose so dangerous edits stand out.
                                                                const isBig = isDirty && currentAmount != null && currentAmount > 0
                                                                    && Math.abs(pendingVal - currentAmount) / currentAmount > 0.25;
                                                                return (_jsx("td", { className: "r p-1", children: currentAmount !== undefined ? (_jsxs("span", { className: `cat-pricecell ${isBig ? 'big' : isDirty ? 'changed' : ''}`.trim(), children: [_jsx("span", { className: "cur", children: "$" }), _jsx("input", { type: "number", inputMode: "decimal", min: "0.01", step: "1", value: displayVal, onChange: (e) => {
                                                                                    const val = Number(e.target.value);
                                                                                    setPendingAmounts((prev) => {
                                                                                        const next = new Map(prev);
                                                                                        next.set(key, val);
                                                                                        return next;
                                                                                    });
                                                                                } })] })) : _jsx("span", { className: "cat-dash", children: "\u2014" }) }, svcId));
                                                            })] }, szId))) })] }) })] }, group.cat)))] }), _jsxs("div", { className: "flex items-center justify-end gap-3 border-t border-border-soft px-6 py-4", children: [_jsx(Button, { kind: "ghost", size: "sm", onClick: exitEditMode, disabled: savingAll, children: "Cancelar" }), _jsx(Button, { kind: "go", size: "sm", onClick: saveAllPending, loading: savingAll, disabled: pendingAmounts.size === 0, children: pendingAmounts.size > 0 ? `Guardar (${pendingAmounts.size})` : 'Guardar' })] })] }))] }));
}
function ExpenseLedgerScreen() {
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [category, setCategory] = useState('');
    const [modal, setModal] = useState(null);
    const [editingExpense, setEditingExpense] = useState(null);
    const [editingWithdrawal, setEditingWithdrawal] = useState(null);
    const [editingAdvance, setEditingAdvance] = useState(null);
    const [tab, setTab] = useState('expenses');
    const data = usePhaseData();
    const expenses = useQuery({
        queryKey: ['expenses', from, to, category],
        queryFn: () => api(`/api/v1/expenses?from=${from}&to=${to}${category ? `&category=${category}` : ''}`),
    });
    const withdrawals = useQuery({
        queryKey: ['withdrawals', from, to],
        queryFn: () => api(`/api/v1/withdrawals?from=${from}&to=${to}`),
    });
    const advances = useQuery({
        queryKey: ['employee-advances', from, to],
        queryFn: () => api(`/api/v1/employee-advances?from=${from}&to=${to}`),
    });
    const totals = {
        expenses: (expenses.data ?? []).reduce((sum, row) => sum + row.amount, 0),
        withdrawals: (withdrawals.data ?? []).reduce((sum, row) => sum + row.amount, 0),
        advances: (advances.data ?? []).reduce((sum, row) => sum + row.amount, 0),
    };
    const combinedTotal = totals.expenses + totals.withdrawals + totals.advances;
    const animCombined = useCountUp(combinedTotal);
    const animExpenses = useCountUp(totals.expenses);
    const animWithdrawals = useCountUp(totals.withdrawals);
    const animAdvances = useCountUp(totals.advances);
    const counts = {
        expenses: (expenses.data ?? []).length,
        withdrawals: (withdrawals.data ?? []).length,
        advances: (advances.data ?? []).length,
    };
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHead, { title: "Gastos", subtitle: `Salidas de caja · ${from === to ? from : `${from} → ${to}`}`, actions: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, children: [_jsx(Button, { kind: "primary", icon: _jsx(IPlus, { size: 14 }), testId: "gastos-new-expense", onClick: () => { setTab('expenses'); setModal('expense'); }, children: "Gasto" }), _jsx(Button, { kind: "secondary", testId: "gastos-new-withdrawal", onClick: () => { setTab('withdrawals'); setModal('withdrawal'); }, children: "+ Retiro" }), _jsx(Button, { kind: "secondary", testId: "gastos-new-advance", onClick: () => { setTab('advances'); setModal('advance'); }, children: "+ Pr\u00E9stamo" })] }) }), _jsxs("div", { style: {
                    position: 'relative', overflow: 'hidden', borderRadius: 20,
                    background: 'radial-gradient(120% 130% at 100% 0%, rgba(244,63,94,0.22), transparent 55%), linear-gradient(135deg, #0f0820, #1a0f2e 45%, #2a1020)',
                    padding: '22px 26px', color: '#fff',
                    boxShadow: '0 24px 48px -22px rgba(15,23,42,0.5)',
                }, children: [_jsx("div", { "aria-hidden": true, style: { position: 'absolute', inset: 0, opacity: 0.06, pointerEvents: 'none', backgroundImage: 'radial-gradient(rgba(255,255,255,0.85) 1px, transparent 1px)', backgroundSize: '22px 22px' } }), _jsxs("div", { style: { position: 'relative', display: 'grid', gridTemplateColumns: '1.6fr 1fr 1fr 1fr', gap: 24, alignItems: 'flex-end' }, children: [_jsxs("div", { "data-testid": "metric-total-salida", children: [_jsxs("div", { style: { fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.16em', color: 'rgba(255,255,255,0.5)' }, children: ["Total salida \u00B7 ", from === today && to === today ? 'hoy' : from === to ? from : `${from} → ${to}`] }), _jsxs("div", { style: { marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 4 }, children: [_jsx("span", { style: { fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'rgba(253,164,175,0.6)' }, children: "$" }), _jsx("span", { className: "tl2-mono-display", style: { fontFamily: 'var(--font-display)', fontSize: 48, fontWeight: 800, letterSpacing: '-0.04em', color: '#fda4af', lineHeight: 1 }, children: Math.round(animCombined).toLocaleString('es-MX') })] })] }), ([
                                { lab: 'Gastos', val: animExpenses, count: counts.expenses, k: 'expenses', tid: 'metric-gastos-value' },
                                { lab: 'Retiros', val: animWithdrawals, count: counts.withdrawals, k: 'withdrawals', tid: 'metric-retiros-value' },
                                { lab: 'Préstamos', val: animAdvances, count: counts.advances, k: 'advances', tid: 'metric-prestamos-value' },
                            ]).map((s) => (_jsxs("button", { type: "button", onClick: () => setTab(s.k), className: "tl2-press", style: {
                                    textAlign: 'left', cursor: 'pointer',
                                    background: 'transparent', border: 0,
                                    borderLeft: '1px solid rgba(255,255,255,0.12)',
                                    paddingLeft: 22,
                                    fontFamily: 'inherit',
                                    opacity: tab === s.k ? 1 : 0.72,
                                }, children: [_jsxs("div", { style: { fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: 5 }, children: [s.lab, tab === s.k && _jsx("span", { style: { width: 5, height: 5, borderRadius: 999, background: '#fda4af' } })] }), _jsx("div", { className: "tl2-mono-display", "data-testid": s.tid, style: { marginTop: 6, fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, color: '#fff' }, children: money(s.val, 'MXN') }), _jsxs("div", { style: { marginTop: 4, fontSize: 10.5, color: 'rgba(255,255,255,0.4)' }, children: [s.count, " registro", s.count === 1 ? '' : 's'] })] }, s.lab)))] })] }), _jsxs("div", { "data-testid": "panel-filtros", className: "flex flex-wrap items-end gap-3 rounded-2xl border border-border-soft bg-white p-3", children: [_jsx(TextField, { label: "Desde", children: _jsx("input", { type: "date", value: from, onChange: (event) => setFrom(event.target.value) }) }), _jsx(TextField, { label: "Hasta", children: _jsx("input", { type: "date", value: to, onChange: (event) => setTo(event.target.value) }) }), tab === 'expenses' && (_jsx(SelectField, { label: "Categor\u00EDa", children: _jsxs("select", { value: category, onChange: (event) => setCategory(event.target.value), children: [_jsx("option", { value: "", children: "Todas" }), expenseCategories.map((item) => (_jsx("option", { value: item, children: categoryLabel(item) }, item)))] }) }))] }), _jsx("div", { className: "flex flex-wrap items-center gap-2", children: ([
                    { id: 'expenses', label: 'Gastos', count: counts.expenses },
                    { id: 'withdrawals', label: 'Retiros', count: counts.withdrawals },
                    { id: 'advances', label: 'Préstamos', count: counts.advances },
                ]).map((t) => (_jsxs("button", { type: "button", onClick: () => setTab(t.id), className: `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150 ${tab === t.id ? 'bg-ink-900 text-white shadow-sm' : 'bg-white border border-border-soft text-ink-600 hover:bg-ink-50'}`, children: [t.label, _jsx("span", { className: `inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${tab === t.id ? 'bg-white/20 text-white' : 'bg-ink-100 text-ink-500'}`, children: t.count })] }, t.id))) }), tab === 'expenses' && (_jsx(MoneyTable, { title: "Gastos", loading: expenses.isLoading, rows: (expenses.data ?? []).map((row) => ({
                    id: row.id,
                    date: row.expenseDate,
                    concept: categoryLabel(row.category),
                    detail: row.description || '-',
                    amount: row.amount,
                })), empty: "No hay gastos en este rango.", onRowClick: (id) => {
                    const row = (expenses.data ?? []).find((r) => r.id === id);
                    if (row)
                        setEditingExpense(row);
                } })), tab === 'withdrawals' && (_jsx(MoneyTable, { title: "Retiros", loading: withdrawals.isLoading, rows: (withdrawals.data ?? []).map((row) => ({
                    id: row.id,
                    date: row.withdrawalDate,
                    concept: 'Retiro',
                    detail: row.reason || '-',
                    amount: row.amount,
                })), empty: "No hay retiros en este rango.", onRowClick: (id) => {
                    const row = (withdrawals.data ?? []).find((r) => r.id === id);
                    if (row)
                        setEditingWithdrawal(row);
                } })), tab === 'advances' && (_jsx(MoneyTable, { title: "Pr\u00E9stamos a lavadores", loading: advances.isLoading, rows: (advances.data ?? []).map((row) => ({
                    id: row.id,
                    date: row.advanceDate,
                    concept: row.employeeName,
                    detail: row.reason || '-',
                    amount: row.amount,
                })), empty: "No hay pr\u00E9stamos en este rango.", onRowClick: (id) => {
                    const row = (advances.data ?? []).find((r) => r.id === id);
                    if (row)
                        setEditingAdvance(row);
                } })), modal === 'expense' && _jsx(ExpenseModal, { data: data, onClose: () => setModal(null) }), modal === 'withdrawal' && _jsx(WithdrawalModal, { data: data, onClose: () => setModal(null) }), modal === 'advance' && _jsx(AdvanceModal, { data: data, onClose: () => setModal(null) }), editingExpense && _jsx(ExpenseModal, { data: data, onClose: () => setEditingExpense(null), editing: editingExpense }), editingWithdrawal && _jsx(WithdrawalModal, { data: data, onClose: () => setEditingWithdrawal(null), editing: editingWithdrawal }), editingAdvance && _jsx(AdvanceModal, { data: data, onClose: () => setEditingAdvance(null), editing: editingAdvance })] }));
}
function ShiftCloseScreen() {
    const { hasRole } = useAuth();
    const queryClient = useQueryClient();
    const data = usePhaseData();
    const shifts = data.shifts.data ?? [];
    const defaultShiftId = shifts.find((shift) => shift.status === 'OPEN')?.id ?? shifts[0]?.id ?? 0;
    const [selectedShiftId, setSelectedShiftId] = useState(defaultShiftId);
    const [cashCount, setCashCount] = useState(null);
    const [toast, setToast] = useState(null);
    const effectiveShiftId = selectedShiftId || defaultShiftId;
    const closeSummary = useQuery({
        queryKey: ['close-summary', effectiveShiftId],
        enabled: Boolean(effectiveShiftId),
        queryFn: () => api(`/api/v1/shifts/${effectiveShiftId}/close-summary`),
    });
    const summary = closeSummary.data;
    const counted = cashCount?.totalCounted ?? summary?.totalCounted ?? null;
    const variance = counted == null || !summary ? null : counted - summary.expectedCash;
    const isShort = variance != null && variance < 0;
    const cashForm = useForm({
        resolver: zodResolver(cashCountSchema),
        values: {
            shiftId: effectiveShiftId,
            bills1000: 0,
            bills500: 0,
            bills200: 0,
            bills100: 0,
            bills50: 0,
            bills20: 0,
            coins10: 0,
            coins5: 0,
            coins2: 0,
            coins1: 0,
            coins05: 0,
            morrallaTotal: 0,
        },
    });
    const closeForm = useForm({
        resolver: zodResolver(closeShiftSchema),
        defaultValues: { closingReason: '' },
    });
    const countMutation = useMutation({
        mutationFn: (values) => api('/api/v1/cash-counts', {
            method: 'POST',
            body: JSON.stringify({
                ...values,
                shiftId: Number(effectiveShiftId),
                currency: 'MXN',
                morrallaTotal: Number(values.morrallaTotal),
            }),
        }),
        onSuccess: async (created) => {
            setCashCount(created);
            await queryClient.invalidateQueries({ queryKey: ['close-summary', effectiveShiftId] });
        },
    });
    const closeMutation = useMutation({
        mutationFn: (values) => api(`/api/v1/shifts/${effectiveShiftId}/close`, {
            method: 'POST',
            body: JSON.stringify({
                cashCountId: cashCount?.id ?? summary?.cashCount?.id,
                closingReason: values.closingReason || undefined,
            }),
        }),
        onSuccess: async () => {
            setToast('Turno cerrado');
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['close-summary'] }),
                queryClient.invalidateQueries({ queryKey: ['shifts'] }),
                queryClient.invalidateQueries({ queryKey: ['tickets'] }),
                queryClient.invalidateQueries({ queryKey: ['daily-summary'] }),
            ]);
        },
    });
    const reopenMutation = useMutation({
        mutationFn: (reason) => api(`/api/v1/corrections/shifts/${effectiveShiftId}/reopen`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
        }),
        onSuccess: async () => {
            setToast('Turno reabierto');
            setCashCount(null);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['close-summary'] }),
                queryClient.invalidateQueries({ queryKey: ['shifts'] }),
                queryClient.invalidateQueries({ queryKey: ['daily-summary'] }),
            ]);
        },
    });
    const watchedCount = cashForm.watch();
    const localCountPreview = calculateCashCount(watchedCount);
    const selectedShift = shifts.find((s) => s.id === Number(effectiveShiftId));
    // Animated count-up for the variance hero
    const animExpected = useCountUp(summary?.expectedCash ?? 0);
    const animCounted = useCountUp(counted ?? 0);
    const animVariance = useCountUp(variance ?? 0);
    return (_jsxs("section", { className: "space-y-5", children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), "CIERRE DE CAJA \u00B7 ", data.currentBusinessDay?.businessDate ?? 'sin día'] }), _jsx("h1", { className: "tl2-page-header__title", children: "Corte de turno" }), _jsx("p", { className: "tl2-page-header__subtitle", children: "Cuenta el efectivo del turno por denominaciones y compara con la caja esperada." })] }), _jsxs("div", { className: "tl2-page-header__right items-center gap-2 rounded-xl border border-border-soft bg-white p-1.5 shadow-xs", children: [shifts.length === 0 ? (_jsx("span", { className: "px-3 text-[12.5px] text-ink-400", children: "Sin turnos" })) : (shifts.map((shift) => {
                                const isSelected = shift.id === Number(effectiveShiftId);
                                const isOpen = shift.status === 'OPEN';
                                return (_jsxs("button", { type: "button", "data-testid": isSelected ? 'corte-shift-select-active' : undefined, onClick: () => { setSelectedShiftId(shift.id); setCashCount(null); }, className: `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${isSelected
                                        ? 'bg-ink-900 text-white shadow-sm'
                                        : 'text-ink-600 hover:bg-ink-100'}`, children: [_jsx("span", { className: `h-1.5 w-1.5 rounded-full ${isOpen ? 'bg-emerald-400' : 'bg-ink-300'}` }), shift.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino'] }, shift.id));
                            })), _jsxs("select", { "data-testid": "corte-shift-select", value: effectiveShiftId, onChange: (event) => { setSelectedShiftId(Number(event.target.value)); setCashCount(null); }, "aria-label": "Turno", className: "sr-only", children: [_jsx("option", { value: 0, children: "Selecciona turno" }), shifts.map((shift) => (_jsxs("option", { value: shift.id, children: [shift.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino', " \u2014 ", shift.status === 'OPEN' ? 'Abierto' : 'Cerrado'] }, shift.id)))] })] })] }), !data.currentBusinessDay && (_jsx(Banner, { tone: "warn", title: "No hay dia abierto para hoy.", text: "Ve al Dashboard y abre el dia antes de hacer corte." })), data.currentBusinessDay && shifts.length === 0 && (_jsx(Banner, { tone: "warn", title: "No hay turnos para hoy.", text: "Ve al Dashboard y abre un turno." })), closeSummary.error && _jsx(ErrorMessage, { message: closeSummary.error.message }), selectedShift && summary && (_jsxs("div", { className: "relative overflow-hidden rounded-[22px] bg-gradient-to-br from-ink-900 via-ink-800 to-ink-900 px-6 py-7 sm:px-9 sm:py-7 shadow-[0_24px_48px_-20px_rgba(15,23,42,0.45)]", children: [_jsx("div", { className: "pointer-events-none absolute inset-0 opacity-[0.06]", style: {
                            backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.9) 1px, transparent 1px)',
                            backgroundSize: '22px 22px',
                        } }), _jsx("div", { className: `pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-3xl ${variance == null ? 'bg-violet-500/20' : variance >= 0 ? 'bg-emerald-500/25' : 'bg-rose-500/25'}` }), _jsx("div", { className: "pointer-events-none absolute right-6 top-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/30", children: summary.closed ? 'Turno cerrado' : 'Conteo activo' }), _jsxs("div", { className: "relative grid grid-cols-3 items-end gap-4 sm:gap-8", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/45", children: "Esperado" }), _jsx("p", { className: "font-display mt-2 text-[36px] font-black leading-none tracking-[-0.03em] text-white tabular-nums sm:text-[44px]", children: money(animExpected, 'MXN') })] }), _jsx("div", { className: "text-center text-white/30 text-[18px] sm:text-[22px] font-light", children: "vs" }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/45", children: "Contado" }), _jsx("p", { className: "font-display mt-2 text-[36px] font-black leading-none tracking-[-0.03em] text-white tabular-nums sm:text-[44px]", children: counted == null ? _jsx("span", { className: "tl-skeleton-dark md" }) : money(animCounted, 'MXN') })] })] }), variance != null && (_jsxs("div", { className: "relative mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45", children: "Diferencia" }), _jsxs("p", { className: `font-display mt-1 text-[24px] font-black leading-none tabular-nums ${variance >= 0 ? 'text-emerald-300' : 'text-rose-300'}`, children: [animVariance >= 0 ? '+' : '', money(animVariance, 'MXN')] })] }), _jsxs("span", { className: `inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold ${variance > 0
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : variance < 0
                                        ? 'bg-rose-500/15 text-rose-300'
                                        : 'bg-white/10 text-white/70'}`, children: [_jsx("span", { className: `h-2 w-2 rounded-full ${variance > 0 ? 'bg-emerald-400' : variance < 0 ? 'bg-rose-400' : 'bg-white/40'}` }), variance > 0 ? 'Sobrante' : variance < 0 ? 'Faltante' : 'Caja cuadrada'] })] }))] })), _jsxs("div", { className: "grid gap-5 xl:grid-cols-[1fr_380px]", children: [_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-3", children: [_jsx("span", { className: "flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold text-white shadow-sm bg-gradient-to-b from-violet-500 to-violet-700", children: "1" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Conteo de efectivo" })] }), _jsx("span", { className: "font-mono text-[13px] font-bold tabular-nums text-ink-900", children: money(localCountPreview, 'MXN') })] }), _jsx("div", { className: "p-5", children: _jsxs("form", { className: "space-y-5", onSubmit: cashForm.handleSubmit((values) => countMutation.mutate(values)), children: [_jsxs("div", { children: [_jsx("p", { className: "mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: "Billetes" }), _jsxs("div", { className: "grid gap-3 md:grid-cols-3", children: [_jsx(CashInput, { label: "$1000", name: "bills1000", form: cashForm }), _jsx(CashInput, { label: "$500", name: "bills500", form: cashForm }), _jsx(CashInput, { label: "$200", name: "bills200", form: cashForm }), _jsx(CashInput, { label: "$100", name: "bills100", form: cashForm }), _jsx(CashInput, { label: "$50", name: "bills50", form: cashForm }), _jsx(CashInput, { label: "$20", name: "bills20", form: cashForm })] })] }), _jsxs("div", { className: "border-t border-border-soft pt-5", children: [_jsx("p", { className: "mb-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-400", children: "Monedas" }), _jsxs("div", { className: "grid gap-3 md:grid-cols-5", children: [_jsx(CashInput, { label: "$10", name: "coins10", form: cashForm }), _jsx(CashInput, { label: "$5", name: "coins5", form: cashForm }), _jsx(CashInput, { label: "$2", name: "coins2", form: cashForm }), _jsx(CashInput, { label: "$1", name: "coins1", form: cashForm }), _jsx(CashInput, { label: "$0.50", name: "coins05", form: cashForm })] })] }), _jsx("div", { className: "border-t border-border-soft pt-5", children: _jsx(TextField, { label: "Morralla total", children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...cashForm.register('morrallaTotal') }) }) }), _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50/80 to-white p-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-violet-600", children: "Total contado" }), _jsx("p", { className: "font-display text-[24px] font-black leading-none tracking-[-0.02em] text-ink-900 tabular-nums mt-1", children: money(localCountPreview, 'MXN') })] }), _jsx("button", { type: "submit", disabled: countMutation.isPending || !effectiveShiftId || summary?.closed, "data-testid": "corte-save-count", className: "tl-btn tl-btn-primary", children: countMutation.isPending ? 'Calculando...' : 'Guardar conteo' })] }), countMutation.error && _jsx(ErrorMessage, { message: countMutation.error.message })] }) })] }), _jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsx("span", { className: "flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold text-white shadow-sm bg-gradient-to-b from-emerald-400 to-emerald-600", children: "2" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Movimientos del turno" })] }), _jsxs("div", { className: "p-5 space-y-4", children: [_jsxs("div", { className: "grid gap-3 md:grid-cols-3", children: [_jsxs("div", { className: "rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.1em] text-emerald-700", children: "Entra" }), _jsx("p", { className: "font-display mt-1 text-[22px] font-bold leading-none tabular-nums text-ink-900", children: summary ? money(summary.ticketRevenue, 'MXN') : '…' }), _jsx("p", { className: "mt-1 text-[11px] text-ink-500", children: "Tickets" })] }), _jsxs("div", { className: "rounded-xl border border-rose-200 bg-rose-50/60 px-4 py-3", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.1em] text-rose-700", children: "Sale" }), _jsx("p", { className: "font-display mt-1 text-[22px] font-bold leading-none tabular-nums text-ink-900", children: summary ? money(summary.expensesTotal, 'MXN') : '…' }), _jsx("p", { className: "mt-1 text-[11px] text-ink-500", children: "Gastos" })] }), _jsxs("div", { className: "rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.1em] text-amber-700", children: "Sale" }), _jsx("p", { className: "font-display mt-1 text-[22px] font-bold leading-none tabular-nums text-ink-900", children: summary ? money(summary.withdrawalsTotal, 'MXN') : '…' }), _jsx("p", { className: "mt-1 text-[11px] text-ink-500", children: "Retiros" })] })] }), _jsxs("div", { className: "rounded-xl border border-border-soft bg-ink-50/40 p-4 font-mono text-[12.5px]", children: [_jsx("p", { className: "mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-ink-400 font-sans", children: "Desglose por m\u00E9todo" }), _jsx(SummaryRow, { k: "Efectivo (tickets)", v: summary ? money(summary.cashRevenue, 'MXN') : '…' }), _jsx(SummaryRow, { k: "Dep\u00F3sito", v: summary ? money(summary.transferRevenue, 'MXN') : '…' }), summary?.prepaidPackagesTotal != null && summary.prepaidPackagesTotal > 0 && (_jsx(SummaryRow, { k: "Paquetes prepagados", v: money(summary.prepaidPackagesTotal, 'MXN') })), summary?.inventorySalesTotal != null && summary.inventorySalesTotal > 0 && (_jsx(SummaryRow, { k: "Miscel\u00E1nea (ventas)", v: money(summary.inventorySalesTotal, 'MXN') }))] }), _jsx("p", { className: "text-[11.5px] text-ink-400", children: "Efectivo esperado = efectivo de tickets + paquetes + miscel\u00E1nea \u2212 gastos \u2212 retiros." })] })] }), isShort && (_jsx(Banner, { tone: "bad", title: "Hay faltante.", text: "El sistema exige motivo antes de cerrar el turno." })), variance != null && variance > 0 && (_jsx(Banner, { tone: "good", title: "Hay sobrante.", text: "Puedes cerrar sin motivo obligatorio." }))] }), _jsx("aside", { children: _jsxs("div", { className: "sticky top-[72px] tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsx("span", { className: "flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold text-white shadow-sm bg-gradient-to-b from-amber-400 to-amber-600", children: "3" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Cerrar turno" })] }), _jsx("div", { className: "p-5", children: _jsxs("form", { className: "space-y-4", onSubmit: closeForm.handleSubmit((values) => closeMutation.mutate(values)), children: [_jsxs("div", { className: "space-y-2.5", children: [_jsxs("div", { className: "flex items-center justify-between", children: [_jsx("span", { className: "text-[11.5px] text-ink-500", children: "Estado" }), _jsxs("span", { className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${summary?.closed
                                                                    ? 'bg-emerald-100 text-emerald-700'
                                                                    : 'bg-amber-100 text-amber-700'}`, children: [_jsx("span", { className: `h-1.5 w-1.5 rounded-full ${summary?.closed ? 'bg-emerald-500' : 'bg-amber-500'}` }), summary?.closed ? 'Cerrado' : (summary?.shiftStatus ?? 'Pendiente')] })] }), _jsxs("div", { className: "flex items-center justify-between", children: [_jsx("span", { className: "text-[11.5px] text-ink-500", children: "Conteo guardado" }), _jsx("span", { className: `text-[12px] font-semibold ${cashCount || summary?.cashCount ? 'text-emerald-700' : 'text-ink-400'}`, children: cashCount || summary?.cashCount ? '✓ Sí' : '— Pendiente' })] }), _jsxs("div", { className: "flex items-center justify-between", children: [_jsx("span", { className: "text-[11.5px] text-ink-500", children: "Diferencia" }), _jsx("span", { className: `font-mono text-[12.5px] font-bold tabular-nums ${variance == null
                                                                    ? 'text-ink-400'
                                                                    : variance < 0
                                                                        ? 'text-rose-700'
                                                                        : variance > 0
                                                                            ? 'text-emerald-700'
                                                                            : 'text-ink-800'}`, children: variance == null ? '—' : (variance >= 0 ? '+' : '') + money(variance, 'MXN') })] })] }), isShort && (_jsx(TextField, { label: "Motivo de faltante", error: closeForm.formState.errors.closingReason?.message, children: _jsx("textarea", { rows: 3, placeholder: "Ej. Falt\u00F3 cambio en caja", ...closeForm.register('closingReason') }) })), closeMutation.error && _jsx(ErrorMessage, { message: closeMutation.error.message }), reopenMutation.error && _jsx(ErrorMessage, { message: reopenMutation.error.message }), _jsx(Button, { kind: "primary", size: "lg", type: "submit", block: true, disabled: closeMutation.isPending || summary?.closed || !(cashCount || summary?.cashCount), testId: "corte-close-shift", children: closeMutation.isPending ? 'Cerrando...' : summary?.closed ? '✓ Turno cerrado' : 'Cerrar turno' }), hasRole('DUENO') && summary?.closed && (_jsx(ReasonAction, { kind: "secondary", size: "lg", block: true, pending: reopenMutation.isPending, label: "Reabrir turno", pendingLabel: "Reabriendo...", title: "Reabrir turno cerrado", prompt: "Vas a reabrir un turno que ya estaba cerrado. La acci\u00F3n queda registrada en la bit\u00E1cora con tu nombre y la hora.", confirmLabel: "Reabrir turno", onConfirm: (reason) => reopenMutation.mutate(reason) }))] }) })] }) })] })] }));
}
// ─── Operación y personal (gerente + dueño risk monitoring) ─────────────────
// Formerly "Vigilancia". Route stays /vigilancia for bookmark stability; nav
// label, page title, and h2 use the new editorial copy.
// Sub-nav for the merged "Operación y auditoría" surface — both pages share these tabs.
function OperacionAuditoriaTabs() {
    const cls = ({ isActive }) => `px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${isActive
        ? 'border-b-2 border-emerald-500 text-ink-900'
        : 'border-b-2 border-transparent text-ink-500 hover:text-ink-700'}`;
    return (_jsxs("nav", { className: "flex items-center gap-1 border-b border-border-soft", children: [_jsx(NavLink, { to: "/vigilancia", end: true, className: cls, children: "Operaci\u00F3n" }), _jsx(NavLink, { to: "/auditoria", end: true, className: cls, children: "Auditor\u00EDa" })] }));
}
function VigilanciaScreen() {
    const [from, setFrom] = useState(() => {
        const d = new Date();
        d.setDate(d.getDate() - 7);
        return d.toISOString().slice(0, 10);
    });
    const [to, setTo] = useState(today);
    const [drillActor, setDrillActor] = useState(null);
    const patterns = useQuery({
        queryKey: ['oversight-patterns', from, to],
        queryFn: () => api(`/api/v1/oversight/patterns?from=${from}&to=${to}`),
    });
    const actorEvents = useQuery({
        queryKey: ['audit-events', from, to, drillActor],
        enabled: Boolean(drillActor),
        queryFn: () => api(`/api/v1/audit-events?from=${from}&to=${to}`),
    });
    const data = patterns.data;
    const animCortesias = useCountUp(data?.totalCortesias ?? 0);
    const animVoided = useCountUp(data?.totalVoided ?? 0);
    const animFastEdits = useCountUp(data?.totalFastEdits ?? 0);
    const animShortage = useCountUp(Math.abs(data?.totalShortageVariance ?? 0));
    // Severity heuristic: 4+ cortesias + 2+ voids or shortage > 100 ⇒ red
    const overall = data
        ? (Math.abs(data.totalShortageVariance) > 200 || data.totalCortesias > 8 || data.totalVoided > 5 || data.totalFastEdits > 5)
            ? 'red'
            : (data.totalCortesias > 3 || data.totalVoided > 2 || data.totalShortageVariance < 0 || data.totalFastEdits > 1)
                ? 'amber'
                : 'green'
        : 'green';
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(OperacionAuditoriaTabs, {}), _jsx(PageHeaderV2, { eyebrow: `SOLO DUEÑO · ${from} → ${to}`, eyebrowDot: true, title: "Vigilancia", subtitle: "Patrones que ayudan a detectar irregularidades: cortes\u00EDas, cancelaciones, ediciones r\u00E1pidas, faltantes de caja y acciones fuera de horario.", actions: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }, children: [_jsxs("div", { className: overall === 'red' ? 'bg-rose-100 text-rose-700' : overall === 'amber' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700', style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 999, fontSize: 12, fontWeight: 700 }, children: [_jsxs("span", { className: "relative flex h-2 w-2", children: [_jsx("span", { className: `absolute inline-flex h-full w-full ${overall !== 'green' ? 'animate-ping' : ''} rounded-full opacity-75 ${overall === 'red' ? 'bg-rose-400' : overall === 'amber' ? 'bg-amber-400' : 'bg-emerald-400'}` }), _jsx("span", { className: `relative inline-flex h-2 w-2 rounded-full ${overall === 'red' ? 'bg-rose-500' : overall === 'amber' ? 'bg-amber-500' : 'bg-emerald-500'}` })] }), overall === 'red' ? 'Revisar urgente' : overall === 'amber' ? 'Atención' : 'Normal'] }), _jsx("input", { type: "date", value: from, onChange: (e) => setFrom(e.target.value), className: "tl-input", style: { width: 140 } }), _jsx("input", { type: "date", value: to, onChange: (e) => setTo(e.target.value), className: "tl-input", style: { width: 140 } })] }) }), patterns.error && _jsx(ErrorMessage, { message: patterns.error.message }), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }, children: [_jsx(KpiV2, { label: "Cortes\u00EDas", value: String(Math.round(animCortesias)), tone: (data?.totalCortesias ?? 0) > 3 ? 'warn' : undefined, sub: (data?.byActor.filter((a) => a.ticketsCourtesy > 0).length ?? 0) > 0
                            ? `Top: ${[...(data?.byActor ?? [])].sort((a, b) => b.ticketsCourtesy - a.ticketsCourtesy)[0]?.actor} (${[...(data?.byActor ?? [])].sort((a, b) => b.ticketsCourtesy - a.ticketsCourtesy)[0]?.ticketsCourtesy})`
                            : 'sin cortesías' }), _jsx(KpiV2, { label: "Cancelados", value: String(Math.round(animVoided)), tone: (data?.totalVoided ?? 0) > 2 ? 'bad' : undefined, sub: (data?.byActor.filter((a) => a.ticketsVoided > 0).length ?? 0) > 0
                            ? `Top: ${[...(data?.byActor ?? [])].sort((a, b) => b.ticketsVoided - a.ticketsVoided)[0]?.actor} (${[...(data?.byActor ?? [])].sort((a, b) => b.ticketsVoided - a.ticketsVoided)[0]?.ticketsVoided})`
                            : 'sin cancelaciones' }), _jsx(KpiV2, { label: "Edits < 1h", value: String(Math.round(animFastEdits)), tone: (data?.totalFastEdits ?? 0) > 1 ? 'info' : undefined, sub: "Ediciones poco despu\u00E9s de crear" }), _jsx(KpiV2, { label: "Faltantes", value: money(animShortage, 'MXN'), tone: (data?.totalShortageVariance ?? 0) < 0 ? 'bad' : undefined, sub: `${data?.shortages.length ?? 0} corte${data?.shortages.length === 1 ? '' : 's'} con faltante` })] }), _jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "h-[18px] w-[3px] rounded-full bg-gradient-to-b from-violet-500 to-violet-700" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Actividad por usuario" })] }), _jsxs("span", { className: "text-[11px] text-ink-400", children: [data?.byActor.length ?? 0, " usuarios activos"] })] }), _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Riesgo" }), _jsx("th", { children: "Usuario" }), _jsx("th", { className: "r", children: "Tickets" }), _jsx("th", { className: "r", children: "Editados" }), _jsx("th", { className: "r", children: "Cancelados" }), _jsx("th", { className: "r", children: "Cortes\u00EDas" }), _jsx("th", { className: "r", children: "Descuentos" }), _jsx("th", { className: "r", children: "Gastos" }), _jsx("th", { className: "r", children: "Retiros" }), _jsx("th", { className: "r", children: "Pr\u00E9stamos" }), _jsx("th", { className: "r", children: "Cortes" }), _jsx("th", { className: "r", children: "Ajustes n\u00F3mina" })] }) }), _jsxs("tbody", { children: [(data?.byActor ?? []).map((a) => {
                                            const flag = (n, threshold) => n >= threshold ? 'font-bold text-rose-700' : '';
                                            const levelStyle = a.suspicionLevel === 'HIGH'
                                                ? 'bg-rose-100 text-rose-700'
                                                : a.suspicionLevel === 'MEDIUM'
                                                    ? 'bg-amber-100 text-amber-700'
                                                    : a.suspicionLevel === 'LOW'
                                                        ? 'bg-violet-100 text-violet-700'
                                                        : 'bg-emerald-100 text-emerald-700';
                                            const levelLabel = a.suspicionLevel === 'HIGH' ? 'Alto'
                                                : a.suspicionLevel === 'MEDIUM' ? 'Medio'
                                                    : a.suspicionLevel === 'LOW' ? 'Bajo'
                                                        : 'Limpio';
                                            return (_jsxs("tr", { onClick: () => setDrillActor(a.actor), className: "cursor-pointer", children: [_jsx("td", { children: _jsxs("span", { className: `inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${levelStyle}`, children: [_jsx("span", { className: `h-1.5 w-1.5 rounded-full ${a.suspicionLevel === 'HIGH' ? 'bg-rose-500'
                                                                        : a.suspicionLevel === 'MEDIUM' ? 'bg-amber-500'
                                                                            : a.suspicionLevel === 'LOW' ? 'bg-violet-500'
                                                                                : 'bg-emerald-500'}` }), levelLabel, " \u00B7 ", a.suspicionScore] }) }), _jsxs("td", { className: "font-semibold text-violet-700 hover:text-violet-900", children: [a.actor, " \u2192"] }), _jsx("td", { className: "r tabular-nums", children: a.ticketsCreated }), _jsx("td", { className: `r tabular-nums ${flag(a.ticketsEdited, 3)}`, children: a.ticketsEdited }), _jsx("td", { className: `r tabular-nums ${flag(a.ticketsVoided, 3)}`, children: a.ticketsVoided }), _jsx("td", { className: `r tabular-nums ${flag(a.ticketsCourtesy, 4)}`, children: a.ticketsCourtesy }), _jsx("td", { className: "r tabular-nums", children: a.ticketsDiscount }), _jsx("td", { className: "r tabular-nums", children: a.expensesCreated }), _jsx("td", { className: `r tabular-nums ${flag(a.withdrawalsCreated, 3)}`, children: a.withdrawalsCreated }), _jsx("td", { className: "r tabular-nums", children: a.advancesCreated }), _jsx("td", { className: "r tabular-nums", children: a.shiftsClosed }), _jsx("td", { className: `r tabular-nums ${flag(a.payrollAdjustments, 1)}`, children: a.payrollAdjustments })] }, a.actor));
                                        }), (data?.byActor.length ?? 0) === 0 && !patterns.isLoading && (_jsx("tr", { children: _jsx("td", { colSpan: 12, className: "px-4 py-8 text-center text-ink-400", children: "Sin actividad en este rango." }) }))] })] }) })] }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-2", children: [_jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "h-[18px] w-[3px] rounded-full bg-gradient-to-b from-rose-400 to-rose-600" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Cortes con faltante" })] }), _jsx("span", { className: "inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-700", children: data?.shortages.length ?? 0 })] }), _jsxs("div", { className: "p-4 space-y-2 max-h-[420px] overflow-y-auto", children: [(data?.shortages ?? []).map((s) => (_jsxs("div", { className: "rounded-xl border border-rose-100 bg-rose-50/40 p-3", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { children: [_jsxs("p", { className: "text-[12.5px] font-semibold text-ink-900", children: [_jsx("span", { className: "font-mono tabular-nums", children: s.businessDate }), _jsx("span", { className: "mx-1.5 text-ink-300", children: "\u00B7" }), s.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino'] }), _jsxs("p", { className: "mt-0.5 text-[11px] text-ink-500", children: ["Esperado ", _jsx("span", { className: "font-mono", children: money(s.expectedCash, 'MXN') }), " \u00B7 Contado ", _jsx("span", { className: "font-mono", children: money(s.totalCounted, 'MXN') })] })] }), _jsx("span", { className: "font-mono text-[14px] font-bold tabular-nums text-rose-700", children: money(s.variance, 'MXN') })] }), s.closingReason && (_jsxs("p", { className: "mt-2 rounded-md bg-white px-2.5 py-1.5 text-[11.5px] italic text-ink-600 ring-1 ring-rose-100", children: ["\"", s.closingReason, "\""] }))] }, s.shiftCloseId))), (data?.shortages.length ?? 0) === 0 && !patterns.isLoading && (_jsxs("p", { className: "text-[12.5px] text-emerald-700 flex items-center gap-2", children: [_jsx("span", { className: "flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100", children: "\u2713" }), "Todos los cortes cuadraron en este rango."] }))] })] }), _jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "h-[18px] w-[3px] rounded-full bg-gradient-to-b from-amber-400 to-amber-600" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Fuera de horario" })] }), _jsx("span", { className: "inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-bold text-amber-700", children: data?.offHoursActions.length ?? 0 })] }), _jsxs("div", { className: "p-4 space-y-2 max-h-[420px] overflow-y-auto", children: [(data?.offHoursActions ?? []).slice(0, 20).map((e) => (_jsxs("div", { className: "rounded-xl border border-border-soft bg-white p-3", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsx(AuditActionPill, { action: e.action }), _jsx("span", { className: "font-mono text-[11px] text-ink-500 tabular-nums", children: new Date(e.occurredAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short', hour12: false }) })] }), _jsxs("p", { className: "mt-1.5 text-[12.5px] text-ink-700", children: [_jsx("span", { className: "font-semibold", children: e.actorUsername || 'sistema' }), e.entityId && _jsxs("span", { className: "ml-1 text-ink-400", children: ["#", e.entityId] }), e.reason && _jsxs("span", { className: "ml-2 italic text-ink-500", children: ["\u2014 ", e.reason] })] })] }, e.id))), (data?.offHoursActions.length ?? 0) === 0 && !patterns.isLoading && (_jsxs("p", { className: "text-[12.5px] text-emerald-700 flex items-center gap-2", children: [_jsx("span", { className: "flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100", children: "\u2713" }), "Sin acciones fuera de horario."] }))] })] })] }), (data?.fastEdits.length ?? 0) > 0 && (_jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border-soft bg-ink-50/60 px-5 py-3.5", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "h-[18px] w-[3px] rounded-full bg-gradient-to-b from-violet-400 to-violet-600" }), _jsx("h3", { className: "text-[13.5px] font-semibold tracking-[-0.01em] text-ink-900", children: "Tickets editados < 1h despu\u00E9s de crear" })] }), _jsx("span", { className: "inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-bold text-violet-700", children: data?.fastEdits.length })] }), _jsx("div", { className: "p-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3", children: (data?.fastEdits ?? []).map((e) => (_jsxs("div", { className: "rounded-xl border border-violet-100 bg-violet-50/40 p-3", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsxs("span", { className: "text-[12px] font-bold text-violet-700", children: ["#", e.entityId, " \u00B7 ", e.details ?? ''] }), _jsx("span", { className: "font-mono text-[11px] text-ink-500 tabular-nums", children: new Date(e.occurredAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false }) })] }), _jsxs("p", { className: "mt-1 text-[11.5px] text-ink-600", children: ["por ", _jsx("span", { className: "font-semibold", children: e.actorUsername })] })] }, e.id))) })] })), drillActor && (_jsx(Modal, { title: `Actividad de ${drillActor}`, onClose: () => setDrillActor(null), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("p", { className: "text-[12.5px] text-ink-500", children: ["\u00DAltimas acciones de ", _jsx("span", { className: "font-semibold text-ink-800", children: drillActor }), " entre", ' ', _jsx("span", { className: "font-mono tabular-nums", children: from }), " y", ' ', _jsx("span", { className: "font-mono tabular-nums", children: to }), "."] }), actorEvents.isLoading && _jsx("p", { className: "text-[12.5px] text-ink-400", children: "Cargando\u2026" }), actorEvents.error && _jsx(ErrorMessage, { message: actorEvents.error.message }), actorEvents.data && (() => {
                            const filtered = actorEvents.data
                                .filter((e) => (e.actorUsername || 'system') === drillActor)
                                .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
                            if (filtered.length === 0) {
                                return _jsx("p", { className: "text-[12.5px] text-ink-400", children: "Sin eventos en este rango." });
                            }
                            // Group by action for the top stats
                            const counts = {};
                            filtered.forEach((e) => { counts[e.action] = (counts[e.action] ?? 0) + 1; });
                            const topActions = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6);
                            return (_jsxs(_Fragment, { children: [_jsx("div", { className: "flex flex-wrap gap-1.5", children: topActions.map(([action, n]) => (_jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-2.5 py-1 text-[11.5px] font-semibold text-ink-700", children: [_jsx(AuditActionPill, { action: action }), _jsx("span", { className: "font-mono tabular-nums", children: n })] }, action))) }), _jsx("div", { className: "max-h-[480px] overflow-y-auto rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { className: "w-32", children: "Hora" }), _jsx("th", { children: "Acci\u00F3n" }), _jsx("th", { children: "Entidad" }), _jsx("th", { children: "Detalle" })] }) }), _jsx("tbody", { children: filtered.slice(0, 200).map((e) => (_jsxs("tr", { children: [_jsx("td", { className: "font-mono text-[11.5px] text-ink-500 tabular-nums", children: new Date(e.occurredAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short', hour12: false }) }), _jsx("td", { children: _jsx(AuditActionPill, { action: e.action }) }), _jsxs("td", { className: "text-[12px] text-ink-600", children: [e.entityType, e.entityId != null && _jsxs("span", { className: "ml-1 text-ink-400", children: ["#", e.entityId] })] }), _jsxs("td", { className: "text-[12px] text-ink-700", children: [e.reason ? _jsx("span", { className: "italic", children: e.reason }) : null, e.reason && e.details ? _jsx("span", { className: "mx-1 text-ink-300", children: "\u00B7" }) : null, e.details ? _jsx("span", { className: "font-mono text-[11px] text-ink-500", children: e.details }) : null, !e.reason && !e.details ? _jsx("span", { className: "text-ink-300", children: "\u2014" }) : null] })] }, e.id))) })] }) }), filtered.length > 200 && (_jsxs("p", { className: "text-[11.5px] text-ink-400 text-center", children: ["Mostrando 200 de ", filtered.length, " eventos."] }))] }));
                        })()] }) })), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }, children: [_jsx(CardV2, { tone: "emerald", title: "Cortes con faltante", actions: _jsx(Pill, { tone: (data?.shortages.length ?? 0) > 0 ? 'bad' : 'gray', children: data?.shortages.length ?? 0 }), children: (data?.shortages.length ?? 0) === 0 ? (_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ink-700)', fontSize: 13.5 }, children: [_jsx("div", { style: { width: 28, height: 28, borderRadius: 999, background: 'var(--good-100)', color: 'var(--good-700)', display: 'grid', placeItems: 'center' }, children: _jsx(ICheck, { size: 14 }) }), "Todos los cortes cuadraron en este rango."] })) : (_jsx("div", { style: { display: 'flex', flexDirection: 'column', gap: 6 }, children: (data?.shortages ?? []).slice(0, 6).map((s, i) => (_jsxs("div", { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--bad-50)', borderRadius: 8, fontSize: 12.5 }, children: [_jsxs("span", { children: [s.businessDate, " \u00B7 ", s.shiftType === 'MATUTINO' ? 'Matutino' : 'Vespertino'] }), _jsx("b", { className: "tl2-mono-display", style: { color: 'var(--bad-700)' }, children: money(s.variance, 'MXN') })] }, i))) })) }), _jsx(CardV2, { tone: "amber", title: "Fuera de horario", actions: _jsx(Pill, { tone: (data?.totalOffHoursActions ?? 0) > 0 ? 'warn' : 'gray', children: data?.totalOffHoursActions ?? 0 }), children: (data?.totalOffHoursActions ?? 0) === 0 ? (_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, color: 'var(--ink-700)', fontSize: 13.5 }, children: [_jsx("div", { style: { width: 28, height: 28, borderRadius: 999, background: 'var(--good-100)', color: 'var(--good-700)', display: 'grid', placeItems: 'center' }, children: _jsx(ICheck, { size: 14 }) }), "Sin acciones fuera de horario."] })) : (_jsxs("div", { style: { fontSize: 12.5, color: 'var(--ink-700)' }, children: [_jsx("b", { className: "tl2-mono-display", children: data?.totalOffHoursActions }), " acciones registradas fuera de las horas operativas."] })) })] })] }));
}
function AuditActionPill({ action }) {
    const cfg = {
        // Backend-emitted actions (canonical)
        TICKET_CREATED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Ticket' },
        TICKET_EDITED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Ticket edit' },
        TICKET_VOIDED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Cancelado' },
        TICKET_COURTESY: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Cortesía' },
        TICKET_DISCOUNT: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Descuento' },
        TICKET_PRICE_OVERRIDE: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Precio manual' },
        TICKET_HIGH_DISCOUNT: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Descuento alto' },
        EMPLOYEE_ADVANCE_FLAGGED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Anticipo frecuente' },
        SHIFT_CLOSED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Turno cerrado' },
        SHIFT_REOPENED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Turno reabierto' },
        EXPENSE_CREATED: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Gasto' },
        WITHDRAWAL_CREATED: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Retiro' },
        ADVANCE_CREATED: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Préstamo' },
        DEBT_PAYMENT_CREATED: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Pago deuda' },
        CASH_COUNT_CREATED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Conteo caja' },
        EMPLOYEE_CREATED_SALARIED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Empleado salario' },
        EMPLOYEE_COMP_CHANGED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Cambio sueldo' },
        PAYROLL_PERIOD_CREATED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Nómina período' },
        PAYROLL_COMPUTED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Nómina calc.' },
        PAYROLL_LOCKED: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Nómina bloqueada' },
        PAYROLL_UNLOCKED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Nómina desbloqueada' },
        PAYROLL_ADJUSTMENT_CREATED: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Ajuste nómina' },
        PAYROLL_ADJUSTMENT_LARGE: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Ajuste grande' },
        PAYROLL_ADJUSTMENT_DELETED: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Ajuste eliminado' },
        PAYROLL_EXPORTED: { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Nómina export' },
        // Legacy keys kept for backward compat
        TICKET_VOID: { bg: 'bg-rose-50', text: 'text-rose-700', label: 'Cancelado' },
        TICKET_CREATE: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Ticket' },
        TICKET_UPDATE: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Ticket edit' },
        SHIFT_OPEN: { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Turno abierto' },
        SHIFT_CLOSE: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Turno cerrado' },
        DAY_OPEN: { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Día abierto' },
        DAY_CLOSE: { bg: 'bg-slate-100', text: 'text-slate-600', label: 'Día cerrado' },
        EXPENSE_CREATE: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Gasto' },
        WITHDRAWAL_CREATE: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Retiro' },
        ADVANCE_CREATE: { bg: 'bg-amber-50', text: 'text-amber-700', label: 'Préstamo' },
        CASH_COUNT_SAVE: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Corte caja' },
        INVENTORY_IN: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Entrada inv.' },
        INVENTORY_OUT: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Salida inv.' },
        INVENTORY_ADJ: { bg: 'bg-emerald-50', text: 'text-emerald-700', label: 'Ajuste inv.' },
        PAYROLL_PERIOD: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Nómina' },
        PAYROLL_ADJUSTMENT: { bg: 'bg-violet-50', text: 'text-violet-700', label: 'Ajuste nómina' },
    };
    const style = cfg[action] ?? { bg: 'bg-ink-100', text: 'text-ink-600', label: action.replace(/_/g, ' ') };
    return (_jsx("span", { className: `inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.bg} ${style.text}`, children: style.label }));
}
function AuditScreen() {
    const [from, setFrom] = useState(today);
    const [to, setTo] = useState(today);
    const [entityType, setEntityType] = useState('');
    const [entityId, setEntityId] = useState('');
    const [auditView, setAuditView] = useState('timeline');
    const query = new URLSearchParams();
    if (from)
        query.set('from', from);
    if (to)
        query.set('to', to);
    if (entityType)
        query.set('entityType', entityType);
    if (entityId)
        query.set('entityId', entityId);
    const events = useQuery({
        queryKey: ['audit-events', from, to, entityType, entityId],
        queryFn: () => api(`/api/v1/audit-events?${query.toString()}`),
    });
    const queryClient = useQueryClient();
    const flagged = useQuery({
        queryKey: ['audit-events', 'flagged'],
        queryFn: () => api('/api/v1/audit-events/flagged'),
    });
    const review = useMutation({
        mutationFn: (id) => api(`/api/v1/audit-events/${id}/review`, { method: 'POST' }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['audit-events'] });
        },
    });
    const pendingFlagged = flagged.data ?? [];
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(OperacionAuditoriaTabs, {}), _jsx(PageHeaderV2, { eyebrow: "REGISTRO DE CAMBIOS", eyebrowDot: true, title: "Auditor\u00EDa", subtitle: "Cambios importantes de caja, tickets, gastos, n\u00F3mina y correcciones.", actions: _jsx(UnderlineTabs, { value: auditView, onChange: setAuditView, items: [
                        { id: 'timeline', label: 'Cronología' },
                        { id: 'table', label: 'Tabla' },
                    ] }) }), pendingFlagged.length > 0 && (_jsx(CardV2, { tone: "amber", title: `Cambios irregulares por revisar (${pendingFlagged.length})`, subtitle: "Cambios grandes de n\u00F3mina o de pago del personal. Revisa cada uno y m\u00E1rcalo como revisado.", children: _jsx("div", { className: "space-y-2", children: pendingFlagged.map((event) => (_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "text-sm font-semibold text-amber-900", children: event.reason || event.action }), event.details && _jsx("p", { className: "text-xs text-amber-700", children: event.details }), _jsxs("p", { className: "mt-0.5 text-[11px] text-amber-600", children: [event.actorUsername, " \u00B7 ", formatDateTime(event.occurredAt)] })] }), _jsx(Button, { kind: "primary", size: "sm", onClick: () => review.mutate(event.id), disabled: review.isPending, children: "Marcar revisado" })] }, event.id))) }) })), auditView === 'table' && (_jsx(Panel, { title: "Filtros", children: _jsxs("div", { className: "grid gap-3 md:grid-cols-[180px_180px_220px_160px]", children: [_jsx(TextField, { label: "Desde", children: _jsx("input", { type: "date", value: from, onChange: (event) => setFrom(event.target.value) }) }), _jsx(TextField, { label: "Hasta", children: _jsx("input", { type: "date", value: to, onChange: (event) => setTo(event.target.value) }) }), _jsx(SelectField, { label: "Entidad", children: _jsxs("select", { value: entityType, onChange: (event) => setEntityType(event.target.value), children: [_jsx("option", { value: "", children: "Todas" }), _jsx("option", { value: "TICKET", children: "Ticket" }), _jsx("option", { value: "EXPENSE", children: "Gasto" }), _jsx("option", { value: "WITHDRAWAL", children: "Retiro" }), _jsx("option", { value: "ADVANCE", children: "Vale" }), _jsx("option", { value: "SHIFT", children: "Turno" }), _jsx("option", { value: "PAYROLL_PERIOD", children: "Nomina" }), _jsx("option", { value: "PAYROLL_ADJUSTMENT", children: "Ajuste nomina" }), _jsx("option", { value: "CASH_COUNT", children: "Conteo caja" })] }) }), _jsx(TextField, { label: "ID entidad", children: _jsx("input", { type: "number", inputMode: "decimal", min: 1, value: entityId, onChange: (event) => setEntityId(event.target.value) }) })] }) })), auditView === 'timeline' && (_jsxs(Panel, { title: `Cronología · ${from === to ? from : `${from} → ${to}`}`, children: [_jsxs("p", { className: "text-[12.5px] text-ink-500 mb-3", children: ["Eventos agrupados por d\u00EDa. Cambia a ", _jsx("button", { type: "button", onClick: () => setAuditView('table'), className: "font-semibold text-violet-700 hover:text-violet-800", children: "Tabla" }), " para filtros y exportaci\u00F3n."] }), events.error && _jsx(ErrorMessage, { message: events.error.message }), _jsx("div", { className: "space-y-3", children: (() => {
                            const byDay = new Map();
                            for (const ev of events.data ?? []) {
                                const day = (ev.occurredAt ?? '').slice(0, 10);
                                const arr = byDay.get(day) ?? [];
                                arr.push(ev);
                                byDay.set(day, arr);
                            }
                            const days = Array.from(byDay.entries()).sort((a, b) => b[0].localeCompare(a[0]));
                            if (days.length === 0 && !events.isLoading) {
                                return _jsx("p", { className: "text-[12.5px] text-ink-400 italic", children: "Sin eventos en este rango." });
                            }
                            return days.map(([day, evs]) => (_jsxs("div", { className: "rounded-xl border border-border-soft bg-white p-3", children: [_jsxs("div", { className: "mb-2 inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.10em] text-ink-500", children: [_jsx("span", { className: "inline-block h-1.5 w-1.5 rounded-full bg-ink-900" }), day, " \u00B7 ", evs.length, " evento", evs.length === 1 ? '' : 's'] }), _jsx("div", { className: "space-y-1.5", children: evs.map((ev) => (_jsxs("div", { className: "flex items-center gap-3 rounded-lg border border-border-soft bg-white px-2.5 py-1.5 text-[12.5px]", children: [_jsx("span", { className: "font-mono text-[10.5px] text-ink-500 w-12", children: (ev.occurredAt ?? '').slice(11, 16) }), _jsx(AuditActionPill, { action: ev.action }), _jsx("span", { className: "text-ink-700 min-w-0 flex-1 truncate", children: ev.reason || ev.entityType }), _jsx("span", { className: "text-[11px] text-ink-500", children: ev.actorUsername })] }, ev.id))) })] }, day)));
                        })() })] })), auditView === 'table' && (_jsxs(Panel, { title: "Eventos recientes", children: [events.error && _jsx(ErrorMessage, { message: events.error.message }), _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { className: "", children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "Usuario" }), _jsx("th", { children: "Accion" }), _jsx("th", { children: "Entidad" }), _jsx("th", { children: "Motivo" }), _jsx("th", { children: "Detalle" })] }) }), _jsxs("tbody", { className: "", children: [(events.data ?? []).map((event) => (_jsxs("tr", { className: event.severity === 'FLAGGED' ? 'bg-amber-50' : '', children: [_jsx("td", { className: "whitespace-nowrap text-ink-500", children: formatDateTime(event.occurredAt) }), _jsx("td", { children: _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(Avatars, { names: [event.actorUsername] }), _jsx("span", { className: "text-sm", children: event.actorUsername })] }) }), _jsx("td", { children: _jsx(AuditActionPill, { action: event.action }) }), _jsxs("td", { className: "text-ink-500", children: [event.entityType, event.entityId ? ` #${event.entityId}` : ''] }), _jsx("td", { children: event.reason || '-' }), _jsx("td", { className: "text-ink-500", children: event.details || '-' })] }, event.id))), !events.isLoading && (events.data ?? []).length === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 6, children: _jsx(EmptyState, { icon: _jsx(IAudit, { size: 20 }), title: "Sin eventos para estos filtros", description: "Cambia el rango o la entidad para ver mas registros.", tone: "info" }) }) }))] })] }) })] }))] }));
}
const RP_METRICS_V3 = {
    ingresos: { label: 'Ingresos', color: 'var(--primary-500)', hi: 'var(--primary-700)', money: true, get: (d) => Number(d.ticketRevenue) || 0 },
    result: { label: 'Resultado', color: '#34d399', hi: 'var(--good-700)', money: true, get: (d) => Number(d.result) || 0 },
    cars: { label: 'Carros', color: '#22d3ee', hi: '#0e7490', money: false, get: (d) => Number(d.carsWashed) || 0 },
};
function RpChart({ days, metric, setMetric }) {
    const M = RP_METRICS_V3[metric];
    const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
    const max = Math.max(...sorted.map(M.get), 1);
    const [hover, setHover] = useState(null);
    const totalForMetric = sorted.reduce((s, d) => s + M.get(d), 0);
    const totalCars = sorted.reduce((s, d) => s + (Number(d.carsWashed) || 0), 0);
    const totalIngresos = sorted.reduce((s, d) => s + (Number(d.ticketRevenue) || 0), 0);
    const headline = M.money ? money(totalForMetric, 'MXN') : totalForMetric.toLocaleString('es-MX');
    if (sorted.length === 0) {
        return (_jsx("div", { style: { borderRadius: 18, border: '1px solid var(--border-soft)', background: '#fff', boxShadow: 'var(--shadow-sm)', padding: '20px 22px' }, children: _jsxs("div", { style: { fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--ink-400)' }, children: [M.label, " \u00B7 sin datos en el rango"] }) }));
    }
    return (_jsxs("div", { style: { borderRadius: 18, border: '1px solid var(--border-soft)', background: '#fff', boxShadow: 'var(--shadow-sm)', padding: '20px 22px' }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }, children: [_jsxs("div", { children: [_jsxs("div", { style: { fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--ink-400)' }, children: [M.label, " \u00B7 ", sorted.length, " d\u00EDa", sorted.length === 1 ? '' : 's'] }), _jsxs("div", { style: { marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }, children: [_jsx("span", { style: { fontFamily: 'var(--font-display)', fontSize: 36, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--ink-900)' }, children: headline }), _jsxs("span", { className: "tl2-mono-display", style: { fontSize: 13, fontWeight: 700, color: 'var(--ink-500)' }, children: [totalCars.toLocaleString('es-MX'), " carros \u00B7 ", money(totalIngresos, 'MXN')] })] })] }), _jsx("div", { style: { display: 'inline-flex', padding: 3, gap: 2, background: 'var(--ink-100)', borderRadius: 10 }, children: Object.entries(RP_METRICS_V3).map(([k, m]) => (_jsxs("button", { type: "button", onClick: () => setMetric(k), className: "tl2-press", style: {
                                padding: '6px 14px', borderRadius: 8, border: 0, cursor: 'pointer',
                                fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
                                background: metric === k ? '#fff' : 'transparent',
                                color: metric === k ? 'var(--ink-900)' : 'var(--ink-500)',
                                boxShadow: metric === k ? 'var(--shadow-xs)' : 'none',
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                            }, children: [_jsx("span", { style: { width: 8, height: 8, borderRadius: 999, background: m.color } }), m.label] }, k))) })] }), _jsxs("div", { style: { position: 'relative', marginTop: 18, height: 200, display: 'flex', alignItems: 'flex-end', gap: sorted.length > 20 ? 4 : 8 }, children: [[0.25, 0.5, 0.75, 1].map((g) => (_jsx("div", { style: { position: 'absolute', left: 0, right: 0, bottom: `${g * 100}%`, borderTop: '1px dashed var(--ink-100)' } }, g))), sorted.map((d, i) => {
                        const isHover = hover === i;
                        return (_jsxs("div", { onMouseEnter: () => setHover(i), onMouseLeave: () => setHover(null), style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', height: '100%', justifyContent: 'flex-end' }, children: [isHover && (_jsxs("div", { style: { position: 'absolute', bottom: '102%', left: '50%', transform: 'translateX(-50%)', background: 'var(--ink-900)', color: '#fff', borderRadius: 8, padding: '7px 10px', fontSize: 11, whiteSpace: 'nowrap', zIndex: 5, boxShadow: '0 8px 20px -6px rgba(15,23,42,0.4)' }, children: [_jsx("div", { style: { fontWeight: 700 }, children: d.date }), _jsxs("div", { style: { color: '#c4b5fd' }, children: [money(Number(d.ticketRevenue) || 0, 'MXN'), " ingresos"] }), _jsxs("div", { style: { color: '#86efac' }, children: [money(Number(d.result) || 0, 'MXN'), " resultado"] }), _jsxs("div", { style: { color: '#67e8f9' }, children: [d.carsWashed, " carros"] })] })), _jsx("div", { style: {
                                        width: '70%', maxWidth: 22,
                                        height: `${(M.get(d) / max) * 100}%`,
                                        background: isHover ? M.hi : M.color,
                                        borderRadius: '4px 4px 0 0',
                                        transition: 'background .15s, height .25s ease',
                                    } })] }, d.date));
                    })] }), _jsx("div", { style: { display: 'flex', gap: sorted.length > 20 ? 4 : 8, marginTop: 6 }, children: sorted.map((d, i) => {
                    const dayNum = parseInt(d.date.slice(8), 10);
                    return (_jsx("div", { style: { flex: 1, textAlign: 'center', fontSize: 9.5, fontWeight: 700, color: 'var(--ink-300)', fontVariantNumeric: 'tabular-nums' }, children: (sorted.length <= 14 || dayNum % 2 === 1) ? String(dayNum).padStart(2, '0') : '' }, d.date + i));
                }) })] }));
}
// Kit v3 RpKpi — KPI tile with optional "featured" dark variant for Resultado.
function RpKpi({ label, value, tone, featured }) {
    const slug = testidSlug(label);
    if (featured) {
        return (_jsxs("div", { "data-testid": `metric-${slug}`, style: {
                borderRadius: 14, padding: '14px 16px',
                background: 'radial-gradient(120% 130% at 100% 0%, rgba(34,197,94,0.22), transparent 55%), linear-gradient(135deg, #0f0820, #1a0f2e 55%, #16281f)',
                color: '#fff',
                boxShadow: '0 14px 30px -16px rgba(15,23,42,0.6)',
            }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.10em', color: 'rgba(255,255,255,0.6)' }, children: [_jsx("span", { style: { width: 6, height: 6, borderRadius: 999, background: '#86efac' } }), label] }), _jsx("div", { "data-testid": `metric-${slug}-value`, className: "tl2-mono-display", style: { marginTop: 8, fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: '#fff' }, children: value })] }));
    }
    const dotColor = {
        good: 'var(--good-500)', bad: 'var(--bad-500)', purple: 'var(--primary-500)', gray: 'var(--ink-300)',
    };
    const bgMap = {
        good: 'linear-gradient(180deg, var(--good-50), #fff 70%)',
        bad: 'linear-gradient(180deg, var(--bad-50), #fff 70%)',
    };
    return (_jsxs("div", { "data-testid": `metric-${slug}`, style: {
            borderRadius: 14, padding: '14px 16px',
            background: (tone && bgMap[tone]) || '#fff',
            border: '1px solid var(--border-soft)',
            boxShadow: 'var(--shadow-xs)',
        }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.10em', color: 'var(--ink-500)' }, children: [_jsx("span", { style: { width: 6, height: 6, borderRadius: 999, background: tone ? dotColor[tone] : 'var(--ink-300)' } }), label] }), _jsx("div", { "data-testid": `metric-${slug}-value`, className: "tl2-mono-display", style: { marginTop: 8, fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--ink-900)' }, children: value })] }));
}
// Kit v3 RpStat — bigger stat block used inside Varianza + Histórico.
function RpStat({ label, value, tone }) {
    const accent = { good: 'var(--good-500)', purple: 'var(--primary-500)', gray: 'var(--ink-300)' };
    const bg = {
        good: 'linear-gradient(180deg, var(--good-50), #fff 75%)',
        purple: 'linear-gradient(180deg, var(--primary-50), #fff 75%)',
    };
    return (_jsxs("div", { style: { borderRadius: 14, padding: '16px 18px', background: (tone && bg[tone]) || '#fff', border: '1px solid var(--border-soft)' }, children: [_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.10em', color: 'var(--ink-500)' }, children: [_jsx("span", { style: { width: 7, height: 7, borderRadius: 999, background: tone ? accent[tone] : 'var(--ink-300)' } }), label] }), _jsx("div", { className: "tl2-mono-display", style: { marginTop: 8, fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, letterSpacing: '-0.025em', color: 'var(--ink-900)' }, children: value })] }));
}
function ReportsScreen() {
    // Kit v3 period presets — 7/14/29 days or "custom" to keep manual date controls.
    const [period, setPeriod] = useState('29');
    const periodDays = period === '7' ? 7 : period === '14' ? 14 : 29;
    const periodFromDefault = (() => {
        const d = new Date(today + 'T00:00:00');
        d.setDate(d.getDate() - (periodDays - 1));
        return d.toISOString().slice(0, 10);
    })();
    const [from, setFrom] = useState(periodFromDefault);
    const [to, setTo] = useState(today);
    const [metric, setMetric] = useState('ingresos');
    // Apply preset → recompute from/to. Manual edits flip period to 'custom'.
    const applyPreset = (p) => {
        setPeriod(p);
        const n = p === '7' ? 7 : p === '14' ? 14 : 29;
        const d = new Date(today + 'T00:00:00');
        d.setDate(d.getDate() - (n - 1));
        setFrom(d.toISOString().slice(0, 10));
        setTo(today);
    };
    const [exportType, setExportType] = useState('full');
    const [histFrom, setHistFrom] = useState('2025-01-01');
    const [histTo, setHistTo] = useState(today);
    const [downloadError, setDownloadError] = useState(null);
    const [exportToast, setExportToast] = useState(false);
    // Monthly, variance, washer performance and the Excel export are owner-only on the server.
    const { hasRole } = useAuth();
    const isOwner = hasRole('DUENO');
    const daily = useQuery({
        queryKey: ['reports-daily-range', from, to],
        queryFn: () => api(`/api/v1/reports/daily-summary?from=${from}&to=${to}`),
    });
    const monthly = useQuery({
        queryKey: ['reports-monthly', from],
        queryFn: () => {
            const [year, month] = from.split('-').map(Number);
            return api(`/api/v1/reports/monthly?year=${year}&month=${month}`);
        },
        enabled: isOwner,
    });
    const cashVariance = useQuery({
        queryKey: ['reports-cash-variance', from, to],
        queryFn: () => api(`/api/v1/reports/cash-variance?from=${from}&to=${to}`),
        enabled: isOwner,
    });
    const performance = useQuery({
        queryKey: ['reports-employee-performance', from, to],
        queryFn: () => api(`/api/v1/reports/employee-performance?from=${from}&to=${to}`),
        enabled: isOwner,
    });
    const preview = useQuery({
        queryKey: ['reports-export-preview', exportType, from, to],
        queryFn: () => api(`/api/v1/reports/export/preview?type=${exportType}&from=${from}&to=${to}`),
        enabled: isOwner,
    });
    const historical = useQuery({
        queryKey: ['reports-historical', histFrom, histTo],
        queryFn: () => api(`/api/v1/reports/historical?from=${histFrom}&to=${histTo}`),
    });
    const range = daily.data;
    const downloadExport = async () => {
        setDownloadError(null);
        try {
            const auth = readStoredAuth();
            const response = await fetch(`/api/v1/reports/export?type=${exportType}&from=${from}&to=${to}&format=xlsx`, {
                headers: auth?.accessToken ? { Authorization: `Bearer ${auth.accessToken}` } : {},
            });
            if (!response.ok) {
                const body = await response.json().catch(() => ({}));
                throw new Error(body.error || `Error ${response.status}`);
            }
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `lavadero-${exportType}-${from}-${to}.xlsx`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            setExportToast(true);
            setTimeout(() => setExportToast(false), 2200);
        }
        catch (error) {
            setDownloadError(error instanceof Error ? error.message : 'No se pudo descargar el Excel');
        }
    };
    const periodLabel = period === 'custom'
        ? `${from} → ${to}`
        : period === '29'
            ? `Mes actual · ${periodDays} días`
            : `Últimos ${periodDays} días`;
    // Sticky bar sits below the topbar (mobile vs desktop heights ≈ 64).
    return (_jsxs("section", { className: "space-y-4", children: [exportToast && (_jsxs("div", { style: {
                    position: 'fixed', top: 70, left: '50%', transform: 'translateX(-50%)', zIndex: 60,
                    display: 'inline-flex', alignItems: 'center', gap: 8,
                    background: 'var(--ink-900)', color: '#fff',
                    padding: '10px 18px', borderRadius: 999,
                    fontSize: 13, fontWeight: 600,
                    boxShadow: '0 12px 28px -10px rgba(15,23,42,0.5)',
                }, children: [_jsx("span", { style: { display: 'grid', placeItems: 'center', width: 18, height: 18, borderRadius: 999, background: 'var(--brand-green)' }, children: _jsx(ICheck, { size: 12, stroke: 3 }) }), "Excel (", exportType, ") generado \u00B7 descargando\u2026"] })), _jsx("div", { className: "tl2-page-header", children: _jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), "AN\u00C1LISIS \u00B7 ", from, " \u2192 ", to] }), _jsx("h1", { className: "tl2-page-header__title", children: "Reportes" }), _jsx("p", { className: "tl2-page-header__subtitle", children: "Resumen diario, mensual, varianza de caja e hist\u00F3rico \u2014 con exportaci\u00F3n a Excel." })] }) }), _jsxs("div", { style: {
                    position: 'sticky', top: 64, zIndex: 20,
                    borderRadius: 14, border: '1px solid var(--border-soft)',
                    background: 'rgba(255,255,255,0.92)',
                    backdropFilter: 'blur(10px)',
                    boxShadow: 'var(--shadow-xs)',
                    padding: '10px 14px',
                    display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
                }, children: [_jsx("span", { style: { fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--ink-400)' }, children: "Periodo" }), _jsxs("div", { style: { display: 'inline-flex', padding: 3, gap: 2, background: 'var(--ink-100)', borderRadius: 999 }, children: [['7', '14', '29'].map((k) => (_jsx("button", { type: "button", onClick: () => applyPreset(k), className: "tl2-press", style: {
                                    padding: '6px 14px', borderRadius: 999, border: 0, cursor: 'pointer',
                                    fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
                                    background: period === k ? 'var(--ink-900)' : 'transparent',
                                    color: period === k ? '#fff' : 'var(--ink-600)',
                                }, children: k === '29' ? 'Mes' : `${k} días` }, k))), _jsx("button", { type: "button", onClick: () => setPeriod('custom'), className: "tl2-press", style: {
                                    padding: '6px 14px', borderRadius: 999, border: 0, cursor: 'pointer',
                                    fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700,
                                    background: period === 'custom' ? 'var(--ink-900)' : 'transparent',
                                    color: period === 'custom' ? '#fff' : 'var(--ink-600)',
                                }, children: "Personalizar" })] }), _jsx("span", { style: { fontSize: 12, color: 'var(--ink-500)' }, children: periodLabel }), period === 'custom' && (_jsxs("div", { style: { display: 'inline-flex', alignItems: 'center', gap: 6 }, children: [_jsx("input", { type: "date", value: from, onChange: (e) => setFrom(e.target.value), "data-testid": "reports-from", className: "tl-input", style: { height: 32, fontSize: 12, width: 138 } }), _jsx("span", { style: { color: 'var(--ink-400)' }, children: "\u2192" }), _jsx("input", { type: "date", value: to, onChange: (e) => setTo(e.target.value), "data-testid": "reports-to", className: "tl-input", style: { height: 32, fontSize: 12, width: 138 } })] })), isOwner && (_jsxs("div", { style: { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsxs("select", { className: "tl-select", value: exportType, onChange: (e) => setExportType(e.target.value), style: { width: 160, height: 34, fontSize: 12.5 }, children: [_jsx("option", { value: "full", children: "Completo" }), _jsx("option", { value: "daily", children: "Diario" }), _jsx("option", { value: "monthly", children: "Mensual" })] }), _jsx(Button, { kind: "primary", icon: _jsx(IReports, { size: 14 }), onClick: downloadExport, testId: "reports-export", children: "Descargar Excel" })] }))] }), downloadError && _jsx(ErrorMessage, { message: downloadError }), (daily.error || monthly.error || cashVariance.error || performance.error || preview.error) && (_jsx(ErrorMessage, { message: (daily.error || monthly.error || cashVariance.error || performance.error || preview.error).message })), _jsx(RpChart, { days: range?.days ?? [], metric: metric, setMetric: setMetric }), _jsxs("div", { className: "grid gap-3 grid-cols-2 md:grid-cols-4 xl:grid-cols-7", "data-testid": "reports-range-metrics", children: [_jsx(RpKpi, { label: "Ingresos", value: range ? money(range.ticketRevenue, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "good" }), _jsx(RpKpi, { label: "Miscel\u00E1nea", value: range ? money(range.inventorySalesRevenue, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "gray" }), _jsx(RpKpi, { label: "Paquetes", value: range ? money(range.prepaidSalesRevenue, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "purple" }), _jsx(RpKpi, { label: "Gastos", value: range ? money(range.expensesTotal, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "bad" }), _jsx(RpKpi, { label: "Costo inv.", value: range ? money(range.inventoryPurchaseCost, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "bad" }), _jsx(RpKpi, { label: "Resultado", value: range ? money(range.result, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), featured: true }), _jsx(RpKpi, { label: "Carros", value: range ? String(range.carsWashed) : _jsx("span", { className: "tl-metric-skeleton" }), tone: "purple" })] }), _jsxs("div", { style: {
                    display: 'flex', alignItems: 'center', gap: 18,
                    padding: '10px 16px', borderRadius: 12,
                    background: 'var(--ink-50)', border: '1px solid var(--border-soft)',
                    flexWrap: 'wrap',
                }, children: [_jsx("span", { style: { fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--ink-400)' }, children: "No afectan el resultado" }), [
                        ['Retiros', range ? money(range.withdrawalsTotal, 'MXN') : '—', 'retiros'],
                        ['Préstamos', range ? money(range.advancesTotal, 'MXN') : '—', 'prestamos'],
                        ['Cortesías', range ? String(range.courtesyCount) : '—', 'cortesias'],
                        ['Anulados', range ? String(range.voidedCount) : '—', 'anulados'],
                    ].map(([k, v, tid]) => (_jsxs("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ink-600)' }, children: [_jsx("span", { style: { width: 5, height: 5, borderRadius: 999, background: 'var(--ink-300)' } }), k, " ", _jsx("b", { "data-testid": `report-pill-${tid}`, className: "tl2-mono-display", style: { color: 'var(--ink-900)' }, children: v })] }, k)))] }), _jsxs("div", { className: "grid gap-4 items-start xl:grid-cols-[1fr_320px]", children: [_jsxs("div", { className: "space-y-4", children: [_jsx(Panel, { title: "Resumen por d\u00EDa", children: _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { className: "", children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { className: "r", children: "Carros" }), _jsx("th", { className: "r", children: "Ingresos" }), _jsx("th", { className: "r", children: "Gastos" }), _jsx("th", { className: "r", children: "Resultado" }), _jsx("th", { className: "r", children: "Varianza" })] }) }), _jsxs("tbody", { className: "", children: [(range?.days ?? []).map((day) => {
                                                        const dayResult = Number(day.result);
                                                        const dayVar = day.cashVariance == null ? null : Number(day.cashVariance);
                                                        return (_jsxs("tr", { children: [_jsx("td", { className: "font-semibold", children: day.date }), _jsx("td", { className: "r", children: day.carsWashed }), _jsx("td", { className: "r", children: money(day.ticketRevenue, 'MXN') }), _jsx("td", { className: "r", children: money(day.expensesTotal, 'MXN') }), _jsx("td", { className: `r ${dayResult >= 0 ? 'tl-money-good' : 'tl-money-bad'}`, children: money(day.result, 'MXN') }), _jsx("td", { className: `r ${dayVar == null ? '' : dayVar >= 0 ? 'tl-money-good' : 'tl-money-bad'}`, children: dayVar == null ? '-' : money(day.cashVariance, 'MXN') })] }, day.date));
                                                    }), !daily.isLoading && (range?.days.length ?? 0) === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 6, children: _jsx(EmptyState, { icon: _jsx(IReports, { size: 20 }), title: "Sin datos en este rango", description: "Ajusta las fechas para ver el resumen diario.", tone: "purple" }) }) }))] })] }) }) }), isOwner && (_jsxs(_Fragment, { children: [_jsx(Panel, { title: "Rendimiento de lavadores", children: _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { className: "", children: _jsxs("tr", { children: [_jsx("th", { children: "Lavador" }), _jsx("th", { className: "r", children: "Tickets" }), _jsx("th", { className: "r", children: "Carros acreditados" }), _jsx("th", { className: "r", children: "Ingreso referencia" })] }) }), _jsxs("tbody", { className: "", children: [(performance.data?.employees ?? []).map((employee) => (_jsxs("tr", { children: [_jsx("td", { className: "font-semibold", children: employee.employeeName }), _jsx("td", { className: "r", children: employee.ticketCount }), _jsx("td", { className: "r", children: employee.carsWashed.toFixed(2) }), _jsx("td", { className: "r", children: money(employee.ticketRevenue, 'MXN') })] }, employee.employeeId))), !performance.isLoading && (performance.data?.employees.length ?? 0) === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 4, children: _jsx(EmptyState, { icon: _jsx(IPayroll, { size: 20 }), title: "Sin lavadores con tickets", description: "No se acreditaron tickets a ningun lavador en este rango.", tone: "info" }) }) }))] })] }) }) }), _jsxs(Panel, { tone: "accent", title: "Varianza de caja", children: [_jsxs("div", { className: "tl-stagger grid gap-4 md:grid-cols-3", "data-testid": "reports-cash-variance", children: [_jsx(Metric, { label: "Esperado", tone: "info", value: cashVariance.data ? money(cashVariance.data.expectedCash, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }) }), _jsx(Metric, { label: "Contado", tone: "info", value: cashVariance.data ? money(cashVariance.data.totalCounted, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }) }), _jsx(Metric, { label: "Diferencia", tone: cashVariance.data == null
                                                            ? 'default'
                                                            : Number(cashVariance.data.variance) >= 0
                                                                ? 'good'
                                                                : 'bad', value: cashVariance.data ? money(cashVariance.data.variance, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }) })] }), _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { className: "", children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "Turno" }), _jsx("th", { className: "r", children: "Esperado" }), _jsx("th", { className: "r", children: "Contado" }), _jsx("th", { className: "r", children: "Diferencia" })] }) }), _jsxs("tbody", { className: "", children: [(cashVariance.data?.rows ?? []).map((row) => {
                                                                    const rowVar = Number(row.variance);
                                                                    return (_jsxs("tr", { children: [_jsx("td", { children: row.date }), _jsx("td", { children: row.shiftType }), _jsx("td", { className: "r", children: money(row.expectedCash, 'MXN') }), _jsx("td", { className: "r", children: money(row.totalCounted, 'MXN') }), _jsx("td", { className: `r ${rowVar >= 0 ? 'tl-money-good' : 'tl-money-bad'}`, children: money(row.variance, 'MXN') })] }, `${row.shiftId}-${row.date}`));
                                                                }), !cashVariance.isLoading && (cashVariance.data?.rows.length ?? 0) === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 5, children: _jsx(EmptyState, { icon: _jsx(ICash, { size: 20 }), title: "Sin cortes cerrados", description: "No hay cortes cerrados en este rango de fechas.", tone: "info" }) }) }))] })] }) })] })] }))] }), _jsxs("aside", { className: "xl:sticky xl:top-[130px]", children: [_jsxs("div", { style: {
                                    borderRadius: 18, overflow: 'hidden',
                                    background: 'radial-gradient(120% 120% at 100% 0%, rgba(124,58,237,0.35), transparent 55%), linear-gradient(160deg, #1a0f2e, #0f0820 60%, #16281f)',
                                    color: '#fff', padding: '20px 22px',
                                    boxShadow: '0 20px 44px -20px rgba(15,23,42,0.55)',
                                }, children: [_jsx("div", { style: { fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }, children: "Resumen del periodo" }), _jsx("div", { style: { marginTop: 14, display: 'flex', flexDirection: 'column' }, children: [
                                            ['Periodo', periodLabel.replace(/ · \d+ días?$/, '')],
                                            ['Carros', range ? String(range.carsWashed) : '—'],
                                            ['Ingresos', range ? money(range.ticketRevenue, 'MXN') : '—'],
                                            ['Promedio/día', range && (range.days?.length ?? 0) > 0 ? money(Number(range.ticketRevenue) / range.days.length, 'MXN') : '—'],
                                            ['Resultado', range ? money(range.result, 'MXN') : '—'],
                                        ].map(([k, v], i) => (_jsxs("div", { style: {
                                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                                padding: '11px 0',
                                                borderTop: i === 0 ? 0 : '1px dashed rgba(255,255,255,0.12)',
                                            }, children: [_jsx("span", { style: { fontSize: 12.5, color: 'rgba(255,255,255,0.6)' }, children: k }), _jsx("span", { className: "tl2-mono-display", style: {
                                                        fontSize: k === 'Resultado' ? 16 : 14,
                                                        fontWeight: 800,
                                                        color: k === 'Resultado' ? (range && Number(range.result) < 0 ? '#fda4af' : '#86efac') : '#fff',
                                                    }, children: v })] }, k))) }), monthly.data && (_jsxs("div", { style: { marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.10)' }, children: [_jsxs("div", { style: { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.14em', color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase' }, children: ["Mes en curso \u00B7 ", monthly.data.year, "-", String(monthly.data.month).padStart(2, '0')] }), _jsxs("div", { className: "tl2-mono-display", style: { marginTop: 6, fontSize: 13, color: 'rgba(255,255,255,0.85)' }, children: [monthly.data.carsWashed, " carros \u00B7 ", money(monthly.data.ticketRevenue, 'MXN')] }), _jsxs("div", { className: "tl2-mono-display", style: { marginTop: 4, fontSize: 12.5, color: '#86efac' }, children: ["Resultado ", money(monthly.data.result, 'MXN')] })] }))] }), preview.data && (_jsxs("div", { style: { marginTop: 12, padding: '10px 14px', borderRadius: 12, border: '1px solid var(--border-soft)', background: '#fff', fontSize: 11.5, color: 'var(--ink-500)' }, children: [_jsxs("div", { style: { fontSize: 10, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-400)', marginBottom: 4 }, children: ["Excel preview (", exportType, ")"] }), preview.data.ticketCount, " tickets \u00B7 ", preview.data.shiftCloseCount, " cortes \u00B7 ", preview.data.inventoryMovementCount, " movimientos \u00B7 ", preview.data.payrollPeriodCount, " n\u00F3mina"] }))] })] }), _jsx(Panel, { title: "Hist\u00F3rico \u00B7 Excel 2025 + 2026", children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "grid gap-3 md:grid-cols-[180px_180px]", children: [_jsx(TextField, { label: "Desde", children: _jsx("input", { type: "date", value: histFrom, onChange: (e) => setHistFrom(e.target.value) }) }), _jsx(TextField, { label: "Hasta", children: _jsx("input", { type: "date", value: histTo, onChange: (e) => setHistTo(e.target.value) }) })] }), historical.error && _jsx(ErrorMessage, { message: historical.error.message }), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }, children: [_jsx(RpStat, { label: "D\u00EDas", value: historical.data ? historical.data.totalDays.toLocaleString('es-MX') : _jsx("span", { className: "tl-metric-skeleton" }), tone: "gray" }), _jsx(RpStat, { label: "Carros", value: historical.data ? historical.data.totalCars.toLocaleString('es-MX') : _jsx("span", { className: "tl-metric-skeleton" }), tone: "gray" }), _jsx(RpStat, { label: "Ingresos", value: historical.data ? money(historical.data.totalRevenue, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "good" }), _jsx(RpStat, { label: "Resultado", value: historical.data ? money(historical.data.totalResultado, 'MXN') : _jsx("span", { className: "tl-metric-skeleton wide" }), tone: "purple" })] }), _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Mes" }), _jsx("th", { className: "r", children: "Carros" }), _jsx("th", { className: "r", children: "Ingresos" }), _jsx("th", { className: "r", children: "Gastos" }), _jsx("th", { className: "r", children: "Resultado" }), _jsx("th", { children: "Fuente" })] }) }), _jsxs("tbody", { children: [groupByMonth(historical.data?.days ?? []).map((row) => (_jsxs("tr", { children: [_jsx("td", { className: "font-medium", children: row.month }), _jsx("td", { className: "r tnum", children: row.cars }), _jsx("td", { className: "r tnum", children: money(row.revenue, 'MXN') }), _jsx("td", { className: "r tnum", style: { color: 'var(--bad-700)' }, children: money(row.expenses, 'MXN') }), _jsx("td", { className: `r tnum ${row.resultado >= 0 ? 'tl-money-good' : 'tl-money-bad'}`, style: { fontWeight: 700 }, children: money(row.resultado, 'MXN') }), _jsx("td", { children: _jsx(Pill, { tone: Array.from(row.sources).some((s) => s.includes('EXCEL') || s.includes('2025')) ? 'gray' : 'good', children: Array.from(row.sources).join(', ') }) })] }, row.month))), !historical.isLoading && (historical.data?.days.length ?? 0) === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 6, children: _jsx(EmptyState, { icon: _jsx(IReports, { size: 20 }), title: "Sin datos hist\u00F3ricos en este rango", description: "Ajusta las fechas para ver los d\u00EDas previos.", tone: "info" }) }) }))] })] }) })] }) })] }));
}
// Stock thresholds — backend stores per-product `min_stock` + `crit_stock`
// (V58). Products with NULL values fall back to these globals so the legacy
// behavior (everything at 5/2.5) is preserved until the operator edits them.
const INV_MIN_STOCK_DEFAULT = 5;
const INV_CRIT_STOCK_DEFAULT = 2.5;
function productThresholds(product) {
    const min = product.minStock != null ? Number(product.minStock) : INV_MIN_STOCK_DEFAULT;
    // Crit defaults to min / 2 when the operator only set a min — feels more
    // useful than falling back to 2.5 when the min was already customized.
    const critRaw = product.critStock != null ? Number(product.critStock) : min / 2;
    const crit = Math.min(critRaw, min);
    return { min, crit };
}
function inventoryTone(quantity, min, crit) {
    if (quantity <= crit)
        return 'crit';
    if (quantity <= min)
        return 'low';
    return 'ok';
}
function InventoryStockBar({ quantity, min, crit }) {
    const range = Math.max(quantity, min * 3, 1);
    const pct = Math.max(0, Math.min(1, quantity / range));
    const minPct = min / range;
    const tone = inventoryTone(quantity, min, crit);
    return (_jsxs("div", { children: [_jsxs("div", { className: "tl2-stock", children: [_jsx("div", { className: `tl2-stock__fill ${tone === 'crit' ? 'crit' : tone === 'low' ? 'low' : ''}`, style: { width: `${pct * 100}%` }, children: pct > 0.18 && _jsx("span", { children: quantity.toFixed(0) }) }), _jsx("div", { className: "tl2-stock__min", style: { left: `calc(${minPct * 100}% - 1px)` } })] }), _jsxs("div", { className: "tl2-stock__legend", children: [_jsx("span", { children: "0" }), _jsx("span", { children: Math.round(range) })] })] }));
}
function InventoryCardV2({ row, onEdit, onSale, onPurchase, onAdjustment, }) {
    const { min, crit } = productThresholds(row.product);
    const tone = row.product.trackInventory ? inventoryTone(row.quantityOnHand, min, crit) : 'ok';
    const latest = row.recentMovements[0];
    const lastDir = latest && (latest.movementType === 'PURCHASE' || (latest.quantity > 0 && latest.movementType === 'ADJUSTMENT')) ? 'in' : 'out';
    return (_jsxs("div", { className: `tl2-inv-card ${tone === 'crit' ? 'crit' : tone === 'low' ? 'low' : ''}`, children: [_jsxs("div", { className: "tl2-inv-card__head", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("div", { className: "nm", children: row.product.name }), _jsxs("div", { className: "mt-0.5 flex items-center gap-2", children: [_jsx("span", { className: "sku", children: row.product.sku || '—' }), tone === 'crit' && _jsx(Pill, { tone: "bad", children: "Cr\u00EDtico" }), tone === 'low' && _jsx(Pill, { tone: "warn", children: "Bajo" })] })] }), _jsxs("div", { className: "tl2-inv-card__price", children: [_jsx("span", { className: "cur", children: "$" }), _jsx("span", { className: "v", children: row.product.currentUnitPrice.toFixed(0) })] })] }), row.product.trackInventory ? (_jsx(InventoryStockBar, { quantity: row.quantityOnHand, min: min, crit: crit })) : (_jsx("p", { className: "rounded-md bg-ink-50 px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-500", children: "Sin seguimiento de stock" })), _jsxs("div", { className: "tl2-inv-card__foot", children: [_jsx("div", { className: "tl2-inv-card__last", children: latest ? (_jsxs(_Fragment, { children: [_jsx("span", { className: `arrow ${lastDir === 'out' ? 'out' : ''}`, children: lastDir === 'in' ? '↑' : '↓' }), _jsxs("span", { children: [Math.abs(latest.quantity).toFixed(0), " \u00B7 ", movementLabel(latest.movementType)] })] })) : (_jsx("span", { children: "Sin movimientos" })) }), _jsxs("div", { className: "tl2-inv-card__actions", children: [_jsx("button", { type: "button", className: "tl2-inv-card__btn t-good", title: "Compra (+)", onClick: onPurchase, children: "+" }), _jsx("button", { type: "button", className: "tl2-inv-card__btn t-info", title: "Venta (\u2212)", onClick: onSale, children: "\u2212" }), _jsx("button", { type: "button", className: "tl2-inv-card__btn", title: "Ajuste", onClick: onAdjustment, children: "\u22EF" }), _jsx("button", { type: "button", className: "tl2-inv-card__btn", title: "Editar producto", onClick: onEdit, children: "\u270E" })] })] })] }));
}
function InventoryCategoryHeader({ name, sub, count, mono, gradient, }) {
    return (_jsxs("div", { className: "tl2-inv-cat", children: [_jsx("div", { className: "tl2-inv-cat__mono", style: { background: gradient }, children: mono }), _jsxs("div", { children: [_jsx("div", { className: "tl2-inv-cat__name", children: name }), _jsx("div", { className: "tl2-inv-cat__sub", children: sub })] }), _jsx("div", { className: "tl2-inv-cat__sep" }), _jsxs("div", { className: "tl2-inv-cat__count", children: [count, " SKU"] })] }));
}
function InventoryScreen() {
    const [asOf, setAsOf] = useState('');
    const [modal, setModal] = useState(null);
    const [editingProduct, setEditingProduct] = useState(null);
    const products = useQuery({
        queryKey: ['products', 'active'],
        queryFn: () => api('/api/v1/products?active=true'),
    });
    const activeEmployees = useQuery({
        queryKey: ['employees', 'active'],
        queryFn: () => api('/api/v1/employees?active=true'),
    });
    const snapshot = useQuery({
        queryKey: ['inventory-snapshot', asOf],
        queryFn: () => api(`/api/v1/inventory/snapshot${asOf ? `?as_of=${encodeURIComponent(toIsoDateTime(asOf))}` : ''}`),
    });
    const rows = snapshot.data?.products ?? [];
    const totalValue = rows.reduce((sum, row) => sum + row.quantityOnHand * row.product.currentUnitPrice, 0);
    const totalUnits = rows.reduce((sum, row) => sum + row.quantityOnHand, 0);
    const trackedRows = rows.filter((row) => row.product.trackInventory);
    const lowRows = trackedRows.filter((row) => {
        const { min } = productThresholds(row.product);
        return row.quantityOnHand <= min;
    });
    const critRows = trackedRows.filter((row) => {
        const { crit } = productThresholds(row.product);
        return row.quantityOnHand <= crit;
    });
    const totalProducts = products.data?.length ?? 0;
    const recentMovements = rows
        .flatMap((row) => row.recentMovements.map((m) => ({ ...m, productName: m.productName || row.product.name })))
        .sort((a, b) => b.movementDate.localeCompare(a.movementDate))
        .slice(0, 15);
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHeaderV2, { eyebrow: `STOCK VIVO · ${new Date().toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase()}`, eyebrowDot: true, title: "Inventario", subtitle: `Misceláneas, snacks y aromas. La línea oscura en cada barra marca el mínimo por producto (por defecto ${INV_MIN_STOCK_DEFAULT} unidades; cámbialo en Editar producto).`, actions: _jsxs("div", { style: { display: 'flex', gap: 8, flexWrap: 'wrap' }, children: [_jsx(Button, { kind: "primary", icon: _jsx(IPlus, { size: 14 }), onClick: () => setModal('product'), children: "Producto" }), _jsx(Button, { kind: "secondary", onClick: () => setModal('sale'), children: "Venta" }), _jsx(Button, { kind: "secondary", onClick: () => setModal('purchase'), children: "Compra" }), _jsx(Button, { kind: "secondary", onClick: () => setModal('adjustment'), children: "Ajuste" })] }) }), (products.error || snapshot.error) && _jsx(ErrorMessage, { message: (products.error || snapshot.error).message }), lowRows.length > 0 && (_jsxs("div", { className: "tl2-inv-alert", children: [_jsx("div", { className: "tl2-inv-alert__icon", children: "!" }), _jsxs("div", { style: { position: 'relative' }, children: [_jsxs("div", { className: "tl2-inv-alert__title", children: [lowRows.length, " producto", lowRows.length === 1 ? '' : 's', " requiere", lowRows.length === 1 ? '' : 'n', " compra"] }), _jsxs("div", { className: "tl2-inv-alert__sub", children: [critRows.length > 0 ? `${critRows.length} en estado crítico · ` : '', "Considera reabastecer antes del pr\u00F3ximo turno."] }), _jsxs("div", { className: "tl2-inv-alert__items", children: [lowRows.slice(0, 8).map((row) => {
                                        const { min } = productThresholds(row.product);
                                        return (_jsxs("span", { className: "tl2-inv-alert__chip", children: [row.product.name, " ", _jsxs("span", { className: "v", children: ["\u00B7 ", row.quantityOnHand.toFixed(0), "/", min] })] }, row.product.id));
                                    }), lowRows.length > 8 && (_jsxs("span", { className: "tl2-inv-alert__chip", children: ["+", lowRows.length - 8, " m\u00E1s"] }))] })] }), _jsx("button", { type: "button", onClick: () => setModal('purchase'), style: { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.30)', color: '#fff', borderRadius: 8, padding: '8px 14px', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }, children: "Registrar compra \u2192" })] })), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }, children: [_jsx(KpiV2, { label: "Productos activos", value: String(totalProducts), tone: "info", sub: `${totalUnits.toFixed(0)} unidades en piso` }), _jsx(KpiV2, { label: "Valor estimado", value: money(totalValue, 'MXN'), tone: "good", sub: "precio \u00D7 stock" }), _jsx(KpiV2, { label: "Stock bajo", value: String(lowRows.length), tone: lowRows.length > 0 ? 'warn' : 'good', sub: lowRows.length ? 'al o bajo mínimo' : 'todo en orden' }), _jsx(KpiV2, { label: "Cr\u00EDtico", value: String(critRows.length), tone: critRows.length > 0 ? 'bad' : 'good', sub: critRows.length ? 'requiere compra hoy' : 'sin urgencias' })] }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-[1fr_320px] xl:items-start", children: [_jsx("div", { className: "space-y-3.5", children: ['AROMA', 'SNACK', 'OTRO'].map((cat) => {
                            const catRows = rows.filter((row) => (row.product.category ?? 'OTRO') === cat);
                            if (catRows.length === 0)
                                return null;
                            const meta = cat === 'AROMA'
                                ? { name: 'Aromas', sub: 'Esencias para vehículo', mono: 'A', gradient: 'linear-gradient(135deg, #a78bfa, #7c3aed)' }
                                : cat === 'SNACK'
                                    ? { name: 'Snacks', sub: 'Misceláneos de mostrador', mono: 'S', gradient: 'linear-gradient(135deg, #fbbf24, #d97706)' }
                                    : { name: 'Otros', sub: 'Equipamiento y consumibles', mono: 'O', gradient: 'linear-gradient(135deg, #34d399, #059669)' };
                            return (_jsxs("div", { children: [_jsx(InventoryCategoryHeader, { name: meta.name, sub: meta.sub, count: catRows.length, mono: meta.mono, gradient: meta.gradient }), _jsx("div", { className: "tl2-inv-grid", children: catRows.map((row) => (_jsx(InventoryCardV2, { row: row, onEdit: () => {
                                                setEditingProduct(row.product);
                                                setModal('product');
                                            }, onSale: () => setModal('sale'), onPurchase: () => setModal('purchase'), onAdjustment: () => setModal('adjustment') }, row.product.id))) })] }, cat));
                        }) }), _jsxs("aside", { className: "space-y-3.5 xl:sticky xl:top-4", children: [_jsxs("div", { className: "overflow-hidden rounded-2xl border border-border-soft bg-white shadow-xs", children: [_jsxs("div", { className: "border-b border-border-soft bg-ink-900 px-4 py-3 text-white", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/60", children: "Movimientos recientes" }), _jsx("p", { className: "mt-0.5 text-[13px] font-semibold", children: "Entradas y salidas" })] }), recentMovements.length === 0 ? (_jsx("p", { className: "px-4 py-6 text-center text-[12px] text-ink-400", children: "Sin movimientos todav\u00EDa." })) : (_jsx("div", { className: "tl2-mov", children: recentMovements.map((m) => {
                                            const isIn = m.movementType === 'PURCHASE' || (m.movementType === 'ADJUSTMENT' && m.quantity > 0);
                                            const time = (() => {
                                                try {
                                                    return new Date(m.movementDate).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
                                                }
                                                catch {
                                                    return '--:--';
                                                }
                                            })();
                                            return (_jsxs("div", { className: "tl2-mov__row", children: [_jsx("div", { className: "tl2-mov__t", children: time }), _jsxs("div", { className: "tl2-mov__body", children: [_jsx("div", { className: "nm", children: m.productName }), _jsxs("div", { className: "sub", children: [movementLabel(m.movementType), m.employeeName ? ` · ${m.employeeName}` : ''] })] }), _jsxs("div", { className: `tl2-mov__qty ${isIn ? 'in' : 'out'}`, children: [isIn ? '+' : '−', Math.abs(m.quantity).toFixed(0)] })] }, m.id));
                                        }) }))] }), _jsxs(CardV2, { tone: "amber", title: "Ver inventario hasta", subtitle: "Si lo dejas vac\u00EDo, usa la hora actual.", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-600", children: "Fecha y hora" }), _jsx("input", { type: "datetime-local", value: asOf, onChange: (event) => setAsOf(event.target.value), className: "tl-input w-full" })] }), asOf && (_jsx("p", { className: "mt-2 text-[10.5px] text-amber-700/80", children: "Mostrando snapshot hist\u00F3rico." }))] })] })] }), !snapshot.isLoading && rows.length === 0 && (_jsxs("div", { className: "rounded-2xl border border-border-soft bg-white p-10 text-center", children: [_jsx("div", { className: "mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ink-50", children: _jsxs("svg", { className: "h-5 w-5 text-ink-400", fill: "none", stroke: "currentColor", strokeWidth: 1.6, viewBox: "0 0 24 24", children: [_jsx("rect", { x: "4", y: "7", width: "16", height: "13", rx: "2" }), _jsx("path", { d: "M9 7V5a3 3 0 016 0v2" })] }) }), _jsx("p", { className: "text-[14px] font-semibold text-ink-700", children: "No hay productos todav\u00EDa." }), _jsx("p", { className: "mt-1 text-[12.5px] text-ink-400", children: "Crea un producto y registra una compra inicial para empezar el inventario." }), _jsx("button", { className: "tl-btn tl-btn-primary tl-btn-sm mt-4", onClick: () => setModal('product'), children: "+ Nuevo producto" })] })), modal === 'product' && (_jsx(ProductModal, { product: editingProduct, onClose: () => {
                    setModal(null);
                    setEditingProduct(null);
                } })), modal === 'sale' && _jsx(InventorySaleModal, { products: products.data ?? [], employees: activeEmployees.data ?? [], onClose: () => setModal(null) }), modal === 'purchase' && _jsx(InventoryPurchaseModal, { products: products.data ?? [], onClose: () => setModal(null) }), modal === 'adjustment' && _jsx(InventoryAdjustmentModal, { products: products.data ?? [], onClose: () => setModal(null) })] }));
}
function ProductModal({ product, onClose }) {
    const queryClient = useQueryClient();
    const form = useForm({
        resolver: zodResolver(productSchema),
        defaultValues: product
            ? {
                name: product.name,
                sku: product.sku,
                currentUnitPrice: product.currentUnitPrice,
                trackInventory: product.trackInventory,
                active: product.active,
                category: product.category ?? 'OTRO',
                minStock: product.minStock ?? '',
                critStock: product.critStock ?? '',
            }
            : { name: '', sku: '', currentUnitPrice: 0, trackInventory: true, active: true, category: 'OTRO', minStock: '', critStock: '' },
    });
    const tracking = form.watch('trackInventory');
    const mutation = useMutation({
        mutationFn: (values) => {
            // Empty string → null on the wire, so the backend stores NULL and the
            // operator's "use default" intent round-trips cleanly. On update, a -1
            // sentinel could explicitly clear — but here empty/null is enough.
            const minStock = values.minStock === '' || values.minStock == null ? null : Number(values.minStock);
            const critStock = values.critStock === '' || values.critStock == null ? null : Number(values.critStock);
            return api(product ? `/api/v1/products/${product.id}` : '/api/v1/products', {
                method: product ? 'PATCH' : 'POST',
                body: JSON.stringify({
                    name: values.name.trim(),
                    sku: values.sku?.trim() || undefined,
                    currentUnitPrice: Number(values.currentUnitPrice),
                    trackInventory: values.trackInventory,
                    active: values.active,
                    category: values.category,
                    minStock,
                    critStock,
                }),
            });
        },
        onSuccess: async () => {
            await invalidateInventory(queryClient);
            onClose();
        },
    });
    return (_jsx(Modal, { title: product ? 'Editar producto' : 'Nuevo producto', onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(TextField, { label: "Nombre", error: form.formState.errors.name?.message, children: _jsx("input", { placeholder: "Ej. Armor All", ...form.register('name') }) }), _jsx(TextField, { label: "SKU", error: form.formState.errors.sku?.message, children: _jsx("input", { placeholder: "Opcional", ...form.register('sku') }) }), _jsx(TextField, { label: "Precio actual", error: form.formState.errors.currentUnitPrice?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('currentUnitPrice') }) }), _jsx(SelectField, { label: "Categor\u00EDa", children: _jsxs("select", { ...form.register('category'), children: [_jsx("option", { value: "AROMA", children: "Aroma" }), _jsx("option", { value: "SNACK", children: "Snack" }), _jsx("option", { value: "OTRO", children: "Otro" })] }) }), _jsxs("label", { className: "flex items-center gap-3 text-sm font-medium", children: [_jsx("input", { type: "checkbox", ...form.register('trackInventory'), className: "h-4 w-4 rounded border-border-soft text-violet-600" }), "Controlar inventario"] }), _jsxs("label", { className: "flex items-center gap-3 text-sm font-medium", children: [_jsx("input", { type: "checkbox", ...form.register('active'), className: "h-4 w-4 rounded border-border-soft text-violet-600" }), "Activo"] }), _jsxs("fieldset", { className: "rounded-xl border border-border-soft px-3 py-3", style: { background: 'linear-gradient(180deg, rgba(254,243,199,0.18), #fff 70%)' }, children: [_jsx("legend", { className: "px-1 text-[10.5px] font-bold uppercase tracking-[0.10em] text-amber-700", children: "Niveles de alerta" }), _jsxs("p", { className: "text-[11.5px] text-ink-500 mb-2", children: ["Cuando el stock baja del nivel ", _jsx("b", { children: "m\u00EDnimo" }), " aparece como ", _jsx("b", { className: "text-amber-700", children: "Bajo" }), "; si baja del ", _jsx("b", { children: "cr\u00EDtico" }), " pasa a ", _jsx("b", { className: "text-rose-700", children: "Cr\u00EDtico" }), " en el dashboard. Deja en blanco para usar el valor general (", INV_MIN_STOCK_DEFAULT, " m\u00EDn, ", INV_CRIT_STOCK_DEFAULT, " cr\u00EDt)."] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsx(TextField, { label: "M\u00EDnimo", error: form.formState.errors.minStock?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.5", disabled: !tracking, placeholder: String(INV_MIN_STOCK_DEFAULT), ...form.register('minStock') }) }), _jsx(TextField, { label: "Cr\u00EDtico", error: form.formState.errors.critStock?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.5", disabled: !tracking, placeholder: String(INV_CRIT_STOCK_DEFAULT), ...form.register('critStock') }) })] }), !tracking && (_jsx("p", { className: "mt-2 text-[10.5px] text-ink-400 italic", children: "Activa \"Controlar inventario\" para usar niveles personalizados." }))] }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), _jsx(ModalActions, { onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : 'Guardar producto' })] }) }));
}
function InventorySaleModal({ products, employees, onClose }) {
    const queryClient = useQueryClient();
    const phaseData = usePhaseData();
    const openShiftId = phaseData.shifts.data?.find((s) => s.status === 'OPEN')?.id ?? null;
    const form = useForm({
        resolver: zodResolver(inventorySaleSchema),
        defaultValues: { productId: 0, quantity: 1, unitPrice: 0, movementDate: '', fiado: false, employeeId: 0 },
    });
    const product = products.find((item) => item.id === Number(form.watch('productId')));
    const isFiado = form.watch('fiado');
    const mutation = useMutation({
        mutationFn: (values) => api('/api/v1/inventory/sales', {
            method: 'POST',
            body: JSON.stringify({
                productId: Number(values.productId),
                quantity: Number(values.quantity),
                unitPrice: Number(values.unitPrice || product?.currentUnitPrice || 0),
                movementDate: values.movementDate ? toIsoDateTime(values.movementDate) : undefined,
                fiado: values.fiado,
                employeeId: values.fiado && values.employeeId ? Number(values.employeeId) : undefined,
                shiftId: !values.fiado && openShiftId ? openShiftId : undefined,
            }),
        }),
        onSuccess: async () => {
            await invalidateInventory(queryClient);
            onClose();
        },
    });
    return (_jsxs(InventoryMovementModal, { title: "Registrar venta", products: products, form: form, mutation: mutation, onClose: onClose, submitLabel: "Guardar venta", children: [_jsxs("label", { className: "flex items-center gap-3 text-sm font-medium", children: [_jsx("input", { type: "checkbox", ...form.register('fiado'), className: "h-4 w-4 rounded border-border-soft text-violet-600" }), "Fiado (a credito \u2014 no suma al corte)"] }), isFiado && (_jsx(SelectField, { label: "Lavador que lleva fiado (opcional)", children: _jsxs("select", { ...form.register('employeeId'), children: [_jsx("option", { value: 0, children: "Sin asignar" }), employees.map((emp) => (_jsx("option", { value: emp.id, children: emp.fullName }, emp.id)))] }) }))] }));
}
function InventoryPurchaseModal({ products, onClose }) {
    const queryClient = useQueryClient();
    const form = useForm({
        resolver: zodResolver(inventoryPurchaseSchema),
        defaultValues: { productId: 0, quantity: 1, unitPrice: 0, movementDate: '' },
    });
    const mutation = useMutation({
        mutationFn: (values) => api('/api/v1/inventory/purchases', {
            method: 'POST',
            body: JSON.stringify({
                productId: Number(values.productId),
                quantity: Number(values.quantity),
                unitPrice: Number(values.unitPrice || 0),
                movementDate: values.movementDate ? toIsoDateTime(values.movementDate) : undefined,
            }),
        }),
        onSuccess: async () => {
            await invalidateInventory(queryClient);
            onClose();
        },
    });
    return (_jsx(InventoryMovementModal, { title: "Registrar compra", products: products, form: form, mutation: mutation, onClose: onClose, submitLabel: "Guardar compra" }));
}
function InventoryAdjustmentModal({ products, onClose }) {
    const queryClient = useQueryClient();
    const form = useForm({
        resolver: zodResolver(inventoryAdjustmentSchema),
        defaultValues: { productId: 0, quantity: 0, reason: '', movementDate: '' },
    });
    const mutation = useMutation({
        mutationFn: (values) => api('/api/v1/inventory/adjustments', {
            method: 'POST',
            body: JSON.stringify({
                productId: Number(values.productId),
                quantity: Number(values.quantity),
                reason: values.reason.trim(),
                movementDate: values.movementDate ? toIsoDateTime(values.movementDate) : undefined,
            }),
        }),
        onSuccess: async () => {
            await invalidateInventory(queryClient);
            onClose();
        },
    });
    return (_jsx(Modal, { title: "Ajuste de inventario", onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(ProductSelect, { products: products, form: form }), _jsx(TextField, { label: "Cantidad (+ entra, - sale)", error: form.formState.errors.quantity?.message, children: _jsx("input", { type: "number", inputMode: "decimal", step: "0.01", ...form.register('quantity') }) }), _jsx(TextField, { label: "Fecha y hora", children: _jsx("input", { type: "datetime-local", ...form.register('movementDate') }) }), _jsx(TextField, { label: "Motivo", error: form.formState.errors.reason?.message, children: _jsx("textarea", { rows: 3, placeholder: "Ej. Conteo fisico, merma, correccion", ...form.register('reason') }) }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), _jsx(ModalActions, { onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : 'Guardar ajuste' })] }) }));
}
function InventoryMovementModal({ title, products, form, mutation, onClose, submitLabel, children, }) {
    // T is constrained to two concrete shapes that both have quantity/unitPrice/
    // movementDate, but TypeScript's Path<T> can't narrow across the union.
    // Alias the form as one of the concrete shapes for field access only.
    const f = form;
    return (_jsx(Modal, { title: title, onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(ProductSelect, { products: products, form: form }), _jsx(TextField, { label: "Cantidad", error: f.formState.errors.quantity?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...f.register('quantity') }) }), _jsx(TextField, { label: "Precio unitario", error: f.formState.errors.unitPrice?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", placeholder: "0 usa precio del producto en venta", ...f.register('unitPrice') }) }), _jsx(TextField, { label: "Fecha y hora", children: _jsx("input", { type: "datetime-local", ...f.register('movementDate') }) }), children, mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), _jsx(ModalActions, { onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : submitLabel })] }) }));
}
function ProductSelect({ products, form }) {
    return (_jsx(SelectField, { label: "Producto", error: form.formState.errors.productId?.message, children: _jsxs("select", { ...form.register('productId'), children: [_jsx("option", { value: 0, children: "Selecciona producto" }), products.map((product) => (_jsx("option", { value: product.id, children: product.name }, product.id)))] }) }));
}
function InventoryStatusPill({ lowStock, tracked }) {
    if (!tracked)
        return _jsx(Pill, { tone: "gray", children: "Sin control" });
    if (lowStock)
        return _jsx(Pill, { tone: "warn", children: "Stock bajo" });
    return _jsx(Pill, { tone: "good", children: "OK" });
}
const NM_DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const NM_PALETTE = ['#7c3aed', '#059669', '#dc2626', '#d97706', '#1d4ed8', '#0891b2'];
const NM_REASONS_ADD = ['Bono', 'Puntualidad', 'Día extra', 'Propina'];
const NM_REASONS_SUB = ['Falta', 'Vale', 'Permiso', 'Material'];
function nmTone(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i++)
        h = (h * 31 + seed.charCodeAt(i)) | 0;
    return NM_PALETTE[Math.abs(h) % NM_PALETTE.length];
}
function nmInitials(name) {
    return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function nmCars(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
function nmAddDays(iso, days) {
    const d = new Date(`${iso}T00:00:00`);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
}
function nmFmtDay(iso) {
    return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(new Date(`${iso}T00:00:00`));
}
function PayrollScreen() {
    const { hasRole } = useAuth();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [weekIdx, setWeekIdx] = useState(0);
    const [toast, setToast] = useState(null);
    const [downloadError, setDownloadError] = useState(null);
    const [paidLocal, setPaidLocal] = useState(() => new Set());
    const [debtTarget, setDebtTarget] = useState(null);
    const [paymentAmount, setPaymentAmount] = useState('');
    const [paymentNote, setPaymentNote] = useState('');
    const flash = (msg) => { setToast(msg); window.setTimeout(() => setToast(null), 2200); };
    const periodsQuery = useQuery({
        queryKey: ['payroll-periods'],
        queryFn: () => api('/api/v1/payroll/periods'),
    });
    const periods = useMemo(() => [...(periodsQuery.data ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate)), [periodsQuery.data]);
    const weekCount = periods.length;
    const clampedIdx = weekCount ? Math.min(weekIdx, weekCount - 1) : 0;
    const periodSummary = periods[clampedIdx] ?? null;
    const selectedId = periodSummary?.id ?? null;
    const periodQuery = useQuery({
        queryKey: ['payroll-period', selectedId],
        enabled: Boolean(selectedId),
        queryFn: () => api(`/api/v1/payroll/periods/${selectedId}`),
    });
    const period = periodQuery.data;
    const locked = period?.status === 'LOCKED';
    const entries = period?.entries ?? [];
    const employeesQuery = useQuery({
        queryKey: ['payroll-employees'],
        queryFn: () => api('/api/v1/employees?active=true'),
    });
    const employeeById = useMemo(() => {
        const map = new Map();
        for (const e of employeesQuery.data ?? [])
            map.set(e.id, e);
        return map;
    }, [employeesQuery.data]);
    const debtQueries = useQueries({
        queries: entries.map((e) => ({
            queryKey: ['debt-balance', e.employeeId],
            queryFn: () => api(`/api/v1/payroll/employees/${e.employeeId}/debt-balance`),
        })),
    });
    const debtByEmployee = new Map();
    entries.forEach((e, i) => {
        const bal = debtQueries[i]?.data?.balance;
        if (typeof bal === 'number')
            debtByEmployee.set(e.employeeId, bal);
    });
    // Ephemeral pay check-offs are per-week; reset when the week changes.
    useEffect(() => { setPaidLocal(new Set()); }, [selectedId]);
    const compute = useMutation({
        mutationFn: () => api(`/api/v1/payroll/periods/${selectedId}/compute`, { method: 'POST' }),
        onSuccess: async () => { await invalidatePayroll(queryClient); },
    });
    const lock = useMutation({
        mutationFn: () => api(`/api/v1/payroll/periods/${selectedId}/lock`, { method: 'POST' }),
        onSuccess: async () => { await invalidatePayroll(queryClient); },
    });
    const unlock = useMutation({
        mutationFn: (reason) => api(`/api/v1/corrections/payroll-periods/${selectedId}/unlock`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
        }),
        onSuccess: async () => { await invalidatePayroll(queryClient); flash('Semana reabierta'); },
    });
    const createPeriod = useMutation({
        mutationFn: (startDate) => api('/api/v1/payroll/periods', {
            method: 'POST',
            body: JSON.stringify({ startDate }),
        }),
        onSuccess: async () => {
            setWeekIdx(0);
            await queryClient.invalidateQueries({ queryKey: ['payroll-periods'] });
            flash('Semana creada');
        },
    });
    const addAdjustment = useMutation({
        mutationFn: (values) => api(`/api/v1/payroll/periods/${selectedId}/adjustments`, {
            method: 'POST',
            body: JSON.stringify({ ...values, note: values.note || undefined }),
        }),
        onSuccess: async () => { await invalidatePayroll(queryClient); if (!locked)
            await compute.mutateAsync(); flash('Ajuste guardado'); },
    });
    const deleteAdjustment = useMutation({
        mutationFn: (id) => api(`/api/v1/payroll/adjustments/${id}`, { method: 'DELETE' }),
        onSuccess: async () => { await invalidatePayroll(queryClient); if (!locked)
            await compute.mutateAsync(); flash('Ajuste eliminado'); },
    });
    const recordDebtPayment = useMutation({
        mutationFn: () => {
            if (!debtTarget)
                throw new Error('No employee selected');
            const amount = Number(paymentAmount);
            if (!Number.isFinite(amount) || amount <= 0)
                throw new Error('Monto invalido');
            return api(`/api/v1/payroll/employees/${debtTarget.employeeId}/debt-payments`, {
                method: 'POST',
                body: JSON.stringify({ paymentDate: today, amount, note: paymentNote.trim() || undefined }),
            });
        },
        onSuccess: async () => {
            setDebtTarget(null);
            setPaymentAmount('');
            setPaymentNote('');
            await queryClient.invalidateQueries({ queryKey: ['debt-balance'] });
            await invalidatePayroll(queryClient);
            flash('Pago registrado');
        },
    });
    // Auto-compute an OPEN period so the week's totals appear immediately.
    useEffect(() => {
        if (period?.status === 'OPEN' && !compute.isPending)
            compute.mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [period?.id, period?.status]);
    const totalNet = entries.reduce((s, e) => s + e.netPay, 0);
    const totalCars = entries.reduce((s, e) => s + e.carsWashed, 0);
    const paidCount = locked ? entries.length : entries.filter((e) => paidLocal.has(e.employeeId)).length;
    const paidAmount = locked ? totalNet : entries.filter((e) => paidLocal.has(e.employeeId)).reduce((s, e) => s + e.netPay, 0);
    const allPaid = entries.length > 0 && paidCount === entries.length;
    const currentWeekStart = previousSunday(today);
    const hasCurrentWeek = periods.some((p) => p.startDate === currentWeekStart);
    const togglePaid = (employeeId) => setPaidLocal((prev) => {
        const next = new Set(prev);
        if (next.has(employeeId))
            next.delete(employeeId);
        else
            next.add(employeeId);
        return next;
    });
    const markAllPaid = () => setPaidLocal(new Set(entries.map((e) => e.employeeId)));
    const closeWeek = async () => {
        if (!selectedId)
            return;
        if (!window.confirm('Cerrar la semana y registrar los pagos? Ya no se podrá editar.'))
            return;
        try {
            if (period?.status === 'OPEN')
                await compute.mutateAsync();
            await lock.mutateAsync();
            markAllPaid();
            flash('Semana cerrada y pagos registrados');
        }
        catch {
            /* mutation error is surfaced via mutationError below */
        }
    };
    const downloadPayrollExport = async () => {
        if (!selectedId)
            return;
        setDownloadError(null);
        try {
            const auth = readStoredAuth();
            const response = await fetch(`/api/v1/payroll/periods/${selectedId}/export?format=xlsx`, {
                headers: auth?.accessToken ? { Authorization: `Bearer ${auth.accessToken}` } : {},
            });
            if (!response.ok) {
                const body = await response.json().catch(() => ({}));
                throw new Error(body.error || `Error ${response.status}`);
            }
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `nomina-${period?.startDate ?? selectedId}.xlsx`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
        }
        catch (error) {
            setDownloadError(error instanceof Error ? error.message : 'No se pudo descargar la nomina');
        }
    };
    const mutationError = compute.error || lock.error || unlock.error || addAdjustment.error || deleteAdjustment.error || createPeriod.error;
    return (_jsxs("div", { className: "nm-wrap", children: [toast && _jsx(Toast, { message: toast }), _jsx(PageHead, { title: "N\u00F3mina", subtitle: "Pago semanal de los lavadores \u00B7 domingo a s\u00E1bado", actions: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }, children: [weekCount > 0 && (_jsxs("div", { className: "nm-week", children: [_jsx("button", { onClick: () => setWeekIdx(() => Math.min(weekCount - 1, clampedIdx + 1)), disabled: clampedIdx >= weekCount - 1, title: "Semana anterior", "aria-label": "Semana anterior", children: _jsx("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M15 18l-6-6 6-6" }) }) }), _jsxs("div", { className: "nm-week__label", children: [_jsx("div", { className: "r", children: periodSummary ? `${nmFmtDay(periodSummary.startDate)} – ${nmFmtDay(periodSummary.endDate)}` : '—' }), _jsx("div", { className: "s", children: locked ? 'Cerrada' : 'En curso' })] }), _jsx("button", { onClick: () => setWeekIdx(() => Math.max(0, clampedIdx - 1)), disabled: clampedIdx <= 0, title: "Semana siguiente", "aria-label": "Semana siguiente", children: _jsx("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M9 18l6-6-6-6" }) }) })] })), !hasCurrentWeek && (_jsx(Button, { kind: "secondary", icon: _jsx(IPlus, { size: 16 }), disabled: createPeriod.isPending, onClick: () => createPeriod.mutate(currentWeekStart), children: "Crear semana actual" })), _jsx(Button, { kind: "secondary", icon: _jsx(IReports, { size: 16 }), disabled: !selectedId, testId: "payroll-export", onClick: () => void downloadPayrollExport(), children: "Exportar" })] }) }), mutationError && _jsx(ErrorMessage, { message: mutationError.message }), downloadError && _jsx(ErrorMessage, { message: downloadError }), weekCount === 0 ? (_jsx(EmptyState, { icon: _jsx(IPayroll, { size: 20 }), title: "Sin semanas de n\u00F3mina", description: "Crea la semana actual para calcular el pago de los lavadores.", tone: "info", cta: _jsx(Button, { kind: "primary", icon: _jsx(IPlus, { size: 16 }), disabled: createPeriod.isPending, onClick: () => createPeriod.mutate(currentWeekStart), children: "Crear semana actual" }) })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "nm-summary", children: [_jsxs("div", { className: "nm-summary__main", children: [_jsxs("div", { className: "nm-summary__eyebrow", children: [_jsx(ICalendar, { size: 13 }), " ", locked ? 'Nómina cerrada' : 'Total de la semana'] }), _jsxs("div", { className: "nm-summary__big", children: [_jsx("span", { className: "cur", children: "$" }), _jsx("span", { className: "num", children: Math.round(totalNet).toLocaleString('es-MX') })] }), _jsx("div", { className: "nm-summary__sub", children: locked
                                            ? `${entries.length} lavadores pagados${periodSummary ? ` · ${nmFmtDay(periodSummary.startDate)} – ${nmFmtDay(periodSummary.endDate)}` : ''}`
                                            : `${entries.length} lavadores · paga cuando cierres la semana` })] }), _jsxs("div", { className: "nm-summary__stats", children: [_jsxs("div", { className: "nm-summary__stat", children: [_jsx("div", { className: "v", children: nmCars(totalCars) }), _jsx("div", { className: "k", children: "Carros" })] }), _jsxs("div", { className: "nm-summary__stat", children: [_jsx("div", { className: "v", children: entries.length }), _jsx("div", { className: "k", children: "Lavadores" })] }), _jsxs("div", { className: "nm-summary__stat", children: [_jsxs("div", { className: "v", children: [paidCount, "/", entries.length] }), _jsx("div", { className: "k", children: "Pagados" })] })] })] }), _jsxs("div", { className: "nm-hint", children: [_jsx("span", { className: "ic", children: _jsx(IInfo, { size: 17 }) }), _jsxs("span", { children: ["Los pagos se calculan solos con la ", _jsx("b", { children: "comisi\u00F3n y el sueldo" }), " de cada lavador. T\u00FA solo capturas faltas, vales y bonos de la semana."] }), _jsxs("a", { href: "#", onClick: (e) => { e.preventDefault(); navigate('/catalogos'); }, children: [_jsx(ICatalog, { size: 13 }), " Abrir Cat\u00E1logos"] })] }), periodQuery.isLoading ? (_jsx("p", { className: "text-sm text-ink-400", children: "Cargando semana\u2026" })) : entries.length === 0 ? (_jsx(EmptyState, { icon: _jsx(IPayroll, { size: 20 }), title: "Sin lavadores en esta semana", description: "No hay tickets ni lavadores registrados para calcular.", tone: "info" })) : (_jsxs("div", { className: "pr-roster", children: [_jsxs("div", { className: "pr-roster__head", children: [_jsx("div", { children: "Lavador" }), _jsx("div", { className: "c-cars", children: "Carros" }), _jsx("div", { children: "C\u00E1lculo de la semana" }), _jsx("div", { className: "c-neto", children: "Neto" })] }), entries.map((entry) => (_jsx(PayrollRow, { entry: entry, employee: employeeById.get(entry.employeeId), periodStartDate: period.startDate, adjustments: (period?.adjustments ?? []).filter((a) => a.employeeId === entry.employeeId), days: (period?.days ?? []).filter((d) => d.employeeId === entry.employeeId), debtBalance: debtByEmployee.get(entry.employeeId), paid: locked || paidLocal.has(entry.employeeId), locked: locked, busy: addAdjustment.isPending || deleteAdjustment.isPending || compute.isPending, onTogglePaid: () => togglePaid(entry.employeeId), onAddAdjustment: (a) => addAdjustment.mutate({ employeeId: entry.employeeId, ...a }), onDeleteAdjustment: (id) => deleteAdjustment.mutate(id), onPayDebt: () => {
                                    const bal = debtByEmployee.get(entry.employeeId) ?? 0;
                                    setDebtTarget({ employeeId: entry.employeeId, employeeName: entry.employeeName, balance: bal });
                                    setPaymentAmount(String(bal));
                                    setPaymentNote('');
                                } }, entry.id)))] })), !locked && entries.length > 0 && (_jsxs("div", { className: "nm-paybar", children: [_jsxs("span", { className: "nm-paybar__txt", children: [_jsx("b", { children: paidCount }), " de ", _jsx("b", { children: entries.length }), " pagados \u00B7 faltan ", _jsx("b", { children: money(totalNet - paidAmount, 'MXN') })] }), _jsx("span", { className: "nm-paybar__prog", children: _jsx("i", { style: { width: `${entries.length ? (paidCount / entries.length) * 100 : 0}%` } }) }), _jsxs("div", { className: "nm-paybar__btns", children: [!allPaid && _jsxs("button", { className: "nm-paybar__ghost", onClick: markAllPaid, children: [_jsx(ICheck, { size: 15 }), " Marcar todos"] }), _jsxs("button", { className: "nm-paybar__close", onClick: () => void closeWeek(), disabled: compute.isPending || lock.isPending, "data-testid": "payroll-close-week", children: [_jsx(ILock, { size: 15 }), " Cerrar semana"] })] })] })), locked && (_jsxs("div", { style: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, padding: '6px 0 4px' }, children: [_jsxs("span", { className: "nm-closed", style: { fontSize: 13, padding: '8px 16px' }, children: [_jsx(ILock, { size: 14 }), " Esta semana ya est\u00E1 cerrada y pagada"] }), hasRole('DUENO') && (_jsx(ReasonAction, { kind: "ghost", size: "sm", pending: unlock.isPending, label: "Reabrir", pendingLabel: "Reabriendo\u2026", title: "Reabrir n\u00F3mina cerrada", prompt: "Vas a reabrir una semana de n\u00F3mina que ya estaba cerrada y pagada. La acci\u00F3n queda registrada en la bit\u00E1cora.", confirmLabel: "Reabrir n\u00F3mina", onConfirm: (reason) => unlock.mutate(reason) }))] }))] })), debtTarget && (_jsx(Modal, { title: `Pago de deuda — ${debtTarget.employeeName}`, narrow: true, onClose: () => { if (!recordDebtPayment.isPending)
                    setDebtTarget(null); }, children: _jsxs("div", { className: "p-6 space-y-4", children: [_jsxs("p", { className: "text-sm text-ink-600", children: ["Saldo actual: ", _jsx("span", { className: "font-semibold", children: money(debtTarget.balance, 'MXN') })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-sm font-medium text-ink-700", children: "Monto a pagar ($)" }), _jsx("input", { type: "number", inputMode: "decimal", min: "0.01", step: "0.01", className: "w-full", value: paymentAmount, onChange: (e) => setPaymentAmount(e.target.value), placeholder: String(debtTarget.balance), autoFocus: true }), _jsxs("span", { className: "mt-1 block text-[11px] text-ink-400", children: ["Fecha: ", today, " \u00B7 El monto se suma al fondo de caja."] })] }), _jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-sm font-medium text-ink-700", children: "Nota (opcional)" }), _jsx("input", { type: "text", className: "w-full", value: paymentNote, onChange: (e) => setPaymentNote(e.target.value), placeholder: "Ej. Devolvi\u00F3 en efectivo el viernes", maxLength: 500 })] }), recordDebtPayment.error && _jsx("p", { className: "text-sm text-red-600", children: recordDebtPayment.error.message }), _jsxs("div", { className: "flex justify-end gap-2 pt-2", children: [_jsx(Button, { kind: "ghost", onClick: () => setDebtTarget(null), disabled: recordDebtPayment.isPending, children: "Cancelar" }), _jsx(Button, { kind: "primary", onClick: () => recordDebtPayment.mutate(), disabled: !paymentAmount || Number(paymentAmount) <= 0 || recordDebtPayment.isPending, children: recordDebtPayment.isPending ? 'Guardando...' : 'Guardar pago' })] })] }) }))] }));
}
/** Inline ledger chip — kit v4 PayrollRow uses these instead of stacked rows. */
function LedgerChip({ label, value, tone, onDel, title, }) {
    return (_jsxs("span", { className: `pr-chip${tone ? ` ${tone}` : ''}`, title: title, children: [_jsx("span", { className: "lbl", children: label }), _jsx("span", { className: "v", children: value }), onDel && (_jsx("button", { type: "button", className: "pr-chip__del", onClick: onDel, title: "Quitar", "aria-label": "Quitar", children: _jsx(IX, { size: 10 }) }))] }));
}
/**
 * PayrollRow — kit-faithful tabular row inside the roster Panel.
 *
 * 4-col grid: Lavador / Carros / Cálculo de la semana (inline ledger chips) /
 * Neto + pay toggle. Below the row: optional QuickAdjust panel, debt strip,
 * "VER DÍAS" toggle with compact 7-col day grid.
 */
function PayrollRow({ entry, employee, periodStartDate, adjustments, days, debtBalance, paid, locked, busy, onTogglePaid, onAddAdjustment, onDeleteAdjustment, onPayDebt, }) {
    const [adjusting, setAdjusting] = useState(null);
    const [showDays, setShowDays] = useState(false);
    const isComm = employee ? employee.payrollType === 'COMMISSION' : entry.commissions > 0 || entry.baseSalary === 0;
    const venta = days.reduce((s, d) => s + d.ticketRevenue, 0);
    const baseSalaryNet = entry.baseSalary + entry.restDayPay - entry.absenceDeduction;
    const tone = nmTone(entry.employeeName);
    return (_jsxs("div", { className: `pr-row${paid ? ' paid' : ''}`, children: [_jsxs("div", { className: "pr-row__grid", children: [_jsxs("div", { className: "pr-id", children: [_jsx("span", { className: "pr-id__av", style: { background: tone }, children: nmInitials(entry.employeeName) }), _jsxs("div", { className: "pr-id__body", children: [_jsxs("div", { className: "pr-id__name", children: [_jsx("span", { children: entry.employeeName }), paid && (_jsxs("span", { className: "pr-id__paid", children: [_jsx(ICheck, { size: 10, stroke: 3 }), "PAGADO"] }))] }), _jsxs("div", { className: "pr-id__rule", children: [_jsxs("span", { className: "pay", children: [_jsx(ICash, { size: 11 }), isComm
                                                        ? _jsxs(_Fragment, { children: [employee ? `${employee.commissionRate}% ` : '', "comisi\u00F3n"] })
                                                        : _jsxs(_Fragment, { children: [money(employee ? employee.baseWeeklySalary : baseSalaryNet, 'MXN'), " base"] })] }), employee?.primaryShift && (_jsxs(_Fragment, { children: [_jsx("span", { className: "sep", children: "\u00B7" }), _jsx("span", { children: employee.primaryShift === 'MATUTINO' ? 'Matutino' : 'Vespertino' })] }))] })] })] }), _jsxs("div", { className: "pr-cars", children: [_jsxs("div", { className: "pr-cars__num", children: [_jsx(ICar, { size: 16 }), nmCars(entry.carsWashed)] }), _jsx("div", { className: "pr-cars__lbl", children: "carros" })] }), _jsxs("div", { className: "pr-ledger", children: [isComm ? (_jsx(LedgerChip, { label: "Comisi\u00F3n", value: money(entry.commissions, 'MXN'), title: `${employee ? `${employee.commissionRate}% ` : ''}de ${money(venta, 'MXN')} en ventas` })) : (_jsx(LedgerChip, { label: "Base", value: money(baseSalaryNet, 'MXN'), title: "Sueldo base semanal" })), !isComm && entry.carsBonus > 0 && (_jsx(LedgerChip, { label: "Bono carros", value: `+${money(entry.carsBonus, 'MXN')}`, tone: "good", title: "Bono por carros lavados" })), adjustments.map((a) => (_jsx(LedgerChip, { label: a.concept, value: `${a.type === 'EARNING' ? '+' : '−'}${money(a.amount, 'MXN')}`, tone: a.type === 'EARNING' ? 'good' : 'bad', title: a.note ? `${a.concept}: ${a.note}` : a.concept, onDel: !locked && !busy ? () => onDeleteAdjustment(a.id) : undefined }, a.id))), entry.advancesDeducted > 0 && (_jsx(LedgerChip, { label: "Vale", value: `−${money(entry.advancesDeducted, 'MXN')}`, tone: "bad", title: "Abono al vale del lavador" })), !locked && (_jsxs("div", { className: "pr-trigger", children: [_jsx("button", { type: "button", className: `add${adjusting === 'EARNING' ? ' on' : ''}`, onClick: () => setAdjusting((t) => (t === 'EARNING' ? null : 'EARNING')), title: "Extra / bono", "aria-label": "Agregar extra o bono", children: _jsx(IPlus, { size: 13, stroke: 2.4 }) }), _jsx("button", { type: "button", className: `sub${adjusting === 'DEDUCTION' ? ' on' : ''}`, onClick: () => setAdjusting((t) => (t === 'DEDUCTION' ? null : 'DEDUCTION')), title: "Falta / vale", "aria-label": "Agregar falta o vale", children: "\u2212" })] }))] }), _jsxs("div", { className: "pr-neto", children: [_jsx("div", { className: "pr-neto__amt", children: money(entry.netPay, 'MXN') }), _jsx("button", { type: "button", className: `pr-neto__btn${paid ? ' done' : ''}`, onClick: onTogglePaid, disabled: locked && !paid, children: paid ? _jsxs(_Fragment, { children: [_jsx(ICheck, { size: 12, stroke: 2.6 }), "Pagado"] }) : 'Marcar pagado' })] })] }), adjusting && !locked && (_jsx(QuickAdjust, { type: adjusting, busy: busy, onAdd: (a) => { onAddAdjustment(a); setAdjusting(null); }, onClose: () => setAdjusting(null) })), (debtBalance ?? 0) > 0 && (_jsxs("div", { className: "pr-debt", children: [_jsxs("span", { children: ["Debe ", _jsx("span", { className: "amt", children: money(debtBalance ?? 0, 'MXN') }), " de vales"] }), _jsx("button", { type: "button", onClick: onPayDebt, children: "Registrar pago" })] })), _jsxs("div", { className: "pr-days", children: [_jsxs("button", { type: "button", className: `pr-days__toggle${showDays ? ' open' : ''}`, onClick: () => setShowDays((v) => !v), children: [showDays ? 'OCULTAR DÍAS' : 'VER DÍAS', _jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M6 9l6 6 6-6" }) })] }), showDays && _jsx(PayrollDayStrip, { periodStartDate: periodStartDate, days: days, entry: entry })] })] }));
}
/** Compact 7-col day strip (Dom→Sáb) — kit pattern.
 *
 * Faltas live on the AttendanceRecord, not PayrollDay. PayrollDay only knows
 * carros + ticketRevenue, so a zero-sales day can mean either "lavador worked
 * but didn't get any tickets" or "lavador didn't show". We don't have enough
 * info to distinguish here — so show the carros count (with 0 for empty days)
 * and let the Asistencia screen be the source of truth for absences.
 */
function PayrollDayStrip({ periodStartDate, days, entry, }) {
    const byDate = new Map();
    for (const d of days)
        byDate.set(d.workDate, d);
    void entry;
    return (_jsx("div", { className: "pr-days__grid", children: NM_DOW.map((dow, i) => {
            const dateStr = nmAddDays(periodStartDate, i);
            const rec = byDate.get(dateStr);
            const isRest = !rec;
            return (_jsxs("div", { className: `pr-day${isRest ? ' rest' : ''}`, title: dateStr + (rec ? ` · ${rec.carsWashed} carros · ${money(rec.ticketRevenue, 'MXN')}` : ' · sin actividad'), children: [_jsx("div", { className: "pr-day__dow", children: dow }), _jsx("div", { className: "pr-day__num", children: isRest ? '·' : rec.carsWashed })] }, i));
        }) }));
}
function QuickAdjust({ type, busy, onAdd, onClose }) {
    const isAdd = type === 'EARNING';
    const reasons = isAdd ? NM_REASONS_ADD : NM_REASONS_SUB;
    const [reason, setReason] = useState(reasons[0]);
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const ref = useRef(null);
    useEffect(() => { ref.current?.focus(); }, []);
    const submit = () => {
        const amt = Number(amount);
        if (!amt || amt <= 0)
            return;
        onAdd({ type, concept: reason, amount: amt, note: note.trim() });
    };
    return (_jsxs("div", { className: `pr-adjust ${isAdd ? 'add' : 'sub'}`, children: [_jsxs("div", { className: "pr-adjust__reasons", children: [reasons.map((r) => (_jsx("button", { type: "button", className: `pr-adjust__reason${reason === r ? ' on' : ''}`, onClick: () => setReason(r), children: r }, r))), _jsxs("div", { className: "pr-adjust__money", children: [_jsxs("span", { className: "moneyin", children: [_jsx("span", { className: "cur", children: "$" }), _jsx("input", { ref: ref, type: "number", inputMode: "decimal", min: "0", placeholder: "0", value: amount, onChange: (e) => setAmount(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter')
                                            submit(); if (e.key === 'Escape')
                                            onClose(); } })] }), _jsx("button", { type: "button", className: "pr-adjust__add", onClick: submit, disabled: busy, children: "Agregar" }), _jsx("button", { type: "button", className: "pr-adjust__close", onClick: onClose, "aria-label": "Cerrar", children: _jsx(IX, { size: 13 }) })] })] }), isAdd && (_jsxs("div", { className: "pr-adjust__note", children: [_jsx("span", { className: "lbl", children: "\u00BFPor qu\u00E9?" }), _jsx("input", { type: "text", value: note, placeholder: "Motivo del bono \u2014 ej. cubri\u00F3 turno extra (opcional)", onChange: (e) => setNote(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter')
                            submit(); if (e.key === 'Escape')
                            onClose(); } })] }))] }));
}
function previousSunday(dateString) {
    const date = new Date(`${dateString}T00:00:00`);
    const day = date.getDay();
    date.setDate(date.getDate() - day);
    return date.toISOString().slice(0, 10);
}
async function invalidatePayroll(queryClient) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['payroll-periods'] }),
        queryClient.invalidateQueries({ queryKey: ['payroll-period'] }),
        queryClient.invalidateQueries({ queryKey: ['debt-balance'] }),
    ]);
}
function CashInput({ label, name, form, }) {
    return (_jsx(TextField, { label: label, children: _jsx("input", { type: "number", inputMode: "numeric", min: 0, step: 1, ...form.register(name), "data-testid": `cash-input-${String(name)}` }) }));
}
function calculateCashCount(values) {
    return (Number(values.bills1000 || 0) * 1000 +
        Number(values.bills500 || 0) * 500 +
        Number(values.bills200 || 0) * 200 +
        Number(values.bills100 || 0) * 100 +
        Number(values.bills50 || 0) * 50 +
        Number(values.bills20 || 0) * 20 +
        Number(values.coins10 || 0) * 10 +
        Number(values.coins5 || 0) * 5 +
        Number(values.coins2 || 0) * 2 +
        Number(values.coins1 || 0) +
        Number(values.coins05 || 0) * 0.5 +
        Number(values.morrallaTotal || 0));
}
const packageSchema = z.object({
    shiftId: z.coerce.number().positive('Selecciona un turno'),
    washesIncluded: z.coerce.number().int().min(1, 'Mínimo 1'),
    amount: z.coerce.number().min(0.01, 'Mínimo $0.01'),
    paymentMethod: z.enum(['CASH', 'CARD', 'TRANSFER']).default('CASH'),
    notes: z.string().max(500).optional(),
});
function PrepaidPackageScreen() {
    const queryClient = useQueryClient();
    const [toast, setToast] = useState(null);
    const [calcServiceId, setCalcServiceId] = useState(0);
    const [calcSizeId, setCalcSizeId] = useState(0);
    const data = usePhaseData();
    const effectiveBusinessDay = data.currentBusinessDay ?? data.businessDays.data?.[0];
    const openShifts = (data.shifts.data ?? []).filter((s) => s.status === 'OPEN');
    const form = useForm({
        resolver: zodResolver(packageSchema),
        defaultValues: { shiftId: 0, washesIncluded: 10, amount: 0, paymentMethod: 'CASH', notes: '' },
    });
    const watchedWashes = form.watch('washesIncluded');
    const services = data.services.data ?? [];
    const vehicleSizes = data.sizes.data ?? [];
    const matchedPrice = (data.prices.data ?? []).find((p) => p.serviceTypeId === calcServiceId && p.vehicleSizeId === calcSizeId);
    const suggestedAmount = matchedPrice ? Math.round(matchedPrice.amount * Number(watchedWashes) * 100) / 100 : null;
    useEffect(() => {
        if (openShifts[0]?.id && !form.getValues('shiftId')) {
            form.setValue('shiftId', openShifts[0].id);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openShifts[0]?.id]);
    const packages = useQuery({
        queryKey: ['prepaid-packages', effectiveBusinessDay?.id],
        enabled: Boolean(effectiveBusinessDay?.id),
        queryFn: () => api(`/api/v1/prepaid-packages?business_day_id=${effectiveBusinessDay.id}`),
    });
    const save = useMutation({
        mutationFn: (values) => api('/api/v1/prepaid-packages', {
            method: 'POST',
            body: JSON.stringify({
                businessDayId: effectiveBusinessDay?.id,
                shiftId: Number(values.shiftId),
                washesIncluded: Number(values.washesIncluded),
                amount: Number(values.amount),
                currency: 'MXN',
                paymentMethod: values.paymentMethod,
                notes: values.notes?.trim() || undefined,
            }),
        }),
        onSuccess: async () => {
            form.reset({ shiftId: openShifts[0]?.id ?? 0, washesIncluded: 10, amount: 0, paymentMethod: 'CASH', notes: '' });
            await queryClient.invalidateQueries({ queryKey: ['prepaid-packages'] });
            setToast('Paquete registrado');
        },
    });
    const disabledReason = !effectiveBusinessDay
        ? 'No hay dia de trabajo para hoy.'
        : openShifts.length === 0
            ? 'No hay turno abierto.'
            : null;
    const list = packages.data ?? [];
    const totalHoy = list.reduce((sum, p) => sum + p.amount, 0);
    return (_jsxs("section", { className: "space-y-5", children: [toast && _jsx(Toast, { message: toast }), _jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [_jsxs("div", { className: "tl2-page-header__eyebrow", children: [_jsx("span", { className: "dot" }), "PRE-PAGO \u00B7 ", effectiveBusinessDay?.businessDate ?? 'sin día'] }), _jsx("h1", { className: "tl2-page-header__title", children: "Paquetes prepagados" }), _jsx("p", { className: "tl2-page-header__subtitle", children: "Vende el paquete una vez. Captura los lavados individuales como cortes\u00EDa." })] }), _jsx("div", { className: "tl2-page-header__right", children: _jsxs("div", { className: "rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/80 to-white px-4 py-3", children: [_jsx("p", { className: "text-[10.5px] font-semibold uppercase tracking-[0.12em] text-violet-700", children: "Cobrado hoy" }), _jsx("p", { className: "font-display mt-1 text-[24px] font-bold leading-none tracking-[-0.02em] text-ink-900 tabular-nums", children: money(totalHoy, 'MXN') }), _jsxs("p", { className: "mt-1 text-[11px] text-ink-400", children: [list.length, " paquete", list.length === 1 ? '' : 's'] })] }) })] }), disabledReason && (_jsx("div", { className: "rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900", children: disabledReason })), _jsxs("div", { className: "grid gap-5 xl:grid-cols-[400px_1fr]", children: [_jsx(Panel, { title: "Vender paquete", children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((v) => save.mutate(v)), children: [_jsx(SelectField, { label: "Turno", error: form.formState.errors.shiftId?.message, children: _jsxs("select", { ...form.register('shiftId'), disabled: Boolean(disabledReason), children: [_jsx("option", { value: 0, children: "Selecciona turno" }), openShifts.map((s) => (_jsx("option", { value: s.id, children: s.shiftType === 'MATUTINO' ? 'Mañana' : 'Tarde' }, s.id)))] }) }), _jsxs("div", { className: "rounded-xl border border-violet-100 bg-violet-50/60 p-3 space-y-2", children: [_jsx("p", { className: "text-xs font-semibold text-violet-700 uppercase tracking-wide", children: "Calculadora rapida" }), _jsxs("div", { className: "grid grid-cols-2 gap-2", children: [_jsx(SelectField, { label: "Servicio", children: _jsxs("select", { value: calcServiceId, onChange: (e) => setCalcServiceId(Number(e.target.value)), children: [_jsx("option", { value: 0, children: "Selecciona..." }), services.filter((s) => s.active).map((s) => (_jsx("option", { value: s.id, children: s.name }, s.id)))] }) }), _jsx(SelectField, { label: "Tama\u00F1o", children: _jsxs("select", { value: calcSizeId, onChange: (e) => setCalcSizeId(Number(e.target.value)), children: [_jsx("option", { value: 0, children: "Selecciona..." }), vehicleSizes.filter((s) => s.active).map((s) => (_jsx("option", { value: s.id, children: s.name }, s.id)))] }) })] }), matchedPrice && (_jsxs("div", { className: "flex items-center justify-between rounded-lg bg-white border border-violet-200 px-3 py-2", children: [_jsxs("span", { className: "text-sm text-violet-700", children: [watchedWashes, " \u00D7 ", money(matchedPrice.amount, 'MXN'), " =", _jsx("strong", { className: "ml-1 text-violet-900", children: money(suggestedAmount, 'MXN') })] }), _jsx("button", { type: "button", className: "text-xs font-semibold text-violet-700 hover:text-violet-900 underline underline-offset-2", onClick: () => form.setValue('amount', suggestedAmount), children: "Usar precio" })] })), calcServiceId > 0 && calcSizeId > 0 && !matchedPrice && (_jsx("p", { className: "text-xs text-amber-600", children: "Sin precio configurado para esta combinacion." }))] }), _jsxs("div", { className: "grid grid-cols-2 gap-4", children: [_jsx(TextField, { label: "Lavadas incluidas", error: form.formState.errors.washesIncluded?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 1, ...form.register('washesIncluded') }) }), _jsx(TextField, { label: "Monto cobrado ($)", error: form.formState.errors.amount?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0.01, step: 0.01, ...form.register('amount') }) })] }), _jsx(SelectField, { label: "Forma de pago", error: form.formState.errors.paymentMethod?.message, children: _jsxs("select", { ...form.register('paymentMethod'), children: [_jsx("option", { value: "CASH", children: "Efectivo" }), _jsx("option", { value: "TRANSFER", children: "Dep\u00F3sito" })] }) }), _jsx(TextField, { label: "Notas (opcional)", error: form.formState.errors.notes?.message, children: _jsx("input", { placeholder: "Ej. Cliente VIP, 10+3", ...form.register('notes') }) }), save.error && _jsx(ErrorMessage, { message: save.error.message }), _jsx(Button, { kind: "go", size: "lg", type: "submit", block: true, disabled: save.isPending || Boolean(disabledReason), children: save.isPending ? 'Guardando...' : 'Registrar venta' })] }) }), _jsxs(Panel, { title: "Vendidos hoy", subtitle: list.length > 0 ? `${list.length} paquete${list.length === 1 ? '' : 's'} · ${money(totalHoy, 'MXN')}` : undefined, children: [packages.isLoading && _jsx("p", { className: "text-sm text-ink-400", children: "Cargando..." }), list.length === 0 && !packages.isLoading && (_jsxs("div", { className: "flex flex-col items-center justify-center py-10 text-center", children: [_jsx("div", { className: "mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-ink-50", children: _jsx("svg", { className: "h-5 w-5 text-ink-400", fill: "none", stroke: "currentColor", strokeWidth: 1.6, viewBox: "0 0 24 24", children: _jsx("path", { d: "M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z", strokeLinecap: "round", strokeLinejoin: "round" }) }) }), _jsx("p", { className: "text-[14px] font-semibold text-ink-700", children: "A\u00FAn no se venden paquetes hoy." }), _jsx("p", { className: "mt-1 text-[12.5px] text-ink-400", children: "Usa el formulario para registrar la primera venta." })] })), list.length > 0 && (_jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { className: "w-16", children: "Hora" }), _jsx("th", { children: "Lavadas" }), _jsx("th", { className: "r", children: "Monto" }), _jsx("th", { children: "Pago" }), _jsx("th", { children: "Notas" })] }) }), _jsx("tbody", { children: list.map((pkg) => (_jsxs("tr", { children: [_jsx("td", { className: "font-mono text-[12px] text-ink-500 tabular-nums", children: new Date(pkg.occurredAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false }) }), _jsx("td", { children: _jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-0.5 text-[12px] font-bold text-violet-700", children: [pkg.washesIncluded, " lavadas"] }) }), _jsx("td", { className: "r font-display text-[15px] font-bold text-violet-700 tabular-nums", children: money(pkg.amount, 'MXN') }), _jsx("td", { children: pkg.paymentMethod === 'CARD'
                                                            ? _jsx(Pill, { tone: "info", dot: false, children: "Tarjeta" })
                                                            : pkg.paymentMethod === 'TRANSFER'
                                                                ? _jsx(Pill, { tone: "warn", dot: false, children: "Dep\u00F3sito" })
                                                                : _jsx(Pill, { tone: "gray", dot: false, children: "Efectivo" }) }), _jsx("td", { className: "text-[12.5px] text-ink-500", children: pkg.notes || '-' })] }, pkg.id))) })] }) }))] })] })] }));
}
function TicketsBrowser() {
    const queryClient = useQueryClient();
    const { hasRole } = useAuth();
    const data = usePhaseData();
    const effectiveBusinessDay = data.currentBusinessDay ?? data.businessDays.data?.[0];
    const [query, setQuery] = useState('');
    const [notaLookup, setNotaLookup] = useState('');
    const [status, setStatus] = useState('ACTIVE');
    const [selected, setSelected] = useState(null);
    const [editing, setEditing] = useState(false);
    const [voiding, setVoiding] = useState(null);
    const closeDetail = () => { setSelected(null); setEditing(false); };
    // Live clock for header
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 60_000);
        return () => clearInterval(id);
    }, []);
    const clockStr = now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    const openShifts = (data.shifts.data ?? []).filter((s) => s.status === 'OPEN');
    const tickets = useQuery({
        queryKey: ['tickets', effectiveBusinessDay?.id, status],
        enabled: Boolean(effectiveBusinessDay?.id) && !notaLookup.trim(),
        queryFn: () => api(`/api/v1/tickets?business_day_id=${effectiveBusinessDay.id}&status=${status}`),
    });
    // Fetch counters for both statuses so the tab badges + snapshot strip stay live
    const activeCount = useQuery({
        queryKey: ['tickets', effectiveBusinessDay?.id, 'ACTIVE'],
        enabled: Boolean(effectiveBusinessDay?.id),
        queryFn: () => api(`/api/v1/tickets?business_day_id=${effectiveBusinessDay.id}&status=ACTIVE`),
    });
    const voidedCount = useQuery({
        queryKey: ['tickets', effectiveBusinessDay?.id, 'VOIDED'],
        enabled: Boolean(effectiveBusinessDay?.id),
        queryFn: () => api(`/api/v1/tickets?business_day_id=${effectiveBusinessDay.id}&status=VOIDED`),
    });
    const notaResult = useQuery({
        queryKey: ['tickets', 'nota', notaLookup.trim()],
        enabled: Boolean(notaLookup.trim()),
        queryFn: () => api(`/api/v1/tickets?nota_number=${encodeURIComponent(notaLookup.trim())}`),
    });
    const activeSource = notaLookup.trim() ? notaResult : tickets;
    const filtered = (activeSource.data ?? []).filter((ticket) => {
        if (notaLookup.trim())
            return true;
        const haystack = `${ticket.notaNumber} ${ticket.internalRef ?? ''} ${ticket.vehicleDescription ?? ''} ${ticket.serviceTypeName} ${ticket.vehicleSizeName} ${ticket.assignments.map((a) => a.employeeName).join(' ')}`
            .toLowerCase();
        return haystack.includes(query.toLowerCase());
    });
    const activeList = activeCount.data ?? [];
    const voidedList = voidedCount.data ?? [];
    // Sum over non-courtesy only. Legacy comp tickets carry a non-zero
    // price_amount (the would-be charge before the $0 rule was enforced); if we
    // summed those into "cobrado" we'd inflate the day's apparent revenue and
    // skew Importe promedio (paid sum + phantom comp) / (paid count).
    const billableList = activeList.filter((t) => !t.courtesy);
    const totalCobrado = billableList.reduce((sum, t) => sum + t.priceAmount, 0);
    const importePromedio = billableList.length > 0 ? totalCobrado / billableList.length : 0;
    const animActiveCount = useCountUp(activeList.length);
    const animVoidedCount = useCountUp(voidedList.length);
    const animTotalCobrado = useCountUp(totalCobrado);
    const animImportePromedio = useCountUp(importePromedio);
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHeaderV2, { eyebrow: `OPERACIÓN · ${effectiveBusinessDay?.businessDate ?? 'sin día abierto'}`, eyebrowDot: true, title: "Tickets", subtitle: "Captura, busca y revisa los tickets del d\u00EDa. Toca un rengl\u00F3n para abrir la nota.", actions: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10 }, children: [_jsxs("div", { style: {
                                display: 'inline-flex', alignItems: 'center', gap: 8,
                                padding: '6px 12px', borderRadius: 10,
                                border: '1px solid var(--border-soft)', background: '#fff',
                            }, children: [_jsx("span", { style: { width: 8, height: 8, borderRadius: 999, background: 'var(--brand-green-bright)', boxShadow: '0 0 6px rgba(34,197,94,0.7)' } }), _jsx("div", { style: { fontSize: 11, fontWeight: 700, color: 'var(--ink-500)', textTransform: 'uppercase', letterSpacing: '0.06em' }, children: openShifts[0]?.shiftType === 'MATUTINO' ? 'Matutino' : openShifts[0]?.shiftType === 'VESPERTINO' ? 'Vespertino' : 'Sin turno' }), _jsx("span", { className: "tl2-mono-display", style: { fontSize: 13.5, fontWeight: 700, color: 'var(--ink-900)' }, children: clockStr })] }), _jsxs(NavLink, { to: "/tickets/nuevo", className: "tl-btn tl-btn-primary", children: [_jsx(IPlus, { size: 14, stroke: 2.4 }), " Nuevo ticket"] })] }) }), _jsxs("div", { style: { display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr', gap: 12 }, children: [_jsxs("div", { style: {
                            position: 'relative', overflow: 'hidden', borderRadius: 14,
                            background: 'radial-gradient(120% 100% at 100% 0%, rgba(34,197,94,0.18), transparent 55%), linear-gradient(135deg, #0f0820 0%, #1a0f2e 40%, #1f3a2e 100%)',
                            color: '#fff', padding: '16px 18px',
                            boxShadow: '0 16px 32px -16px rgba(15,23,42,0.45)',
                        }, children: [_jsx("div", { "aria-hidden": true, style: { position: 'absolute', inset: 0, opacity: 0.06, backgroundImage: 'radial-gradient(rgba(255,255,255,0.85) 1px, transparent 1px)', backgroundSize: '22px 22px' } }), _jsxs("div", { style: { position: 'relative' }, children: [_jsx("div", { style: { fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(255,255,255,0.50)' }, children: "TOTAL COBRADO HOY" }), _jsxs("div", { className: "tl2-mono-display", style: { marginTop: 8, fontFamily: 'var(--font-display)', fontSize: 38, fontWeight: 800, letterSpacing: '-0.035em', color: '#fff', lineHeight: 1 }, children: [_jsx("span", { style: { color: 'rgba(255,255,255,0.45)', fontSize: 18, marginRight: 4 }, children: "$" }), Math.round(animTotalCobrado).toLocaleString('es-MX')] }), _jsx("div", { style: { marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }, children: _jsxs("span", { style: { background: 'rgba(255,255,255,0.10)', color: 'rgba(255,255,255,0.80)', padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 700 }, children: [billableList.length, " con cobro"] }) })] })] }), _jsx(KpiV2, { label: "Activos", value: String(Math.round(animActiveCount)), tone: "good", sub: "cobrados + cortes\u00EDa" }), _jsx(KpiV2, { label: "Cancelados", value: String(Math.round(animVoidedCount)), tone: "bad", sub: "anulados hoy" }), _jsx(KpiV2, { label: "Importe promedio", value: billableList.length > 0 ? money(animImportePromedio, 'MXN') : '—', sub: billableList.length > 0 ? `${billableList.length} con cobro` : 'sin tickets cobrados' })] }), _jsxs("div", { className: "tl-panel overflow-hidden", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2 border-b border-border-soft px-4 py-3", children: [_jsxs("button", { type: "button", onClick: () => setStatus('ACTIVE'), disabled: Boolean(notaLookup.trim()), className: `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150 ${status === 'ACTIVE'
                                    ? 'bg-ink-900 text-white shadow-sm'
                                    : 'bg-ink-50 text-ink-600 hover:bg-ink-100'} disabled:opacity-50`, children: ["Activos", _jsx("span", { className: `inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${status === 'ACTIVE' ? 'bg-white/20 text-white' : 'bg-white text-ink-500'}`, children: activeList.length })] }), _jsxs("button", { type: "button", onClick: () => setStatus('VOIDED'), disabled: Boolean(notaLookup.trim()), className: `inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all duration-150 ${status === 'VOIDED'
                                    ? 'bg-rose-600 text-white shadow-sm'
                                    : 'bg-ink-50 text-ink-600 hover:bg-rose-50 hover:text-rose-700'} disabled:opacity-50`, children: ["Cancelados", _jsx("span", { className: `inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold ${status === 'VOIDED' ? 'bg-white/20 text-white' : 'bg-white text-ink-500'}`, children: voidedList.length })] })] }), _jsxs("div", { className: "grid gap-3 p-4 md:grid-cols-[2fr_1.4fr]", children: [_jsxs("div", { className: "relative", children: [_jsxs("svg", { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: [_jsx("circle", { cx: "11", cy: "11", r: "7" }), _jsx("path", { d: "M21 21l-4.35-4.35", strokeLinecap: "round" })] }), _jsx("input", { className: "tl-input pl-9", value: query, onChange: (event) => { setQuery(event.target.value); setNotaLookup(''); }, placeholder: "Buscar por veh\u00EDculo, servicio o lavador\u2026", disabled: Boolean(notaLookup.trim()) })] }), _jsxs("div", { className: "relative", children: [_jsx("span", { className: "absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[12px] font-bold text-ink-400", children: "#" }), _jsx("input", { className: "tl-input pl-7 font-mono text-[12.5px]", value: notaLookup, onChange: (event) => { setNotaLookup(event.target.value); setQuery(''); }, placeholder: "Buscar por nota (ej. 20260521-0042)" })] })] })] }), _jsx("div", { className: "tl-panel overflow-hidden", children: _jsx("div", { className: "overflow-x-auto", children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { className: "w-16", children: "Hora" }), _jsx("th", { children: "Nota" }), _jsx("th", { children: "Veh\u00EDculo" }), _jsx("th", { children: "Servicio" }), _jsx("th", { children: "Lavadores" }), _jsx("th", { className: "r", children: "Importe" }), _jsx("th", { children: "Pago" }), _jsx("th", { children: "Estado" }), _jsx("th", { className: "r", children: "Acciones" })] }) }), _jsxs("tbody", { children: [activeSource.isLoading && filtered.length === 0 && (Array.from({ length: 5 }).map((_, i) => (_jsx("tr", { children: _jsx("td", { colSpan: 9, className: "!py-2.5", children: _jsx("span", { className: "tl-metric-skeleton", style: { display: 'block', height: 24, width: '100%' } }) }) }, `skel-${i}`)))), filtered.map((ticket) => {
                                        const occurred = ticket.occurredAt ?? ticket.createdAt;
                                        const timeStr = new Date(occurred).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
                                        const lavadorNames = ticket.assignments.map((a) => a.employeeName);
                                        return (_jsxs("tr", { onClick: () => setSelected(ticket), className: "cursor-pointer", children: [_jsx("td", { className: "font-mono text-[12px] text-ink-500 tabular-nums", children: timeStr }), _jsxs("td", { className: "font-semibold", children: [ticket.internalRef || ticket.notaNumber, ticket.internalRef && (_jsx("p", { className: "mt-0.5 font-mono text-[11px] font-normal text-ink-400", children: ticket.notaNumber }))] }), _jsxs("td", { children: [_jsx("span", { children: ticket.vehicleDescription || '-' }), ticket.notes && _jsx("p", { className: "mt-0.5 max-w-[28ch] truncate text-[11px] text-ink-400", children: ticket.notes })] }), _jsxs("td", { className: "text-[12.5px]", children: [ticket.serviceTypeName, " / ", ticket.vehicleSizeName] }), _jsx("td", { children: _jsxs("div", { className: "inline-flex items-center gap-2", children: [_jsx(Avatars, { names: lavadorNames, max: 3 }), _jsx("span", { className: "text-[11.5px] text-ink-600", children: lavadorNames.length === 0
                                                                    ? _jsx("em", { className: "italic text-ink-400", children: "\u2014" })
                                                                    : lavadorNames.length === 1
                                                                        ? lavadorNames[0].split(' ')[0]
                                                                        : `${lavadorNames.length} lavadores` })] }) }), _jsx("td", { className: "r font-semibold tabular-nums", children: ticket.courtesy ? _jsx("span", { className: "italic text-amber-600", children: "GRATIS" }) : money(ticket.priceAmount, ticket.currency) }), _jsx("td", { children: _jsx(PaymentPill, { ticket: ticket }) }), _jsx("td", { children: _jsx(TicketStatusPill, { ticket: ticket }) }), _jsx("td", { className: "r", onClick: (e) => e.stopPropagation(), children: _jsxs("div", { className: "inline-flex items-center gap-1", children: [_jsx("button", { type: "button", title: "Ver / editar", onClick: () => setSelected(ticket), className: "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 transition-colors hover:bg-violet-50 hover:text-violet-700", children: _jsxs("svg", { className: "h-4 w-4", fill: "none", stroke: "currentColor", strokeWidth: 1.8, viewBox: "0 0 24 24", children: [_jsx("path", { d: "M1.5 12s4-7.5 10.5-7.5S22.5 12 22.5 12s-4 7.5-10.5 7.5S1.5 12 1.5 12z" }), _jsx("circle", { cx: "12", cy: "12", r: "2.5" })] }) }), ticket.status === 'ACTIVE' && (_jsx("button", { type: "button", title: "Cancelar", "aria-label": "Cancelar", onClick: () => setVoiding(ticket), className: "inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 transition-colors hover:bg-rose-50 hover:text-rose-700", children: _jsx("svg", { className: "h-4 w-4", fill: "none", stroke: "currentColor", strokeWidth: 2, viewBox: "0 0 24 24", children: _jsx("path", { d: "M6 6l12 12M6 18L18 6", strokeLinecap: "round" }) }) }))] }) })] }, ticket.id));
                                    }), filtered.length === 0 && !activeSource.isLoading && (_jsx("tr", { children: _jsx("td", { colSpan: 9, className: "!p-0", children: _jsx(EmptyState, { icon: (_jsx("svg", { className: "h-5 w-5", fill: "none", stroke: "currentColor", strokeWidth: 1.6, viewBox: "0 0 24 24", children: _jsx("path", { d: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2", strokeLinecap: "round", strokeLinejoin: "round" }) })), title: "No hay tickets para estos filtros", description: notaLookup.trim()
                                                    ? 'Revisa el número de nota e intenta de nuevo.'
                                                    : query
                                                        ? 'Ajusta la búsqueda o cambia el estado.'
                                                        : 'Captura el primer ticket del turno.', cta: !notaLookup.trim() && !query
                                                    ? _jsx(NavLink, { to: "/tickets/nuevo", className: "tl-btn tl-btn-primary tl-btn-sm", children: "+ Nuevo ticket" })
                                                    : undefined }) }) }))] })] }) }) }), selected && (_jsx(Modal, { title: editing ? `Editar ticket ${selected.notaNumber}` : `Ticket ${selected.notaNumber}`, onClose: closeDetail, children: editing ? (_jsx(TicketWorkspace, { mode: "edit", ticket: selected, onSaved: closeDetail, readOnly: !hasRole('GERENTE') })) : (_jsx(TicketDetail, { ticket: selected, canEdit: hasRole('GERENTE'), onEdit: () => setEditing(true), onVoid: () => { setVoiding(selected); setSelected(null); setEditing(false); } })) })), voiding && (_jsx(VoidDialog, { ticket: voiding, onClose: () => setVoiding(null), onVoided: async () => {
                    await queryClient.invalidateQueries({ queryKey: ['tickets'] });
                    setVoiding(null);
                } }))] }));
}
function VoidDialog({ ticket, onClose, onVoided }) {
    const form = useForm({ resolver: zodResolver(voidSchema), defaultValues: { reason: '' } });
    const mutation = useMutation({
        mutationFn: (values) => api(`/api/v1/tickets/${ticket.id}/void`, {
            method: 'POST',
            body: JSON.stringify(values),
        }),
        onSuccess: onVoided,
    });
    return (_jsx(Modal, { title: "Cancelar ticket", onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx("p", { className: "text-[13.5px] text-ink-500 mt-0.5", children: "El ticket queda guardado como cancelado y no cuenta para ingresos." }), _jsx(TextField, { label: "Motivo", error: form.formState.errors.reason?.message, children: _jsx("textarea", { rows: 4, placeholder: "Ej. Capturado por error", ...form.register('reason') }) }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { kind: "ghost", onClick: onClose, children: "Volver" }), _jsx(Button, { kind: "danger", type: "submit", children: "Confirmar cancelaci\u00F3n" })] })] }) }));
}
function ExpenseModal({ data, onClose, editing }) {
    const queryClient = useQueryClient();
    const openShift = (data.shifts.data ?? []).find((shift) => shift.status === 'OPEN');
    const isEdit = Boolean(editing);
    const form = useForm({
        resolver: zodResolver(expenseSchema),
        defaultValues: editing
            ? { expenseDate: editing.expenseDate, category: editing.category, amount: editing.amount, description: editing.description ?? '' }
            : { expenseDate: today, category: 'MATERIAL', amount: 0, description: '' },
    });
    const mutation = useMutation({
        mutationFn: (values) => {
            const payload = {
                businessDayId: isEdit ? undefined : data.currentBusinessDay?.id,
                shiftId: isEdit ? undefined : openShift?.id,
                expenseDate: values.expenseDate,
                category: values.category,
                amount: Number(values.amount),
                description: values.description ?? '',
            };
            return isEdit
                ? api(`/api/v1/expenses/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
                : api('/api/v1/expenses', { method: 'POST', body: JSON.stringify(payload) });
        },
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const deleteMutation = useMutation({
        mutationFn: () => api(`/api/v1/expenses/${editing.id}`, { method: 'DELETE' }),
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const [confirmDelete, setConfirmDelete] = useState(false);
    return (_jsx(Modal, { title: isEdit ? 'Editar gasto' : 'Nuevo gasto', onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(TextField, { label: "Fecha", error: form.formState.errors.expenseDate?.message, children: _jsx("input", { type: "date", ...form.register('expenseDate') }) }), _jsx(SelectField, { label: "Categor\u00EDa", error: form.formState.errors.category?.message, children: _jsx("select", { ...form.register('category'), children: expenseCategories.map((item) => (_jsx("option", { value: item, children: categoryLabel(item) }, item))) }) }), _jsx(TextField, { label: "Monto", error: form.formState.errors.amount?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('amount') }) }), _jsx(TextField, { label: "Descripci\u00F3n", error: form.formState.errors.description?.message, children: _jsx("textarea", { rows: 3, placeholder: "Ej. Material de limpieza", ...form.register('description') }) }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), deleteMutation.error && _jsx(ErrorMessage, { message: deleteMutation.error.message }), _jsx(EditModalActions, { isEdit: isEdit, onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Guardar gasto', confirmDelete: confirmDelete, setConfirmDelete: setConfirmDelete, onDelete: () => deleteMutation.mutate(), deletePending: deleteMutation.isPending })] }) }));
}
function WithdrawalModal({ data, onClose, editing }) {
    const queryClient = useQueryClient();
    const openShift = (data.shifts.data ?? []).find((shift) => shift.status === 'OPEN');
    const isEdit = Boolean(editing);
    const form = useForm({
        resolver: zodResolver(withdrawalSchema),
        defaultValues: editing
            ? { withdrawalDate: editing.withdrawalDate, amount: editing.amount, reason: editing.reason ?? '' }
            : { withdrawalDate: today, amount: 0, reason: '' },
    });
    const mutation = useMutation({
        mutationFn: (values) => {
            const payload = {
                businessDayId: isEdit ? undefined : data.currentBusinessDay?.id,
                shiftId: isEdit ? undefined : openShift?.id,
                withdrawalDate: values.withdrawalDate,
                amount: Number(values.amount),
                reason: values.reason ?? '',
            };
            return isEdit
                ? api(`/api/v1/withdrawals/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
                : api('/api/v1/withdrawals', { method: 'POST', body: JSON.stringify(payload) });
        },
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const deleteMutation = useMutation({
        mutationFn: () => api(`/api/v1/withdrawals/${editing.id}`, { method: 'DELETE' }),
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const [confirmDelete, setConfirmDelete] = useState(false);
    return (_jsx(Modal, { title: isEdit ? 'Editar retiro' : 'Nuevo retiro', onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(TextField, { label: "Fecha", error: form.formState.errors.withdrawalDate?.message, children: _jsx("input", { type: "date", ...form.register('withdrawalDate') }) }), _jsx(TextField, { label: "Monto", error: form.formState.errors.amount?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('amount') }) }), _jsx(TextField, { label: "Motivo", error: form.formState.errors.reason?.message, children: _jsx("textarea", { rows: 3, placeholder: "Ej. Retiro del dueno", ...form.register('reason') }) }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), deleteMutation.error && _jsx(ErrorMessage, { message: deleteMutation.error.message }), _jsx(EditModalActions, { isEdit: isEdit, onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Guardar retiro', confirmDelete: confirmDelete, setConfirmDelete: setConfirmDelete, onDelete: () => deleteMutation.mutate(), deletePending: deleteMutation.isPending })] }) }));
}
function AdvanceModal({ data, onClose, editing }) {
    const queryClient = useQueryClient();
    const openShift = (data.shifts.data ?? []).find((shift) => shift.status === 'OPEN');
    const isEdit = Boolean(editing);
    const form = useForm({
        resolver: zodResolver(advanceSchema),
        defaultValues: editing
            ? { advanceDate: editing.advanceDate, employeeId: editing.employeeId, amount: editing.amount, reason: editing.reason ?? '' }
            : { advanceDate: today, employeeId: 0, amount: 0, reason: '' },
    });
    const mutation = useMutation({
        mutationFn: (values) => {
            const payload = {
                businessDayId: isEdit ? undefined : data.currentBusinessDay?.id,
                shiftId: isEdit ? undefined : openShift?.id,
                employeeId: Number(values.employeeId),
                advanceDate: values.advanceDate,
                amount: Number(values.amount),
                reason: values.reason ?? '',
            };
            return isEdit
                ? api(`/api/v1/employee-advances/${editing.id}`, { method: 'PATCH', body: JSON.stringify(payload) })
                : api('/api/v1/employee-advances', { method: 'POST', body: JSON.stringify(payload) });
        },
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const deleteMutation = useMutation({
        mutationFn: () => api(`/api/v1/employee-advances/${editing.id}`, { method: 'DELETE' }),
        onSuccess: async () => {
            await invalidateMoney(queryClient);
            onClose();
        },
    });
    const [confirmDelete, setConfirmDelete] = useState(false);
    return (_jsx(Modal, { title: isEdit ? 'Editar préstamo' : 'Nuevo prestamo', onClose: onClose, narrow: true, children: _jsxs("form", { className: "space-y-4", onSubmit: form.handleSubmit((values) => mutation.mutate(values)), children: [_jsx(TextField, { label: "Fecha", error: form.formState.errors.advanceDate?.message, children: _jsx("input", { type: "date", ...form.register('advanceDate') }) }), _jsx(SelectField, { label: "Lavador", error: form.formState.errors.employeeId?.message, children: _jsxs("select", { ...form.register('employeeId'), children: [_jsx("option", { value: 0, children: "Selecciona lavador" }), (data.employees.data ?? []).map((employee) => (_jsx("option", { value: employee.id, children: employee.fullName }, employee.id)))] }) }), _jsx(TextField, { label: "Monto", error: form.formState.errors.amount?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('amount') }) }), _jsx(TextField, { label: "Motivo", error: form.formState.errors.reason?.message, children: _jsx("textarea", { rows: 3, placeholder: "Ej. Adelanto semanal", ...form.register('reason') }) }), mutation.error && _jsx(ErrorMessage, { message: mutation.error.message }), deleteMutation.error && _jsx(ErrorMessage, { message: deleteMutation.error.message }), _jsx(EditModalActions, { isEdit: isEdit, onClose: onClose, submitLabel: mutation.isPending ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Guardar préstamo', confirmDelete: confirmDelete, setConfirmDelete: setConfirmDelete, onDelete: () => deleteMutation.mutate(), deletePending: deleteMutation.isPending })] }) }));
}
function FormButton({ label, loading }) {
    return (_jsx("div", { className: "flex items-end", children: _jsx(Button, { kind: "primary", type: "submit", disabled: loading, block: true, children: loading ? 'Guardando...' : label }) }));
}
function AiInsightCard({ insight, compact }) {
    const queryClient = useQueryClient();
    const acknowledge = useMutation({
        mutationFn: () => api(`/api/v1/ai/insights/${insight.id}/acknowledge`, { method: 'POST' }),
        onSuccess: async () => {
            await invalidateAi(queryClient);
        },
    });
    const dismiss = useMutation({
        mutationFn: () => api(`/api/v1/ai/insights/${insight.id}/dismiss`, { method: 'POST' }),
        onSuccess: async () => {
            await invalidateAi(queryClient);
        },
    });
    const summaryLines = aiSummaryLines(insight.summary);
    const visibleLines = compact ? summaryLines.slice(0, 3) : summaryLines;
    const severityTone = insight.severity === 'CRITICAL' ? 'bad' : insight.severity === 'WARNING' ? 'warn' : 'purple';
    const busy = acknowledge.isPending || dismiss.isPending;
    return (_jsxs("article", { className: `tl-ai-card tl-ai-card-${insight.severity.toLowerCase()}`, children: [_jsxs("div", { className: "flex flex-wrap items-start justify-between gap-3", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Pill, { tone: "gray", dot: false, children: featureLabel(insight.featureType) }), _jsx(Pill, { tone: severityTone, children: severityLabel(insight.severity) }), _jsx(Pill, { tone: "gray", dot: false, children: statusLabel(insight.status) }), _jsxs("span", { className: "text-xs text-ink-500", children: [insight.sourceFrom, " a ", insight.sourceTo] })] }), _jsx("h4", { className: "mt-3 text-[14px] font-bold text-ink-900 tracking-[-0.005em]", children: insight.title }), visibleLines.length > 0 && (_jsx("div", { className: "mt-2 space-y-1.5 text-[13.5px] leading-6 text-ink-700", children: visibleLines.map((line, index) => (_jsx("p", { children: line }, `${insight.id}-${index}`))) })), !compact && _jsx(AiDetailRows, { details: insight.details })] }), _jsx("div", { className: "flex shrink-0 flex-wrap gap-2", children: insight.status === 'NEW' ? (_jsxs(_Fragment, { children: [_jsx(Button, { kind: "secondary", size: "sm", onClick: () => acknowledge.mutate(), disabled: busy, children: "Revisado" }), _jsx(Button, { kind: "ghost", size: "sm", onClick: () => dismiss.mutate(), disabled: busy, children: "Descartar" })] })) : (_jsx(Pill, { tone: "gray", dot: false, children: statusLabel(insight.status) })) })] }), (acknowledge.error || dismiss.error) && (_jsx("p", { className: "mt-3 rounded-lg bg-bad-50 p-2 text-xs text-bad-700", children: (acknowledge.error || dismiss.error).message }))] }));
}
function AiLabeledText({ label, text }) {
    return (_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-500", children: label }), _jsx("p", { className: "mt-1 text-[13.5px] font-semibold leading-6 text-ink-900", children: text })] }));
}
function AiEvidenceList({ title, rows, ordered = false }) {
    if (rows.length === 0)
        return null;
    const Tag = ordered ? 'ol' : 'ul';
    return (_jsxs("div", { className: "mt-3", children: [_jsx("p", { className: "text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-500", children: title }), _jsx(Tag, { className: `mt-1 space-y-1 text-[13px] leading-6 text-ink-700 ${ordered ? 'list-decimal pl-5' : 'list-disc pl-5'}`, children: rows.map((row) => _jsx("li", { children: row }, row)) })] }));
}
function AiEmptyState({ text }) {
    return (_jsx("div", { className: "rounded-xl border border-dashed border-border-soft bg-ink-50/60 px-4 py-5 text-center text-[13px] text-ink-500", children: text }));
}
function AiDetailRows({ details }) {
    if (!details)
        return null;
    const rows = Object.entries(details)
        .filter(([, value]) => value !== null && value !== undefined && !Array.isArray(value) && typeof value !== 'object')
        .slice(0, 8);
    if (rows.length === 0)
        return null;
    return (_jsx("div", { className: "mt-4 grid gap-2 sm:grid-cols-2", children: rows.map(([key, value]) => (_jsxs("div", { className: "rounded-lg bg-white/70 px-3 py-2 text-xs ring-1 ring-black/5", children: [_jsx("span", { className: "block font-semibold uppercase tracking-wide text-ink-400", children: key.replace(/_/g, ' ') }), _jsx("span", { className: "mt-1 block break-words text-ink-700", children: formatAiDetailValue(value) })] }, key))) }));
}
function ErrorMessage({ message }) {
    return _jsx("p", { className: "rounded-lg bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-100", children: message });
}
function MoneyTable({ title, rows, empty, loading = false, onRowClick, }) {
    const slug = testidSlug(title);
    return (_jsx(Panel, { title: title, children: _jsx("div", { className: "overflow-hidden rounded-xl border border-border-soft", "data-testid": `money-table-${slug}`, children: _jsxs("table", { className: "tl-tbl zebra", children: [_jsx("thead", { className: "", children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "Concepto" }), _jsx("th", { children: "Detalle" }), _jsx("th", { className: "r", children: "Monto" })] }) }), _jsxs("tbody", { className: "", children: [loading && rows.length === 0 && (Array.from({ length: 4 }).map((_, i) => (_jsx("tr", { children: _jsx("td", { colSpan: 4, className: "!py-2.5", children: _jsx("span", { className: "tl-metric-skeleton", style: { display: 'block', height: 20, width: '100%' } }) }) }, `skel-${i}`)))), rows.map((row) => (_jsxs("tr", { onClick: onRowClick ? () => onRowClick(row.id) : undefined, style: onRowClick ? { cursor: 'pointer' } : undefined, title: onRowClick ? 'Editar' : undefined, children: [_jsx("td", { children: row.date }), _jsx("td", { className: "font-semibold", children: row.concept }), _jsx("td", { children: row.detail }), _jsx("td", { className: "r", children: money(row.amount, 'MXN') })] }, row.id))), !loading && rows.length === 0 && (_jsx("tr", { children: _jsx("td", { colSpan: 4, className: "px-4 py-8 text-center text-ink-400", children: empty }) }))] })] }) }) }));
}
function ModalActions({ onClose, submitLabel }) {
    return (_jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { kind: "ghost", onClick: onClose, children: "Volver" }), _jsx(Button, { kind: "primary", type: "submit", children: submitLabel })] }));
}
function EditModalActions({ isEdit, onClose, submitLabel, confirmDelete, setConfirmDelete, onDelete, deletePending, }) {
    if (!isEdit) {
        return _jsx(ModalActions, { onClose: onClose, submitLabel: submitLabel });
    }
    return (_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-2", children: [confirmDelete ? (_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("span", { className: "text-[12px] font-semibold text-rose-700", children: "\u00BFEliminar este registro?" }), _jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-danger", onClick: onDelete, disabled: deletePending, children: deletePending ? 'Eliminando…' : 'Sí, eliminar' }), _jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-ghost", onClick: () => setConfirmDelete(false), children: "Cancelar" })] })) : (_jsx("button", { type: "button", className: "tl-btn tl-btn-sm tl-btn-ghost", style: { color: 'var(--bad-600)' }, onClick: () => setConfirmDelete(true), children: "Eliminar" })), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { kind: "ghost", onClick: onClose, children: "Volver" }), _jsx(Button, { kind: "primary", type: "submit", children: submitLabel })] })] }));
}
function categoryLabel(category) {
    const labels = {
        CFE: 'CFE',
        TELMEX: 'TELMEX',
        BASURA: 'Basura',
        NOMINA: 'Nomina',
        MATERIAL: 'Material',
        GARRAFON_DE_AGUA: 'Garrafon de agua',
        TAXI: 'Taxi',
        COMISION_DEPOSITO: 'Comision deposito',
        OTHER: 'Otro',
    };
    return labels[category];
}
function movementLabel(type) {
    const labels = {
        SALE: 'Venta',
        FIADO: 'Fiado',
        PURCHASE: 'Compra',
        ADJUSTMENT: 'Ajuste',
        OPENING_COUNT: 'Conteo apertura',
        CLOSING_COUNT: 'Conteo cierre',
    };
    return labels[type];
}
function toIsoDateTime(value) {
    if (!value)
        return value;
    return new Date(value).toISOString();
}
async function invalidateMoney(queryClient) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['withdrawals'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-advances'] }),
        queryClient.invalidateQueries({ queryKey: ['daily-summary'] }),
    ]);
}
async function invalidateInventory(queryClient) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-snapshot'] }),
    ]);
}
function EmployeeEditModal({ employee, onSave, onClose, saving, error, }) {
    const form = useForm({
        resolver: zodResolver(employeeEditSchema),
        defaultValues: {
            fullName: employee.fullName,
            phone: employee.phone ?? '',
            active: employee.active,
            baseWeeklySalary: employee.baseWeeklySalary,
            payrollType: employee.payrollType,
            commissionRate: employee.commissionRate,
            productivityBonusRate: employee.productivityBonusRate,
            deactivationReason: employee.deactivationReason ?? '',
            primaryShift: employee.primaryShift ?? '',
            outOfShiftCommissionRate: employee.outOfShiftCommissionRate ?? 0,
            restDayPremium: employee.restDayPremium ?? 0,
            absenceDayPenalty: employee.absenceDayPenalty ?? 0,
            doNotRehire: employee.doNotRehire ?? false,
            doNotRehireNote: employee.doNotRehireNote ?? '',
        },
    });
    const watchedActive = form.watch('active');
    const watchedPayrollType = form.watch('payrollType');
    const watchedDoNotRehire = form.watch('doNotRehire');
    return (_jsx("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm", onClick: onClose, children: _jsxs("div", { className: "w-full max-w-lg rounded-2xl bg-white shadow-[var(--shadow-lg)] overflow-y-auto max-h-[90vh]", onClick: (e) => e.stopPropagation(), children: [_jsxs("div", { className: "sticky top-0 z-10 flex items-center justify-between border-b border-border-soft bg-white px-6 py-4", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[11px] font-semibold uppercase tracking-widest text-ink-400", children: "Lavador" }), _jsx("h3", { className: "text-[17px] font-bold tracking-tight text-ink-900", children: employee.fullName })] }), _jsx("button", { type: "button", onClick: onClose, className: "tl-icon-btn", "aria-label": "Cerrar", children: _jsx("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", children: _jsx("path", { d: "M18 6 6 18M6 6l12 12" }) }) })] }), _jsxs("form", { className: "space-y-4 p-6", onSubmit: form.handleSubmit(onSave), children: [_jsxs("div", { className: "grid gap-3 md:grid-cols-2", children: [_jsx(TextField, { label: "Nombre", error: form.formState.errors.fullName?.message, children: _jsx("input", { ...form.register('fullName') }) }), _jsx(TextField, { label: "Tel\u00E9fono", error: form.formState.errors.phone?.message, children: _jsx("input", { type: "tel", inputMode: "tel", autoComplete: "tel", ...form.register('phone') }) })] }), _jsxs("div", { className: "grid gap-3 md:grid-cols-3", children: [_jsx(SelectField, { label: "Regla de pago", error: form.formState.errors.payrollType?.message, children: _jsxs("select", { ...form.register('payrollType'), children: [_jsx("option", { value: "COMMISSION", children: "Comision" }), _jsx("option", { value: "SALARY", children: "Sueldo" })] }) }), _jsx(TextField, { label: "Sueldo base/sem", error: form.formState.errors.baseWeeklySalary?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('baseWeeklySalary') }) }), _jsx(TextField, { label: "$ por carro", error: form.formState.errors.commissionRate?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('commissionRate') }) })] }), _jsxs("div", { className: "grid gap-3 md:grid-cols-2", children: [_jsx(SelectField, { label: "Turno principal", error: form.formState.errors.primaryShift?.message, children: _jsxs("select", { ...form.register('primaryShift'), children: [_jsx("option", { value: "", children: "Sin asignacion" }), _jsx("option", { value: "MATUTINO", children: "Matutino" }), _jsx("option", { value: "VESPERTINO", children: "Vespertino" })] }) }), _jsx(TextField, { label: "$ por carro fuera de turno", error: form.formState.errors.outOfShiftCommissionRate?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('outOfShiftCommissionRate') }) })] }), watchedPayrollType === 'SALARY' && (_jsxs("div", { className: "rounded-lg border border-border-soft bg-ink-50/60 p-3", children: [_jsx("p", { className: "mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500", children: "Reglas de sueldo" }), _jsxs("div", { className: "grid gap-3 md:grid-cols-2", children: [_jsx(TextField, { label: "Premio por dia de descanso", error: form.formState.errors.restDayPremium?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('restDayPremium') }) }), _jsx(TextField, { label: "Penalizacion fija por falta", error: form.formState.errors.absenceDayPenalty?.message, children: _jsx("input", { type: "number", inputMode: "decimal", min: 0, step: "0.01", ...form.register('absenceDayPenalty') }) })] }), _jsx("p", { className: "mt-2 text-xs text-ink-500", children: "Si trabaja los 7 d\u00EDas de la semana se le paga el dia de descanso (tarifa diaria + premio). Cada falta descuenta un dia de sueldo mas la penalizacion fija." })] })), _jsxs("div", { className: "rounded-lg border border-border-soft p-3 space-y-3", children: [_jsxs("label", { className: "flex items-center gap-3 text-sm font-medium", children: [_jsx("input", { type: "checkbox", ...form.register('active'), className: "h-4 w-4 rounded border-border-soft text-violet-600" }), "Activo"] }), !watchedActive && (_jsx(TextField, { label: "Motivo de baja", error: form.formState.errors.deactivationReason?.message, children: _jsx("input", { placeholder: "Ej. Renuncia voluntaria", ...form.register('deactivationReason') }) })), !watchedActive && employee.deactivationReason && (_jsxs("p", { className: "text-xs text-ink-500", children: ["Motivo anterior: ", employee.deactivationReason] }))] }), _jsxs("div", { className: `rounded-lg border p-3 space-y-3 ${watchedDoNotRehire ? 'border-red-300 bg-red-50/60' : 'border-border-soft'}`, children: [_jsxs("label", { className: "flex items-center gap-3 text-sm font-medium", children: [_jsx("input", { type: "checkbox", ...form.register('doNotRehire'), className: "h-4 w-4 rounded border-border-soft text-red-600" }), _jsx("span", { className: watchedDoNotRehire ? 'text-red-700' : '', children: "No recontratar (mal trabajador)" })] }), watchedDoNotRehire && (_jsxs(_Fragment, { children: [_jsx(TextField, { label: "Motivo (por qu\u00E9 no recontratar)", error: form.formState.errors.doNotRehireNote?.message, children: _jsx("input", { placeholder: "Ej. Faltas constantes, problemas con clientes", ...form.register('doNotRehireNote') }) }), _jsx("p", { className: "text-xs text-red-600", children: "Queda marcado de forma permanente. Si regresa a pedir trabajo, lo ver\u00E1s aqu\u00ED aunque est\u00E9 dado de baja." })] }))] }), error && _jsx(ErrorMessage, { message: error }), _jsxs("div", { className: "flex justify-end gap-3", children: [_jsx(Button, { kind: "ghost", onClick: onClose, children: "Cancelar" }), _jsx(Button, { kind: "primary", type: "submit", disabled: saving, children: saving ? 'Guardando...' : 'Guardar' })] })] })] }) }));
}
function SimpleList({ rows, empty }) {
    if (rows.length === 0) {
        return (_jsx("div", { className: "rounded-xl border border-dashed border-border-soft bg-ink-50/60 px-4 py-5 text-center text-[13px] text-ink-500", children: empty }));
    }
    return (_jsx("div", { className: "divide-y divide-border-soft overflow-hidden rounded-xl border border-border-soft", children: rows.map((row) => (_jsxs("div", { className: "flex items-center justify-between gap-4 px-3 py-2.5 text-sm", children: [_jsx("span", { className: "font-medium text-ink-900", children: row.title }), _jsx("span", { className: "text-right text-ink-500", children: row.detail })] }, row.id))) }));
}
function SelectField({ label, error, children }) {
    return (_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1.5 block text-[12px] font-semibold text-ink-700", children: label }), children, error && _jsx("span", { className: "mt-1 block text-[11.5px] text-bad-700", children: error })] }));
}
function TextField({ label, error, hint, children }) {
    return (_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1.5 block text-[12px] font-semibold text-ink-700", children: label }), children, error
                ? _jsx("span", { className: "mt-1 block text-[11.5px] text-bad-700", children: error })
                : hint ? _jsx("span", { className: "mt-1 block text-[11px] text-ink-400", children: hint }) : null] }));
}
async function invalidateAi(queryClient) {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ai-insights'] }),
        queryClient.invalidateQueries({ queryKey: ['ai-daily-brief'] }),
        queryClient.invalidateQueries({ queryKey: ['ai-today'] }),
    ]);
}
function aiSummaryLines(summary) {
    return summary
        .split('\n')
        .map((line) => line.trim().replace(/^-\s*/, ''))
        .filter(Boolean);
}
function featureLabel(feature) {
    const labels = {
        DAILY_BRIEF: 'Brief diario',
        ANOMALY_ALERT: 'Alerta',
        MONTHLY_ADVISOR: 'Consejo mensual',
        ANALYST_CHAT: 'Chat',
        AGENT_INVESTIGATION: 'Investigacion',
        DEMAND_FORECAST: 'Pronóstico',
    };
    return labels[feature];
}
function severityLabel(severity) {
    const labels = {
        INFO: 'Info',
        WARNING: 'Atencion',
        CRITICAL: 'Critico',
    };
    return labels[severity];
}
function statusLabel(status) {
    const labels = {
        NEW: 'Nuevo',
        ACKNOWLEDGED: 'Revisado',
        DISMISSED: 'Descartado',
    };
    return labels[status];
}
function confidenceLabel(confidence) {
    const labels = {
        LOW: 'baja',
        MEDIUM: 'media',
        HIGH: 'alta',
    };
    return labels[confidence];
}
// Human-readable Spanish label for each backend AI tool. The model speaks
// in tool-id snake_case ("get_daily_summary"); the owner shouldn't have to.
// Unknown names fall back to the raw id so a new tool isn't invisible if we
// forget to add a label.
const TOOL_LABELS = {
    get_daily_summary: 'Resumen del día',
    get_monthly_summary: 'Resumen del mes',
    get_range_summary: 'Resumen del rango',
    get_historical_range: 'Histórico (Excel viejo)',
    get_cash_variance: 'Diferencia de caja',
    get_employee_performance: 'Rendimiento de lavadores',
    get_inventory_snapshot: 'Inventario',
    get_oversight_patterns: 'Patrones de vigilancia',
    list_employees: 'Lista de empleados',
    get_employee_debt_balance: 'Deuda de empleado',
};
function toolLabel(name) {
    return TOOL_LABELS[name] ?? name;
}
function formatAiDetailValue(value) {
    if (typeof value === 'number')
        return Number(value).toLocaleString('es-MX', { maximumFractionDigits: 2 });
    if (typeof value === 'string')
        return value;
    if (typeof value === 'boolean')
        return value ? 'Si' : 'No';
    if (Array.isArray(value))
        return value.map(formatAiDetailValue).join(', ');
    if (value && typeof value === 'object')
        return JSON.stringify(value);
    return String(value ?? '');
}
function TicketStatusPill({ ticket }) {
    if (ticket.status === 'VOIDED')
        return _jsx(Pill, { tone: "bad", children: "Cancelado" });
    if (ticket.courtesy)
        return _jsx(Pill, { tone: "warn", children: "Cortesia" });
    return _jsx(Pill, { tone: "good", children: "Activo" });
}
function PaymentPill({ ticket }) {
    if (ticket.courtesy)
        return _jsx(Pill, { tone: "warn", dot: false, children: "Cortes\u00EDa" });
    if (ticket.paymentMethod === 'CARD')
        return _jsx(Pill, { tone: "info", dot: false, children: "Tarjeta" });
    if (ticket.paymentMethod === 'TRANSFER')
        return _jsx(Pill, { tone: "purple", dot: false, children: "Dep\u00F3sito" });
    return _jsx(Pill, { tone: "gray", dot: false, children: "Efectivo" });
}
function Modal({ title, children, onClose, narrow = false }) {
    const slug = testidSlug(title);
    const titleId = `modal-${slug}-title`;
    return createPortal(_jsx("div", { className: "tl-modal-backdrop fixed inset-0 z-40 flex items-start justify-center overflow-y-auto px-4 py-8", style: { background: 'rgba(15,23,42,0.40)', backdropFilter: 'blur(6px)' }, role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, "data-testid": `modal-${slug}`, children: _jsxs("div", { className: `tl-modal-content flex max-h-[calc(100vh-64px)] flex-col overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5 ${narrow ? 'w-full max-w-lg' : 'w-full max-w-5xl'}`, children: [_jsxs("div", { className: "flex shrink-0 items-start gap-3 border-b border-border-soft px-6 py-4", children: [_jsx("div", { children: _jsx("h3", { id: titleId, className: "text-base font-bold tracking-tight text-ink-900", children: title }) }), _jsx("button", { type: "button", onClick: onClose, "aria-label": "Cerrar", className: "ml-auto inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900", children: _jsx("svg", { width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M18 6L6 18M6 6l12 12" }) }) })] }), _jsx("div", { className: "min-h-0 flex-1 overflow-y-auto p-6", children: children })] }) }), document.body);
}
// Reusable "reabrir / confirmar con motivo" action. Replaces native window.prompt()
// for sensitive, audited actions — styled modal + required reason, no parent state.
function ReasonAction({ label, pendingLabel, pending, title, prompt, confirmLabel, kind = 'secondary', size, block, onConfirm, }) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    return (_jsxs(_Fragment, { children: [_jsx(Button, { kind: kind, size: size, block: block, disabled: pending, onClick: () => { setReason(''); setOpen(true); }, children: pending ? pendingLabel : label }), open && (_jsx(Modal, { title: title, narrow: true, onClose: () => setOpen(false), children: _jsxs("div", { className: "space-y-4", children: [_jsx("p", { className: "text-[13px] leading-relaxed text-ink-600", children: prompt }), _jsx(Field, { label: "Motivo (queda en la bit\u00E1cora)", children: _jsx("textarea", { className: "tl-input", rows: 3, autoFocus: true, value: reason, onChange: (e) => setReason(e.target.value), placeholder: "Escribe el motivo\u2026" }) }), _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { kind: "ghost", onClick: () => setOpen(false), children: "Cancelar" }), _jsx(Button, { kind: "primary", disabled: !reason.trim(), onClick: () => { onConfirm(reason.trim()); setOpen(false); }, children: confirmLabel })] })] }) }))] }));
}
function Toast({ message }) {
    return createPortal(_jsxs("div", { className: "tl-toast fixed right-4 top-4 z-50 flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-semibold text-white", style: { background: 'var(--ink-900)', boxShadow: 'var(--shadow-lg)' }, children: [_jsx("span", { className: "flex h-5 w-5 shrink-0 items-center justify-center rounded-full", style: { background: 'var(--good-500)' }, children: _jsx("svg", { width: "12", height: "12", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M20 6L9 17l-5-5" }) }) }), message] }), document.body);
}
function formatLocalTime(isoString) {
    if (!isoString)
        return '—';
    return new Date(isoString).toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Monterrey',
    });
}
/**
 * Reporte de personal — gerente+dueño analytics view of today's attendance.
 * Pulls the same /api/v1/attendance data the operator AttendanceScreen writes
 * and renders the design-kit timeline + roster cards + leaderboard + alerts.
 */
const STAFF_TARGET_HOUR = 7.5;
const STAFF_AXIS_START = 6;
const STAFF_AXIS_END = 20;
function staffToFractionalHours(iso) {
    if (!iso)
        return null;
    const d = new Date(iso);
    return d.getHours() + d.getMinutes() / 60;
}
function staffFormatDuration(h) {
    const hh = Math.floor(h);
    const mm = Math.round((h - hh) * 60);
    return `${hh}h ${String(mm).padStart(2, '0')}m`;
}
function staffTrackPct(h) {
    return ((h - STAFF_AXIS_START) / (STAFF_AXIS_END - STAFF_AXIS_START)) * 100;
}
function staffHashTone(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i += 1)
        h = (h * 31 + seed.charCodeAt(i)) | 0;
    const palette = ['#7c3aed', '#059669', '#dc2626', '#d97706', '#1d4ed8', '#0891b2', '#be123c'];
    return palette[Math.abs(h) % palette.length];
}
function staffNameInitials(name) {
    return name.split(/[^\p{L}]+/u).filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}
function StaffReportScreen() {
    const [date, setDate] = useState(today);
    const records = useQuery({
        queryKey: ['attendance', date],
        queryFn: () => api(`/api/v1/attendance?date=${date}`),
    });
    const rows = records.data ?? [];
    const now = new Date();
    const nowFrac = now.toISOString().slice(0, 10) === date
        ? now.getHours() + now.getMinutes() / 60
        : STAFF_AXIS_END;
    const enriched = rows.map((r) => {
        const inH = staffToFractionalHours(r.clockIn);
        const outH = staffToFractionalHours(r.clockOut);
        const isAbsent = r.absence;
        const isActive = !isAbsent && inH != null && outH == null;
        const isComplete = !isAbsent && inH != null && outH != null;
        const effectiveOut = outH ?? (isActive ? Math.min(nowFrac, STAFF_AXIS_END) : null);
        const duration = inH != null && effectiveOut != null ? Math.max(0, effectiveOut - inH) : 0;
        const late = inH != null && inH - STAFF_TARGET_HOUR > 5 / 60;
        const lateMin = late ? Math.round((inH - STAFF_TARGET_HOUR) * 60) : 0;
        return { r, inH, outH, effectiveOut, isAbsent, isActive, isComplete, duration, late, lateMin };
    });
    const onShift = enriched.filter((e) => e.isActive).length;
    const completed = enriched.filter((e) => e.isComplete).length;
    const absent = enriched.filter((e) => e.isAbsent).length;
    const lateCount = enriched.filter((e) => e.late).length;
    const totalHours = enriched.reduce((s, e) => s + e.duration, 0);
    const avgInH = (() => {
        const ins = enriched.map((e) => e.inH).filter((h) => h != null);
        if (!ins.length)
            return null;
        return ins.reduce((a, b) => a + b, 0) / ins.length;
    })();
    const avgInStr = avgInH == null
        ? '—'
        : `${String(Math.floor(avgInH)).padStart(2, '0')}:${String(Math.round((avgInH - Math.floor(avgInH)) * 60)).padStart(2, '0')}`;
    const ticks = ['06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'];
    const sortedByDuration = [...enriched].sort((a, b) => b.duration - a.duration);
    const alerts = enriched.filter((e) => e.isAbsent || e.late);
    return (_jsxs("section", { className: "space-y-5", children: [_jsxs("div", { className: "flex flex-wrap items-end justify-between gap-4 border-b border-border-soft pb-4", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-500", children: [_jsx("span", { className: "inline-block h-1.5 w-1.5 rounded-full", style: { background: 'var(--brand-green-bright)', boxShadow: '0 0 6px rgba(34,197,94,0.55)' } }), "Personal \u00B7 ", date] }), _jsx("h1", { className: "mt-1 font-display text-[26px] font-extrabold leading-[1.05] tracking-[-0.025em] text-ink-900", children: "Reporte de personal" }), _jsx("p", { className: "mt-1.5 max-w-xl text-[13.5px] text-ink-500", children: "Entradas, salidas y faltas del d\u00EDa. Compara entradas contra la hora objetivo de 07:30." })] }), _jsxs("div", { className: "flex items-end gap-3", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-400", children: "Fecha" }), _jsx("input", { type: "date", value: date, onChange: (e) => setDate(e.target.value), className: "tl-input", style: { width: 160 } })] }), _jsx(NavLink, { to: "/asistencia", className: "tl-btn", children: "Marcar entrada / salida \u2192" })] })] }), _jsxs("div", { className: "tl-stagger grid grid-cols-2 gap-3 md:grid-cols-5", children: [_jsx(Metric, { tone: "good", label: "En turno", value: onShift, sub: "con entrada activa" }), _jsx(Metric, { tone: "info", label: "Completos", value: completed, sub: "entrada y salida" }), _jsx(Metric, { tone: "bad", label: "Faltas", value: absent, sub: "sin marcar" }), _jsx(Metric, { tone: "warn", label: "Llegadas tarde", value: lateCount, sub: "vs objetivo 07:30" }), _jsx(Metric, { label: "Horas trabajadas", value: staffFormatDuration(totalHours), sub: `prom. entrada ${avgInStr}` })] }), _jsx(Panel, { title: "L\u00EDnea del d\u00EDa", subtitle: "Cada barra es un turno. La l\u00EDnea morada marca la hora objetivo de entrada (07:30).", children: enriched.length === 0 ? (_jsx(EmptyState, { icon: _jsx(ICalendar, { size: 20 }), title: "Sin registros para esta fecha", description: "Los operadores marcan entradas y salidas desde la pantalla Asistencia.", tone: "info" })) : (_jsxs("div", { children: [_jsxs("div", { className: "grid items-center gap-2", style: { gridTemplateColumns: '180px 1fr 100px' }, children: [_jsx("div", {}), _jsx("div", { className: "relative flex justify-between font-mono text-[10px] font-bold text-ink-400", children: ticks.slice(0, -1).map((t) => _jsx("span", { children: t }, t)) }), _jsx("div", { className: "text-right font-mono text-[10px] font-bold text-ink-400", children: "HORAS" })] }), enriched.map((e) => {
                            const tone = e.isActive ? 'bg-emerald-500 text-white' : e.isComplete ? 'bg-ink-700 text-white' : 'bg-bad-100 text-bad-700';
                            const left = e.inH != null ? staffTrackPct(e.inH) : 8;
                            const right = e.effectiveOut != null ? staffTrackPct(e.effectiveOut) : (e.isAbsent ? 92 : staffTrackPct(e.inH ?? STAFF_AXIS_START) + 5);
                            const width = Math.max(right - left, 6);
                            return (_jsxs("div", { className: "grid items-center gap-2 border-b border-dashed border-border-soft py-2 last:border-0", style: { gridTemplateColumns: '180px 1fr 100px' }, children: [_jsxs("div", { className: "flex min-w-0 items-center gap-2", children: [_jsx("span", { className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-display text-[10.5px] font-bold text-white", style: { background: staffHashTone(e.r.employeeName) }, children: staffNameInitials(e.r.employeeName) }), _jsx("span", { className: "truncate text-[12.5px] font-semibold text-ink-900", children: e.r.employeeName })] }), _jsxs("div", { className: "relative h-7 rounded-md bg-ink-50", children: [_jsx("div", { className: "absolute bottom-0 top-0 w-px bg-violet-500/60", style: { left: `calc(${staffTrackPct(STAFF_TARGET_HOUR)}% - 0.5px)` } }), !e.isAbsent && e.inH != null && (_jsxs("div", { className: `absolute bottom-0.5 top-0.5 flex items-center justify-between rounded-md px-2 text-[10.5px] font-bold ${tone}`, style: { left: `${left}%`, width: `${width}%` }, children: [_jsx("span", { children: e.r.clockIn ? formatLocalTime(e.r.clockIn) : '—' }), e.isActive ? _jsx("span", { className: "opacity-75", children: "AHORA" }) : _jsx("span", { children: e.r.clockOut ? formatLocalTime(e.r.clockOut) : '' })] })), e.isAbsent && (_jsx("div", { className: "absolute inset-0.5 flex items-center justify-center rounded-md border border-dashed border-bad-300 bg-bad-50 text-[10.5px] font-bold uppercase tracking-[0.1em] text-bad-700", children: "FALTA" }))] }), _jsxs("div", { className: "text-right", children: [_jsx("div", { className: "font-mono text-[12.5px] font-bold tabular-nums text-ink-900", children: e.isAbsent ? _jsx("span", { className: "text-bad-700", children: "\u2014" }) : staffFormatDuration(e.duration) }), _jsx("div", { className: "text-[10.5px]", children: e.isAbsent
                                                    ? _jsx("span", { className: "text-bad-600", children: "sin marcar" })
                                                    : e.late
                                                        ? _jsxs("span", { className: "font-semibold text-amber-700", children: ["+", e.lateMin, " min tarde"] })
                                                        : _jsx("span", { className: "text-emerald-700", children: "a tiempo" }) })] })] }, e.r.id));
                        })] })) }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-[1.4fr_1fr]", children: [_jsx(Panel, { title: "Roster del d\u00EDa", subtitle: `${enriched.length} personas · ${onShift} activas ahora`, children: enriched.length === 0 ? (_jsx("p", { className: "text-[12.5px] text-ink-400", children: "Sin actividad para esta fecha." })) : (_jsx("div", { className: "grid gap-2.5 sm:grid-cols-2", children: enriched.map((e) => {
                                const tone = e.isActive ? 'good' : e.isAbsent ? 'bad' : 'gray';
                                return (_jsxs("div", { className: `relative rounded-xl border bg-white p-3 ${e.isActive ? 'border-emerald-300/70 bg-gradient-to-b from-emerald-50/60 to-white'
                                        : e.isAbsent ? 'border-bad-200 bg-bad-50/30'
                                            : 'border-border-soft'}`, children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("span", { className: "flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-[12px] font-bold text-white", style: { background: staffHashTone(e.r.employeeName) }, children: staffNameInitials(e.r.employeeName) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-[13px] font-semibold text-ink-900", children: e.r.employeeName }), _jsx("p", { className: "truncate text-[10.5px] text-ink-500", children: "Lavador" })] }), _jsx(Pill, { tone: tone, children: e.isActive ? 'En turno' : e.isAbsent ? 'Falta' : 'Completo' })] }), _jsxs("div", { className: "mt-3 grid grid-cols-2 gap-2", children: [_jsxs("div", { className: "rounded-md bg-ink-50/70 px-2.5 py-1.5", children: [_jsx("p", { className: "text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-500", children: "Entrada" }), _jsx("p", { className: "font-mono text-[12.5px] font-bold tabular-nums text-ink-900", children: e.r.clockIn ? formatLocalTime(e.r.clockIn) : '—' })] }), _jsxs("div", { className: "rounded-md bg-ink-50/70 px-2.5 py-1.5", children: [_jsx("p", { className: "text-[9.5px] font-bold uppercase tracking-[0.08em] text-ink-500", children: "Salida" }), _jsx("p", { className: "font-mono text-[12.5px] font-bold tabular-nums text-ink-900", children: e.r.clockOut ? formatLocalTime(e.r.clockOut) : (e.isActive ? 'activo' : '—') })] })] }), _jsxs("div", { className: "mt-2 flex items-center justify-between", children: [_jsxs("span", { className: "text-[10.5px] text-ink-500", children: ["Duraci\u00F3n: ", _jsx("span", { className: "font-mono font-bold tabular-nums text-ink-800", children: e.isAbsent ? '—' : staffFormatDuration(e.duration) })] }), !e.isAbsent && (_jsx("span", { className: `text-[9.5px] font-bold uppercase tracking-[0.06em] ${e.late ? 'text-amber-700' : 'text-emerald-700'}`, children: e.late ? `+${e.lateMin}m tarde` : 'A TIEMPO' }))] })] }, e.r.id));
                            }) })) }), _jsxs("div", { className: "space-y-4", children: [_jsx(Panel, { title: "Ranking \u00B7 horas hoy", subtitle: "Ordenado por horas trabajadas en el d\u00EDa seleccionado.", children: sortedByDuration.filter((e) => !e.isAbsent && e.duration > 0).length === 0 ? (_jsx("p", { className: "text-[12.5px] text-ink-400", children: "A\u00FAn no hay tiempo trabajado." })) : (_jsx("div", { className: "space-y-2", children: sortedByDuration.filter((e) => !e.isAbsent && e.duration > 0).slice(0, 8).map((e, i) => {
                                        const maxH = sortedByDuration[0]?.duration || 1;
                                        const pct = Math.round((e.duration / maxH) * 100);
                                        return (_jsxs("div", { className: "grid items-center gap-2", style: { gridTemplateColumns: '20px 28px 1fr 60px' }, children: [_jsx("span", { className: "text-center font-display text-[13px] font-bold text-ink-400", children: i + 1 }), _jsx("span", { className: "flex h-7 w-7 items-center justify-center rounded-md font-display text-[10.5px] font-bold text-white", style: { background: staffHashTone(e.r.employeeName) }, children: staffNameInitials(e.r.employeeName) }), _jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex items-baseline justify-between", children: [_jsx("span", { className: "truncate text-[12px] font-semibold text-ink-900", children: e.r.employeeName }), _jsxs("span", { className: "font-mono text-[10.5px] font-bold text-ink-500", children: [pct, "%"] })] }), _jsx("div", { className: "mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100", children: _jsx("div", { className: "h-full rounded-full", style: { width: `${pct}%`, background: pct >= 90 ? 'var(--good-500)' : pct >= 60 ? 'var(--warn-500)' : 'var(--bad-500)' } }) })] }), _jsx("span", { className: "text-right font-mono text-[12px] font-bold tabular-nums text-ink-900", children: staffFormatDuration(e.duration) })] }, e.r.id));
                                    }) })) }), _jsx(Panel, { title: "Por revisar", subtitle: "Eventos para confirmar antes del corte.", children: alerts.length === 0 ? (_jsxs("div", { className: "flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2.5 text-[12.5px] text-emerald-800", children: [_jsx("span", { className: "flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white", children: _jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M5 12l5 5L20 7" }) }) }), "Todo en orden hoy."] })) : (_jsx("div", { className: "space-y-2", children: alerts.map((e) => (_jsxs("div", { className: `flex items-center gap-2.5 rounded-lg border px-3 py-2 ${e.isAbsent ? 'border-bad-100 bg-bad-50' : 'border-warn-100 bg-warn-50'}`, children: [_jsx("div", { className: `flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white ${e.isAbsent ? 'bg-bad-500' : 'bg-warn-500'}`, children: e.isAbsent ? '!' : '?' }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("p", { className: "text-[12.5px] font-bold text-ink-900", children: [e.r.employeeName, " \u00B7 ", e.isAbsent ? 'falta sin justificar' : `entrada ${formatLocalTime(e.r.clockIn)}`] }), _jsx("p", { className: "text-[10.5px] text-ink-500", children: e.isAbsent ? 'Considerar contacto con el lavador.' : `${e.lateMin} min tarde respecto al objetivo 07:30.` })] })] }, e.r.id))) })) })] })] })] }));
}
function labLastDates(end, n) {
    const out = [];
    const base = new Date(`${end}T00:00:00`);
    for (let i = n - 1; i >= 0; i -= 1) {
        const d = new Date(base);
        d.setDate(base.getDate() - i);
        out.push(d.toISOString().slice(0, 10));
    }
    return out;
}
function labWeekdayLetter(iso) {
    return ['D', 'L', 'M', 'M', 'J', 'V', 'S'][new Date(`${iso}T00:00:00`).getDay()];
}
function labClassifyDay(rec) {
    if (!rec)
        return 'off';
    if (rec.absence)
        return 'miss';
    const inH = staffToFractionalHours(rec.clockIn);
    if (inH == null)
        return 'off';
    return inH - STAFF_TARGET_HOUR > 5 / 60 ? 'late' : 'complete';
}
function labShiftLabel(shift) {
    if (shift === 'MATUTINO')
        return 'Turno matutino';
    if (shift === 'VESPERTINO')
        return 'Turno vespertino';
    return 'Personal';
}
function AsistenciaLabScreen() {
    const [date, setDate] = useState(today);
    const windowDates = labLastDates(date, 7);
    const week = useQuery({
        queryKey: ['attendance-week', date],
        queryFn: async () => {
            const lists = await Promise.all(windowDates.map((d) => api(`/api/v1/attendance?date=${d}`)));
            return windowDates.map((d, i) => ({ date: d, rows: lists[i] }));
        },
    });
    const employees = useQuery({
        queryKey: ['employees', 'lab'],
        queryFn: () => api('/api/v1/employees'),
    });
    const shiftById = new Map((employees.data ?? []).map((e) => [e.id, e.primaryShift]));
    const days = week.data ?? [];
    const rows = days.find((d) => d.date === date)?.rows ?? [];
    const now = new Date();
    const nowFrac = now.toISOString().slice(0, 10) === date
        ? now.getHours() + now.getMinutes() / 60
        : STAFF_AXIS_END;
    const enriched = rows.map((r) => {
        const inH = staffToFractionalHours(r.clockIn);
        const outH = staffToFractionalHours(r.clockOut);
        const isAbsent = r.absence;
        const isActive = !isAbsent && inH != null && outH == null;
        const isComplete = !isAbsent && inH != null && outH != null;
        const effectiveOut = outH ?? (isActive ? Math.min(nowFrac, STAFF_AXIS_END) : null);
        const duration = inH != null && effectiveOut != null ? Math.max(0, effectiveOut - inH) : 0;
        const late = inH != null && inH - STAFF_TARGET_HOUR > 5 / 60;
        const lateMin = late ? Math.round((inH - STAFF_TARGET_HOUR) * 60) : 0;
        const weekdots = windowDates.map((d) => ({
            letter: labWeekdayLetter(d),
            cls: labClassifyDay(days.find((w) => w.date === d)?.rows.find((x) => x.employeeId === r.employeeId)),
        }));
        return { r, inH, outH, effectiveOut, isAbsent, isActive, isComplete, duration, late, lateMin, weekdots };
    });
    const onShift = enriched.filter((e) => e.isActive).length;
    const completed = enriched.filter((e) => e.isComplete).length;
    const absent = enriched.filter((e) => e.isAbsent).length;
    const lateCount = enriched.filter((e) => e.late).length;
    const totalHours = enriched.reduce((s, e) => s + e.duration, 0);
    const avgInH = (() => {
        const ins = enriched.map((e) => e.inH).filter((h) => h != null);
        if (!ins.length)
            return null;
        return ins.reduce((a, b) => a + b, 0) / ins.length;
    })();
    const avgInStr = avgInH == null
        ? '—'
        : `${String(Math.floor(avgInH)).padStart(2, '0')}:${String(Math.round((avgInH - Math.floor(avgInH)) * 60)).padStart(2, '0')}`;
    const perDay = days.map((w) => {
        let present = 0, comp = 0, abs = 0, lt = 0, hrs = 0;
        w.rows.forEach((r) => {
            if (r.absence) {
                abs += 1;
                return;
            }
            const inH = staffToFractionalHours(r.clockIn);
            const outH = staffToFractionalHours(r.clockOut);
            if (inH == null)
                return;
            present += 1;
            if (outH != null) {
                comp += 1;
                hrs += Math.max(0, outH - inH);
            }
            if (inH - STAFF_TARGET_HOUR > 5 / 60)
                lt += 1;
        });
        return { present, comp, abs, lt, hrs };
    });
    const spark = (key) => perDay.map((d) => d[key]);
    const byEmp = new Map();
    days.forEach((w) => w.rows.forEach((r) => {
        if (r.absence)
            return;
        const inH = staffToFractionalHours(r.clockIn);
        const outH = staffToFractionalHours(r.clockOut);
        if (inH == null || outH == null)
            return;
        const cur = byEmp.get(r.employeeId) ?? { name: r.employeeName, hours: 0 };
        cur.hours += Math.max(0, outH - inH);
        byEmp.set(r.employeeId, cur);
    }));
    const ranking = [...byEmp.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.hours - a.hours);
    const maxRankHours = ranking[0]?.hours || 1;
    const alerts = enriched.filter((e) => e.isAbsent || e.late);
    const ticks = ['06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'];
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHead, { title: "Asistencia", subtitle: "Entradas, salidas y faltas del personal. Compara entradas contra la hora objetivo de 07:30.", tone: "hero", actions: _jsxs("div", { className: "flex items-end gap-2", children: [_jsx("input", { type: "date", value: date, onChange: (e) => setDate(e.target.value), className: "tl-input", style: { width: 160 } }), _jsx(NavLink, { to: "/asistencia", className: "tl-btn", children: "Marcar entrada / salida \u2192" })] }) }), _jsxs("div", { className: "grid grid-cols-2 gap-3 md:grid-cols-5", children: [_jsxs("div", { className: "tl2-kpi t-good", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "En turno"] }), _jsx("div", { className: "tl2-kpi__value", children: onShift }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsx("span", { children: "con entrada activa" }), _jsx(Sparkline, { data: spark('present'), color: "var(--good-600)" })] })] }), _jsxs("div", { className: "tl2-kpi t-info", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Completos"] }), _jsx("div", { className: "tl2-kpi__value", children: completed }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsx("span", { children: "entrada y salida" }), _jsx(Sparkline, { data: spark('comp'), color: "var(--primary-600)" })] })] }), _jsxs("div", { className: "tl2-kpi t-bad", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Faltas"] }), _jsx("div", { className: "tl2-kpi__value", children: absent }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsx("span", { children: "sin marcar" }), _jsx(Sparkline, { data: spark('abs'), color: "var(--bad-600)" })] })] }), _jsxs("div", { className: "tl2-kpi t-warn", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Llegadas tarde"] }), _jsx("div", { className: "tl2-kpi__value", children: lateCount }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsx("span", { children: "vs objetivo 07:30" }), _jsx(Sparkline, { data: spark('lt'), color: "var(--warn-600)" })] })] }), _jsxs("div", { className: "tl2-kpi", children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), "Horas trabajadas"] }), _jsx("div", { className: "tl2-kpi__value", children: staffFormatDuration(totalHours) }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsxs("span", { children: ["prom. entrada ", avgInStr] }), _jsx(Sparkline, { data: spark('hrs'), color: "var(--ink-400)" })] })] })] }), _jsxs("div", { className: "tl2-card t-emerald", children: [_jsxs("div", { className: "tl2-card__head", children: [_jsxs("div", { children: [_jsx("h3", { children: "L\u00EDnea del d\u00EDa" }), _jsx("p", { children: "Cada barra es un turno. La l\u00EDnea marca la hora objetivo de entrada (07:30)." })] }), _jsx(Pill, { tone: "good", children: "06:00 \u2192 20:00" })] }), _jsx("div", { className: "tl2-card__body flush", children: week.isLoading ? (_jsx("div", { className: "p-6 text-[12.5px] text-ink-400", children: "Cargando\u2026" })) : enriched.length === 0 ? (_jsx("div", { className: "p-4", children: _jsx(EmptyState, { icon: _jsx(ICalendar, { size: 20 }), title: "Sin registros para esta fecha", description: "Los operadores marcan entradas y salidas desde la pantalla Asistencia.", tone: "info" }) })) : (_jsxs("div", { style: { padding: '12px 0 8px' }, children: [_jsxs("div", { className: "tl2-shift-axis", children: [_jsx("div", {}), _jsx("div", { className: "tl2-shift-axis__ticks", children: ticks.slice(0, -1).map((t) => _jsx("span", { children: t }, t)) }), _jsx("div", { style: { textAlign: 'right', fontSize: 10, color: 'var(--ink-400)', fontWeight: 700, fontFamily: 'var(--font-mono)' }, children: "HORAS" })] }), enriched.map((e) => {
                                    const tone = e.isActive ? 't-en' : e.isComplete ? 't-out' : 't-falta';
                                    const left = e.inH != null ? staffTrackPct(e.inH) : 8;
                                    const right = e.effectiveOut != null ? staffTrackPct(e.effectiveOut) : (e.isAbsent ? 92 : staffTrackPct(e.inH ?? STAFF_AXIS_START) + 5);
                                    const width = Math.max(right - left, 6);
                                    return (_jsxs("div", { className: "tl2-shift", children: [_jsxs("div", { className: "tl2-shift__who", children: [_jsx("div", { className: "av", style: { background: staffHashTone(e.r.employeeName) }, children: staffNameInitials(e.r.employeeName) }), _jsxs("div", { style: { minWidth: 0 }, children: [_jsx("div", { className: "nm", children: e.r.employeeName }), _jsx("div", { className: "rl", children: labShiftLabel(shiftById.get(e.r.employeeId)) })] })] }), _jsxs("div", { className: "tl2-shift__track", children: [_jsx("div", { className: "tl2-shift__target", style: { left: `calc(${staffTrackPct(STAFF_TARGET_HOUR)}% - 1px)` } }), e.isAbsent ? (_jsx("div", { className: "tl2-shift__bar t-falta", style: { left: '8%', width: '84%' }, children: _jsx("span", { style: { width: '100%', textAlign: 'center' }, children: "FALTA" }) })) : e.inH != null ? (_jsxs("div", { className: `tl2-shift__bar ${tone}`, style: { left: `${left}%`, width: `${width}%` }, children: [_jsx("span", { children: e.r.clockIn ? formatLocalTime(e.r.clockIn) : '—' }), _jsx("span", { children: e.isActive ? 'AHORA' : (e.r.clockOut ? formatLocalTime(e.r.clockOut) : '') })] })) : null] }), _jsxs("div", { className: "tl2-shift__hours", children: [e.isAbsent ? _jsx("span", { style: { color: 'var(--bad-700)' }, children: "\u2014" }) : staffFormatDuration(e.duration), _jsx("div", { className: "sub", children: e.isAbsent
                                                            ? _jsx("span", { style: { color: 'var(--bad-700)' }, children: "sin marcar" })
                                                            : e.late
                                                                ? _jsxs("span", { style: { color: 'var(--warn-700)' }, children: ["+", e.lateMin, " min tarde"] })
                                                                : _jsx("span", { style: { color: 'var(--good-700)' }, children: "a tiempo" }) })] })] }, e.r.id));
                                })] })) })] }), _jsxs("div", { className: "grid gap-4 xl:grid-cols-[1.4fr_1fr]", children: [_jsxs("div", { className: "tl2-card t-purple", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "Roster del d\u00EDa" }), _jsxs("p", { children: [enriched.length, " personas \u00B7 ", onShift, " activas ahora"] })] }) }), _jsx("div", { className: "tl2-card__body", children: enriched.length === 0 ? (_jsx("p", { className: "text-[12.5px] text-ink-400", children: "Sin actividad para esta fecha." })) : (_jsx("div", { className: "tl2-roster", children: enriched.map((e) => {
                                        const cls = e.isActive ? 't-en' : e.isAbsent ? 't-falta' : 't-out';
                                        return (_jsxs("div", { className: `tl2-roster__card ${cls}`, children: [_jsxs("div", { className: "tl2-roster__head", children: [_jsx("div", { className: "tl2-roster__avatar", style: { background: staffHashTone(e.r.employeeName) }, children: staffNameInitials(e.r.employeeName) }), _jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [_jsx("div", { className: "tl2-roster__name", style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: e.r.employeeName }), _jsx("div", { className: "tl2-roster__role", children: labShiftLabel(shiftById.get(e.r.employeeId)) })] }), _jsx(Pill, { tone: e.isActive ? 'good' : e.isAbsent ? 'bad' : 'gray', children: e.isActive ? 'En turno' : e.isAbsent ? 'Falta' : 'Completo' })] }), _jsxs("div", { className: "tl2-roster__stamps", children: [_jsxs("div", { className: "tl2-roster__stamp", children: [_jsx("span", { className: "lbl", children: "Entrada" }), _jsx("span", { className: "val", children: e.r.clockIn ? formatLocalTime(e.r.clockIn) : '—' })] }), _jsxs("div", { className: "tl2-roster__stamp", children: [_jsx("span", { className: "lbl", children: "Salida" }), _jsx("span", { className: "val", children: e.r.clockOut ? formatLocalTime(e.r.clockOut) : (e.isActive ? 'activo' : '—') })] })] }), _jsxs("div", { className: "tl2-duration", children: [_jsxs("div", { children: [_jsx("div", { className: "lbl", children: "Duraci\u00F3n" }), _jsx("div", { className: "v", children: e.isAbsent ? '—' : staffFormatDuration(e.duration) })] }), !e.isAbsent && (_jsx("span", { className: `tl2-roster__late ${e.late ? 'late' : 'on'}`, children: e.late ? `+${e.lateMin}m tarde` : 'A TIEMPO' }))] }), _jsxs("div", { children: [_jsx("div", { style: { fontSize: 9.5, fontWeight: 800, letterSpacing: '0.10em', color: 'var(--ink-500)', textTransform: 'uppercase', marginBottom: 6 }, children: "\u00DAltimos 7 d\u00EDas" }), _jsx("div", { className: "tl2-weekdots", children: e.weekdots.map((d, i) => (_jsx("div", { className: `tl2-weekdots__d ${d.cls}`, title: d.letter, children: d.letter }, i))) })] })] }, e.r.id));
                                    }) })) })] }), _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "tl2-card t-amber", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "Ranking de puntualidad" }), _jsx("p", { children: "\u00DAltimos 7 d\u00EDas \u00B7 horas acumuladas" })] }) }), _jsx("div", { className: "tl2-card__body", children: ranking.length === 0 ? (_jsx("p", { className: "text-[12.5px] text-ink-400", children: "A\u00FAn no hay tiempo trabajado." })) : (_jsx("div", { className: "flex flex-col gap-2.5", children: ranking.slice(0, 8).map((r, i) => {
                                                const pct = Math.round((r.hours / maxRankHours) * 100);
                                                return (_jsxs("div", { className: "grid items-center gap-2.5", style: { gridTemplateColumns: '20px 26px 1fr 60px' }, children: [_jsx("div", { style: { fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, color: 'var(--ink-400)', textAlign: 'center' }, children: i + 1 }), _jsx("div", { style: { width: 26, height: 26, borderRadius: 7, background: staffHashTone(r.name), color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 10 }, children: staffNameInitials(r.name) }), _jsxs("div", { style: { minWidth: 0 }, children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }, children: [_jsx("span", { style: { fontSize: 12.5, fontWeight: 700, color: 'var(--ink-900)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, children: r.name }), _jsxs("span", { style: { fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-500)', fontWeight: 700 }, children: [pct, "%"] })] }), _jsx("div", { style: { height: 6, borderRadius: 999, background: 'var(--ink-100)', overflow: 'hidden' }, children: _jsx("div", { style: { width: `${pct}%`, height: '100%', background: pct >= 90 ? 'var(--good-500)' : pct >= 60 ? 'var(--warn-500)' : 'var(--bad-500)', borderRadius: 999 } }) })] }), _jsx("div", { style: { textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 800, color: 'var(--ink-900)' }, children: staffFormatDuration(r.hours) })] }, r.id));
                                            }) })) })] }), _jsxs("div", { className: "tl2-card t-rose", children: [_jsx("div", { className: "tl2-card__head", children: _jsxs("div", { children: [_jsx("h3", { children: "Por revisar" }), _jsx("p", { children: "Eventos para confirmar antes del corte" })] }) }), _jsx("div", { className: "tl2-card__body", children: alerts.length === 0 ? (_jsxs("div", { className: "flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-2.5 text-[12.5px] text-emerald-800", children: [_jsx("span", { className: "flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white", children: _jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "3", strokeLinecap: "round", strokeLinejoin: "round", children: _jsx("path", { d: "M5 12l5 5L20 7" }) }) }), "Todo en orden hoy."] })) : (_jsx("div", { className: "flex flex-col gap-2", children: alerts.map((e) => (_jsxs("div", { className: "flex items-center gap-2.5 rounded-lg px-2.5 py-2", style: {
                                                    background: e.isAbsent ? 'var(--bad-50)' : 'var(--warn-50)',
                                                    border: `1px solid ${e.isAbsent ? 'var(--bad-100)' : 'var(--warn-100)'}`,
                                                }, children: [_jsx("div", { className: "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white", style: { background: e.isAbsent ? 'var(--bad-500)' : 'var(--warn-500)' }, children: e.isAbsent ? '!' : '?' }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "text-[12.5px] font-bold text-ink-900", children: [e.r.employeeName, " \u00B7 ", e.isAbsent ? 'falta sin justificar' : `entrada ${formatLocalTime(e.r.clockIn)}`] }), _jsx("div", { className: "text-[11px] text-ink-500", children: e.isAbsent ? 'Considerar contacto con el lavador.' : `${e.lateMin} min tarde respecto al objetivo 07:30.` })] })] }, e.r.id))) })) })] })] })] })] }));
}
function AttendanceScreen() {
    const queryClient = useQueryClient();
    const [date, setDate] = useState(today);
    const [toast, setToast] = useState(null);
    const [clockOutId, setClockOutId] = useState(null);
    const [clockOutTime, setClockOutTime] = useState('');
    const showToast = (message) => {
        setToast(message);
        window.setTimeout(() => setToast(null), 1800);
    };
    const employees = useQuery({
        queryKey: ['employees'],
        queryFn: () => api('/api/v1/employees'),
    });
    const records = useQuery({
        queryKey: ['attendance', date],
        queryFn: () => api(`/api/v1/attendance?date=${date}`),
    });
    const attendedIds = new Set((records.data ?? []).map((r) => r.employeeId));
    const activeEmployees = (employees.data ?? []).filter((e) => e.active);
    const notRecorded = activeEmployees.filter((e) => !attendedIds.has(e.id));
    const clockIn = useMutation({
        mutationFn: ({ employeeId, recordId }) => {
            if (recordId != null) {
                return api(`/api/v1/attendance/${recordId}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'PRESENT' }),
                });
            }
            return api('/api/v1/attendance', {
                method: 'POST',
                body: JSON.stringify({ employeeId, workDate: date, status: 'PRESENT' }),
            });
        },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['attendance', date] });
            showToast('Entrada registrada');
        },
    });
    const markAbsent = useMutation({
        mutationFn: ({ employeeId, recordId }) => {
            if (recordId != null) {
                return api(`/api/v1/attendance/${recordId}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status: 'ABSENT' }),
                });
            }
            return api('/api/v1/attendance', {
                method: 'POST',
                body: JSON.stringify({ employeeId, workDate: date, status: 'ABSENT' }),
            });
        },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['attendance', date] });
            showToast('Falta registrada');
        },
    });
    // Unified status mutation — sends an explicit AttendanceStatus per V54.
    // PATCH when the record exists, POST when it doesn't. The backend rejects
    // a POST for a (employee, workDate) pair that already has a row, so without
    // the recordId branch, switching motivos on an already-marked row fails.
    const setAttendanceStatus = useMutation({
        mutationFn: ({ employeeId, status, label, recordId }) => {
            if (recordId != null) {
                return api(`/api/v1/attendance/${recordId}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status }),
                });
            }
            return api('/api/v1/attendance', {
                method: 'POST',
                body: JSON.stringify({ employeeId, workDate: date, status }),
            });
        },
        onSuccess: async (_data, vars) => {
            await queryClient.invalidateQueries({ queryKey: ['attendance', date] });
            showToast(`${vars.label} registrado`);
        },
    });
    const clockOut = useMutation({
        mutationFn: ({ id, clockOutIso }) => api(`/api/v1/attendance/${id}`, {
            method: 'PATCH',
            body: JSON.stringify({ clockOut: clockOutIso }),
        }),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ['attendance', date] });
            setClockOutId(null);
            setClockOutTime('');
            showToast('Salida registrada');
        },
    });
    const handleClockOut = (id) => {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        setClockOutTime(`${hh}:${mm}`);
        setClockOutId(id);
    };
    const submitClockOut = () => {
        if (clockOutId == null || !clockOutTime)
            return;
        const [hh, mm] = clockOutTime.split(':').map(Number);
        const d = new Date(`${date}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`);
        clockOut.mutate({ id: clockOutId, clockOutIso: d.toISOString() });
    };
    const { hasRole } = useAuth();
    // Mark everyone not yet recorded as Presente in one tap. Anyone already marked
    // (falta, descanso, enfermo...) is left alone: overwriting a falta would erase its pay penalty.
    const markAllPresent = () => {
        const recorded = new Set((records.data ?? []).map((r) => r.employeeId));
        for (const emp of activeEmployees) {
            if (!recorded.has(emp.id))
                clockIn.mutate({ employeeId: emp.id });
        }
    };
    // Derive each active employee's current display state from records.
    const records_ = records.data ?? [];
    const recordByEmployee = new Map();
    for (const r of records_)
        recordByEmployee.set(r.employeeId, r);
    const roster = activeEmployees.map((emp) => {
        const rec = recordByEmployee.get(emp.id);
        let state;
        let reason = null;
        if (!rec) {
            state = 'unrecorded';
        }
        else if (rec.status === 'PRESENT' || (!rec.absence && !rec.status)) {
            state = rec.clockOut ? 'present-out' : 'present-in';
        }
        else {
            state = 'falta';
            if (rec.status === 'REST_DAY')
                reason = 'descanso';
            else if (rec.status === 'SICK')
                reason = 'enfermo';
            else if (rec.status === 'WEATHER')
                reason = 'clima';
            else if (rec.status === 'SUSPENDED')
                reason = 'permiso';
            else
                reason = 'falta';
        }
        return { emp, rec, state, reason };
    });
    const presentCount = roster.filter((r) => r.state === 'present-in' || r.state === 'present-out').length;
    const faltaCount = roster.filter((r) => r.state === 'falta').length;
    const REASON_META = {
        falta: { label: 'Sin motivo', dot: '#ef4444', bg: 'var(--bad-50)', tx: 'var(--bad-700)', br: 'var(--bad-500)' },
        descanso: { label: 'Descanso', dot: '#64748b', bg: 'var(--ink-100)', tx: 'var(--ink-700)', br: 'var(--ink-400)' },
        enfermo: { label: 'Enfermo', dot: '#f59e0b', bg: 'var(--warn-50)', tx: 'var(--warn-700)', br: 'var(--warn-500)' },
        clima: { label: 'Clima', dot: '#3b82f6', bg: '#eff6ff', tx: '#1d4ed8', br: '#3b82f6' },
        permiso: { label: 'Permiso', dot: '#8b5cf6', bg: 'var(--primary-50)', tx: 'var(--primary-700)', br: 'var(--primary-500)' },
    };
    const REASON_ORDER = ['falta', 'descanso', 'enfermo', 'clima', 'permiso'];
    const reasonBreakdown = REASON_ORDER
        .filter((id) => id !== 'falta')
        .map((id) => ({ id, ...REASON_META[id], n: roster.filter((r) => r.state === 'falta' && r.reason === id).length }))
        .filter((r) => r.n > 0);
    const setStateForEmployee = (emp, recordId, kind, reason = 'falta') => {
        if (kind === 'present') {
            clockIn.mutate({ employeeId: emp.id, recordId });
        }
        else if (reason === 'falta') {
            markAbsent.mutate({ employeeId: emp.id, recordId });
        }
        else {
            const status = reason === 'descanso' ? 'REST_DAY'
                : reason === 'enfermo' ? 'SICK'
                    : reason === 'clima' ? 'WEATHER'
                        : 'SUSPENDED';
            setAttendanceStatus.mutate({ employeeId: emp.id, recordId, status, label: REASON_META[reason].label });
        }
    };
    return (_jsxs("section", { className: "space-y-5", children: [_jsx(PageHeaderV2, { eyebrow: `PERSONAL · ${date}`, eyebrowDot: true, title: "Asistencia", subtitle: _jsxs(_Fragment, { children: ["Marca qui\u00E9n vino ", date === today ? 'hoy' : 'ese día', " \u00B7 Presente o Falta. Si quieres, ponle motivo a la falta.", ' ', hasRole('GERENTE') && (_jsx(NavLink, { to: "/reporte-personal", className: "font-semibold text-violet-600 no-underline hover:text-violet-700", children: "Reporte de personal \u2192" }))] }), actions: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10 }, children: [_jsx("input", { type: "date", value: date, onChange: (e) => setDate(e.target.value), disabled: !hasRole('GERENTE'), title: hasRole('GERENTE') ? undefined : 'Solo un gerente puede corregir otros días', className: "tl-input", style: { width: 160 } }), _jsx(Button, { kind: "secondary", icon: _jsx(ICheck, { size: 16 }), onClick: markAllPresent, disabled: clockIn.isPending || markAbsent.isPending || setAttendanceStatus.isPending, children: "Todos Presente" })] }) }), records.error && _jsx(ErrorMessage, { message: records.error.message }), clockIn.error && _jsx(ErrorMessage, { message: clockIn.error.message }), markAbsent.error && _jsx(ErrorMessage, { message: markAbsent.error.message }), setAttendanceStatus.error && _jsx(ErrorMessage, { message: setAttendanceStatus.error.message }), _jsxs("div", { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }, children: [_jsxs("div", { style: {
                            display: 'inline-flex', alignItems: 'center', gap: 9,
                            padding: '10px 18px', borderRadius: 14,
                            background: 'var(--good-50)', border: '1px solid var(--good-500)',
                        }, children: [_jsx("span", { style: { width: 10, height: 10, borderRadius: 999, background: '#22c55e' } }), _jsx("span", { style: { fontSize: 13, fontWeight: 700, color: 'var(--good-700)' }, children: "Presente" }), _jsx("span", { className: "tl2-mono-display", style: { fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: 'var(--good-700)' }, children: presentCount })] }), _jsxs("div", { style: {
                            display: 'inline-flex', alignItems: 'center', gap: 9,
                            padding: '10px 18px', borderRadius: 14,
                            background: faltaCount ? 'var(--bad-50)' : '#fff',
                            border: `1px solid ${faltaCount ? 'var(--bad-500)' : 'var(--border-soft)'}`,
                            opacity: faltaCount ? 1 : 0.6,
                        }, children: [_jsx("span", { style: { width: 10, height: 10, borderRadius: 999, background: '#ef4444' } }), _jsx("span", { style: { fontSize: 13, fontWeight: 700, color: faltaCount ? 'var(--bad-700)' : 'var(--ink-500)' }, children: "Falta" }), _jsx("span", { className: "tl2-mono-display", style: { fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 800, color: faltaCount ? 'var(--bad-700)' : 'var(--ink-400)' }, children: faltaCount })] }), reasonBreakdown.length > 0 && (_jsxs("div", { style: { display: 'inline-flex', alignItems: 'center', gap: 7, marginLeft: 2 }, children: [_jsx("span", { style: { fontSize: 11.5, color: 'var(--ink-400)' }, children: "incluye" }), reasonBreakdown.map((r) => (_jsxs("span", { style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: r.tx, fontWeight: 600 }, children: [_jsx("span", { style: { width: 7, height: 7, borderRadius: 999, background: r.dot } }), r.n, " ", r.label.toLowerCase()] }, r.id)))] })), _jsxs("div", { style: { marginLeft: 'auto', fontSize: 12.5, color: 'var(--ink-500)' }, children: [_jsx("b", { style: { color: 'var(--good-700)' }, children: presentCount }), " de ", _jsx("b", { style: { color: 'var(--ink-900)' }, children: activeEmployees.length }), " presentes"] })] }), _jsxs(Panel, { flush: true, children: [_jsxs("div", { style: {
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '11px 18px', background: 'var(--ink-50)', borderBottom: '1px solid var(--border-soft)',
                        }, children: [_jsx("span", { style: { fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-500)' }, children: "Lavador" }), _jsx("span", { style: { fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-500)' }, children: date === today ? 'Estado de hoy' : 'Estado del día' })] }), roster.length === 0 && (_jsx(EmptyState, { icon: _jsx(ICalendar, { size: 20 }), title: "Sin lavadores activos", description: "Da de alta lavadores en Cat\u00E1logos para empezar a marcar asistencia.", tone: "info" })), roster.map(({ emp, rec, state, reason }, idx) => (_jsx(AttendanceRow, { idx: idx, emp: emp, state: state, reason: reason, inTime: rec?.clockIn, outTime: rec?.clockOut, recordId: rec?.id, reasonMeta: REASON_META, reasonOrder: REASON_ORDER, busy: clockIn.isPending || markAbsent.isPending || setAttendanceStatus.isPending, onSet: (kind, r) => setStateForEmployee(emp, rec?.id, kind, r), onClockOut: handleClockOut }, emp.id)))] }), clockOutId != null && (_jsx(Modal, { title: "Registrar salida", narrow: true, onClose: () => { setClockOutId(null); setClockOutTime(''); }, children: _jsxs("div", { className: "p-6", children: [_jsxs("label", { className: "block", children: [_jsx("span", { className: "mb-1 block text-sm font-medium text-ink-700", children: "Hora de salida" }), _jsx("input", { type: "time", value: clockOutTime, onChange: (e) => setClockOutTime(e.target.value), className: "w-full", autoFocus: true })] }), clockOut.error && _jsx("p", { className: "mt-2 text-sm text-red-600", children: clockOut.error.message }), _jsxs("div", { className: "mt-6 flex justify-end gap-2", children: [_jsx(Button, { kind: "ghost", onClick: () => { setClockOutId(null); setClockOutTime(''); }, children: "Cancelar" }), _jsx(Button, { kind: "primary", disabled: !clockOutTime || clockOut.isPending, onClick: submitClockOut, children: clockOut.isPending ? 'Guardando...' : 'Guardar' })] })] }) })), toast && _jsx(Toast, { message: toast })] }));
}
/**
 * Roster row — kit AttendanceRow ported to real data. Visual primary is the
 * 2-way Presente / Falta segmented control. When Falta is on, an optional
 * Motivo dropdown surfaces (Sin motivo / Descanso / Enfermo / Clima / Permiso).
 * Clock-out icon-button appears on present-in rows.
 */
function AttendanceRow({ idx, emp, state, reason, inTime, outTime, recordId, reasonMeta, reasonOrder, busy, onSet, onClockOut, }) {
    const [pickMotivo, setPickMotivo] = useState(false);
    const present = state === 'present-in' || state === 'present-out';
    const falta = state === 'falta';
    const r = reason ?? 'falta';
    const rm = reasonMeta[r];
    const tone = nmTone(emp.fullName);
    const tint = present
        ? '#fff'
        : falta && r === 'falta'
            ? 'rgba(254,226,226,0.30)'
            : falta
                ? rm.bg + '88'
                : '#fff';
    const shiftLabel = emp.primaryShift
        ? emp.primaryShift === 'MATUTINO' ? 'Matutino' : 'Vespertino'
        : null;
    return (_jsx("div", { style: {
            borderTop: idx === 0 ? 0 : '1px solid var(--ink-100)',
            background: tint,
            transition: 'background .2s ease',
        }, children: _jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '13px 18px', flexWrap: 'wrap' }, children: [_jsx("span", { style: {
                        width: 40, height: 40, borderRadius: 11,
                        background: tone, color: '#fff',
                        display: 'grid', placeItems: 'center',
                        fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 15,
                        flex: '0 0 auto',
                    }, children: nmInitials(emp.fullName) }), _jsxs("div", { style: { flex: 1, minWidth: 0 }, children: [_jsx("div", { style: { fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 700, color: 'var(--ink-900)', letterSpacing: '-0.01em' }, children: emp.fullName }), _jsxs("div", { style: { fontSize: 11.5, color: 'var(--ink-500)' }, children: ["Lavador", shiftLabel ? ` · ${shiftLabel}` : '', state === 'present-in' && inTime && _jsxs(_Fragment, { children: [" \u00B7 entrada ", formatLocalTime(inTime)] }), state === 'present-out' && inTime && outTime && _jsxs(_Fragment, { children: [" \u00B7 ", formatLocalTime(inTime), " \u2192 ", formatLocalTime(outTime)] })] })] }), falta && (pickMotivo ? (_jsx("div", { style: { display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'flex-end', maxWidth: 360 }, children: reasonOrder.map((id) => {
                        const meta = reasonMeta[id];
                        const on = id === r;
                        return (_jsxs("button", { type: "button", onClick: () => { onSet('falta', id); setPickMotivo(false); }, disabled: busy, className: "tl2-press", style: {
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '5px 10px', borderRadius: 999,
                                cursor: busy ? 'not-allowed' : 'pointer',
                                fontFamily: 'inherit', fontSize: 12, fontWeight: 700,
                                background: on ? meta.dot : meta.bg,
                                color: on ? '#fff' : meta.tx,
                                border: `1px solid ${on ? meta.dot : meta.br}`,
                                opacity: busy ? 0.6 : 1,
                            }, children: [_jsx("span", { style: { width: 6, height: 6, borderRadius: 999, background: on ? '#fff' : meta.dot } }), meta.label] }, id));
                    }) })) : (_jsxs("button", { type: "button", onClick: () => setPickMotivo(true), className: "tl2-press", style: {
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '6px 11px', borderRadius: 999,
                        cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 600,
                        background: '#fff', color: rm.tx, border: `1px dashed ${rm.br}`,
                    }, children: [_jsx("span", { style: { width: 6, height: 6, borderRadius: 999, background: rm.dot } }), r === 'falta' ? 'Motivo' : rm.label, _jsx("svg", { width: "11", height: "11", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round", style: { opacity: 0.5 }, children: _jsx("path", { d: "M6 9l6 6 6-6" }) })] }))), state === 'present-in' && recordId != null && (_jsx("button", { type: "button", onClick: () => onClockOut(recordId), className: "tl2-press", title: "Registrar salida", "aria-label": "Registrar salida", style: {
                        width: 32, height: 32, borderRadius: 999,
                        border: '1px solid var(--border-strong)', background: '#fff',
                        color: 'var(--ink-700)', cursor: 'pointer',
                        display: 'grid', placeItems: 'center',
                    }, children: _jsx(ILock, { size: 14 }) })), _jsxs("div", { style: {
                        display: 'inline-flex', padding: 3, gap: 3,
                        background: 'var(--ink-100)', borderRadius: 999, flex: '0 0 auto',
                    }, children: [_jsxs("button", { type: "button", onClick: () => { onSet('present'); setPickMotivo(false); }, disabled: busy, className: "tl2-press", style: {
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '6px 14px', borderRadius: 999, border: 0,
                                cursor: busy ? 'not-allowed' : 'pointer',
                                fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
                                background: present ? '#22c55e' : 'transparent',
                                color: present ? '#fff' : 'var(--ink-500)',
                                boxShadow: present ? '0 2px 6px -2px rgba(34,197,94,0.5)' : 'none',
                                transition: 'all .15s',
                                opacity: busy ? 0.6 : 1,
                            }, children: [present && _jsx(ICheck, { size: 13, stroke: 2.8 }), "Presente"] }), _jsx("button", { type: "button", onClick: () => onSet('falta', r), disabled: busy, className: "tl2-press", style: {
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '6px 14px', borderRadius: 999, border: 0,
                                cursor: busy ? 'not-allowed' : 'pointer',
                                fontFamily: 'inherit', fontSize: 13, fontWeight: 700,
                                background: falta ? '#ef4444' : 'transparent',
                                color: falta ? '#fff' : 'var(--ink-500)',
                                boxShadow: falta ? '0 2px 6px -2px rgba(239,68,68,0.5)' : 'none',
                                transition: 'all .15s',
                                opacity: busy ? 0.6 : 1,
                            }, children: "Falta" })] })] }) }));
}
export default function App() {
    return (_jsx(AuthProvider, { children: _jsx(AppShell, {}) }));
}
