import type {Progress} from './atoms-store';

// 未读取云端时只展示缓存；不能用设备时间推断云端是否已更新。
export function reconcile(local: Progress | null, cloud: Progress | null | undefined) {
  if (cloud === undefined) return {saved: local, upload: false, conflict: false};
  const upload = !!local && ((!cloud && !local.revision) ||
    (local.dirty === true && local.revision === (cloud?.revision ?? 'empty')));
  const conflict = !!local?.dirty && !upload && JSON.stringify(local.state) !== JSON.stringify(cloud?.state);
  return {saved: upload ? local : cloud, upload, conflict};
}
