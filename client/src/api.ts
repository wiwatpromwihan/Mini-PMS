export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    if (detail.error) throw new Error(detail.error);
    if (response.status === 413) throw new Error('ไฟล์มีขนาดใหญ่เกินกว่าที่ระบบรองรับ');
    if (response.status === 404) throw new Error('ไม่พบปลายทาง API (กรุณารีสตาร์ทเซิร์ฟเวอร์ npm run server)');
    throw new Error('ติดต่อระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
  return response.json();
}

export function todayBangkok(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date());
}
