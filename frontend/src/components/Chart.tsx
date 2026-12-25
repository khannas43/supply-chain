import { useEffect, useRef } from 'react'
import * as echarts from 'echarts'
import { useResolvedTheme } from '../theme'

export interface Theme {
  text: string
  muted: string
  grid: string
  surface: string
  accent: string
  series: string[]
  sev: Record<'critical' | 'high' | 'medium' | 'low', string>
  ok: string
  warn: string
  bad: string
}

// Every colour comes from the page's own tokens (styles.css), so charts follow Light, Dark and System, and are read again whenever the theme changes.
export function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement)
  const v = (n: string) => css.getPropertyValue(n).trim()
  return {
    text: v('--text'), muted: v('--muted'), grid: v('--border'), surface: v('--surface'),
    accent: v('--accent'),
    series: [1, 2, 3, 4, 5, 6].map((i) => v(`--series-${i}`)),
    sev: { critical: v('--crit'), high: v('--bad'), medium: v('--warn'), low: v('--muted') },
    ok: v('--ok'), warn: v('--warn'), bad: v('--bad'),
  }
}

/** Tooltip, legend and axis-line colours for every chart, so a chart's own options only add to them. */
function themed(t: Theme, o: echarts.EChartsOption): echarts.EChartsOption {
  const one = (x: unknown) => (Array.isArray(x) ? x : x == null ? [] : [x])
  const withDefaults = <T extends object>(x: unknown, d: T) => (x === undefined ? undefined : Array.isArray(x) ? x.map((i) => ({ ...d, ...i })) : { ...d, ...(x as object) })
  const tip = { backgroundColor: t.surface, borderColor: t.grid, textStyle: { color: t.text } }
  const leg = { textStyle: { color: t.muted }, pageTextStyle: { color: t.muted }, inactiveColor: t.grid }
  const axis = { axisLine: { lineStyle: { color: t.grid } }, splitLine: { lineStyle: { color: t.grid } }, axisLabel: { color: t.muted }, nameTextStyle: { color: t.muted } }
  const out: Record<string, unknown> = { ...o }
  if (o.tooltip !== undefined) out.tooltip = withDefaults(o.tooltip, tip)
  if (o.legend !== undefined) out.legend = withDefaults(o.legend, leg)
  for (const k of ['xAxis', 'yAxis'] as const) if (o[k] !== undefined) out[k] = one(o[k]).map((a) => ({ ...axis, ...a, axisLine: { ...axis.axisLine, ...(a.axisLine ?? {}) }, splitLine: { ...axis.splitLine, ...(a.splitLine ?? {}) }, axisLabel: { ...axis.axisLabel, ...(a.axisLabel ?? {}) } }))
  return out as echarts.EChartsOption
}

const AXIS = (t: Theme) => ({ axisLine: { lineStyle: { color: t.grid } }, axisTick: { show: false }, axisLabel: { color: t.muted } })
export const axisStyle = AXIS

// A chart that sizes itself, rebuilds when data or colour scheme changes, and carries a text description.
export function Chart({ build, height = 240, label, onClick }: { build: (t: Theme) => echarts.EChartsOption; height?: number; label: string; onClick?: (params: { data?: unknown }) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const click = useRef(onClick)
  click.current = onClick
  const scheme = useResolvedTheme() // a chart is drawn again when the theme changes

  useEffect(() => {
    if (!ref.current) return
    const el = ref.current
    let chart: echarts.ECharts | null = null
    // a chart in a folded section has no width yet: it is drawn when it first has one, at its full width
    const draw = () => {
      if (chart) return chart.resize()
      if (!el.clientWidth) return
      chart = echarts.init(el)
      const t = readTheme()
      chart.on('click', (p) => click.current?.(p as { data?: unknown }))
      chart.setOption({ textStyle: { color: t.text }, aria: { enabled: true }, animationDuration: 400, ...themed(t, build(t)) })
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => {
      ro.disconnect()
      chart?.dispose()
    }
  }, [build, scheme])

  return <div ref={ref} style={{ height }} role="img" aria-label={label} data-drawn-theme={scheme} />
}
