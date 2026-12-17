import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {reconcile} from '@/lib/progress-sync';
import {readDraft, storeDraft} from '@/lib/react-draft';
import { getOwnerKey, progressApi, type Progress } from '@/lib/atoms-store';
import type { Program } from '@/lib/spec';
import { previewDocument } from '@/lib/react-frame';

interface Props {
  program: Program;
  id?: number;
}

export default function ReactRuntime({ program, id }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const attach = useRef<(id: number) => void>();
  const [status, setStatus] = useState('');
  const [height, setHeight] = useState(420);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [paused, setPaused] = useState(false);
  const initialId = useRef(id);

  useEffect(() => {
    const frame = ref.current!;
    const owner = getOwnerKey();
    let appId = initialId.current;
    let closed = false;
    let latest = 0;
    let pending = appId ? undefined : readDraft()?.progress;
    let sequence = Promise.resolve();
    let revision = 'empty';
    let blocked = false;
    let newest: Progress | undefined;
    setPaused(false);
    const cache = (target: number, progress: Progress, dirty: boolean) => {
      try {
        localStorage.setItem(`studio:${owner}:${target}`, JSON.stringify({...progress, revision, dirty}));
        return true;
      } catch { return false; }
    };
    setReady(false);
    setError('');
    const timer = window.setTimeout(() => {
      if (!closed) setError('预览载入超时');
    }, 15000);

    const sync = (progress: Progress) => {
      latest = progress.time;
      const target = appId;
      if (!target) {
        pending = progress;
        const draft = readDraft();
        setStatus(draft && storeDraft({...draft, progress}) ? '进度已暂存至当前标签页' : '进度仅存于内存，请勿刷新');
        return;
      }
      newest = progress;
      const cached = cache(target, progress, true);
      if (blocked) {
        setStatus(cached ? '仅存本机，重新核对云端后再同步' : '未保存，请勿刷新');
        return;
      }
      setStatus('正在同步…');
      sequence = sequence.then(async () => {
        if (blocked || progress.time !== latest || getOwnerKey() !== owner) return;
        try {
          revision = await progressApi.save(target, progress, revision);
          if (newest) cache(target, newest, newest !== progress);
          if (!closed && latest === progress.time) setStatus('进度已保存');
        } catch (err) {
          blocked = true;
          if (closed) return;
          setPaused(true);
          const conflict = (err as {response?:{status:number}})?.response?.status === 409;
          setStatus(!cached ? '保存失败，请勿刷新' : conflict ? '云端进度已更新，本次操作仅存本机' : '仅存本机，云端同步暂停');
        }
      });
    };

    // 首次保存只绑定编号，不重建正在运行的沙箱。
    attach.current = (target) => {
      if (appId) return;
      appId = target;
      initialId.current = target;
      if (pending) sync(pending);
      else setStatus('运行中 · 自动保存');
    };

    function receive(event: MessageEvent) {
      if (event.source !== frame.contentWindow || event.origin !== 'null') return;
      const { type, data } = event.data || {};
      if (type === 'height' && Number.isFinite(data)) setHeight(Math.max(200, Math.min(data + 4, 1100)));
      if (type === 'ready') {
        clearTimeout(timer);
        setReady(true);
        setError('');
      }
      if (type === 'fault') {
        clearTimeout(timer);
        setError('运行失败：' + String(data).slice(0, 180));
      }
      if (type === 'progress' && typeof data === 'string' && data.length < 500000) {
        try {
          const state = JSON.parse(data);
          if (state && typeof state === 'object' && !Array.isArray(state)) {
            sync({ state, time: Math.max(latest + 1, Date.now()) });
          }
        } catch { setStatus('无法保存该进度'); }
      }
    }
    window.addEventListener('message', receive);
    async function open() {
      let local: Progress | null = null;
      try {
        if (appId) local = JSON.parse(localStorage.getItem(`studio:${owner}:${appId}`) || 'null');
      } catch { local = null; }
      const cloud = appId ? await progressApi.load(appId).catch(() => undefined) : null;
      if (closed) return;
      const result = reconcile(local, cloud);
      const saved = appId ? result.saved : pending;
      blocked = cloud === undefined;
      setPaused(blocked);
      revision = blocked ? local?.revision ?? 'empty' : cloud?.revision ?? 'empty';
      latest = saved?.time || 0;
      frame.srcdoc = previewDocument(program, saved?.state ?? null);
      setStatus(!appId ? '草稿预览' : blocked ? '云端读取失败，已暂停同步' : result.conflict ? '进度有冲突，已加载云端版本，未上传本机更改' : saved ? '已恢复上次进度' : '运行中 · 自动保存');
      if (result.upload && local) sync(local);
      else if (cloud && appId && !result.conflict) cache(appId, cloud, false);
    }
    void open().catch(() => { clearTimeout(timer); if (!closed) setError('无法加载应用'); });
    return () => {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [program, retry]);

  useEffect(() => { if (id) attach.current?.(id); }, [id, program, retry]);

  return <div className="relative overflow-hidden rounded-xl" aria-busy={!ready && !error}>
    <iframe ref={ref} title="应用运行区" sandbox="allow-scripts" className="block max-h-[calc(100dvh-112px)] w-full rounded-xl border-0" style={{ height, visibility: ready && !error ? 'visible' : 'hidden' }} />
    {error || !ready ? (
      <div role="status" className="atoms-grid absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card px-6 text-center text-sm text-muted-foreground">
        {error ? <><span>{error}</span><button className="rounded-full bg-primary px-4 py-2 text-primary-foreground" onClick={() => setRetry(n => n + 1)}>重新加载</button></> : <><Loader2 className="h-6 w-6 animate-spin text-primary" />{initialId.current ? '正在恢复应用进度…' : '正在启动预览…'}</>}
      </div>
    ) : <div role="status" className="pt-2 text-right text-xs text-muted-foreground">{status}
      {paused && <button className="ml-2 text-primary underline" onClick={() => setRetry(n => n + 1)}>重新核对（冲突时加载云端）</button>}
    </div>}
  </div>;
}
