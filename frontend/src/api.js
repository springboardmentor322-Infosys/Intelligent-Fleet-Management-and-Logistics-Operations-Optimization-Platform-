export function getStoredToken() {
  return sessionStorage.getItem('fleetflow-token') || localStorage.getItem('fleetflow-token') || '';
}

export function setStoredToken(token, remember = false) {
  if (!token) {
    sessionStorage.removeItem('fleetflow-token');
    localStorage.removeItem('fleetflow-token');
    return;
  }
  if (remember) {
    localStorage.setItem('fleetflow-token', token);
    sessionStorage.removeItem('fleetflow-token');
  } else {
    sessionStorage.setItem('fleetflow-token', token);
    localStorage.removeItem('fleetflow-token');
  }
}

export async function apiRequest(url, options = {}, token = getStoredToken()) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { ...options, headers });
  const raw = await response.text();
  let value = {};
  try {
    value = raw ? JSON.parse(raw) : {};
  } catch {
    value = { error: raw || `Request failed (${response.status})` };
  }
  if (!response.ok) throw new Error(value.error || value.detail || `Request failed (${response.status})`);
  return value;
}

export async function downloadAuthorizedFile(url, filename, token = getStoredToken()) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(url, { headers });
  if (!response.ok) {
    let message = 'Export failed';
    try {
      const err = await response.json();
      message = err.error || err.detail || message;
    } catch {}
    throw new Error(message);
  }
  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(blobUrl);
}

export function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}


export function readAvatarFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
