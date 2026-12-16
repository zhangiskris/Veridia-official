import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Loader2, MessageCircle, ShieldCheck } from 'lucide-react';
import { DISCORD_LOGIN_URL, authApi, errorMessage } from '../../lib/api';
import { Button, buttonVariants } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { ErrorNote, Field, inputClass } from './fields';
import { cn } from '../../lib/utils';

/**
 * Logged-out guard card: Discord OAuth is the primary route, with a
 * 6-digit login code (requested by Discord ID) as fallback.
 * `onLoggedIn` refetches /api/auth/me and resolves true once a session exists.
 */
export function LoginCard({ onLoggedIn }: { onLoggedIn: () => Promise<boolean> }) {
  const [discordId, setDiscordId] = useState('');
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const requestCode = useMutation({
    mutationFn: (id: string) => authApi.requestCode(id),
    onSuccess: (_data, id) => {
      setCodeSentTo(id);
      setCode('');
      setLocalError(null);
    },
  });

  const verifyCode = useMutation({
    mutationFn: () => authApi.verifyCode(codeSentTo ?? discordId.trim(), code.trim()),
    onSuccess: async () => {
      const ok = await onLoggedIn();
      if (!ok) {
        setLocalError('登入碼驗證成功，但無法取得登入狀態，請重新整理頁面再試。');
      }
    },
  });

  function handleRequest(event: FormEvent) {
    event.preventDefault();
    const id = discordId.trim();
    if (!/^\d+$/.test(id)) {
      setLocalError('請輸入正確的 Discord ID（純數字）。');
      return;
    }
    setLocalError(null);
    setResent(false);
    requestCode.mutate(id);
  }

  function handleVerify(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setLocalError('請輸入 6 位數登入碼。');
      return;
    }
    setLocalError(null);
    verifyCode.mutate();
  }

  function handleResend() {
    if (!codeSentTo) return;
    setLocalError(null);
    verifyCode.reset();
    requestCode.mutate(codeSentTo, { onSuccess: () => setResent(true) });
  }

  const error =
    localError ??
    (requestCode.isError
      ? errorMessage(requestCode.error)
      : verifyCode.isError
        ? errorMessage(verifyCode.error)
        : null);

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
      <CardContent className="flex flex-col gap-5">
        <a href={DISCORD_LOGIN_URL} className={cn(buttonVariants({ size: 'lg' }), 'w-full')}>
          <MessageCircle aria-hidden />
          使用 Discord 登入
        </a>

        <div className="flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
            或使用登入碼
          </span>
          <span className="h-px flex-1 bg-line" />
        </div>

        {error ? <ErrorNote message={error} /> : null}

        {codeSentTo === null ? (
          <form onSubmit={handleRequest} className="flex flex-col gap-3" noValidate>
            <Field
              label="Discord ID"
              htmlFor="login-discord-id"
              hint="輸入你的 Discord 使用者 ID，登入碼將透過 Discord 私訊寄送。"
            >
              <input
                id="login-discord-id"
                className={cn(inputClass, 'font-mono')}
                value={discordId}
                onChange={(event) => setDiscordId(event.target.value)}
                placeholder="例如 123456789012345678"
                inputMode="numeric"
                autoComplete="username"
                disabled={requestCode.isPending}
              />
            </Field>
            <Button
              type="submit"
              variant="outline"
              className="w-full"
              disabled={requestCode.isPending}
            >
              {requestCode.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <KeyRound aria-hidden />
              )}
              寄送登入碼
            </Button>
          </form>
        ) : (
          <form onSubmit={handleVerify} className="flex flex-col gap-3" noValidate>
            <p className="text-sm leading-relaxed text-muted" role="status">
              {resent ? '登入碼已重新寄出' : '登入碼已寄出'}，請查看 Discord 私訊，並輸入寄送至{' '}
              <span className="font-mono text-ink">{codeSentTo}</span> 的 6 位數登入碼。
            </p>
            <Field label="登入碼" htmlFor="login-code">
              <input
                id="login-code"
                className={cn(inputClass, 'text-center font-mono text-lg tracking-[0.5em]')}
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                disabled={verifyCode.isPending}
              />
            </Field>
            <Button type="submit" className="w-full" disabled={verifyCode.isPending}>
              {verifyCode.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <ShieldCheck aria-hidden />
              )}
              驗證並登入
            </Button>
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                className="text-muted transition-colors hover:text-neon disabled:opacity-50"
                onClick={() => {
                  setCodeSentTo(null);
                  setCode('');
                  setResent(false);
                  setLocalError(null);
                  requestCode.reset();
                  verifyCode.reset();
                }}
                disabled={verifyCode.isPending}
              >
                更換 Discord ID
              </button>
              <button
                type="button"
                className="text-muted transition-colors hover:text-neon disabled:opacity-50"
                onClick={handleResend}
                disabled={requestCode.isPending || verifyCode.isPending}
              >
                {requestCode.isPending ? '寄送中…' : '重新寄送登入碼'}
              </button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
