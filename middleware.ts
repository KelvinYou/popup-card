/** Link-preview bots don't run JS, so for them (and only them) /c/<slug> gets its Open Graph tags injected. Everyone else passes through untouched. */
export const config = { matcher: '/c/:slug' };

const BOT = /whatsapp|facebookexternalhit|facebot|twitterbot|slackbot|telegrambot|discordbot|linkedinbot|skypeuripreview|\bline\/|applebot|googlebot|bingbot/i;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export default async function middleware(req: Request) {
  if (!BOT.test(req.headers.get('user-agent') ?? '')) return; // undefined = continue
  const url = new URL(req.url);
  const slug = url.pathname.split('/')[2];
  if (!/^[A-Za-z0-9]{10}$/.test(slug ?? '')) return;
  try {
    const page = await fetch(new URL('/card/index.html', url));
    let html = await page.text();
    const og = `${url.origin}/api/og?slug=${slug}`;
    const tags = `<meta property="og:type" content="website"><meta property="og:title" content="${esc('A pop-up card for you')}"><meta property="og:description" content="${esc('Tap to open it.')}"><meta property="og:image" content="${og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:url" content="${url.href}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${og}">`;
    html = html.replace('</head>', tags + '</head>');
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  } catch { return; }
}
