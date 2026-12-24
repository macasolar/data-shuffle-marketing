// The brand kit page: logos, colours, typography, images, voice and rules, edited in one place and read by the
// guide tasks and the AI drafts. Text is saved together with one button; files upload as they are dropped.
import { useQuery } from '@tanstack/react-query'
import { type CSSProperties, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { api } from '../api/client.ts'
import type { ChecklistFile } from '../api/types.ts'
import { FileField } from '../checklist/FileField.tsx'
import { SlotSpec } from '../checklist/SlotSpec.tsx'
import { Glyph, type GlyphName, Ring } from '../checklist/icons.tsx'
import { type BrandColor, COLOR_ROLES, contrast, KIT_ITEM, KIT_SECTIONS, type KitSlot, kitProgress, parseColors, rgbOf } from '../checklist/kit.ts'
import { LANGUAGE_NAME, otherLanguages, PROFILE_ITEM } from '../checklist/profile.ts'
import { useAction, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { KIT_COLOR } from '../logic.ts'
import { Button, ErrorText, Loading, Page, PickTenant } from '../ui.tsx'

const SECTION_GLYPH: Record<string, GlyphName> = {
  logos: 'star',
  colors: 'palette',
  type: 'typeface',
  profiles: 'image',
  photos: 'image',
  codes: 'qr',
  voice: 'chat',
  rules: 'shield',
}

const panel = 'rounded-2xl border border-line bg-surface'
const input = 'w-full rounded-lg border border-line bg-bg px-3 py-2 placeholder:text-muted/60 focus:border-[var(--g)]'

function Ratio({ fg, bg, label }: { fg: string; bg: string; label: string }) {
  const r = contrast(fg, bg)
  const ok = r >= 4.5
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs" style={{ background: bg, color: fg }} title={label}>
      Aa <span className="font-mono">{r.toFixed(1)}</span>
      <span className={`rounded px-1 text-[10px] font-semibold ${ok ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'}`}>{ok ? 'AA' : '×'}</span>
    </span>
  )
}

/** The palette: each colour with its name, use, HEX and RGB, and how text reads on it. */
function ColorsEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT()
  const colors = parseColors(value)
  const set = (list: BrandColor[]) => onChange(JSON.stringify(list))
  const update = (i: number, patch: Partial<BrandColor>) => set(colors.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  return (
    <div className="space-y-3">
      {colors.length > 0 && (
        <div className="flex h-16 overflow-hidden rounded-xl border border-line" aria-hidden>
          {colors.map((c, i) => <div key={i} className="flex-1" style={{ background: c.hex }} />)}
        </div>
      )}
      <ul className="space-y-2">
        {colors.map((c, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-bg/40 p-3">
            <label className="relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg ring-1 ring-line" style={{ background: c.hex }}>
              <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={c.hex} aria-label={`${c.name || t.presence.colorName} HEX`} onChange={(e) => update(i, { hex: e.target.value })} />
            </label>
            <input className={`${input} w-40`} placeholder={t.presence.colorName} value={c.name} onChange={(e) => update(i, { name: e.target.value })} aria-label={t.presence.colorName} />
            <select className={`${input} w-36`} value={c.role} onChange={(e) => update(i, { role: e.target.value })} aria-label={t.presence.colorRole}>
              <option value="">{t.presence.colorRole}</option>
              {COLOR_ROLES.map((r) => <option key={r} value={r}>{t.presence.colorRoles[r]}</option>)}
            </select>
            <input
              className={`${input} w-28 font-mono`}
              defaultValue={c.hex}
              key={c.hex}
              aria-label="HEX"
              onBlur={(e) => {
                const v = e.target.value.trim().replace(/^([^#])/, '#$1').toLowerCase()
                if (/^#[0-9a-f]{6}$/.test(v)) update(i, { hex: v })
              }}
            />
            <span className="font-mono text-xs text-muted">RGB {rgbOf(c.hex).join(', ')}</span>
            <span className="flex gap-1.5">
              <Ratio fg="#ffffff" bg={c.hex} label={`${t.presence.white} ${t.presence.contrastOn(c.hex)}`} />
              <Ratio fg="#000000" bg={c.hex} label={`${t.presence.black} ${t.presence.contrastOn(c.hex)}`} />
            </span>
            <button type="button" className="ml-auto rounded-md px-2 text-xl leading-none text-muted hover:bg-line hover:text-red-300" aria-label={t.presence.removeColor(c.name || c.hex)} onClick={() => set(colors.filter((_, j) => j !== i))}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" onClick={() => set([...colors, { name: '', hex: '#888888', role: colors.length ? '' : 'primary' }])}>
        + {t.presence.addColor}
      </Button>
    </div>
  )
}

/** A font name with a live preview; Google Fonts are loaded on demand (only the family name is sent). */
function FontField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const { t } = useT()
  const family = value.split(/[,(\n]/)[0]!.trim()
  useEffect(() => {
    if (!/^[A-Za-z0-9 ]{2,60}$/.test(family)) return
    const id = `gf-${family.replace(/ /g, '-')}`
    if (document.getElementById(id)) return
    const timer = setTimeout(() => {
      const link = Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@400;700&display=swap` })
      document.head.append(link)
    }, 600)
    return () => clearTimeout(timer)
  }, [family])
  return (
    <div className="space-y-2">
      <input className={input} placeholder={t.presence.fontName} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      {family && (
        <div className="rounded-xl border border-line bg-bg/40 p-4" style={{ fontFamily: `"${family}", var(--font-sans)` }}>
          <p className="text-3xl font-bold">Aa Bb Cc 123</p>
          <p className="mt-1 text-lg">{t.presence.fontPreview}</p>
        </div>
      )}
    </div>
  )
}

/** `translations`: the slot's text in the business's other languages (copy slots only), saved as `<slot>@<lang>`. */
function Slot({ slot, value, onChange, files, tenantId, translations }: { slot: KitSlot; value: string; onChange: (v: string) => void; files: ChecklistFile[]; tenantId: string; translations: { l: string; value: string; onChange: (v: string) => void }[] }) {
  const { lang } = useT()
  const label = slot.label[lang]
  const wide = slot.kind === 'long' || slot.kind === 'colors' || slot.kind === 'font' || slot.multiple
  const filled = slot.kind === 'file' ? files.length > 0 : slot.kind === 'colors' ? parseColors(value).length > 0 : !!value.trim()
  return (
    <div id={`kit-${slot.id}`} className={`scroll-mt-24 ${wide ? 'lg:col-span-2' : ''}`}>
      <span className="flex items-center gap-2 font-medium">
        {label}
        {filled && <Glyph name="check" className="h-3.5 w-3.5 text-[var(--g)]" />}
      </span>
      {slot.hint && <span className="mt-0.5 block text-xs text-muted">{slot.hint[lang]}</span>}
      <div className="mt-1.5"><SlotSpec id={slot.id} /></div>
      <div className="mt-2">
        {slot.kind === 'file' ? (
          <FileField field={{ id: slot.id, name: slot.id, aliases: [], label: slot.label, type: 'file', accept: slot.accept, multiple: slot.multiple, public: slot.public }} files={files} tenantId={tenantId} itemId={KIT_ITEM} label={label} />
        ) : slot.kind === 'colors' ? (
          <ColorsEditor value={value} onChange={onChange} />
        ) : slot.kind === 'font' ? (
          <FontField value={value} onChange={onChange} label={label} />
        ) : slot.kind === 'long' ? (
          <textarea className={input} rows={4} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        ) : (
          <input className={input} maxLength={4000} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        )}
        {translations.map((tr) => {
          const trLabel = `${label} (${LANGUAGE_NAME[tr.l]?.[lang] ?? tr.l})`
          return (
            <label key={tr.l} className="mt-2 block">
              <span className="text-xs text-muted">{trLabel}</span>
              {slot.kind === 'long'
                ? <textarea className={`${input} mt-1`} rows={4} maxLength={4000} value={tr.value} onChange={(e) => tr.onChange(e.target.value)} />
                : <input className={`${input} mt-1`} maxLength={4000} value={tr.value} onChange={(e) => tr.onChange(e.target.value)} />}
            </label>
          )
        })}
      </div>
    </div>
  )
}

function Kit({ tenantId, saved, languages, files }: { tenantId: string; saved: Record<string, string>; languages: string[]; files: ChecklistFile[] }) {
  const { t, lang } = useT()
  const [values, setValues] = useState(saved)
  const save = useAction(() => api.setChecklist(KIT_ITEM, { tenantId, values }))
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])
  const dirty = Object.keys({ ...values, ...saved }).some((k) => (values[k] ?? '').trim() !== (saved[k] ?? '').trim())
  const fileSlots = new Set(files.map((f) => f.fieldId))
  const progress = kitProgress({ itemId: KIT_ITEM, status: 'pending', note: null, values, updatedAt: '', updatedBy: null }, fileSlots)
  const colors = parseColors(values.colors)

  return (
    <section className="space-y-6 pb-20" style={{ '--g': KIT_COLOR } as CSSProperties}>
      <header className={`${panel} relative overflow-hidden p-6 sm:p-8`}>
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl" style={{ background: colors[0]?.hex ?? KIT_COLOR }} aria-hidden />
        <div className="relative flex flex-wrap items-center gap-6">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--g)]/15 text-[var(--g)] ring-1 ring-inset ring-[var(--g)]/30">
            <Glyph name="palette" className="h-9 w-9" />
          </span>
          <div className="min-w-56 flex-1">
            <h1 className="text-3xl font-semibold">{t.nav.presenceKit}</h1>
            <p className="mt-2 max-w-3xl text-sm text-muted">{t.presence.kitIntro}</p>
          </div>
          <div className="text-center">
            <Ring done={progress.done} total={progress.total} color={KIT_COLOR} label={t.nav.presenceKit} size={96} />
            <p className="mt-1 text-xs text-muted">{t.presence.kitFilled(progress.done, progress.total)}</p>
          </div>
        </div>
        <nav className="relative mt-6 flex flex-wrap gap-2 text-sm" aria-label={t.nav.presenceKit}>
          {KIT_SECTIONS.map((s) => (
            <a key={s.id} href={`#kit-sec-${s.id}`} className="inline-flex items-center gap-2 rounded-full border border-line bg-bg/50 px-3 py-1 hover:border-[var(--g)]">
              <Glyph name={SECTION_GLYPH[s.id] ?? 'check'} className="h-4 w-4 text-[var(--g)]" />
              {s.title[lang]}
            </a>
          ))}
        </nav>
      </header>

      {KIT_SECTIONS.map((s) => (
        <section key={s.id} id={`kit-sec-${s.id}`} className={`${panel} scroll-mt-20 p-5 sm:p-6`} aria-labelledby={`kit-title-${s.id}`}>
          <div className="mb-5 flex items-start gap-4">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--g)]/15 text-[var(--g)] ring-1 ring-inset ring-[var(--g)]/30">
              <Glyph name={SECTION_GLYPH[s.id] ?? 'check'} className="h-6 w-6" />
            </span>
            <div>
              <h2 id={`kit-title-${s.id}`} className="text-xl font-semibold">{s.title[lang]}</h2>
              <p className="mt-1 max-w-3xl text-sm text-muted">{s.intro[lang]}</p>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {s.slots.map((slot) => (
              <Slot
                key={slot.id}
                slot={slot}
                value={values[slot.id] ?? ''}
                onChange={(v) => setValues((old) => ({ ...old, [slot.id]: v }))}
                files={files.filter((f) => f.fieldId === slot.id)}
                tenantId={tenantId}
                translations={slot.copy ? languages.map((l) => ({ l, value: values[`${slot.id}@${l}`] ?? '', onChange: (v: string) => setValues((old) => ({ ...old, [`${slot.id}@${l}`]: v })) })) : []}
              />
            ))}
          </div>
        </section>
      ))}

      <div className={`fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 backdrop-blur transition-transform ${dirty || save.isPending ? 'translate-y-0' : 'translate-y-full'}`}>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <span className="inline-flex items-center gap-2 text-sm text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />{t.presence.unsavedKit}</span>
          <ErrorText error={save.error} />
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" disabled={save.isPending} onClick={() => setValues(saved)}>{t.presence.discard}</Button>
            <Button type="button" disabled={save.isPending || !dirty} onClick={() => save.mutate(undefined)}>{t.common.save}</Button>
          </span>
        </div>
      </div>
    </section>
  )
}

export default function MediaKit() {
  const { tenantId } = useCurrent()
  const { t } = useT()
  const q = useQuery({ queryKey: ['checklist', tenantId], queryFn: () => api.checklist(tenantId), enabled: !!tenantId })
  if (!tenantId) return <Page title={t.nav.presenceKit}><PickTenant /></Page>
  if (q.isPending) return <Page title={t.nav.presenceKit}><Loading /></Page>
  if (q.isError) return <Page title={t.nav.presenceKit}><ErrorText error={q.error} /></Page>
  const row = q.data.progress.find((r) => r.itemId === KIT_ITEM)
  const languages = otherLanguages(q.data.progress.find((r) => r.itemId === PROFILE_ITEM)?.values)
  return <Kit key={`${tenantId}-${row?.updatedAt ?? ''}`} tenantId={tenantId} saved={row?.values ?? {}} languages={languages} files={(q.data.files ?? []).filter((f) => f.itemId === KIT_ITEM)} />
}
