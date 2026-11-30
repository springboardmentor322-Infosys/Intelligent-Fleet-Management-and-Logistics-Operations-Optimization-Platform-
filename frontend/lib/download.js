import api from "./api";

// Downloads a file from the API. A plain link cannot send the login token, so the file is fetched and saved from the browser.
export async function downloadFile(path, params, filename) {
  const res = await api.get(path, { params, responseType: "blob" });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Errors from a blob request arrive as a blob; turn them back into text.
export async function blobError(e) {
  const d = e?.response?.data;
  if (d instanceof Blob) { try { return JSON.parse(await d.text()).detail || "Download failed."; } catch { return "Download failed."; } }
  return e?.response?.data?.detail || "Download failed.";
}
