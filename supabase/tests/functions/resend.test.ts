import { sendEmail, toBase64 } from '../../functions/_shared/resend';

const msg = { from: 'GoOpti <t@x.test>', to: 'ana@example.com', subject: 'Ticket', html: '<p>x</p>', text: 'x', replyTo: 'info@x.test',
  attachments: [{ filename: 'invoice.pdf', content: 'JVBERg==' }] };

test('sendEmail posts to Resend with the API key and returns the message id', async () => {
  const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }));
  expect(await sendEmail('re_key', msg, fetchImpl as unknown as typeof fetch)).toEqual({ id: 'em_1' });
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://api.resend.com/emails');
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_key');
  expect(JSON.parse(init.body as string)).toMatchObject({ to: ['ana@example.com'], reply_to: 'info@x.test', attachments: msg.attachments });
});

test('sendEmail throws with the provider error so the failure is logged', async () => {
  const fetchImpl = vi.fn(async () => new Response('domain not verified', { status: 403 }));
  await expect(sendEmail('re_key', msg, fetchImpl as unknown as typeof fetch)).rejects.toThrow('Resend failed: 403 domain not verified');
});

test('toBase64 encodes large buffers without stack overflow', () => {
  const big = new Uint8Array(200_000).fill(65);
  expect(Buffer.from(toBase64(big), 'base64').equals(Buffer.from(big))).toBe(true);
});
