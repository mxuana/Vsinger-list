import { check } from './profile';

export async function readLimitedJson(request: Request, limit: number): Promise<Record<string, unknown>> {
  const contentType = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  check(contentType === 'application/json', '请求格式有误', 400);
  const contentLength = request.headers.get('Content-Length');
  if (contentLength !== null) {
    const parsedLen = Number(contentLength);
    check(Number.isFinite(parsedLen) && parsedLen >= 0 && parsedLen <= limit, '请求过大', 413);
  }
  const reader = request.body?.getReader();
  check(reader, '请求内容为空', 400);
  const decoder = new TextDecoder();
  let raw = '';
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    check(size <= limit, '请求过大', 413);
    raw += decoder.decode(chunk.value, { stream: true });
  }
  const parsed = JSON.parse(raw + decoder.decode());
  check(parsed && typeof parsed === 'object' && !Array.isArray(parsed), '请求格式有误', 400);
  return parsed as Record<string, unknown>;
}
