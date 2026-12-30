import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Feather, Mail, Send } from 'lucide-react';
import { deliveryIssue, mallowSlug, plainText, type PublicBox } from '../../shared/mallow';
import { hostSlug } from '../../shared/singerUrl';
import './mallow.css';

export function MallowPage({ url }: { url: URL }) {
  const slug = mallowSlug(url);
  const code = /^\/mallow\/([a-f0-9]{32})\/?$/.exec(url.pathname)?.[1];
  const locked = hostSlug(url.hostname);
  const endpoint = '/api/mallow/' + code + (locked ? '' : '?slug=' + encodeURIComponent(slug));
  const [box, setBox] = useState<PublicBox>();
  const [body, setBody] = useState('');
  const [author, setAuthor] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [reload, setReload] = useState(0);
  const [now, setNow] = useState(Date.now);
  const invalid = '收信链接已失效，请向主播索取新链接。';

  useEffect(() => {
    if (!code || !slug) return setError(invalid);
    const controller = new AbortController();
    setError('');
    void fetch(endpoint, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) return setError(data.error || invalid);
        setBox(data);
        document.title = data.title + ' · ' + data.name + '的收信箱';
      }).catch(() => {
        if (!controller.signal.aborted) setError('暂时无法打开收信箱，请稍后重试。');
      });
    return () => controller.abort();
  }, [endpoint, slug, code, reload]);

  useEffect(() => {
    if (!box?.deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [box?.deadline]);

  const count = Array.from(body).length;
  const nameCount = Array.from(author.trim()).length;
  const issue = box && deliveryIssue({ ...box, expired: box.deadline && now >= box.deadline * 1000 ? 1 : box.expired });
  const validation = box && (count > box.max_length ? '正文超过字数上限。' : nameCount > 24
    ? '署名最多 24 字。' : !plainText(body, true) || !plainText(author) ? '请使用纯文本，去掉尖括号或特殊控制符。' : '');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || !body.trim() || validation || issue) return;
    setSending(true);
    setError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, author_name: author }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) return setError(data.error || '投递失败，请稍后重试。');
      setSent(true);
      setBody('');
      setAuthor('');
    } catch {
      setError('未收到回执，信件内容已保留，请检查网络。');
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="mallowPage" data-paper={slug} data-singer-theme={slug === 'linsang' ? 'koi' : slug}>
      <article>
        <header>
          <div className="mallowHeading">
            <small>DAYLIGHT SOUND FIELD</small>
            <div><Mail size={16} aria-hidden="true" /> 棉花糖 · 匿名收信箱</div>
          </div>
          <div className="mallowStamp" aria-hidden="true">
            <span><Feather size={25} strokeWidth={1.5} /></span>
            <svg viewBox="0 0 72 30" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M1 7q9-6 18 0t18 0t18 0t16 0M1 15q9-6 18 0t18 0t18 0t16 0M1 23q9-6 18 0t18 0t18 0t16 0" />
            </svg>
          </div>
        </header>
        {box ? <>
          <p className="mallowTo">写给 {box.name}</p>
          <h1>{box.title}</h1>
          {sent ? <section className="mallowReceipt" role="status">
            <h2><Check size={20} aria-hidden="true" /> 信已送达</h2>
            <p>谢谢你写下这些话。</p>
            <button onClick={() => { setSent(false); setBox(undefined); setReload(n => n + 1); }}>继续写信</button>
          </section> : <>
            <p className="mallowNote">{box.description}</p>
            {box.deadline && <small>收信至 {new Date(box.deadline * 1000).toLocaleString('zh-CN')}</small>}
            {issue && <p role="status">{issue}</p>}
            {(!issue || body) && <form onSubmit={submit}>
              <label>来信正文 <small>{count} / {box.max_length}</small>
                <textarea required rows={6} readOnly={sending} placeholder="写下想说的话…" value={body}
                  onChange={e => { setBody(e.target.value); setError(''); }} />
              </label>
              <label>署名（选填，不填则匿名）<small>{nameCount} / 24</small>
                <input value={author} readOnly={sending} autoComplete="off" placeholder="匿名"
                  onChange={e => { setAuthor(e.target.value); setError(''); }} />
              </label>
              {(validation || error) && <p role="alert">{validation || error}</p>}
              <button disabled={sending || !body.trim() || !!validation || !!issue}><Send size={16} />
                {sending ? '正在投递…' : '投递这封信'}</button>
            </form>}
          </>}
        </> : error ? <section><p role="alert">{error}</p>
          {code && slug && <button onClick={() => setReload(n => n + 1)}>重试</button>}</section>
          : <p role="status">正在打开收信箱…</p>}
        <footer>只有主播能在这里读信，没有公开留言墙。<br />来信将在 90 天后自动删除，请勿填写敏感信息。</footer>
      </article>
      <a href={locked || !slug ? '/' : '/' + encodeURIComponent(slug)}>
        <ArrowLeft size={15} aria-hidden="true" /> 返回主播歌单
      </a>
    </main>
  );
}
