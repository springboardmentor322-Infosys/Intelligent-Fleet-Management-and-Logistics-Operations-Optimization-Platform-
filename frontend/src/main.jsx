import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, fontFamily: 'sans-serif', maxWidth: 640, margin: '40px auto', background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb' }}>
          <h2 style={{ marginTop: 0, color: '#b91c1c' }}>FleetFlow encountered a display error</h2>
          <pre style={{ background: '#f9fafb', padding: 12, borderRadius: 8, overflowX: 'auto', fontSize: 13 }}>
            {String(this.state.error?.message || this.state.error)}
          </pre>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#2d6b4b', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
