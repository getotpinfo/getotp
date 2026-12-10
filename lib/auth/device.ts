import type { NextRequest } from 'next/server';
import { requestIp } from '@/lib/auth/rate-limit';
export const deviceFromRequest = (request: NextRequest) => ({ userAgent: request.headers.get('user-agent'), ip: requestIp(request) });
