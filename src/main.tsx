import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './ErrorBoundary';
import { bootstrapLocalDb } from './localDb';
import './index.css';

const rootEl = document.getElementById('root')!;
const root = createRoot(rootEl);

function renderBootstrapError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err || 'Không thể khởi tạo IndexedDB.');
  root.render(
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, fontFamily: 'sans-serif', background: '#fff5f8', color: '#4a1c2e' }}>
      <div style={{ maxWidth: 480, background: '#fff', border: '1px solid #f4c2d7', borderRadius: 16, padding: 24, boxShadow: '0 8px 24px rgba(0,0,0,0.06)' }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Lỗi lưu trữ cục bộ (IndexedDB)</h2>
        <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.5 }}>{message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: '#d95b8b', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
        >
          Tải lại trang
        </button>
      </div>
    </div>
  );
}

bootstrapLocalDb()
  .then(() => {
    root.render(
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    );
  })
  .catch((err) => {
    console.error('[localDb] Bootstrap failed:', err);
    renderBootstrapError(err);
  });
