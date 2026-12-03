import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Camera, Mail, Send } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useWorkspace } from '@/context/WorkspaceContext'
import { Card, Button } from '@/dashboard/components/primitives'
import { EmptyState, useToast } from '@/dashboard/components/uiExtras'
import { NightPage, PageHead, Chip, EmptyLine } from './shared/night'

// Instagram is not linked yet. Linking is done by the Madar team for
// now, so the button opens a support request instead of pretending to connect.

function ChannelPage({ title, icon, emptyTitle, emptyText, button, topic }: { title: string; icon: ReactNode; emptyTitle: string; emptyText: string; button: string; topic: string }) {
  const { isDemo } = useWorkspace()
  const navigate = useNavigate()
  const base = isDemo ? '/demo-review' : '/dashboard'
  return (
    <NightPage>
      <PageHead title={title} sub="صندوق الوارد" />
      <Card style={{ padding: 8 }}>
        <EmptyState icon={icon} title={emptyTitle} description={emptyText}
          action={<Button size="sm" onClick={() => navigate(`${base}/help/new?topic=${encodeURIComponent(topic)}`)}>{button}</Button>} />
      </Card>
    </NightPage>
  )
}

export function DashboardV2Instagram() {
  return <ChannelPage title="إنستغرام" icon={<Camera size={18} />} topic="ربط إنستغرام"
    emptyTitle="اربط حساب إنستغرام" emptyText="ردّ على الرسائل المباشرة من هنا، عن طريق وكيلك أو فريقك. أرسل طلبًا وفريق مدار يربطه لك." button="اطلب ربط إنستغرام" />
}

/* ---------------- Email: Gmail linked through Google's OAuth ---------------- */

interface Account { id: string; email: string; status: string }
interface MailRow { id: string; from: string; subject: string; date: string; snippet: string; unread: boolean }
interface MailFull { id: string; from: string; to: string; subject: string; date: string; text: string }

const DEMO_MAILS: MailRow[] = [
  { id: 'd1', from: 'خالد العتيبي <khaled@example.com>', subject: 'استفسار عن الباقات', date: 'Tue, 2 Dec 2026 10:12', snippet: 'السلام عليكم، أبغى أعرف الفرق بين الباقات وهل تشمل واتساب الرسمي؟', unread: true },
  { id: 'd2', from: 'نورة القحطاني <noura@example.com>', subject: 'تأكيد موعد الاجتماع', date: 'Mon, 1 Dec 2026 16:40', snippet: 'تمام، الخميس 5:30 مساءً مناسب لنا.', unread: false },
]
const nameOf = (from: string) => from.replace(/<.*>/, '').replace(/"/g, '').trim() || from
const ERRORS: Record<string, string> = {
  expired: 'انتهت مهلة الربط. حاول مرة ثانية.', denied: 'لم تُكمل الموافقة في جوجل.', not_configured: 'ربط البريد غير مفعّل بعد من طرف مدار.',
  token: 'ما قدرنا نكمل الربط مع جوجل.', scope: 'لازم توافق على قراءة البريد وإرسال الردود.', save: 'تعذّر حفظ الربط.', no_refresh: 'أعد الربط ووافق على كل الصلاحيات.',
}

export function DashboardV2EmailInbox() {
  const { isDemo } = useWorkspace()
  const pushToast = useToast()
  const [sp, setSp] = useSearchParams()
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(!isDemo)
  const [mails, setMails] = useState<MailRow[] | null>(isDemo ? DEMO_MAILS : null)
  const [next, setNext] = useState<string | null>(null)
  const [open, setOpen] = useState<MailFull | null>(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const call = useCallback(async <T,>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await supabase.functions.invoke('gmail-oauth', { body })
    if (error || data?.error) throw new Error(String(data?.error ?? error?.message ?? 'failed'))
    return data as T
  }, [])

  const loadAccount = useCallback(async () => {
    if (isDemo) return
    const { data } = await supabase.from('email_accounts').select('id, email, status').order('created_at').limit(1)
    setAccount((data?.[0] as Account | undefined) ?? null)
    setLoading(false)
  }, [isDemo])
  useEffect(() => { void loadAccount() }, [loadAccount])

  // Back from Google: say what happened, then clean the address.
  useEffect(() => {
    if (sp.get('connected')) pushToast({ kind: 'success', title: 'تم ربط البريد' })
    else if (sp.get('error')) pushToast({ kind: 'danger', title: ERRORS[sp.get('error') as string] ?? 'تعذّر ربط البريد' })
    if (sp.get('connected') || sp.get('error')) setSp({}, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadMails = useCallback(async (token?: string) => {
    if (!account) return
    setErr('')
    try {
      const r = await call<{ messages: MailRow[]; next_page_token: string | null }>({ op: 'list', account_id: account.id, ...(token ? { page_token: token } : {}) })
      setMails((m) => (token && m ? [...m, ...r.messages] : r.messages)); setNext(r.next_page_token)
    } catch (e) {
      if (String(e).includes('needs_reconnect')) { setAccount({ ...account, status: 'needs_reconnect' }); return }
      setErr('ما قدرنا نجيب الرسائل الحين، حاول بعد شوي.')
    }
  }, [account, call])
  useEffect(() => { if (account && account.status === 'connected') void loadMails() }, [account, loadMails])

  async function connect() {
    if (isDemo) { pushToast({ kind: 'info', title: 'هذا عرض توضيحي. الربط الحقيقي من حساب شركتك.' }); return }
    setBusy(true)
    try { const r = await call<{ url: string }>({ op: 'start', origin: window.location.origin }); window.location.href = r.url }
    catch (e) { setBusy(false); pushToast({ kind: 'danger', title: String(e).includes('not_configured') ? ERRORS.not_configured : 'تعذّر بدء الربط' }) }
  }
  async function disconnect() {
    if (!account) return
    setBusy(true)
    try { await call({ op: 'disconnect', account_id: account.id }); setAccount(null); setMails(null); setOpen(null); pushToast({ kind: 'success', title: 'تم فصل البريد' }) }
    catch { pushToast({ kind: 'danger', title: 'تعذّر فصل البريد' }) }
    finally { setBusy(false) }
  }
  async function view(m: MailRow) {
    setReply('')
    if (isDemo) { setOpen({ id: m.id, from: m.from, to: 'you@example.com', subject: m.subject, date: m.date, text: m.snippet }); return }
    try { setOpen(await call<MailFull>({ op: 'message', account_id: account?.id, id: m.id })); setMails((l) => l?.map((x) => (x.id === m.id ? { ...x, unread: false } : x)) ?? l) }
    catch { pushToast({ kind: 'danger', title: 'تعذّر فتح الرسالة' }) }
  }
  async function send() {
    if (!open || !reply.trim()) return
    if (isDemo) { pushToast({ kind: 'success', title: 'تم إرسال الرد (عرض توضيحي)' }); setReply(''); return }
    setBusy(true)
    try { await call({ op: 'reply', account_id: account?.id, id: open.id, text: reply.trim() }); pushToast({ kind: 'success', title: 'تم إرسال الرد' }); setReply('') }
    catch { pushToast({ kind: 'danger', title: 'تعذّر إرسال الرد' }) }
    finally { setBusy(false) }
  }

  const connected = isDemo || (account && account.status === 'connected')
  return (
    <NightPage>
      <style>{MAIL_CSS}</style>
      <PageHead title="صندوق البريد" sub="رسائل Gmail لشركتك، والرد عليها من مدار."
        actions={connected ? <>
          <Chip tone="ok">{isDemo ? 'you@example.com' : account?.email}</Chip>
          <Button size="sm" variant="secondary" onClick={disconnect}>فصل البريد</Button>
        </> : undefined} />
      {loading ? null : !connected ? (
        <Card style={{ padding: 8 }}>
          <EmptyState icon={<Mail size={18} />}
            title={account?.status === 'needs_reconnect' ? 'انتهى ربط البريد' : 'اربط صندوق بريد'}
            description={account?.status === 'needs_reconnect' ? `أعد ربط ${account.email} حتى تكمل الرسائل.` : 'اربط حساب Gmail بموافقة من جوجل. نقرأ الرسائل ونرسل ردودك فقط، وتفصل الربط متى شئت.'}
            action={<Button size="sm" disabled={busy} onClick={connect}>{account?.status === 'needs_reconnect' ? 'إعادة الربط' : 'ربط Gmail'}</Button>} />
        </Card>
      ) : (
        <div className="mail-grid">
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            {err && <EmptyLine>{err}</EmptyLine>}
            {mails === null && !err ? <EmptyLine>جاري التحميل…</EmptyLine> : mails?.length === 0 ? <EmptyLine>لا توجد رسائل في الوارد.</EmptyLine> : (
              <div className="mail-list" role="list">
                {mails?.map((m) => (
                  <button key={m.id} type="button" role="listitem" className={`mail-row${open?.id === m.id ? ' on' : ''}${m.unread ? ' unread' : ''}`} onClick={() => void view(m)}>
                    <b>{nameOf(m.from)}</b><span>{m.subject || '(بدون عنوان)'}</span><small>{m.snippet}</small>
                  </button>
                ))}
                {next && <button type="button" className="mail-more" onClick={() => void loadMails(next)}>عرض المزيد</button>}
              </div>
            )}
          </Card>
          <Card style={{ padding: 20, minHeight: 320 }}>
            {!open ? <EmptyLine>اختر رسالة لعرضها.</EmptyLine> : (
              <div className="mail-view">
                <h2>{open.subject || '(بدون عنوان)'}</h2>
                <p className="mail-meta">من {open.from} · {open.date}</p>
                <pre className="mail-body">{open.text || '(لا يوجد نص)'}</pre>
                <label className="mail-reply">
                  <span>ردّك</span>
                  <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="اكتب ردك هنا…" />
                </label>
                <div><Button size="sm" disabled={busy || !reply.trim()} onClick={send}><Send size={14} /> إرسال الرد</Button></div>
              </div>
            )}
          </Card>
        </div>
      )}
    </NightPage>
  )
}

const MAIL_CSS = `
.mail-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 16px; align-items: start; }
.mail-list { display: flex; flex-direction: column; max-height: 70vh; overflow-y: auto; }
.mail-row { display: grid; gap: 2px; text-align: start; padding: 12px 16px; border: 0; border-bottom: 1px solid var(--line); background: none; cursor: pointer; min-width: 0; font-family: inherit; }
.mail-row:hover, .mail-row.on { background: var(--hover-bg); }
.mail-row b { font-weight: 500; color: var(--text-secondary); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-row.unread b, .mail-row.unread > span { font-weight: 700; color: var(--text-primary); }
.mail-row > span { font-size: 13.5px; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-row small { color: var(--dim); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mail-more { padding: 12px; border: 0; background: none; color: var(--muted); cursor: pointer; font-family: inherit; }
.mail-view { display: grid; gap: 12px; }
.mail-view h2 { margin: 0; font-size: 18px; font-weight: 600; }
.mail-meta { margin: 0; color: var(--muted); font-size: 12.5px; overflow-wrap: anywhere; }
.mail-body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: inherit; font-size: 14px; line-height: 1.8; color: var(--text-secondary); max-height: 38vh; overflow-y: auto; }
.mail-reply { display: grid; gap: 6px; font-size: 12.5px; color: var(--muted); }
.mail-reply textarea { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel); color: var(--ink); font: inherit; resize: vertical; }
@media (max-width: 900px) { .mail-grid { grid-template-columns: minmax(0, 1fr); } }
`
