import {getOwnerKey, progressApi, type Progress} from './atoms-store';
import type {AppSpec} from './spec';
import {reconcile} from './progress-sync';
import {trialRun} from './react-frame';

interface Draft { spec: AppSpec; prompt: string; progress?: Progress }
const key = () => `studio:draft:${getOwnerKey()}:${location.pathname}`;

export function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key()) || 'null');
    return draft?.spec?.program?.source ? draft : null;
  } catch { return null; }
}

export function storeDraft(draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(key(), JSON.stringify(draft));
    else sessionStorage.removeItem(key());
    return true;
  } catch { return false; }
}

export async function checkProgress(id: number, spec: AppSpec) {
  if (!spec.program) return;
  let local: Progress | null = null;
  try { local = JSON.parse(localStorage.getItem(`studio:${getOwnerKey()}:${id}`) || 'null'); } catch { /* 改用云端进度 */ }
  const cloud = await progressApi.load(id);
  const {saved} = reconcile(local, cloud);
  if (!saved) return;
  try { await trialRun({...spec.program, steps: []}, saved.state); }
  catch { throw Error('目标版本无法载入当前进度，已保留原版本和数据。'); }
}
