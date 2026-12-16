import { MessageCircle, ShieldCheck } from 'lucide-react';
import { DISCORD_LOGIN_URL } from '../../lib/api';
import { buttonVariants } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { cn } from '../../lib/utils';

/** Logged-out guard card: Discord OAuth only (login-code fallback removed
 *  to prevent verification-code spam via the bot). */
export function LoginCard() {
  return (
    <Card className="mx-auto w-full max-w-md border-neon/30">
      <CardHeader className="items-center text-center">
        <span className="flex size-12 items-center justify-center rounded border border-neon/40 bg-neon/10">
          <ShieldCheck className="size-6 text-neon" aria-hidden />
        </span>
        <CardTitle className="text-xl">管理員登入</CardTitle>
        <CardDescription>
          後台僅供具備權限的成員使用，請以 Discord 帳號登入。
        </CardDescription>
      </CardHeader>
      <CardContent>
        <a href={DISCORD_LOGIN_URL} className={cn(buttonVariants({ size: 'lg' }), 'w-full')}>
          <MessageCircle aria-hidden />
          使用 Discord 登入
        </a>
      </CardContent>
    </Card>
  );
}
