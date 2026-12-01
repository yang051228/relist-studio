// Shared server-side image loader. Detect binary signatures instead of trusting storage metadata.
export async function loadAiPhoto(rawUrl: string, index: number, maxBytes: number) {
  const prefix = `사진 ${index + 1}: `;
  const url = new URL(rawUrl);
  if (url.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin || !url.pathname.startsWith('/storage/v1/object/public/product-images/')) throw new Error(prefix + '허용되지 않은 사진 주소입니다.');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!res.ok || !res.body) throw new Error(prefix + '사진을 불러오지 못했습니다.');
  if (Number(res.headers.get('content-length')) > maxBytes) throw new Error(prefix + '사진 용량이 너무 큽니다. 신규 등록 시 자동 최적화됩니다.');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new Error(prefix + '사진 용량이 너무 큽니다. 신규 등록 시 자동 최적화됩니다.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const bytes = Buffer.concat(chunks);
  let mimeType: string;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) mimeType = 'image/jpeg';
  else if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mimeType = 'image/png';
  else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') mimeType = 'image/webp';
  else throw new Error(prefix + '지원하지 않는 사진 형식입니다. 신규 등록 시 자동 변환을 시도합니다.');
  return { inlineData: { mimeType, data: bytes.toString('base64') }, size };
}
export async function loadAiPhotos<T extends {url: string; type: string}>(photos: T[], getIndex: (photo: T, position: number) => number) {
  const parts: ({text: string} | {inlineData: {mimeType: string; data: string}})[] = [];
  let remaining = 12 * 1024 * 1024;
  for (const [position, photo] of photos.entries()) {
    const index = getIndex(photo, position);
    const { inlineData, size } = await loadAiPhoto(photo.url, index, Math.min(remaining, 10 * 1024 * 1024));
    remaining -= size;
    parts.push({ text: `사진 번호: ${index}, 용도: ${photo.type}` }, { inlineData });
  }
  return parts;
}
