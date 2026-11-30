// Browser-side helpers for the driver's photo and license document. Files are stored as small "data URLs" in the database.

// Crops to a square and shrinks to size x size, so a photo is only a few tens of KB.
export function resizeImage(file, size = 256) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error("Choose a PNG, JPEG or WebP image."));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      canvas.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That image could not be read.")); };
    img.src = url;
  });
}

export function readDocument(file, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    if (!/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.type)) return reject(new Error("Choose a PDF or an image (PNG, JPEG or WebP)."));
    if (file.size > maxBytes) return reject(new Error("The file is larger than 1 MB."));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}

// Browsers block opening data: links directly, so turn it into a temporary blob link.
export function openDataUrl(dataUrl) {
  const [head, b64] = dataUrl.split(",");
  const mime = head.match(/data:([^;]+)/)[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  window.open(URL.createObjectURL(new Blob([bytes], { type: mime })), "_blank");
}
