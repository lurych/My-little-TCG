export interface ArtworkDimensionProbe {
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
}

export interface OptimizeArtworkOptions {
  optimizeImages: boolean;
  preserveOriginals: boolean;
  maxDisplayLongEdge?: number;
  maxThumbLongEdge?: number;
  displayQuality?: number;
  thumbQuality?: number;
}

export interface OptimizedArtworkResult {
  displayBlob: Blob;
  thumbBlob?: Blob;
  originalBlob?: Blob;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  orientation: 'portrait' | 'landscape';
  originalByteSize: number;
  optimizedByteSize: number;
  wasCompressedOrResized: boolean;
}

/**
 * Lightweight binary header dimension parser for JPEG/PNG so huge batches can inspect
 * portrait vs landscape aspect ratios without decoding full bitmaps into memory.
 */
async function probeBinaryHeaderDimensions(blob: Blob): Promise<ArtworkDimensionProbe | null> {
  try {
    const slice = blob.slice(0, 65536);
    const ab = await slice.arrayBuffer();
    const bytes = new Uint8Array(ab);
    if (bytes.length < 24) return null;

    // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width@16, height@20 (big endian)
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const width = view.getUint32(16, false);
      const height = view.getUint32(20, false);
      if (width > 0 && height > 0) {
        return { width, height, orientation: width > height ? 'landscape' : 'portrait' };
      }
    }

    // JPEG: FF D8 ... SOF0/1/2 (C0..C3)
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let i = 2;
      while (i + 8 < bytes.length) {
        if (bytes[i] !== 0xff) break;
        const marker = bytes[i + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        if (i + 4 > bytes.length) break;
        const segLen = view.getUint16(i + 2, false);
        if (marker >= 0xc0 && marker <= 0xc3 && i + 9 <= bytes.length) {
          const height = view.getUint16(i + 5, false);
          const width = view.getUint16(i + 7, false);
          if (width > 0 && height > 0) {
            return { width, height, orientation: width > height ? 'landscape' : 'portrait' };
          }
        }
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // Fall back to DOM decoder
  }
  return null;
}

export async function probeImageDimensions(
  blob: Blob,
  fallbackOrientation: 'portrait' | 'landscape' = 'portrait'
): Promise<ArtworkDimensionProbe | null> {
  const headerDims = await probeBinaryHeaderDimensions(blob);
  if (headerDims) return headerDims;

  if (typeof window === 'undefined') {
    return null;
  }

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      const width = bmp.width;
      const height = bmp.height;
      bmp.close();
      if (width > 0 && height > 0) {
        return { width, height, orientation: width > height ? 'landscape' : 'portrait' };
      }
    } catch {
      // Fallback to <img>
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    return new Promise((resolve) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        URL.revokeObjectURL(objUrl);
        if (width > 0 && height > 0) {
          resolve({ width, height, orientation: width > height ? 'landscape' : 'portrait' });
        } else {
          resolve({ width: 0, height: 0, orientation: fallbackOrientation });
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  }

  return null;
}

async function encodeScaledCanvasBlob(
  bitmap: ImageBitmap | HTMLImageElement,
  srcW: number,
  srcH: number,
  targetLongEdge: number,
  quality: number
): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (typeof document === 'undefined') return null;

  const longEdge = Math.max(srcW, srcH);
  const scale = longEdge > targetLongEdge ? targetLongEdge / longEdge : 1;
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, targetW, targetH);

  const tryEncode = (mime: string): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), mime, quality);
    });

  // Prefer WebP when supported for superior crispness per KB, fallback to JPEG
  let outBlob = await tryEncode('image/webp');
  if (!outBlob || (outBlob.type !== 'image/webp' && outBlob.size === 0)) {
    outBlob = await tryEncode('image/jpeg');
  }
  if (!outBlob) {
    outBlob = await tryEncode('image/jpeg');
  }

  // Release canvas bitmap memory explicitly
  canvas.width = 0;
  canvas.height = 0;

  if (!outBlob) return null;
  return { blob: outBlob, width: targetW, height: targetH };
}

/**
 * Optimize a physical card scan for crisp browser gameplay while preserving exact aspect ratio,
 * portrait/landscape orientation, readable card text, and optional high-quality original retention.
 */
export async function optimizeArtworkForGameplay(
  sourceBlob: Blob,
  options: OptimizeArtworkOptions,
  fallbackOrientation: 'portrait' | 'landscape' = 'portrait'
): Promise<OptimizedArtworkResult> {
  const originalByteSize = sourceBlob.size;
  const dims = await probeImageDimensions(sourceBlob, fallbackOrientation);
  const origW = dims?.width;
  const origH = dims?.height;
  const orientation: 'portrait' | 'landscape' =
    dims?.orientation ?? fallbackOrientation;

  const maxDisplayLongEdge = options.maxDisplayLongEdge ?? 1050;
  const maxThumbLongEdge = options.maxThumbLongEdge ?? 360;
  const displayQuality = options.displayQuality ?? 0.88;
  const thumbQuality = options.thumbQuality ?? 0.80;

  if (!options.optimizeImages || typeof document === 'undefined') {
    return {
      displayBlob: sourceBlob,
      width: origW,
      height: origH,
      originalWidth: origW,
      originalHeight: origH,
      orientation,
      originalByteSize,
      optimizedByteSize: originalByteSize,
      wasCompressedOrResized: false,
    };
  }

  let bitmap: ImageBitmap | HTMLImageElement | null = null;
  let objUrl: string | null = null;
  let srcW = origW ?? 0;
  let srcH = origH ?? 0;

  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(sourceBlob);
      bitmap = bmp;
      srcW = bmp.width;
      srcH = bmp.height;
    } else if (typeof Image !== 'undefined') {
      objUrl = URL.createObjectURL(sourceBlob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed decoding uploaded image.'));
        el.src = objUrl!;
      });
      bitmap = img;
      srcW = img.naturalWidth || img.width;
      srcH = img.naturalHeight || img.height;
    }
  } catch {
    bitmap = null;
  } finally {
    if (objUrl) {
      URL.revokeObjectURL(objUrl);
    }
  }

  if (!bitmap || srcW <= 0 || srcH <= 0) {
    return {
      displayBlob: sourceBlob,
      width: origW,
      height: origH,
      originalWidth: origW,
      originalHeight: origH,
      orientation,
      originalByteSize,
      optimizedByteSize: originalByteSize,
      wasCompressedOrResized: false,
    };
  }

  const finalOrientation: 'portrait' | 'landscape' = srcW > srcH ? 'landscape' : 'portrait';
  const longEdge = Math.max(srcW, srcH);

  try {
    // Generate lightweight thumbnail (360px long edge) for buttery mobile grid/deck scrolling
    const thumbRes = await encodeScaledCanvasBlob(bitmap, srcW, srcH, maxThumbLongEdge, thumbQuality);
    const thumbBlob =
      thumbRes && thumbRes.blob.size < sourceBlob.size ? thumbRes.blob : undefined;

    // Preserve already-optimal scans (<= 1150px long edge and <= 380 KB) untouched to avoid needless re-encoding
    const alreadyOptimal = longEdge <= 1150 && sourceBlob.size <= 380 * 1024;
    if (alreadyOptimal) {
      return {
        displayBlob: sourceBlob,
        thumbBlob,
        width: srcW,
        height: srcH,
        originalWidth: srcW,
        originalHeight: srcH,
        orientation: finalOrientation,
        originalByteSize,
        optimizedByteSize: sourceBlob.size,
        wasCompressedOrResized: false,
      };
    }

    const displayRes = await encodeScaledCanvasBlob(
      bitmap,
      srcW,
      srcH,
      maxDisplayLongEdge,
      displayQuality
    );

    if (displayRes && displayRes.blob.size < sourceBlob.size) {
      // Keep original full-res blob only when explicitly enabled & practical (<= 3 MB) to guard quota
      const keepOriginal =
        options.preserveOriginals && sourceBlob.size <= 3 * 1024 * 1024;
      return {
        displayBlob: displayRes.blob,
        thumbBlob,
        originalBlob: keepOriginal ? sourceBlob : undefined,
        width: displayRes.width,
        height: displayRes.height,
        originalWidth: srcW,
        originalHeight: srcH,
        orientation: finalOrientation,
        originalByteSize,
        optimizedByteSize: displayRes.blob.size,
        wasCompressedOrResized: true,
      };
    }

    return {
      displayBlob: sourceBlob,
      thumbBlob,
      width: srcW,
      height: srcH,
      originalWidth: srcW,
      originalHeight: srcH,
      orientation: finalOrientation,
      originalByteSize,
      optimizedByteSize: sourceBlob.size,
      wasCompressedOrResized: false,
    };
  } finally {
    if ('close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
