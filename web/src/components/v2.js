import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// ─────────────────────────────────────────────────────────────────────
// Turbo Lavado v2 — primitives ported from the kit's ui_kits/turbo-lavado-web/v2.jsx.
// CSS lives in styles.css under the tl2-* family. Use ALONGSIDE the
// existing tl-* primitives from ./ui.
// ─────────────────────────────────────────────────────────────────────
// ── PageHeader ───────────────────────────────────────────────────────
export function PageHeader({ eyebrow, eyebrowDot, title, subtitle, actions, }) {
    return (_jsxs("div", { className: "tl2-page-header", children: [_jsxs("div", { className: "tl2-page-header__left", children: [eyebrow && (_jsxs("div", { className: "tl2-page-header__eyebrow", children: [eyebrowDot && _jsx("span", { className: "dot" }), eyebrow] })), _jsx("h1", { className: "tl2-page-header__title", children: title }), subtitle && _jsx("p", { className: "tl2-page-header__subtitle", children: subtitle })] }), actions && _jsx("div", { className: "tl2-page-header__right", children: actions })] }));
}
export function Card({ tone, title, subtitle, actions, children, flush = false, noStrip = false, style, className, }) {
    const cls = ['tl2-card', tone ? `t-${tone}` : '', noStrip ? 'no-strip' : '', className ?? '']
        .filter(Boolean)
        .join(' ');
    return (_jsxs("div", { className: cls, style: style, children: [(title || actions) && (_jsxs("div", { className: "tl2-card__head", children: [_jsxs("div", { children: [title && _jsx("h3", { children: title }), subtitle && _jsx("p", { children: subtitle })] }), actions && _jsx("div", { style: { display: 'flex', alignItems: 'center', gap: 8 }, children: actions })] })), _jsx("div", { className: `tl2-card__body${flush ? ' flush' : ''}`, children: children })] }));
}
// ── Sparkline (mini SVG) ─────────────────────────────────────────────
export function Sparkline({ data, width = 96, height = 28, color = 'var(--primary-600)', }) {
    if (!data || data.length < 2)
        return null;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const step = width / (data.length - 1);
    const points = data.map((v, i) => {
        const x = i * step;
        const y = height - ((v - min) / range) * (height - 4) - 2;
        return [x, y];
    });
    const line = points.map(([x, y], i) => (i === 0 ? `M ${x} ${y}` : `L ${x} ${y}`)).join(' ');
    const last = points[points.length - 1];
    const fill = `${line} L ${last[0]} ${height} L 0 ${height} Z`;
    return (_jsxs("svg", { className: "tl2-spark", width: width, height: height, viewBox: `0 0 ${width} ${height}`, style: { color }, children: [_jsx("path", { className: "fill", d: fill, fill: "currentColor" }), _jsx("path", { className: "line", d: line }), _jsx("circle", { className: "last", cx: last[0], cy: last[1], r: 2.2 })] }));
}
export function Kpi({ label, value, cur, tone, sub, delta, deltaDir = 'flat', spark, sparkColor, }) {
    return (_jsxs("div", { className: `tl2-kpi${tone ? ` t-${tone}` : ''}`, children: [_jsxs("div", { className: "tl2-kpi__label", children: [_jsx("span", { className: "dot" }), label] }), _jsxs("div", { className: "tl2-kpi__value tl2-mono-display", children: [cur && _jsx("span", { className: "cur", children: cur }), value] }), _jsxs("div", { className: "tl2-kpi__foot", children: [_jsx("span", { children: sub }), _jsxs("span", { style: { display: 'flex', alignItems: 'center', gap: 8 }, children: [delta && (_jsxs("span", { className: `tl2-kpi__delta ${deltaDir}`, children: [deltaDir === 'up' ? '↑' : deltaDir === 'down' ? '↓' : '—', " ", delta] })), spark && _jsx(Sparkline, { data: spark, color: sparkColor })] })] })] }));
}
// ── Brand watermark hero card ────────────────────────────────────────
export function BrandHero({ corner, children, watermark = 'TURBO', style, className, }) {
    return (_jsxs("div", { className: `tl2-hero${className ? ` ${className}` : ''}`, style: style, children: [corner && _jsx("div", { className: "tl2-hero__corner", children: corner }), _jsx("div", { style: { position: 'relative', zIndex: 1 }, children: children }), watermark && _jsx("div", { className: "tl2-hero__watermark", children: watermark })] }));
}
// ── License-plate badge ──────────────────────────────────────────────
export function LicensePlate({ children }) {
    return (_jsxs("span", { className: "tl2-plate", children: [_jsx("span", { className: "tl2-plate__rim" }), children, _jsx("span", { className: "tl2-plate__rim" })] }));
}
// Hash a vehicle string to a fake plate so visuals stay readable when
// the underlying ticket doesn't carry one yet.
export function fakePlate(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i += 1)
        h = (h * 31 + seed.charCodeAt(i)) | 0;
    h = Math.abs(h);
    const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
    const a = letters[h % 23];
    const b = letters[Math.floor(h / 23) % 23];
    const c = letters[Math.floor(h / 529) % 23];
    const n = (h % 90) + 10;
    const m = (Math.floor(h / 90) % 90) + 10;
    return `${a}${b}${c}-${n}-${m}`;
}
// ── Monogram tile (inventory category, etc.) ─────────────────────────
export function Monogram({ name, tone = 'green' }) {
    const bg = tone === 'green' ? 'linear-gradient(135deg, #34d399, #059669)'
        : tone === 'amber' ? 'linear-gradient(135deg, #fbbf24, #d97706)'
            : tone === 'purple' ? 'linear-gradient(135deg, #a78bfa, #7c3aed)'
                : 'linear-gradient(135deg, var(--ink-500), var(--ink-700))';
    const ch = (name[0] || '?').toUpperCase();
    return _jsx("span", { className: "tl2-monogram", style: { background: bg }, children: ch });
}
// ── Risk meter ring (vigilancia) ─────────────────────────────────────
export function RiskMeter({ score, max = 500 }) {
    const pct = Math.min(1, score / max);
    const radius = 26;
    const circ = 2 * Math.PI * radius;
    const color = pct > 0.6 ? '#ef4444' : pct > 0.35 ? '#f59e0b' : '#10b981';
    return (_jsxs("div", { className: "tl2-meter", children: [_jsxs("svg", { width: 64, height: 64, viewBox: "0 0 64 64", children: [_jsx("circle", { cx: 32, cy: 32, r: radius, fill: "none", stroke: "var(--ink-100)", strokeWidth: 6 }), _jsx("circle", { cx: 32, cy: 32, r: radius, fill: "none", stroke: color, strokeWidth: 6, strokeLinecap: "round", strokeDasharray: circ, strokeDashoffset: circ - pct * circ })] }), _jsx("span", { className: "tl2-meter__label", style: { color }, children: score })] }));
}
// ── Completion ring (cierre del día) ─────────────────────────────────
export function CompletionRing({ pct, label, color = 'var(--brand-green)', size = 56, }) {
    const radius = (size - 8) / 2;
    const circ = 2 * Math.PI * radius;
    return (_jsxs("div", { style: { position: 'relative', width: size, height: size }, children: [_jsxs("svg", { width: size, height: size, viewBox: `0 0 ${size} ${size}`, style: { transform: 'rotate(-90deg)' }, children: [_jsx("circle", { cx: size / 2, cy: size / 2, r: radius, fill: "none", stroke: "var(--ink-100)", strokeWidth: 5 }), _jsx("circle", { cx: size / 2, cy: size / 2, r: radius, fill: "none", stroke: color, strokeWidth: 5, strokeLinecap: "round", strokeDasharray: circ, strokeDashoffset: circ - pct * circ })] }), _jsx("span", { style: {
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    fontSize: 13,
                    color: 'var(--ink-900)',
                }, children: label ?? `${Math.round(pct * 100)}%` })] }));
}
// ── Underline tabs ───────────────────────────────────────────────────
export function UnderlineTabs({ items, value, onChange, }) {
    return (_jsx("div", { className: "tl2-tabs", children: items.map((it) => (_jsxs("button", { type: "button", className: `tl2-tabs__tab${value === it.id ? ' active' : ''}`, onClick: () => onChange(it.id), children: [it.icon, it.label, typeof it.count === 'number' && _jsx("span", { className: "count", children: it.count })] }, it.id))) }));
}
