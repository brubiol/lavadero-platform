import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { IAlert, ICheck, IInfo } from './icons';
const METRIC_VARIANT_TO_TONE = {
    default: 'default',
    success: 'good',
    danger: 'bad',
    info: 'info',
    feature: 'feature',
    warn: 'warn',
};
export function variantToTone(v) {
    return v ? METRIC_VARIANT_TO_TONE[v] : 'default';
}
function slugify(label) {
    // Strip Spanish diacritics first so "Préstamos" → "prestamos" — keeps
    // ASCII test ids stable as we add proper accents to UI copy.
    const ascii = label.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
// ─── Panel ──────────────────────────────────────────────────────────────
export function Panel({ title, subtitle, actions, foot, children, flush = false, tone = 'default', className = '', style, testId, }) {
    const slug = typeof title === 'string' ? slugify(title) : '';
    const toneCls = tone !== 'default' ? tone : '';
    return (_jsxs("div", { className: `tl-panel ${toneCls} ${className}`.trim(), style: style, "data-testid": testId ?? (slug ? `panel-${slug}` : undefined), children: [(title || actions) && (_jsxs("div", { className: "tl-panel-head", children: [_jsxs("div", { children: [title && _jsx("h3", { children: title }), subtitle && _jsx("p", { children: subtitle })] }), actions && _jsx("div", { className: "flex items-center gap-2", children: actions })] })), _jsx("div", { className: `tl-panel-body ${flush ? 'flush' : ''}`, children: children }), foot && _jsx("div", { className: "tl-panel-foot", children: foot })] }));
}
// ─── Metric ─────────────────────────────────────────────────────────────
export function Metric({ label, value, sub, tone, variant, cur, delta, dir, }) {
    const resolvedTone = tone ?? variantToTone(variant);
    const slug = slugify(label);
    return (_jsxs("div", { className: `tl-metric ${resolvedTone !== 'default' ? resolvedTone : ''}`, "data-testid": `metric-${slug}`, children: [_jsxs("div", { className: "label", children: [_jsx("span", { className: "dot" }), label] }), _jsxs("div", { className: "value", "data-testid": `metric-${slug}-value`, children: [cur && _jsx("span", { className: "cur", children: cur }), value] }), (sub || delta) && (_jsxs("div", { className: "sub", children: [sub, delta && (_jsxs("span", { className: `delta ${dir === 'up' ? 'up' : 'down'}`, children: [dir === 'up' ? '▲' : '▼', " ", delta] }))] }))] }));
}
// ─── Pill ───────────────────────────────────────────────────────────────
export function Pill({ tone = 'gray', children, dot = true }) {
    return (_jsxs("span", { className: `tl-pill ${tone}`, children: [dot && _jsx("span", { className: "dot" }), children] }));
}
const STATUS_TONE = {
    Activo: ['good', 'Activo'],
    Cortesia: ['warn', 'Cortesia'],
    Cortesía: ['warn', 'Cortesia'],
    Cancelado: ['bad', 'Cancelado'],
    Efectivo: ['gray', 'Efectivo'],
    Tarjeta: ['info', 'Tarjeta'],
    OK: ['good', 'OK'],
    'Stock bajo': ['warn', 'Stock bajo'],
    'Sin control': ['gray', 'Sin control'],
    Abierto: ['gray', 'Abierto'],
    Cerrado: ['good', 'Cerrado'],
    Calculado: ['info', 'Calculado'],
    Bloqueado: ['good', 'Bloqueado'],
};
export function StatusPill({ kind }) {
    const [tone, label] = STATUS_TONE[kind] ?? ['gray', kind];
    return _jsx(Pill, { tone: tone, children: label });
}
// ─── Banner ─────────────────────────────────────────────────────────────
export function Banner({ tone = 'info', title, text, cta, icon, }) {
    const fallbackIcon = tone === 'warn' || tone === 'bad' ? _jsx(IAlert, { size: 18 }) : tone === 'good' ? _jsx(ICheck, { size: 18 }) : _jsx(IInfo, { size: 18 });
    return (_jsxs("div", { className: `tl-banner ${tone}`, children: [_jsx("div", { className: "b-icon", children: icon ?? fallbackIcon }), _jsxs("div", { className: "b-body", children: [_jsx("div", { className: "b-title", children: title }), text && _jsx("div", { className: "b-text", children: text })] }), cta && _jsx("div", { className: "flex items-center gap-2", children: cta })] }));
}
export function Button({ kind = 'secondary', size = 'md', icon, children, onClick, block, type = 'button', disabled, loading, className = '', testId, style, }) {
    const sizeCls = size === 'sm' ? 'tl-btn-sm' : size === 'lg' ? 'tl-btn-lg' : '';
    const blockCls = block ? 'tl-btn-block' : '';
    const iconOnly = icon && !children ? 'tl-btn-icon' : '';
    return (_jsxs("button", { type: type, onClick: onClick, disabled: disabled || loading, "data-testid": testId, style: style, className: `tl-btn tl-btn-${kind} ${sizeCls} ${blockCls} ${iconOnly} ${className}`.trim(), children: [loading ? _jsx("span", { className: "tl-btn-spinner" }) : icon, children] }));
}
// ─── Field ──────────────────────────────────────────────────────────────
export function Field({ label, hint, error, children, }) {
    return (_jsxs("div", { className: "tl-field", children: [label && _jsx("label", { children: label }), children, hint && !error && _jsx("div", { className: "hint", children: hint }), error && _jsx("div", { className: "err", children: error })] }));
}
// ─── Plate ──────────────────────────────────────────────────────────────
export function Plate({ children }) {
    return _jsx("span", { className: "tl-plate", children: children });
}
// ─── Avatars ────────────────────────────────────────────────────────────
const TONE_PALETTE = [
    '#7c3aed', '#059669', '#dc2626', '#d97706', '#1d4ed8', '#5b2c83', '#0891b2', '#be123c',
];
function hashTone(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i += 1)
        h = (h * 31 + seed.charCodeAt(i)) | 0;
    return TONE_PALETTE[Math.abs(h) % TONE_PALETTE.length];
}
export function Avatars({ names, max = 3 }) {
    const shown = names.slice(0, max);
    const extra = names.length - shown.length;
    return (_jsxs("span", { className: "tl-avs", children: [shown.map((name, i) => (_jsx("span", { className: "av", style: { background: hashTone(name) }, children: (name[0] ?? '?').toUpperCase() }, i))), extra > 0 && (_jsxs("span", { className: "av", style: { background: '#94a3b8' }, children: ["+", extra] }))] }));
}
// ─── SummaryRow ─────────────────────────────────────────────────────────
/**
 * Two-prop styles supported for ergonomics:
 *   <SummaryRow k="Total" v="$1,200" />
 *   <SummaryRow label="Total" value="$1,200" />   (legacy)
 */
export function SummaryRow(props) {
    const k = props.k ?? props.label;
    const v = props.v ?? props.value;
    const color = props.vTone === 'good' ? 'var(--good-700)' : props.vTone === 'warn' ? 'var(--warn-700)' : props.vTone === 'bad' ? 'var(--bad-700)' : undefined;
    const slug = typeof k === 'string' ? slugify(k) : '';
    return (_jsxs("div", { className: "tl-srow", "data-testid": slug ? `summary-${slug}` : undefined, children: [_jsx("span", { className: "k", children: k }), _jsx("span", { className: "v", style: color ? { color } : undefined, "data-testid": slug ? `summary-${slug}-value` : undefined, children: v })] }));
}
// ─── Sparkline ──────────────────────────────────────────────────────────
export function Sparkline({ data, w = 80, h = 24, color }) {
    if (data.length === 0)
        return null;
    const max = Math.max(...data);
    const min = Math.min(...data);
    const range = max - min || 1;
    const pts = data.map((d, i) => {
        const x = (i / Math.max(data.length - 1, 1)) * w;
        const y = h - ((d - min) / range) * h;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const linePath = `M ${pts.join(' L ')}`;
    const fillPath = `M 0,${h} L ${pts.join(' L ')} L ${w},${h} Z`;
    const stroke = color ?? 'var(--primary-600)';
    const fill = color ? `${color}33` : 'rgba(124,58,237,0.15)';
    return (_jsxs("svg", { width: w, height: h, className: "block", children: [_jsx("path", { d: fillPath, style: { fill } }), _jsx("path", { d: linePath, style: { stroke, fill: 'none', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } })] }));
}
// ─── EcoBadge ───────────────────────────────────────────────────────────
export function EcoBadge({ children = 'Ecológico' }) {
    return (_jsxs("span", { className: "tl-eco-badge", children: [_jsx("span", { className: "leaf" }), children] }));
}
// ─── PageHead / PageTitle wrappers ──────────────────────────────────────
export function PageHead({ title, subtitle, actions, eyebrow, eyebrowDot = true, tone = 'default', }) {
    // v2: kit-aligned `tl2-page-header` chrome — eyebrow + display title +
    // subtitle on the left, optional actions on the right. `tone` is kept on the
    // outer wrapper for legacy class hooks but the v2 visuals win.
    const toneCls = tone !== 'default' ? `tl-page-head ${tone}` : '';
    return (_jsxs("div", { className: `tl2-page-header ${toneCls}`.trim(), children: [_jsxs("div", { className: "tl2-page-header__left", children: [eyebrow && (_jsxs("div", { className: "tl2-page-header__eyebrow", children: [eyebrowDot && _jsx("span", { className: "dot" }), eyebrow] })), _jsx("h1", { className: "tl2-page-header__title", children: title }), subtitle && _jsx("p", { className: "tl2-page-header__subtitle", children: subtitle })] }), actions && _jsx("div", { className: "tl2-page-header__right", children: actions })] }));
}
// ─── EmptyState ─────────────────────────────────────────────────────────
export function EmptyState({ icon, title, description, tone = 'default', cta, }) {
    const toneCls = tone !== 'default' ? tone : '';
    return (_jsxs("div", { className: `tl-empty ${toneCls}`.trim(), children: [icon && _jsx("span", { className: "ico", children: icon }), _jsx("h4", { children: title }), description && _jsx("p", { children: description }), cta && _jsx("div", { className: "cta", children: cta })] }));
}
// ─── StatStrip ──────────────────────────────────────────────────────────
export function StatStrip({ label, value, sub, tone = 'default', pulse = false, }) {
    const toneCls = tone !== 'default' ? tone : '';
    const slug = typeof label === 'string' ? slugify(label) : '';
    return (_jsxs("div", { className: `tl-stat-strip ${toneCls}`.trim(), "data-testid": slug ? `stat-${slug}` : undefined, children: [_jsxs("div", { className: "label", children: [label, pulse && _jsx("span", { className: "pulse", "aria-hidden": true })] }), _jsx("div", { className: "value", "data-testid": slug ? `summary-${slug}-value` : undefined, children: value }), sub && _jsx("div", { className: "sub", children: sub })] }));
}
