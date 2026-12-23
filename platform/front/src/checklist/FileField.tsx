// A checklist field that holds files: drop or pick to upload at once, see thumbnails, download or delete.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.ts'
import type { ChecklistFile, ChecklistResponse } from '../api/types.ts'
import { useAction } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Copy } from '../pages/AccountPlan.tsx'
import { ErrorText } from '../ui.tsx'
import type { Field } from './data.ts'
import { Glyph } from './icons.tsx'

const HINT_KEY = 'iapuru-link-hint'
const MAX_BYTES = 25 * 1024 * 1024 // same limit as the API

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

/** The file's bytes as an object URL, fetched with the session token; revoked when it leaves the screen. */
function useFileUrl(file: ChecklistFile, enabled: boolean) {
  const q = useQuery({ queryKey: ['checklist-file', file.id], queryFn: () => api.checklistFile(file.id), enabled, staleTime: Infinity })
  const url = useMemo(() => (q.data ? URL.createObjectURL(q.data) : undefined), [q.data])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  return url
}

/** A small preview of an uploaded image, or its extension for other files. */
export function FileThumb({ file, className = 'h-16 w-16' }: { file: ChecklistFile; className?: string }) {
  const url = useFileUrl(file, file.mime.startsWith('image/'))
  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-bg ${className}`}>
      {url ? <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" /> : <span className="font-mono text-[10px] uppercase text-muted">{file.name.split('.').pop()?.slice(0, 5)}</span>}
    </span>
  )
}

function FileCard({ file, link, onCopy }: { file: ChecklistFile; link?: string; onCopy: () => void }) {
  const { t } = useT()
  const image = file.mime.startsWith('image/')
  const url = useFileUrl(file, image)
  const remove = useAction(() => api.deleteChecklistFile(file.id))
  const download = async () => {
    const blob = await api.checklistFile(file.id)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file.name
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <li className="group/file relative w-36 overflow-hidden rounded-lg border border-line bg-bg">
      <div className="flex h-24 items-center justify-center bg-[repeating-conic-gradient(var(--color-surface)_0_25%,var(--color-bg)_0_50%)] bg-[length:16px_16px]">
        {image && url ? (
          <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="font-mono text-xs uppercase text-muted">{file.name.split('.').pop()?.slice(0, 5) ?? file.mime}</span>
        )}
      </div>
      <div className="space-y-0.5 px-2 py-1.5">
        <p className="truncate text-xs" title={file.name}>{file.name}</p>
        <p className="font-mono text-[10px] text-muted">{kb(file.size)}</p>
      </div>
      <div className="absolute right-1 top-1 flex gap-1 opacity-0 transition-opacity group-hover/file:opacity-100 group-focus-within/file:opacity-100">
        <button type="button" onClick={download} aria-label={t.presence.fileDownload(file.name)} className="rounded bg-bg/90 p-1 text-muted hover:text-ink">
          <Glyph name="download" className="h-4 w-4" />
        </button>
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => window.confirm(t.presence.fileDeleteConfirm(file.name)) && remove.mutate(undefined)}
          aria-label={t.presence.fileDelete(file.name)}
          className="rounded bg-bg/90 px-1.5 text-sm leading-none text-muted hover:text-red-300"
        >
          ×
        </button>
      </div>
      {link && (
        <div className="px-2 pb-1.5 text-xs">
          <Copy text={link} label={t.presence.copyLink} onCopy={onCopy} />
        </div>
      )}
      <ErrorText error={remove.error} />
    </li>
  )
}

export function FileField({ field, files, tenantId, itemId, label }: { field: Field; files: ChecklistFile[]; tenantId: string; itemId: string; label: string }) {
  const { t } = useT()
  const [over, setOver] = useState(false)
  const [tooBig, setTooBig] = useState<string>()
  const upload = useAction(async (list: File[]) => {
    for (const f of list) await api.uploadChecklistFile(tenantId, itemId, field.id, f)
  })
  const add = (list: FileList | null) => {
    if (!list?.length) return
    const picked = [...list].slice(0, field.multiple ? undefined : 1)
    const big = picked.find((f) => f.size > MAX_BYTES)
    setTooBig(big ? t.presence.fileTooBig(big.name) : undefined)
    upload.mutate(picked.filter((f) => f.size <= MAX_BYTES))
  }
  const full = !field.multiple && files.length > 0
  // A public image can be shared as a login-free link: the newest-file link for a single file, the permanent one per file otherwise.
  const publicBase = useQueryClient().getQueryData<ChecklistResponse>(['checklist', tenantId])?.publicBase
  const linkOf = (f: ChecklistFile) => (field.public && publicBase && f.mime.startsWith('image/') ? `${publicBase}/${itemId}/${field.id}/${field.multiple ? `${f.id}/` : ''}${encodeURIComponent(f.name)}` : undefined)
  const [hinted, setHinted] = useState(() => localStorage.getItem(HINT_KEY) === '1')
  const copied = () => {
    localStorage.setItem(HINT_KEY, '1')
    setHinted(true)
  }
  return (
    <div className="space-y-2">
      {files.length > 0 && <ul className="flex flex-wrap gap-2">{files.map((f) => <FileCard key={f.id} file={f} link={linkOf(f)} onCopy={copied} />)}</ul>}
      {!hinted && files.some(linkOf) && <p className="text-xs text-muted">{t.presence.linkHint}</p>}
      {!full && (
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            add(e.dataTransfer.files)
          }}
          className={`flex cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-sm transition-colors ${over ? 'border-[var(--g)] bg-[var(--g)]/10' : 'border-line hover:border-[var(--g)]'}`}
        >
          <Glyph name="download" className="h-5 w-5 rotate-180 text-[var(--g)]" />
          <span className="text-muted">{upload.isPending ? t.presence.uploading : field.multiple ? t.presence.dropFiles : t.presence.dropFile}</span>
          <input
            type="file"
            className="sr-only"
            aria-label={label}
            accept={field.accept}
            multiple={field.multiple}
            disabled={upload.isPending}
            onChange={(e) => {
              add(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      )}
      {tooBig && <p className="text-xs text-red-300">{tooBig}</p>}
      <ErrorText error={upload.error} />
    </div>
  )
}
