import { useState } from 'react'
import { api } from '../api/client.ts'
import type { ArticleOutput, JobStep, SocialPost, SocialPostsOutput } from '../api/types.ts'
import { useT } from '../i18n.tsx'
import { useAction } from '../hooks.ts'
import { Button, ErrorText, Field, TextArea } from '../ui.tsx'
import { outputKind, withHook } from '../logic.ts'

function PostEditor({ post, i, onChange }: { post: SocialPost; i: number; onChange: (p: SocialPost) => void }) {
  const { t } = useT()
  const name = t.network[post.network] ?? post.network
  const set = (patch: Partial<SocialPost>) => onChange({ ...post, ...patch })
  return (
    <fieldset className="space-y-3 rounded-lg border border-line p-3">
      <legend className="px-1 font-display font-semibold">
        {name} <span className="font-sans text-xs font-normal text-muted">{post.postType}</span>
      </legend>
      {post.hookOptions.length > 0 && (
        <fieldset>
          <legend className="text-sm text-muted">{t.approval.hook}</legend>
          <div className="mt-1 space-y-1">
            {post.hookOptions.map((h, j) => (
              <label key={j} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`hook-${i}`}
                  className="mt-1 h-4 w-4 accent-accent"
                  checked={post.text.split('\n')[0] === h}
                  onChange={() => set({ text: withHook(post.text, h) })}
                />
                {h}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <TextArea label={t.approval.text(name)} rows={8} value={post.text} onChange={(e) => set({ text: e.target.value })} />
      <Field label={t.approval.cta(name)} value={post.cta} onChange={(e) => set({ cta: e.target.value })} />
      <Field
        label={t.approval.hashtags(name)}
        hint={t.approval.hashtagsHint}
        value={post.hashtags.join(' ')}
        onChange={(e) => set({ hashtags: e.target.value.split(/\s+/).filter(Boolean) })}
      />
      <Field label={t.approval.alt(name)} value={post.altText} onChange={(e) => set({ altText: e.target.value })} />
      {post.firstComment !== undefined && (
        <Field label={t.approval.firstComment(name)} value={post.firstComment} onChange={(e) => set({ firstComment: e.target.value })} />
      )}
      {post.slides?.map((sl, j) => (
        <div key={j} className="grid gap-2 rounded border border-line p-2 sm:grid-cols-2">
          <Field
            label={t.approval.slideTitle(j + 1)}
            value={sl.title}
            onChange={(e) => set({ slides: post.slides!.map((x, k) => (k === j ? { ...x, title: e.target.value } : x)) })}
          />
          <TextArea
            label={t.approval.slideBody(j + 1)}
            value={sl.body}
            onChange={(e) => set({ slides: post.slides!.map((x, k) => (k === j ? { ...x, body: e.target.value } : x)) })}
          />
        </div>
      ))}
    </fieldset>
  )
}

/** Edit-then-approve, or reject with a comment, for a step awaiting approval. */
export default function ApprovalPanel({ jobId, step, target }: { jobId: string; step: JobStep; target: JobStep | null }) {
  const { t } = useT()
  const original = target?.output
  const kind = outputKind(original)
  const [draft, setDraft] = useState<unknown>(() => structuredClone(original))
  const [json, setJson] = useState(() => JSON.stringify(original ?? null, null, 2))
  const [comment, setComment] = useState('')
  const [error, setError] = useState<unknown>(null)
  const decide = useAction((body: Parameters<typeof api.decide>[2]) => api.decide(jobId, step.stepId, body))

  const approve = () => {
    let edited = draft
    if (kind === 'other' && target) {
      try {
        edited = JSON.parse(json)
      } catch {
        return setError(new Error(t.approval.badJson))
      }
    }
    setError(null)
    const changed = target !== null && JSON.stringify(edited) !== JSON.stringify(original)
    decide.mutate({ decision: 'approve', ...(changed && { edits: edited }), ...(comment.trim() && { comment: comment.trim() }) })
  }
  const reject = () => {
    if (!comment.trim()) return setError(new Error(t.approval.rejectNeedsComment))
    setError(null)
    decide.mutate({ decision: 'reject', comment: comment.trim() })
  }

  return (
    <section aria-label={t.approval.label} className="space-y-4 rounded-lg border border-amber-300/40 bg-amber-300/5 p-4">
      <h3 className="font-semibold">{t.approval.heading}</h3>
      {kind === 'social' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {(draft as SocialPostsOutput).posts.map((p, i) => (
            <PostEditor
              key={i}
              post={p}
              i={i}
              onChange={(np) => setDraft({ ...(draft as SocialPostsOutput), posts: (draft as SocialPostsOutput).posts.map((x, k) => (k === i ? np : x)) })}
            />
          ))}
        </div>
      )}
      {kind === 'article' && (
        <TextArea
          label={t.approval.articleBody}
          rows={20}
          className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 font-mono text-sm"
          value={(draft as ArticleOutput).body}
          onChange={(e) => setDraft({ ...(draft as ArticleOutput), body: e.target.value })}
        />
      )}
      {kind === 'other' && target && (
        <TextArea label={t.approval.outputJson} rows={12} className="mt-1 w-full rounded-md border border-line bg-bg px-3 py-2 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} />
      )}
      <TextArea label={t.approval.comment} value={comment} onChange={(e) => setComment(e.target.value)} />
      <ErrorText error={error ?? decide.error} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={approve} disabled={decide.isPending}>
          {t.approval.approve}
        </Button>
        <Button variant="danger" onClick={reject} disabled={decide.isPending}>
          {t.approval.reject}
        </Button>
      </div>
    </section>
  )
}
