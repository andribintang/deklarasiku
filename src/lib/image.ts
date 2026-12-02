// Kompresi foto di browser sebelum diunggah, agar lampiran di server tetap kecil.

/** Batas ukuran foto lampiran umum (Bengkel, Pihak Ke-3, Spare Part, master, tanda tangan unggahan). */
export const ATTACHMENT_MAX_BYTES = 150 * 1024;

/** Kompres gambar ke JPEG hingga ukurannya <= maxBytes (resolusi & kualitas diturunkan bertahap). */
export async function compressImage(file: File, maxBytes = ATTACHMENT_MAX_BYTES): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('File harus berupa foto (JPG/PNG/WEBP)');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('Gambar tidak dapat dibaca'));
      i.src = url;
    });
    let scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (let pass = 0; pass < 12; pass++) {
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const qty of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', qty));
        if (blob && blob.size <= maxBytes) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      scale *= 0.8;
    }
    throw new Error(`Foto tidak dapat dikompres hingga ${Math.round(maxBytes / 1024)} KB`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Foto (selain GIF animasi) dikompres; PDF & file lain dikembalikan apa adanya. */
export async function compressIfImage(file: File, maxBytes = ATTACHMENT_MAX_BYTES): Promise<File> {
  if (!/^image\/(png|jpe?g|webp|heic|heif|bmp)$/i.test(file.type)) return file;
  if (file.size <= maxBytes && /^image\/jpe?g$/i.test(file.type)) return file;
  return compressImage(file, maxBytes);
}

export const fileToDataUrl = (f: Blob) =>
  new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(new Error('File tidak dapat dibaca'));
    r.readAsDataURL(f);
  });
