import { canonBefore, features } from './grain.js?v=20261216144434';
self.onmessage = e => { const { id, gray, W, H, outline, along } = e.data;
  try { const t = canonBefore(gray, W, H, outline, along); self.postMessage({ id, f: features(t.tex, t.W, t.H) }); } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); } };
