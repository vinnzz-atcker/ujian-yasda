import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { verifyToken } from '@/lib/auth';

// --- SECURITY GATEWAY (WAF Mini) ---
// In-memory rate limiting with automatic pruning and support for high-concurrency school networks (200+ students per IP)
const rateLimitMap = new Map<string, { count: number, timestamp: number }>();
const RATE_LIMIT_MAX = 3000; // max requests per minute (allows hundreds of students on one shared school NAT router)
const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute

export async function middleware(request: NextRequest) {
  const rawIp = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '127.0.0.1';
  const ip = rawIp.split(',')[0].trim();
  const userAgent = request.headers.get('user-agent') || '';

  // 1. WAF: Anti-Scanner & Anti-Bot Protection
  const suspiciousBots = /sqlmap|nikto|nmap|burpsuite|postman|curl|wget|python-requests|java\/|go-http-client|ruby|php|acunetix|nessus|dirb|gobuster|hydra/i;
  if (suspiciousBots.test(userAgent) || userAgent.length === 0) {
    return new NextResponse('Security Gateway: Malicious User-Agent Detected. Request Dropped.', { status: 403 });
  }

  // 2. WAF: Rate Limiting (Anti-Bruteforce & DDoS Protection)
  const now = Date.now();
  
  // Prune expired entries periodically to prevent memory leaks in serverless isolates
  if (rateLimitMap.size > 500) {
    for (const [k, v] of rateLimitMap.entries()) {
      if (now - v.timestamp > RATE_LIMIT_WINDOW_MS) {
        rateLimitMap.delete(k);
      }
    }
  }

  const rateData = rateLimitMap.get(ip);
  if (!rateData || now - rateData.timestamp > RATE_LIMIT_WINDOW_MS) {
    rateLimitMap.set(ip, { count: 1, timestamp: now });
  } else {
    if (rateData.count >= RATE_LIMIT_MAX) {
      return new NextResponse('Security Gateway: Rate Limit Exceeded. Incident Logged.', { 
        status: 429,
        headers: { 'Retry-After': '60' }
      });
    }
    rateData.count += 1;
  }
  // --- END SECURITY GATEWAY ---

  const session = request.cookies.get('session')?.value;
  let userId = null;
  let userRole = null;

  if (session) {
    const payload = await verifyToken(session);
    if (payload) {
      userId = payload.userId as string;
      userRole = payload.userRole as string;
    }
  }
  
  const path = request.nextUrl.pathname;

  // Handle instant logout via query param (e.g. /?logout=1)
  if (request.nextUrl.searchParams.has('logout')) {
    const res = NextResponse.redirect(new URL('/', request.url));
    res.cookies.set('session', '', {
      path: '/',
      expires: new Date(0),
      maxAge: 0,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    return res;
  }
  
  // Protect routes based on role
  if (path.startsWith('/admin')) {
    if (!userId) return NextResponse.redirect(new URL('/', request.url));
    if (userRole !== 'SUPER_ADMIN' && userRole !== 'PENGAWAS') {
      return NextResponse.redirect(new URL('/403', request.url));
    }
  }
  
  if (path.startsWith('/teacher')) {
    if (!userId) return NextResponse.redirect(new URL('/', request.url));
    if (userRole !== 'GURU') {
      return NextResponse.redirect(new URL('/403', request.url));
    }
  }
  
  if (path.startsWith('/student')) {
    if (!userId) return NextResponse.redirect(new URL('/', request.url));
    if (userRole !== 'MURID') {
      return NextResponse.redirect(new URL('/403', request.url));
    }
  }

  // Protect /manage route (Teacher, Admin, and Pengawas can access)
  if (path.startsWith('/manage')) {
    if (!userId) return NextResponse.redirect(new URL('/', request.url));
    if (userRole !== 'GURU' && userRole !== 'SUPER_ADMIN' && userRole !== 'PENGAWAS') {
      return NextResponse.redirect(new URL('/403', request.url));
    }
  }

  // Prevent logged-in users from seeing the login page
  if (path === '/' && userId && userRole) {
    if (userRole === 'SUPER_ADMIN' || userRole === 'PENGAWAS') return NextResponse.redirect(new URL('/admin/dashboard', request.url));
    if (userRole === 'GURU') return NextResponse.redirect(new URL('/teacher/dashboard', request.url));
    if (userRole === 'MURID') return NextResponse.redirect(new URL('/student/dashboard', request.url));
  }
  
  const res = NextResponse.next();
  
  // OWASP Security Headers
  res.headers.set('X-XSS-Protection', '1; mode=block');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  
  return res;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
