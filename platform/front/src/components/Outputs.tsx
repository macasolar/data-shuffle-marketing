import Markdown from 'react-markdown'
import type {
  Artifact,
  ArticleOutput,
  AuditOutput,
  CheckOutput,
  Claim,
  Gap,
  KbProposalDraft,
  PresenceFieldsOutput,
  ReviewOutput,
  SocialPost,
  SocialPostsOutput,
  WeeklyPlanOutput,
} from '../api/types.ts'
import { useT } from '../i18n.tsx'
import { articleUrls, outputKind } from '../logic.ts'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
import { Button, Status, Table } from '../ui.tsx'
import { useState } from 'react'

const basename = (p: string) => p.split(/[/\\]/).pop() ?? p

/** The rendered image for post i: the image artifact the render step made for that index (content.postIndex), else one for the network. */
const imageFor = (post: SocialPost, i: number, artifacts: Artifact[]) => {
  const media = artifacts.filter((a) => a.mediaUrl && (a.kind === 'social_post' || a.kind === 'image'))
  const byIndex = media.find((a) => (a.content as { postIndex?: unknown } | null)?.postIndex === i)
  return (byIndex ?? media.find((a) => a.network === post.network))?.mediaUrl ?? null
}

export function SocialPosts({ output, artifacts }: { output: SocialPostsOutput; artifacts: Artifact[] }) {
  const { t } = useT()
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {output.posts.map((p, i) => {
          const img = imageFor(p, i, artifacts)
          return (
            <article key={i} className="rounded-lg border border-line bg-bg p-4">
              <h4 className="mb-2 flex flex-wrap items-center gap-2 font-display font-semibold">
                {t.network[p.network] ?? p.network}
                <span className="rounded bg-line px-2 py-0.5 font-sans text-xs font-normal text-muted">{p.postType}</span>
              </h4>
              {img && <img src={img} alt={p.altText} className="mb-3 w-full rounded border border-line" />}
              {!img && p.imagePrompt && <p className="mb-2 text-xs text-muted">{t.output.imageToGenerate(p.imagePrompt)}</p>}
              <p className="whitespace-pre-wrap text-sm">{p.text}</p>
              {p.cta && <p className="mt-2 text-sm"><span className="text-muted">{t.output.cta}</span> {p.cta}</p>}
              {p.hashtags.length > 0 && <p className="mt-2 text-sm text-sky-300">{p.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}</p>}
              <Slides slides={p.slides} />
              {p.linkTarget && <p className="mt-2 break-all text-sm"><span className="text-muted">{t.output.linkTo}</span> <span className="font-mono">{p.linkTarget}</span></p>}
              {p.firstComment && <p className="mt-2 text-sm"><span className="text-muted">{t.output.firstComment}</span> {p.firstComment}</p>}
              {p.hookOptions.length > 0 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-muted">{t.output.hookOptions(p.hookOptions.length)}</summary>
                  <ol className="mt-1 list-decimal pl-5">{p.hookOptions.map((h, j) => <li key={j}>{h}</li>)}</ol>
                </details>
              )}
              <p className="mt-2 text-xs text-muted">{t.output.altText(p.altText)}</p>
              <Claims claims={p.claims} />
            </article>
          )
        })}
      </div>
      <Extras gaps={output.gaps} kbProposals={output.kbProposals} questions={output.questionsForReviewer} />
    </div>
  )
}

export function ArticlePreview({ output, artifacts }: { output: ArticleOutput; artifacts: Artifact[] }) {
  const { t } = useT()
  const byName = new Map<string, string>()
  for (const a of artifacts) {
    const name = isObj(a.content) && typeof a.content.filename === 'string' ? a.content.filename : null
    if (a.mediaUrl && name) byName.set(basename(name), a.mediaUrl)
  }
  const header = output.images.find((i) => i.role === 'header')
  const title = typeof output.frontmatter.title === 'string' ? output.frontmatter.title : output.slug
  return (
    <div className="space-y-4">
      <article className="rounded-lg border border-line bg-bg p-4 md:p-6">
        <p className="font-mono text-xs text-muted">/{output.slug}</p>
        <h4 className="mb-3 font-display text-2xl font-semibold">{title}</h4>
        {header && byName.get(basename(header.filename)) && (
          <figure className="mb-4">
            <img src={byName.get(basename(header.filename))} alt={header.alt} className="w-full rounded" />
            <figcaption className="mt-1 text-xs text-muted">{header.caption}</figcaption>
          </figure>
        )}
        <div className="prose-ds">
          {/* react-markdown renders no raw HTML, so model output cannot inject markup. */}
          <Markdown urlTransform={articleUrls(byName)}>{output.body}</Markdown>
        </div>
      </article>
      {output.internalLinks.length > 0 && (
        <div>
          <h5 className="text-sm font-semibold">{t.output.internalLinks}</h5>
          <ul className="list-disc pl-5 text-sm">
            {output.internalLinks.map((l) => (
              <li key={l} className="break-all">
                {l}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Claims claims={output.claims} />
      <Extras gaps={output.gaps} kbProposals={output.kbProposals} questions={output.questionsForReviewer} />
    </div>
  )
}

export function Slides({ slides }: { slides?: { title: string; body: string }[] }) {
  const { t } = useT()
  if (!slides?.length) return null
  return (
    <ol aria-label={t.output.slides} className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2">
      {slides.map((sl, i) => (
        <li key={i} className="w-48 shrink-0 snap-start rounded border border-line bg-surface p-3 text-sm">
          <p className="text-xs text-muted">{i + 1} / {slides.length}</p>
          <p className="font-display font-semibold">{sl.title}</p>
          <p className="mt-1 whitespace-pre-wrap">{sl.body}</p>
        </li>
      ))}
    </ol>
  )
}

function Claims({ claims }: { claims: Claim[] }) {
  const { t } = useT()
  if (!claims.length) return null
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted">{t.output.claims(claims.length)}</summary>
      <ul className="mt-1 space-y-1">
        {claims.map((c, i) => (
          <li key={i}>
            {c.text} <span className="font-mono text-xs text-muted">[{c.kbEntryIds.join(', ') || t.output.noSource}]</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function Extras({ gaps, kbProposals, questions }: { gaps: Gap[]; kbProposals: KbProposalDraft[]; questions: string[] }) {
  const { t } = useT()
  return (
    <div className="grid gap-4 text-sm md:grid-cols-3">
      {questions.length > 0 && (
        <div>
          <h5 className="font-semibold">{t.output.questions}</h5>
          <ul className="list-disc pl-5">{questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
        </div>
      )}
      {gaps.length > 0 && (
        <div>
          <h5 className="font-semibold">{t.output.gaps}</h5>
          <ul className="list-disc pl-5">
            {gaps.map((g, i) => (
              <li key={i}>
                {g.claim} <span className="text-muted">({g.reason})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {kbProposals.length > 0 && (
        <div>
          <h5 className="font-semibold">{t.output.kbProposals}</h5>
          <ul className="list-disc pl-5">
            {kbProposals.map((k, i) => (
              <li key={i}>
                {k.content} <span className="text-muted">({k.reason})</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function Review({ output }: { output: ReviewOutput }) {
  const { t } = useT()
  return (
    <div className="space-y-2 text-sm">
      <p>
        {t.output.verdictLabel} <Status value={output.verdict} label={t.output.verdict[output.verdict]} />
      </p>
      {output.issues.length > 0 && (
        <Table head={t.output.reviewHead}>
          {output.issues.map((x, i) => (
            <tr key={i}>
              <td><Status value={x.severity} label={t.severity[x.severity]} /></td>
              <td>{x.where}</td>
              <td>{x.problem}</td>
              <td>{x.suggestion}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  )
}

export function Checks({ output }: { output: CheckOutput }) {
  const { t } = useT()
  return (
    <ul className="space-y-2 text-sm">
      {output.results.map((r) => (
        <li key={r.check}>
          <Status value={r.passed ? 'pass' : 'fail'} label={r.passed ? t.output.pass : t.output.fail} /> <span className="font-mono">{r.check}</span>
          {r.problems.length > 0 && (
            <ul className="mt-1 list-disc pl-6 text-muted">
              {r.problems.map((p, i) => (
                <li key={i}>
                  {p.where}: {p.message}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

export function Audit({ output }: { output: AuditOutput }) {
  const { t } = useT()
  return (
    <div className="space-y-3 text-sm">
      <p>
        {t.output.score} <span className="font-mono text-xl">{output.score}</span> / 100
      </p>
      <p>{output.summary}</p>
      <div className="rounded border border-line p-3">
        <p className="text-muted">{t.output.teaser}</p>
        <p className="mt-1 whitespace-pre-wrap">{output.publicTeaser}</p>
      </div>
      {output.servicesMatched.length > 0 && <p>{t.output.services(output.servicesMatched.join(', '))}</p>}
      <div className="rounded border border-line p-3">
        <p className="text-muted">{t.output.delivery}</p>
        <p className="mt-1 whitespace-pre-wrap">{output.deliveryMessage}</p>
      </div>
      {output.findings.map((f, i) => (
        <div key={i} className="rounded border border-line p-3">
          <p className="font-semibold">
            <Status value={f.severity} label={t.severity[f.severity]} /> {f.area}: {f.finding}
          </p>
          <p className="mt-1 text-muted">{t.output.evidence(f.evidence)}</p>
          <p className="mt-1">{t.output.recommendation(f.recommendation)}</p>
          {f.setupSteps.length > 0 && <ol className="mt-1 list-decimal pl-5">{f.setupSteps.map((s, j) => <li key={j}>{s}</li>)}</ol>}
        </div>
      ))}
    </div>
  )
}

export function Plan({ output }: { output: WeeklyPlanOutput }) {
  const { t } = useT()
  return (
    <Table head={t.output.planHead}>
      {output.slots.map((s, i) => (
        <tr key={i}>
          <td className="whitespace-nowrap">{s.date}</td>
          <td>{t.network[s.network] ?? s.network}</td>
          <td>{s.pillar}</td>
          <td>{s.topic}</td>
          <td>{s.source}</td>
          <td>{s.workflowId}</td>
        </tr>
      ))}
    </Table>
  )
}

function CopyButton({ text }: { text: string }) {
  const { t } = useT()
  const [done, setDone] = useState(false)
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500) })}
    >
      {done ? t.output.copied : t.output.copy}
    </Button>
  )
}

// A gap the model marked as [FALTA: ...], highlighted so nobody pastes it by mistake.
const withGaps = (text: string) =>
  text.split(/(\[FALTA:[^\]]*\])/).map((part, i) => (i % 2 ? <mark key={i} className="rounded bg-amber-400/25 px-0.5 text-amber-100">{part}</mark> : part))

/** presence-fields: each text ready to paste, its length against the limit, and the facts that were missing. */
/** AI-drafted field texts. With onUse, a text whose campo is a known field id can be put into that field. */
export function FieldDrafts({ output, onUse, labels }: { output: PresenceFieldsOutput; onUse?: (fieldId: string, text: string) => void; labels?: Map<string, string> }) {
  const { t } = useT()
  const usable = onUse && labels ? output.campos.filter((c) => labels.has(c.campo)) : []
  return (
    <div className="space-y-3 text-sm">
      {output.resumen && <p className="text-muted">{output.resumen}</p>}
      {usable.length > 1 && (
        <Button type="button" variant="secondary" onClick={() => usable.forEach((c) => onUse!(c.campo, c.texto))}>{t.output.useAll}</Button>
      )}
      {output.campos.map((c, i) => {
        const over = c.limite != null && c.texto.length > c.limite
        return (
          <div key={i} className="rounded border border-line p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="font-semibold">{labels?.get(c.campo) ?? c.campo}</span>
              <span className={`font-mono text-xs ${over ? 'text-red-300' : 'text-muted'}`}>{t.output.chars(c.texto.length, c.limite)}</span>
              <span className="ml-auto flex gap-2">
                {onUse && labels?.has(c.campo) && (
                  <Button type="button" variant="secondary" onClick={() => onUse(c.campo, c.texto)}>{t.output.use}</Button>
                )}
                <CopyButton text={c.texto} />
              </span>
            </div>
            <p className="whitespace-pre-wrap rounded bg-bg p-2">{withGaps(c.texto)}</p>
            {c.nota && <p className="mt-1 text-xs text-muted">{c.nota}</p>}
          </div>
        )
      })}
      {output.faltantes.length > 0 && (
        <div className="rounded border border-amber-400/40 p-3">
          <p className="font-semibold">{t.output.missing}</p>
          <p className="mb-1 text-xs text-muted">{t.output.missingHint}</p>
          <ul className="list-disc pl-5">{output.faltantes.map((f, i) => <li key={i}><strong>{f.dato}</strong>: {f.motivo}</li>)}</ul>
        </div>
      )}
    </div>
  )
}

export const Json = ({ value }: { value: unknown }) => (
  <pre className="max-h-96 overflow-auto rounded bg-bg p-3 font-mono text-xs">{JSON.stringify(value, null, 2)}</pre>
)

/** A step output rendered by its shape; anything unknown is shown as JSON. */
export function Output({ output, artifacts }: { output: unknown; artifacts: Artifact[] }) {
  switch (outputKind(output)) {
    case 'social':
      return <SocialPosts output={output as SocialPostsOutput} artifacts={artifacts} />
    case 'article':
      return <ArticlePreview output={output as ArticleOutput} artifacts={artifacts} />
    case 'review':
      return <Review output={output as ReviewOutput} />
    case 'check':
      return <Checks output={output as CheckOutput} />
    case 'audit':
      return <Audit output={output as AuditOutput} />
    case 'plan':
      return <Plan output={output as WeeklyPlanOutput} />
    case 'fields':
      return <FieldDrafts output={output as PresenceFieldsOutput} />
    default:
      return <Json value={output} />
  }
}
