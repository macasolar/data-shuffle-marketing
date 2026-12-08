import { useState } from 'react'
import type { InputField } from '../api/types.ts'
import { type Dict, useT } from '../i18n.tsx'
import { readInput } from '../logic.ts'
import { Button, ErrorText, Field, Select, TextArea } from '../ui.tsx'

const optionOf = (network: Dict['network']) => (o: NonNullable<InputField['options']>[number]) =>
  typeof o === 'string' ? { value: o, label: network[o] ?? o } : o

function FieldInput({ f }: { f: InputField }) {
  const { t } = useT()
  const label = f.required ? `${f.label} *` : f.label
  const common = { name: f.name, required: f.required, 'aria-describedby': f.help ? `${f.name}-help` : undefined }
  const help = f.help && (
    <span id={`${f.name}-help`} className="mt-1 block text-xs text-muted">
      {f.help}
    </span>
  )
  const def = f.default
  switch (f.type) {
    case 'textarea':
      return (
        <div>
          <TextArea label={label} rows={5} defaultValue={typeof def === 'string' ? def : undefined} {...common} />
          {help}
        </div>
      )
    case 'select':
      return (
        <div>
          <Select label={label} defaultValue={typeof def === 'string' ? def : ''} {...common}>
            <option value="">{t.form.choose}</option>
            {(f.options ?? []).map(optionOf(t.network)).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {help}
        </div>
      )
    case 'multiselect': {
      const picked = Array.isArray(def) ? def : []
      return (
        <fieldset aria-describedby={common['aria-describedby']}>
          <legend className="text-sm text-muted">{label}</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
            {(f.options ?? []).map(optionOf(t.network)).map((o) => (
              <label key={o.value} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={f.name} value={o.value} defaultChecked={picked.includes(o.value)} className="h-4 w-4 accent-accent" />
                {o.label}
              </label>
            ))}
          </div>
          {help}
        </fieldset>
      )
    }
    case 'boolean':
      return (
        <div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={f.name} defaultChecked={def === true} className="h-4 w-4 accent-accent" aria-describedby={common['aria-describedby']} />
            {f.label}
          </label>
          {help}
        </div>
      )
    default: // text, number, url, date
      return (
        <div>
          <Field label={label} type={f.type} defaultValue={typeof def === 'string' ? def : undefined} {...common} />
          {help}
        </div>
      )
  }
}

/** A form rendered from a workflow's input.fields. */
export default function InputForm({
  fields,
  onSubmit,
  pending,
  submitLabel,
}: {
  fields: InputField[]
  onSubmit: (input: Record<string, unknown>) => void
  pending?: boolean
  submitLabel?: string
}) {
  const { t } = useT()
  const [missing, setMissing] = useState<string[]>([])
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const r = readInput(e.currentTarget, fields)
        setMissing(r.missing)
        if (r.missing.length === 0) onSubmit(r.input)
      }}
    >
      {fields.map((f) => (
        <FieldInput key={f.name} f={f} />
      ))}
      {missing.length > 0 && <ErrorText error={new Error(t.form.missing(missing.join(', ')))} />}
      <p className="text-xs text-muted">{t.form.required}</p>
      <Button type="submit" disabled={pending}>
        {submitLabel ?? t.form.submit}
      </Button>
    </form>
  )
}
